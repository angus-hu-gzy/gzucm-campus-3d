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
    // three 引擎包 ~660kB 为引擎本体（gzip ~165kB），已与业务代码分离缓存；
    // 阈值上调到 700 只对"引擎包预期体积"放行，业务包超限仍会告警。
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      output: {
        // three 引擎单独分包（FR-6.2 / plan M6）：业务代码与引擎缓存分离
        // Vite 8 / rolldown 推荐 codeSplitting 写法（advancedChunks 已弃用）
        codeSplitting: {
          groups: [
            { name: 'three', test: /node_modules[\\/]three/ },
          ],
        },
      },
    },
  },
});
