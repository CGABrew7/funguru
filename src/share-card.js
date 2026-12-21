import { DEPTH_LABELS, MODE_LABELS } from "./questions.js";

const WIDTH = 1080;
const HEIGHT = 1350;

const TIER = {
  1: { stripe: "#d0894a", stamp: "#c9843d", glow: "rgba(208, 137, 74, 0.22)" },
  2: { stripe: "#2a9a90", stamp: "#1f7f78", glow: "rgba(42, 154, 144, 0.2)" },
  3: { stripe: "#9b3450", stamp: "#8e2f48", glow: "rgba(155, 52, 80, 0.22)" },
};

function wrapText(ctx, text, maxWidth) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function makeGrain(w, h) {
  const grain = document.createElement("canvas");
  grain.width = Math.floor(w);
  grain.height = Math.floor(h);
  const g = grain.getContext("2d");
  const image = g.createImageData(grain.width, grain.height);
  for (let i = 0; i < image.data.length; i += 4) {
    const shade = 90 + Math.floor(Math.random() * 70);
    image.data[i] = shade;
    image.data[i + 1] = shade - 4;
    image.data[i + 2] = shade - 10;
    image.data[i + 3] = 255;
  }
  g.putImageData(image, 0, 0);
  return grain;
}

export async function renderShareCard(card) {
  await document.fonts.ready;
  await document.fonts.load('500 64px "Source Serif 4"');
  await document.fonts.load('600 28px "Plus Jakarta Sans"');

  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  const tier = TIER[card.depth] || TIER[1];

  const table = ctx.createRadialGradient(540, 520, 80, 540, 675, 820);
  table.addColorStop(0, "#161b24");
  table.addColorStop(0.55, "#0c1017");
  table.addColorStop(1, "#07090e");
  ctx.fillStyle = table;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.fillStyle = tier.glow;
  ctx.beginPath();
  ctx.ellipse(540, 690, 360, 420, 0, 0, Math.PI * 2);
  ctx.fill();

  const cardX = 78;
  const cardY = 96;
  const cardW = 924;
  const cardH = 1088;

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
  ctx.shadowBlur = 48;
  ctx.shadowOffsetY = 28;
  roundRect(ctx, cardX, cardY, cardW, cardH, 42);
  ctx.fillStyle = "#f4f1ea";
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundRect(ctx, cardX, cardY, cardW, cardH, 42);
  ctx.clip();
  ctx.fillStyle = "#f6f3ec";
  ctx.fillRect(cardX, cardY, cardW, cardH);
  ctx.globalAlpha = 0.035;
  ctx.drawImage(makeGrain(cardW, cardH), cardX, cardY);
  ctx.globalAlpha = 1;
  ctx.fillStyle = tier.stripe;
  ctx.fillRect(cardX, cardY, 18, cardH);
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = "rgba(28, 29, 36, 0.12)";
  ctx.lineWidth = 2;
  roundRect(ctx, cardX + 1, cardY + 1, cardW - 2, cardH - 2, 41);
  ctx.stroke();
  ctx.restore();

  const stamp = `${MODE_LABELS[card.mode]}  ·  ${DEPTH_LABELS[card.depth]}`.toUpperCase();
  ctx.fillStyle = tier.stamp;
  ctx.font = '600 26px "Plus Jakarta Sans", sans-serif';
  ctx.letterSpacing = "2.4px";
  ctx.fillText(stamp, cardX + 64, cardY + 92);

  ctx.fillStyle = "#1c1d24";
  ctx.font = '500 58px "Source Serif 4", serif';
  ctx.letterSpacing = "0px";
  const lines = wrapText(ctx, card.question, cardW - 140);
  const lineHeight = 74;
  const blockHeight = lines.length * lineHeight;
  let textY = cardY + cardH / 2 - blockHeight / 2 + 18;
  for (const line of lines) {
    ctx.fillText(line, cardX + 64, textY);
    textY += lineHeight;
  }

  ctx.fillStyle = "#6d675e";
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`CARD ${card.id}`, cardX + 64, cardY + cardH - 56);

  ctx.fillStyle = "rgba(238, 243, 248, 0.72)";
  ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = "center";
  ctx.fillText("funguru.com", WIDTH / 2, 1288);
  ctx.textAlign = "left";

  return canvas;
}

export function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not create card image"));
    }, "image/png");
  });
}
