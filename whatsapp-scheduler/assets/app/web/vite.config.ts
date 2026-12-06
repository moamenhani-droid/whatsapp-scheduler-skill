import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// الواجهة تُبنى مباشرةً داخل ../public ليخدمها Express كما هو:
//   index.html  ← المسار «/» (محمي بالمصادقة)
//   assets/ui/* ← المسار الثابت «/assets»
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  publicDir: false,
  build: {
    outDir: '../public',
    emptyOutDir: false,
    assetsDir: 'assets/ui',
    // لا تضمين data: — سياسة CSP على الخادم (font-src/img-src 'self') تحجب الخطوط المضمّنة
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1200,
    rollupOptions: { input: { index: path.resolve(__dirname, "index.html"), login: path.resolve(__dirname, "login.html") } },
  },
  server: {
    port: 4602,
    proxy: { '/api': 'http://localhost:4601', '/reports': 'http://localhost:4601' },
  },
})
