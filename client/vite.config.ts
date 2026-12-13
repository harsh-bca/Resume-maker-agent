import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const here = path.dirname(fileURLToPath(import.meta.url));

// Never throw on missing env vars: production builds run without PORT injected.
const port = process.env.PORT ? Number(process.env.PORT) : 5173;
const apiTarget = process.env.API_URL ?? "http://localhost:8080";

export default defineConfig({
  root: here,
  plugins: [react(), tailwindcss()],
  build: { outDir: path.resolve(here, "dist"), emptyOutDir: true },
  server: { port, proxy: { "/api": { target: apiTarget, changeOrigin: true } } },
});
