import { defineConfig } from '@playwright/test'

/**
 * 瀏覽器端到端測試：
 * - 以「相對路徑 base」建置，再放在子路徑 /CodePro-AI-Lab/ 下預覽，模擬 GitHub Pages Project Site。
 * - 使用 Chromium 的假攝影機／假麥克風（--use-fake-device-for-media-stream）。
 * - 預設使用本機已安裝的 Microsoft Edge（channel: msedge）；可用 PW_CHANNEL=chrome 改用 Chrome。
 */
const BASE = '/CodePro-AI-Lab/'
const PORT = 4173

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}${BASE}`,
    channel: process.env.PW_CHANNEL ?? 'msedge',
    headless: true,
    permissions: ['camera', 'microphone'],
    launchOptions: {
      args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
    },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npx vite build --outDir dist-e2e --emptyOutDir && npx vite preview --outDir dist-e2e --base ${BASE} --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}${BASE}`,
    // 預設每次重新建置；設 PW_REUSE=1 可沿用自行啟動的預覽伺服器（除錯用）
    reuseExistingServer: process.env.PW_REUSE === '1',
    timeout: 240_000,
  },
})
