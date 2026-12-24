import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: "client",
  plugins: [react()],
  build: { outDir: "../dist", emptyOutDir: true, assetsInlineLimit: 0 },
  server: { host: "127.0.0.1", port: 4311, strictPort: true, proxy: { "/api": "http://127.0.0.1:4310" } },
});
