import { defineConfig } from 'vite';

// base: './' —— 让构建产物可部署在 GitHub Pages 的任意子路径下
export default defineConfig({
  base: './',
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
