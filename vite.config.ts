import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { localAssetsPlugin } from './build/local-assets-plugin'
import { speechCommandsEsbuildShim, speechCommandsUtilShim } from './build/speech-commands-shim'

/**
 * Base path:
 * - 預設使用相對路徑 './'，搭配 Hash Router，可直接部署到任何名稱的
 *   GitHub Pages Project Site（https://<user>.github.io/<repo>/）。
 * - 若需要絕對路徑，可在建置時設定環境變數 VITE_BASE，例如 VITE_BASE=/CodePro-AI-Lab/
 */
const base = process.env.VITE_BASE || './'

export default defineConfig({
  base,
  plugins: [
    vue(),
    speechCommandsUtilShim(),
    // 只在 `npm run dev` 時提供 local-models/ 與 local-presentations/，
    // 這兩個資料夾永遠不會被複製到 dist/。
    localAssetsPlugin(),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
  optimizeDeps: {
    include: [
      '@tensorflow/tfjs',
      '@teachablemachine/image',
      '@teachablemachine/pose',
      '@tensorflow-models/speech-commands',
      'jszip',
    ],
    esbuildOptions: {
      plugins: [speechCommandsEsbuildShim],
    },
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2500,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/@tensorflow') || id.includes('node_modules/@teachablemachine')) {
            return 'tfjs'
          }
          if (id.includes('node_modules/pdfjs-dist')) return 'pdfjs'
          if (id.includes('node_modules/jszip')) return 'jszip'
          return undefined
        },
      },
    },
  },
})
