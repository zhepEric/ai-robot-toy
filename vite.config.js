import { defineConfig } from 'vite';

/**
 * Vite 构建与本地开发配置
 * 开发模式下将 /api 代理到本地 Express 服务端，生产构建输出至 dist/
 */
export default defineConfig({
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true
      }
    }
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true
  }
});
