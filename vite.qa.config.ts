import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(__dirname, "./src/client"), "@shared": path.resolve(__dirname, "./src/shared") } },
  server: { port: 5193, strictPort: true, proxy: { "/api": { target: "https://slipstream.dicky-suryananda.workers.dev", changeOrigin: true, secure: true } } },
});
