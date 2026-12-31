import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const root = fileURLToPath(new URL(".", import.meta.url));

// LIVE-1: the GitHub Pages build serves the app under a project path
// (voidory.github.io/ito/), so the base comes from ITO_BASE (default "/").
// Assets imported with `?url` (the pdf.js worker, the sample PDFs) follow it.
const base = process.env.ITO_BASE ?? "/";

// Vite handles copying the pdf.js worker from pdfjs-dist when imported via
// `?url`; no extra config is required here for M0.
export default defineConfig({
  base,
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        // Main SPA shell.
        main: resolve(root, "index.html"),
        // M0 PDF anchor spike harness, driven by the Playwright spike test.
        // Left out of the Pages build (any non-root base): it is a test page.
        ...(base === "/"
          ? { "pdf-anchor-spike": resolve(root, "spikes/pdf-anchor/index.html") }
          : {}),
      },
    },
  },
  server: {
    port: 5173,
  },
  preview: {
    port: 4173,
  },
});
