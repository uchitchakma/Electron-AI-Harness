import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    proxy: {
      "/api/llama": {
        target: "http://127.0.0.1:8089",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/llama/, ""),
      },
    },
  },
  build: {
    outDir: "dist",
    target: "es2022",
  },
});
