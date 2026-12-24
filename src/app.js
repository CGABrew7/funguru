import {
  DEPTH_LABELS,
  DEPTHS,
  MODE_LABELS,
  MODES,
  QUESTIONS,
  QUESTIONS_BY_ID,
} from "./questions.js";
import { icon } from "./icons.js";
import { canvasToBlob, renderShareCard } from "./share-card.js";

const FAVORITES_KEY = "funguru_favorites";
const NOTES_KEY = "funguru_notes";
const SWIPE_THRESHOLD = 56;
const FLIP_MS = 400;

function loadFavorites() {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.map(Number).filter((id) => QUESTIONS_BY_ID[id]) : []);
  } catch {
    return new Set();
  }
}

function saveFavorites(favorites) {
  localStorage.setItem(FAVORITES_KEY, JSON.stringify([...favorites].sort((a, b) => a - b)));
}

function loadNotes() {
  try {
    const raw = localStorage.getItem(NOTES_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveNote(id, text) {
  const notes = loadNotes();
  const value = text.trim();
  if (value) notes[id] = text;
  else delete notes[id];
  localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
}

function shuffleIds(ids) {
  const next = [...ids];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

function cardUrl(id) {
  const url = new URL(window.location.href);
  url.searchParams.set("card", String(id));
  return url.toString();
}

function readRequestedCard() {
  const value = Number(new URLSearchParams(window.location.search).get("card"));
  return QUESTIONS_BY_ID[value] ? value : null;
}

async function copyText(value) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(value);
    return;
  }
  const field = document.createElement("textarea");
  field.value = value;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.left = "-9999px";
  document.body.appendChild(field);
  field.select();
  document.execCommand("copy");
  field.remove();
}

function downloadBlob(blob, filename) {
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export function mountApp(root) {
  const state = {
    mode: "all",
    depth: "all",
    deck: [],
    index: 0,
    flipped: false,
    finished: false,
    favorites: loadFavorites(),
    drawerOpen: false,
    shareOpen: false,
    pickerOpen: null,
    savedQuery: "",
    animating: false,
  };

  let toastTimer = 0;
  let drag = null;

  function matchingCards() {
    return QUESTIONS.filter((card) => {
      const modeOk = state.mode === "all" || card.mode === state.mode;
      const depthOk =
        state.depth === "all" ||
        state.depth === "climb" ||
        String(card.depth) === String(state.depth);
      return modeOk && depthOk;
    });
  }

  function buildDeck({ shuffle = false, focusId = null } = {}) {
    const cards = matchingCards();
    let ids = cards.map((card) => card.id);

    if (state.depth === "climb") {
      ids = [1, 2, 3].flatMap((tier) => {
        const tierIds = cards.filter((card) => card.depth === tier).map((card) => card.id);
        return shuffle ? shuffleIds(tierIds) : tierIds;
      });
    } else if (shuffle) {
      ids = shuffleIds(ids);
    }

    state.deck = ids;
    state.finished = ids.length === 0;
    state.flipped = false;
    state.index = 0;

    if (focusId && ids.includes(focusId)) {
      state.index = ids.indexOf(focusId);
    }
  }

  function currentCard() {
    if (state.finished || !state.deck.length) return null;
    return QUESTIONS_BY_ID[state.deck[state.index]] || null;
  }

  function upcomingCard() {
    if (state.finished || state.index >= state.deck.length - 1) return null;
    return QUESTIONS_BY_ID[state.deck[state.index + 1]] || null;
  }

  function syncUrl(card) {
    const url = new URL(window.location.href);
    if (card) url.searchParams.set("card", String(card.id));
    else url.searchParams.delete("card");
    window.history.replaceState({}, "", url);
  }

  function showToast(message) {
    const toast = root.querySelector(".toast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 1800);
  }

  function setMode(mode) {
    state.mode = mode;
    state.pickerOpen = null;
    buildDeck();
    render();
  }

  function setDepth(depth) {
    state.depth = depth;
    state.pickerOpen = null;
    buildDeck();
    render();
  }

  function closeOverlays() {
    state.drawerOpen = false;
    state.shareOpen = false;
    state.pickerOpen = null;
  }

  function modeCardCount(modeId) {
    if (modeId === "all") return QUESTIONS.length;
    return QUESTIONS.filter((card) => card.mode === modeId).length;
  }

  function currentModeLabel() {
    return MODES.find((mode) => mode.id === state.mode)?.label || "All";
  }

  function currentDepthLabel() {
    return DEPTHS.find((depth) => depth.id === state.depth)?.label || "All depths";
  }

  function go(delta) {
    if (state.animating || state.finished || !state.deck.length) return;
    const nextIndex = state.index + delta;
    if (nextIndex < 0) return;
    if (nextIndex >= state.deck.length) {
      state.finished = true;
      state.flipped = false;
      render();
      return;
    }

    const cardEl = root.querySelector("[data-card]");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!cardEl || reduce) {
      state.index = nextIndex;
      state.flipped = false;
      render();
      return;
    }

    state.animating = true;
    cardEl.classList.add(delta > 0 ? "exit-left" : "exit-right");
    window.setTimeout(() => {
      state.index = nextIndex;
      state.flipped = false;
      state.animating = false;
      render();
    }, 240);
  }

  function reshuffle() {
    buildDeck({ shuffle: true });
    render();
    showToast("Deck shuffled");
    const cardEl = root.querySelector("[data-card]");
    if (cardEl) cardEl.classList.add("is-shuffling");
  }

  function toggleFavorite() {
    const card = currentCard();
    if (!card) return;
    if (state.favorites.has(card.id)) state.favorites.delete(card.id);
    else state.favorites.add(card.id);
    saveFavorites(state.favorites);
    render();
  }

  function openSavedCard(id) {
    const card = QUESTIONS_BY_ID[id];
    if (!card) return;
    state.mode = card.mode;
    state.depth = "all";
    closeOverlays();
    buildDeck({ focusId: id });
    render();
  }

  async function shareLink() {
    const card = currentCard();
    if (!card) return;
    const url = cardUrl(card.id);
    const payload = {
      title: "Fun Guru: How Deep Will You Go?",
      text: card.question,
      url,
    };
    if (navigator.share) {
      try {
        await navigator.share(payload);
        return;
      } catch (error) {
        if (error && error.name === "AbortError") return;
      }
    }
    await copyText(url);
    showToast("Link copied");
  }

  async function copyLink() {
    const card = currentCard();
    if (!card) return;
    await copyText(cardUrl(card.id));
    showToast("Link copied");
  }

  async function copyQuestion() {
    const card = currentCard();
    if (!card) return;
    await copyText(card.question);
    showToast("Question copied");
  }

  async function saveCardImage() {
    const card = currentCard();
    if (!card) return;
    const canvas = await renderShareCard(card);
    const blob = await canvasToBlob(canvas);
    const file = new File([blob], `funguru-card-${card.id}.png`, { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: "Fun Guru: How Deep Will You Go?",
          text: card.question,
        });
        return;
      } catch (error) {
        if (error && error.name === "AbortError") return;
      }
    }
    downloadBlob(blob, file.name);
    showToast("Card image saved");
  }

  function flipCard() {
    if (!currentCard() || state.finished || state.animating) return;
    const cardEl = root.querySelector("[data-card]");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    state.flipped = !state.flipped;
    if (cardEl) cardEl.classList.toggle("is-flipped", state.flipped);
    root.querySelectorAll("[data-flip]").forEach((button) => {
      button.setAttribute("aria-pressed", String(state.flipped));
    });
    if (!reduce) {
      state.animating = true;
      window.setTimeout(() => {
        state.animating = false;
      }, FLIP_MS);
    }
  }

  function stampLabel(card, back = false) {
    if (back) return `${MODE_LABELS[card.mode]} · Go One Layer Deeper`;
    return `${MODE_LABELS[card.mode]} · ${DEPTH_LABELS[card.depth]}`;
  }

  function renderFace(card, { back = false, interactive = true } = {}) {
    const noteField =
      back && card.mode === "solo" && interactive
        ? `
          <label class="note-field">
            <span>Private reflection</span>
            <textarea data-note="${card.id}" rows="3" placeholder="A private note, saved only on this device."></textarea>
          </label>
        `
        : "";

    return `
      <div class="face ${back ? "face-back" : "face-front"} depth-${card.depth}">
        <p class="card-stamp">${stampLabel(card, back)}</p>
        <div class="card-body">
          <h2 class="question">${back ? card.followUp : card.question}</h2>
          ${noteField}
        </div>
        <div class="card-foot">
          <span class="card-id">Card ${card.id}</span>
          ${
            interactive
              ? `<button class="flip-btn" type="button" data-flip aria-pressed="${state.flipped}">
                  ${icon("flip")} ${back ? "Return to card" : "Follow-up"}
                </button>`
              : ""
          }
        </div>
      </div>
    `;
  }

  function renderCard(card) {
    if (state.finished) {
      return `
        <div class="complete">
          <h2>The deck is finished</h2>
          <p>You have seen every card in this set. Shuffle, and begin again with a fresh order.</p>
          <button class="solid-btn next-cta" type="button" data-reshuffle>Shuffle and restart</button>
        </div>
      `;
    }

    if (!card) {
      return `
        <div class="complete">
          <h2>No cards in this set</h2>
          <p>Choose another mode or depth to keep going.</p>
        </div>
      `;
    }

    const upcoming = upcomingCard();
    const under = upcoming
      ? `
        <article class="card is-under" aria-hidden="true">
          <div class="card-inner">
            ${renderFace(upcoming, { interactive: false })}
          </div>
        </article>
      `
      : `
        <div class="stack-card back-2" aria-hidden="true"></div>
        <div class="stack-card back-1" aria-hidden="true"></div>
      `;

    return `
      ${under}
      <article class="card ${state.flipped ? "is-flipped" : ""}" data-card>
        <div class="card-inner">
          ${renderFace(card)}
          ${renderFace(card, { back: true })}
        </div>
      </article>
    `;
  }

  function renderMeter(card) {
    const seenIds = state.finished
      ? state.deck
      : state.deck.slice(0, Math.min(state.index + 1, state.deck.length));

    return [1, 2, 3]
      .map((depth) => {
        const total = state.deck.filter((id) => QUESTIONS_BY_ID[id].depth === depth).length;
        const seen = seenIds.filter((id) => QUESTIONS_BY_ID[id].depth === depth).length;
        const fill = total ? Math.max(seen ? 10 : 0, Math.round((seen / total) * 100)) : 0;
        const current = card && card.depth === depth;
        return `
          <span class="meter-seg depth-${depth} ${current ? "is-current" : ""} ${total ? "" : "is-empty"}" title="${DEPTH_LABELS[depth]}">
            <i style="width:${fill}%"></i>
          </span>
        `;
      })
      .join("");
  }

  function savedCards() {
    return [...state.favorites]
      .map((id) => QUESTIONS_BY_ID[id])
      .filter(Boolean)
      .sort((a, b) => a.id - b.id);
  }

  function filteredSavedCards() {
    const query = state.savedQuery.trim().toLowerCase();
    const saved = savedCards();
    if (!query) return saved;
    return saved.filter((card) => {
      const haystack = `card ${card.id} ${MODE_LABELS[card.mode]} ${DEPTH_LABELS[card.depth]} ${card.question}`.toLowerCase();
      return haystack.includes(query);
    });
  }

  function renderSavedItems(cards) {
    if (!savedCards().length) {
      return `<div class="empty-saved"><h2>No saved cards yet</h2><p>Tap Save on a question you want to keep, and it will wait here after you reload.</p></div>`;
    }
    if (!cards.length) {
      return `<div class="empty-saved"><h2>No matching cards</h2><p>Try a shorter search, or clear the filter to see every saved card.</p></div>`;
    }
    return cards
      .map(
        (card) => `
          <button class="saved-item" type="button" data-open-saved="${card.id}">
            <strong>Card ${card.id} · ${MODE_LABELS[card.mode]} · ${DEPTH_LABELS[card.depth]}</strong>
            <span>${card.question}</span>
          </button>
        `
      )
      .join("");
  }

  function renderDrawer() {
    const saved = savedCards();
    const visible = filteredSavedCards();
    const countLabel = saved.length === 1 ? "1 saved card" : `${saved.length} saved cards`;

    return `
      <div class="drawer-backdrop ${state.drawerOpen ? "is-open" : ""}" data-close-drawer></div>
      <aside class="drawer ${state.drawerOpen ? "is-open" : ""}" aria-hidden="${!state.drawerOpen}" aria-label="Saved questions">
        <div class="drawer-head">
          <div>
            <h2>Saved</h2>
            <p class="saved-count">${countLabel}</p>
          </div>
          <button class="icon-btn" type="button" data-close-drawer aria-label="Close saved questions">${icon("close")}</button>
        </div>
        ${
          saved.length
            ? `<label class="saved-search">
                <span class="sr-only">Search saved cards</span>
                <input data-saved-search type="search" placeholder="Search saved cards" value="${state.savedQuery.replace(/"/g, "&quot;")}" />
              </label>`
            : ""
        }
        <div class="saved-list">${renderSavedItems(visible)}</div>
      </aside>
    `;
  }

  function renderFilterButton(kind, item) {
    const pressed = kind === "mode" ? state.mode === item.id : state.depth === item.id;
    const attr = kind === "mode" ? `data-mode="${item.id}"` : `data-depth="${item.id}"`;
    const count = kind === "mode" ? `<em>${modeCardCount(item.id)}</em>` : "";
    return `
      <button class="filter-option" type="button" ${attr} aria-pressed="${pressed}">
        <span>${item.label}</span>
        ${count}
      </button>
    `;
  }

  function renderFilters() {
    return `
      <section class="filters" aria-label="Deck filters">
        <div class="filter-grids desktop-filters">
          <div class="filter-grid mode-grid" role="group" aria-label="Modes">
            ${MODES.map((mode) => renderFilterButton("mode", mode)).join("")}
          </div>
          <div class="filter-grid depth-grid" role="group" aria-label="Depth">
            ${DEPTHS.map((depth) => renderFilterButton("depth", depth)).join("")}
          </div>
        </div>
        <div class="picker-row mobile-filters">
          <button class="picker-btn" type="button" data-open-picker="mode" aria-haspopup="dialog" aria-expanded="${state.pickerOpen === "mode"}">
            <span>Mode</span>
            <strong>${currentModeLabel()}</strong>
          </button>
          <button class="picker-btn" type="button" data-open-picker="depth" aria-haspopup="dialog" aria-expanded="${state.pickerOpen === "depth"}">
            <span>Depth</span>
            <strong>${currentDepthLabel()}</strong>
          </button>
        </div>
      </section>
    `;
  }

  function renderPicker() {
    const open = Boolean(state.pickerOpen);
    const isMode = state.pickerOpen !== "depth";
    const items = isMode ? MODES : DEPTHS;
    const title = isMode ? "Choose a mode" : "Choose a depth";
    const kind = isMode ? "mode" : "depth";

    return `
      <div class="drawer-backdrop ${open ? "is-open" : ""}" data-close-picker></div>
      <aside class="drawer picker-sheet ${open ? "is-open" : ""}" aria-hidden="${!open}" aria-label="${title}">
        <div class="drawer-head">
          <h2>${title}</h2>
          <button class="icon-btn" type="button" data-close-picker aria-label="Close ${kind} picker">${icon("close")}</button>
        </div>
        <div class="picker-grid ${kind}-grid" role="group" aria-label="${title}">
          ${items.map((item) => renderFilterButton(kind, item)).join("")}
        </div>
      </aside>
    `;
  }

  function renderShareSheet() {
    return `
      <div class="drawer-backdrop ${state.shareOpen ? "is-open" : ""}" data-close-share></div>
      <aside class="drawer share-sheet ${state.shareOpen ? "is-open" : ""}" aria-hidden="${!state.shareOpen}" aria-label="Share this card">
        <div class="drawer-head">
          <h2>Share this card</h2>
          <button class="icon-btn" type="button" data-close-share aria-label="Close share options">${icon("close")}</button>
        </div>
        <div class="share-actions">
          <button class="share-option" type="button" data-share-link>${icon("share")} Share link</button>
          <button class="share-option" type="button" data-copy-link>${icon("copy")} Copy link</button>
          <button class="share-option" type="button" data-copy>${icon("copy")} Copy question</button>
          <button class="share-option" type="button" data-save-image>${icon("image")} Save card image</button>
        </div>
      </aside>
    `;
  }

  function sessionLabel() {
    if (state.mode === "solo") return "Take a quiet minute";
    if (state.depth === "climb") return "Climb the Ladder";
    return "Pass the phone";
  }

  function render() {
    const card = currentCard();
    const total = state.deck.length;
    const position = state.finished ? total : Math.min(state.index + 1, total);
    const progressLabel = total ? `${position} of ${total}` : "0 of 0";
    const favorite = card ? state.favorites.has(card.id) : false;
    const savedCount = state.favorites.size;

    root.innerHTML = `
      <div class="shell">
        <header class="topbar">
          <div class="brand">
            <p class="wordmark">Fun Guru</p>
            <h1>How Deep Will You Go?</h1>
          </div>
          <button class="saved-pill ${state.drawerOpen ? "is-active" : ""}" type="button" data-open-drawer aria-label="Open saved questions">
            ${icon("saved")} Saved (${savedCount})
          </button>
        </header>

        ${renderFilters()}

        <section class="stage">
          <div class="meta-row">
            <span>${sessionLabel()}</span>
            <div class="meter-wrap">
              <div class="depth-meter" role="img" aria-label="Depth progress for this deck">
                ${renderMeter(card)}
              </div>
              <span class="progress">${progressLabel}</span>
            </div>
          </div>
          <div class="deck">${renderCard(card)}</div>
          <div class="controls">
            <button class="nav-btn" type="button" data-prev aria-label="Previous card" ${state.index === 0 || state.finished ? "disabled" : ""}>
              ${icon("prev")}
            </button>
            <button class="solid-btn next-cta" type="button" data-next ${state.finished || !card ? "disabled" : ""}>
              ${state.index === total - 1 ? "Finish deck" : "Next card"}
            </button>
            <button class="nav-btn" type="button" data-next aria-label="Next card" ${state.finished || !card ? "disabled" : ""}>
              ${icon("next")}
            </button>
          </div>
          <div class="action-row">
            <button class="action-btn" type="button" data-shuffle>${icon("shuffle")} Shuffle</button>
            <button class="action-btn" type="button" data-favorite aria-pressed="${favorite}" ${card && !state.finished ? "" : "disabled"}>
              ${favorite ? icon("heartFill") : icon("heart")} Save
            </button>
            <button class="action-btn" type="button" data-share ${card && !state.finished ? "" : "disabled"}>${icon("share")} Share</button>
            <button class="action-btn" type="button" data-copy ${card && !state.finished ? "" : "disabled"}>${icon("copy")} Copy</button>
          </div>
          <p class="hint desktop-only">Use the left and right arrow keys to move, and F to flip.</p>
        </section>
      </div>
      ${renderDrawer()}
      ${renderShareSheet()}
      ${renderPicker()}
      <div class="toast" role="status" aria-live="polite"></div>
    `;

    bind();
    syncUrl(card);
    const note = root.querySelector("[data-note]");
    if (note && card) note.value = loadNotes()[card.id] || "";
    const search = root.querySelector("[data-saved-search]");
    if (search) search.value = state.savedQuery;
    const painted = root.querySelector(".card, .complete");
    if (painted) void painted.offsetHeight;
  }

  function refreshSavedList() {
    const list = root.querySelector(".saved-list");
    if (!list) return;
    list.innerHTML = renderSavedItems(filteredSavedCards());
    list.querySelectorAll("[data-open-saved]").forEach((button) => {
      button.addEventListener("click", () => openSavedCard(Number(button.dataset.openSaved)));
    });
  }

  function bind() {
    root.querySelectorAll("[data-mode]").forEach((button) => {
      button.addEventListener("click", () => setMode(button.dataset.mode));
    });
    root.querySelectorAll("[data-depth]").forEach((button) => {
      button.addEventListener("click", () => setDepth(button.dataset.depth));
    });
    root.querySelectorAll("[data-open-picker]").forEach((button) => {
      button.addEventListener("click", () => {
        state.pickerOpen = button.dataset.openPicker;
        state.drawerOpen = false;
        state.shareOpen = false;
        render();
      });
    });
    root.querySelectorAll("[data-close-picker]").forEach((node) => {
      node.addEventListener("click", () => {
        state.pickerOpen = null;
        render();
      });
    });
    root.querySelector("[data-saved-search]")?.addEventListener("input", (event) => {
      state.savedQuery = event.target.value;
      refreshSavedList();
    });
    root.querySelectorAll("[data-next]").forEach((button) => {
      button.addEventListener("click", () => go(1));
    });
    root.querySelector("[data-prev]")?.addEventListener("click", () => go(-1));
    root.querySelector("[data-shuffle]")?.addEventListener("click", reshuffle);
    root.querySelector("[data-reshuffle]")?.addEventListener("click", reshuffle);
    root.querySelector("[data-favorite]")?.addEventListener("click", toggleFavorite);
    root.querySelector("[data-share]")?.addEventListener("click", () => {
      state.shareOpen = true;
      state.drawerOpen = false;
      state.pickerOpen = null;
      render();
    });
    root.querySelectorAll("[data-copy]").forEach((button) => {
      button.addEventListener("click", () => {
        copyQuestion().catch(() => showToast("Could not copy this question"));
      });
    });
    root.querySelector("[data-share-link]")?.addEventListener("click", () => {
      shareLink().catch(() => showToast("Could not share this card"));
    });
    root.querySelector("[data-copy-link]")?.addEventListener("click", () => {
      copyLink().catch(() => showToast("Could not copy this link"));
    });
    root.querySelector("[data-save-image]")?.addEventListener("click", () => {
      saveCardImage().catch(() => showToast("Could not save this card image"));
    });
    root.querySelector("[data-open-drawer]")?.addEventListener("click", () => {
      state.drawerOpen = true;
      state.shareOpen = false;
      state.pickerOpen = null;
      render();
    });
    root.querySelectorAll("[data-close-drawer]").forEach((node) => {
      node.addEventListener("click", () => {
        state.drawerOpen = false;
        render();
      });
    });
    root.querySelectorAll("[data-close-share]").forEach((node) => {
      node.addEventListener("click", () => {
        state.shareOpen = false;
        render();
      });
    });
    root.querySelectorAll("[data-open-saved]").forEach((button) => {
      button.addEventListener("click", () => openSavedCard(Number(button.dataset.openSaved)));
    });
    root.querySelectorAll("[data-flip]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        flipCard();
      });
    });
    root.querySelector("[data-note]")?.addEventListener("input", (event) => {
      saveNote(Number(event.target.dataset.note), event.target.value);
    });
    root.querySelector("[data-note]")?.addEventListener("pointerdown", (event) => {
      event.stopPropagation();
    });

    const cardEl = root.querySelector("[data-card]");
    if (cardEl) bindSwipe(cardEl);
  }

  function bindSwipe(cardEl) {
    cardEl.addEventListener("pointerdown", (event) => {
      if (state.animating || event.target.closest("button, textarea, label")) return;
      drag = {
        id: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        dx: 0,
        dy: 0,
      };
      cardEl.setPointerCapture(event.pointerId);
    });

    cardEl.addEventListener("pointermove", (event) => {
      if (!drag || drag.id !== event.pointerId) return;
      drag.dx = event.clientX - drag.startX;
      drag.dy = event.clientY - drag.startY;
      if (Math.abs(drag.dx) < 8 || Math.abs(drag.dx) < Math.abs(drag.dy)) return;
      cardEl.classList.add("is-dragging");
      const rotate = drag.dx / 28;
      cardEl.style.transform = `translateX(${drag.dx}px) rotate(${rotate}deg)`;
    });

    const endDrag = (event) => {
      if (!drag || drag.id !== event.pointerId) return;
      const { dx, dy } = drag;
      drag = null;
      cardEl.classList.remove("is-dragging");
      cardEl.style.transform = "";
      if (Math.abs(dx) >= SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(dy)) {
        go(dx < 0 ? 1 : -1);
      }
    };

    cardEl.addEventListener("pointerup", endDrag);
    cardEl.addEventListener("pointercancel", endDrag);
  }

  function onKey(event) {
    if (event.key === "Escape" && (state.drawerOpen || state.shareOpen || state.pickerOpen)) {
      closeOverlays();
      render();
      return;
    }
    if (state.drawerOpen || state.shareOpen || state.pickerOpen) return;
    if (event.target && event.target.closest && event.target.closest("textarea, input")) return;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      go(1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      go(-1);
    } else if (event.key === "f" || event.key === "F") {
      event.preventDefault();
      flipCard();
    }
  }

  const requested = readRequestedCard();
  if (requested) {
    const card = QUESTIONS_BY_ID[requested];
    state.mode = card.mode;
    state.depth = "all";
    buildDeck({ focusId: requested });
  } else {
    buildDeck();
  }

  window.addEventListener("keydown", onKey);
  render();
}
