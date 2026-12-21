import { defineConfig } from "vite";

export default defineConfig({
  appType: "spa",
  server: {
    host: true,
    port: 4173,
  },
  preview: {
    host: true,
    port: 4173,
  },
});
