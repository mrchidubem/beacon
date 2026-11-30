import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
// relative paths, so the built prototype runs from any folder or address
export default defineConfig({ base: "./", plugins: [react(), tailwindcss()] });
