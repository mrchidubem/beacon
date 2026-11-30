import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
// Beacon's web app. In production beacon-core serves it from the same address as the API (see apps/api/wrangler.jsonc),
// so the session cookie just works. In development, the API calls go to BEACON_API.
const api = process.env.BEACON_API ?? "http://localhost:8787";
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // never inline a file into the page as data: the security policy only loads fonts and images from Beacon itself
  build: {
    assetsInlineLimit: 0,
    // two pages: the app, and the World Book's practice lab (a PostgreSQL that runs in the browser)
    rollupOptions: { input: { main: "index.html", lab: "lab.html" } },
  },
  // PGlite ships its own WebAssembly and data files; Vite must leave it as it is
  optimizeDeps: { exclude: ["@electric-sql/pglite"] },
  server: { proxy: { "/v1": { target: api, changeOrigin: true }, "/status": { target: api, changeOrigin: true } } },
});
