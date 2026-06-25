import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

// 상대경로(base:'./')로 빌드 → 산출물(dist)을 어느 경로/오프라인에서 열어도 동작.
// @/* 별칭으로 src 절대경로 임포트 → 깊은 상대경로(../../..) 제거(유지보수성).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
  server: { port: 5174, open: false },
  base: "./",
});
