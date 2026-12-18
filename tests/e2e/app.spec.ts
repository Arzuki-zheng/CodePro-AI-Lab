import { expect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../fixtures/generated')
const fixture = (name: string) => {
  const p = path.join(FIXTURES, name)
  if (!fs.existsSync(p)) throw new Error(`缺少測試檔案 ${p}，請先執行 npm run fixtures`)
  return p
}

/** 記錄網頁取得的所有攝影機／麥克風軌道，用來驗證離開頁面後都已釋放 */
async function instrumentMedia(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __tracks: MediaStreamTrack[] }
    w.__tracks = []
    const md = navigator.mediaDevices
    const orig = md.getUserMedia.bind(md)
    md.getUserMedia = async (c?: MediaStreamConstraints) => {
      const s = await orig(c)
      s.getTracks().forEach((t) => w.__tracks.push(t))
      return s
    }
  })
}

const trackStates = (page: Page) =>
  page.evaluate(() => (window as unknown as { __tracks: MediaStreamTrack[] }).__tracks.map((t) => `${t.kind}:${t.readyState}`))

function collectErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|404/.test(m.text())) errors.push(`console: ${m.text()}`)
  })
  return errors
}

/**
 * 網站可能附有老師發佈的公開模型（public/published-models/）。
 * 為了讓其他測試結果固定，預設擋掉公開模型清單；只有「公開模型」測試會使用。
 */
test.beforeEach(async ({ page }, info) => {
  if (!info.title.includes('公開模型')) {
    await page.route('**/published-models/index.json', (route) => route.fulfill({ status: 404, body: 'blocked in test' }))
  }
})

const PUBLISHED_INDEX = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public/published-models/index.json')

test('公開模型：進入模型測試頁自動載入，可推論；手動卸載後不再自動載入', async ({ page }) => {
  test.skip(!fs.existsSync(PUBLISHED_INDEX), '沒有發佈任何公開模型')
  const models = JSON.parse(fs.readFileSync(PUBLISHED_INDEX, 'utf8')).models as Record<string, { kind: string; labels: string[] }>
  const id = Object.keys(models).find((k) => models[k]!.kind === 'image')
  test.skip(!id, '沒有 Image 類型的公開模型')
  const errors = collectErrors(page)
  await page.goto(`./#/p/${id}/model`)
  await expect(page.getByText('模型已載入')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByText('網站公開模型（自動載入）')).toBeVisible()
  for (const l of models[id!]!.labels) await expect(page.locator('.labels .chip', { hasText: l }).first()).toBeVisible()

  await page.getByTestId('ai-start').click()
  await expect(page.getByText(/更新 [1-9][\d.]* 次\/秒/)).toBeVisible({ timeout: 30_000 })
  await page.getByTestId('ai-stop').click()

  // 手動卸載後切換分頁再回來，不會自動重新載入；按按鈕可重新載入
  await page.getByRole('button', { name: '卸載' }).click()
  await page.getByRole('navigation', { name: '專題分頁' }).getByRole('link', { name: '實際 DEMO' }).click()
  await page.getByRole('navigation', { name: '專題分頁' }).getByRole('link', { name: '模型測試' }).click()
  await expect(page.getByText('尚未載入模型')).toBeVisible()
  await page.getByTestId('load-published').click()
  await expect(page.getByText('模型已載入')).toBeVisible({ timeout: 60_000 })
  expect(errors).toEqual([])
})

test('首頁與五個專題的四個分頁都能開啟，重新整理不會 404', async ({ page }) => {
  const errors = collectErrors(page)
  await page.goto('./')
  await expect(page.getByRole('heading', { name: /CodePro/ })).toBeVisible()
  const ids = ['maze', 'parking', 'lighting', 'coin', 'dance']
  for (const id of ids) {
    await page.getByTestId(`home-card-${id}`).click()
    await expect(page.getByText('專題動機')).toBeVisible()
    for (const [tab, text] of [
      ['模型測試', '模型載入'],
      ['實際 DEMO', 'AI：尚未載入模型'],
      ['PPT 展示', '這個專題的簡報尚未提供'],
      ['專題介紹', '系統架構圖'],
    ] as const) {
      await page.getByRole('navigation', { name: '專題分頁' }).getByRole('link', { name: tab }).click()
      await expect(page.getByText(text).first()).toBeVisible()
    }
    await page.goto('./')
  }
  // 子路徑 + Hash Router：重新整理任一頁都不會 404
  await page.goto('./#/p/coin/demo')
  await page.reload()
  await expect(page.getByText('累積存款（micro:bit 回報）')).toBeVisible()
  // 上方導覽列可直接切換專題並保留分頁
  await page.getByRole('navigation', { name: '切換專題' }).getByRole('link', { name: /跳舞機/ }).click()
  await expect(page).toHaveURL(/#\/p\/dance\/demo/)
  expect(errors).toEqual([])
})

test('Image 模型：ZIP 載入 → 類別顯示 → 攝影機即時推論 → 離開後釋放攝影機', async ({ page }) => {
  await instrumentMedia(page)
  const errors = collectErrors(page)
  await page.goto('./#/p/parking/model')
  await page.getByTestId('model-file-input').setInputFiles(fixture('image.zip'))
  await expect(page.getByText('模型已載入')).toBeVisible({ timeout: 60_000 })
  for (const l of ['Fixture-A', 'Fixture-B', 'Fixture-C']) await expect(page.locator('.bar-name', { hasText: l })).toBeVisible()

  await page.getByTestId('ai-start').click()
  await expect(page.locator('.chip', { hasText: 'AI 推論中' })).toBeVisible({ timeout: 60_000 })
  // 推論速度與信心分數有實際數值
  await expect(page.getByText(/更新 [1-9][\d.]* 次\/秒/)).toBeVisible({ timeout: 30_000 })
  const values = await page.locator('.bar-val').allTextContents()
  const sum = values.map((v) => parseFloat(v)).reduce((a, b) => a + b, 0)
  expect(sum).toBeGreaterThan(98)
  expect(sum).toBeLessThan(102)

  // 模型在 DEMO 分頁直接共用，不需要重新載入
  await page.getByRole('navigation', { name: '專題分頁' }).getByRole('link', { name: '實際 DEMO' }).click()
  await expect(page.getByText('AI：已載入，未啟動')).toBeVisible()
  expect((await trackStates(page)).every((s) => s.endsWith('ended'))).toBe(true)

  await page.getByTestId('ai-start').click()
  await expect(page.getByText('AI：辨識中')).toBeVisible({ timeout: 60_000 })
  // 切換到其他專題 → 攝影機必須被釋放
  await page.getByRole('navigation', { name: '切換專題' }).getByRole('link', { name: /智慧教室燈光/ }).click()
  await expect(page).toHaveURL(/lighting\/demo/)
  await expect.poll(() => trackStates(page)).toEqual(expect.arrayContaining(['video:ended']))
  expect((await trackStates(page)).every((s) => s.endsWith('ended'))).toBe(true)
  expect(errors).toEqual([])
})

test('Audio 模型：ZIP 載入 → 麥克風即時辨識 → 離開後釋放麥克風', async ({ page }) => {
  await instrumentMedia(page)
  await page.goto('./#/p/maze/model')
  await page.getByTestId('model-file-input').setInputFiles(fixture('audio.zip'))
  await expect(page.getByText('模型已載入')).toBeVisible({ timeout: 60_000 })
  for (const l of ['Background Noise', 'Lumos', 'Revelio']) await expect(page.locator('.bar-name', { hasText: l })).toBeVisible()
  await page.getByTestId('ai-start').click()
  await expect(page.locator('.chip', { hasText: 'AI 推論中' })).toBeVisible({ timeout: 60_000 })
  await expect(page.getByText(/更新 [1-9][\d.]* 次\/秒/)).toBeVisible({ timeout: 30_000 })
  // speech-commands 的串流 + 音波顯示的串流
  expect((await trackStates(page)).filter((s) => s === 'audio:live').length).toBeGreaterThanOrEqual(2)
  await page.getByRole('link', { name: /CodePro/ }).click()
  await expect.poll(async () => (await trackStates(page)).every((s) => s.endsWith('ended'))).toBe(true)
})

test('Pose 模型：ZIP 載入（需要網路下載 PoseNet）→ 推論與骨架畫面', async ({ page }) => {
  await instrumentMedia(page)
  await page.goto('./#/p/dance/model')
  await page.getByTestId('model-file-input').setInputFiles(fixture('pose.zip'))
  const loaded = page.getByText('模型已載入')
  const failed = page.locator('.notice.err')
  await expect(loaded.or(failed)).toBeVisible({ timeout: 90_000 })
  if (await failed.isVisible()) {
    const msg = await failed.textContent()
    test.skip(/下載失敗|fetch|network/i.test(msg ?? ''), `無法連線到 storage.googleapis.com 下載 PoseNet：${msg}`)
    throw new Error(`Pose 模型載入失敗：${msg}`)
  }
  for (const l of ['舉手', '平舉', '抱頭', '一般站姿']) await expect(page.locator('.bar-name', { hasText: l })).toBeVisible()
  await page.getByTestId('ai-start').click()
  await expect(page.locator('.chip', { hasText: 'AI 推論中' })).toBeVisible({ timeout: 90_000 })
  await expect(page.locator('canvas.pose-overlay')).toBeVisible()
  await page.getByRole('link', { name: /CodePro/ }).click()
  await expect.poll(async () => (await trackStates(page)).every((s) => s.endsWith('ended'))).toBe(true)
})

test('錯誤的模型類型會被拒絕（Audio 專題載入 Image 模型）', async ({ page }) => {
  await page.goto('./#/p/maze/model')
  await page.getByTestId('model-file-input').setInputFiles(fixture('image.zip'))
  await expect(page.getByText(/模型類型不符/)).toBeVisible()
  await expect(page.getByText('尚未載入模型')).toBeVisible()
})

/** 在瀏覽器中模擬 Web Serial（真正的 Web Streams），用來驗證收送與拔除 */
async function installSerialMock(page: Page) {
  await page.addInitScript(() => {
    class Port {
      readable: ReadableStream<Uint8Array> | null = null
      writable: WritableStream<Uint8Array> | null = null
      ctrl: ReadableStreamDefaultController<Uint8Array> | null = null
      written: string[] = []
      async open() {
        this.readable = new ReadableStream({ start: (c) => (this.ctrl = c) })
        this.writable = new WritableStream({
          write: (chunk) => {
            const text = new TextDecoder().decode(chunk)
            this.written.push(text)
            // 模擬學生的 micro:bit：分兩段回傳（測試分段組合）
            const line = text.trim()
            if (line.startsWith('LIGHT:')) {
              const reply = `ACK:${line}\nLIGHT_STATUS:${line.split(':')[1]}\n`
              setTimeout(() => this.ctrl?.enqueue(new TextEncoder().encode(reply.slice(0, 5))), 30)
              setTimeout(() => this.ctrl?.enqueue(new TextEncoder().encode(reply.slice(5))), 60)
            }
          },
        })
      }
      async close() {
        if (this.readable?.locked || this.writable?.locked) throw new TypeError('locked')
        this.readable = null
        this.writable = null
      }
      getInfo() {
        return { usbVendorId: 0x0d28, usbProductId: 0x0204 }
      }
      unplug() {
        this.ctrl?.error(new DOMException('The device has been lost.', 'NetworkError'))
        this.readable = null
        this.writable = null
      }
    }
    const port = new Port()
    const listeners = new Set<(e: { target: unknown }) => void>()
    const serial = {
      requestPort: async () => port,
      getPorts: async () => [port],
      addEventListener: (_: string, fn: (e: { target: unknown }) => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: (e: { target: unknown }) => void) => listeners.delete(fn),
    }
    Object.defineProperty(navigator, 'serial', { configurable: true, get: () => serial })
    ;(window as unknown as { __mock: unknown }).__mock = {
      port,
      unplug() {
        port.unplug()
        listeners.forEach((fn) => fn({ target: port }))
      },
    }
  })
}

test('Web Serial：連線、手動開燈、等待接收端確認、拔除 USB', async ({ page }) => {
  await installSerialMock(page)
  await page.goto('./#/p/lighting/demo')
  await expect(page.getByText('燈光：尚未確認')).toBeVisible()
  await page.getByTestId('demo-connect').click()
  await expect(page.getByRole('button', { name: /micro:bit 已連線/ }).first()).toBeVisible()

  await page.getByTestId('light-on').click()
  await expect(page.getByText('燈光：開（已確認）')).toBeVisible()
  const written = await page.evaluate(() => (window as unknown as { __mock: { port: { written: string[] } } }).__mock.port.written)
  expect(written).toEqual(['LIGHT:ON\n'])

  // Terminal 顯示 TX / RX
  await page.getByRole('button', { name: '開啟 Serial Terminal' }).click()
  await expect(page.locator('.log-line.tx', { hasText: 'LIGHT:ON' })).toBeVisible()
  await expect(page.locator('.log-line.rx', { hasText: 'LIGHT_STATUS:ON' })).toBeVisible()

  // 拔除 USB
  await page.evaluate(() => (window as unknown as { __mock: { unplug(): void } }).__mock.unplug())
  await expect(page.getByRole('button', { name: /micro:bit 未連線/ }).first()).toBeVisible()
  await expect(page.locator('.terminal .notice.err')).toContainText(/拔除|中斷/)
})

test('模擬模式：硬幣存錢筒完整流程（模擬 AI + 虛擬 micro:bit），金額來自 TOTAL', async ({ page }) => {
  await page.goto('./#/p/coin/demo')
  await page.getByTestId('sim-device-toggle').check()
  await page.getByTestId('sim-ai-toggle').check()
  await expect(page.getByText('模擬測試模式')).toBeVisible()
  await expect(page.getByText('虛擬 micro:bit（模擬）').first()).toBeVisible()
  await page.getByTestId('sim-set-5 元').click()
  await expect(page.getByTestId('coin-pending')).toContainText('請投入 5 元')
  await expect(page.getByTestId('coin-total')).toHaveText('—') // AI 辨識後不會直接加錢
  await page.getByTestId('sim-set-背景／空白').click()
  await page.getByTestId('sim-insert-coin').click()
  await expect(page.getByTestId('coin-total')).toHaveText('NT$ 5')
  await expect(page.getByTestId('ir-status')).toContainText('1 次')
})

test('模擬模式：魔法迷宮移動與 Lumos 咒語', async ({ page }) => {
  await page.goto('./#/p/maze/demo')
  await page.getByTestId('sim-device-toggle').check()
  await page.getByTestId('sim-ai-toggle').check()
  await page.getByTestId('game-start').first().click()
  await page.getByTestId('teacher-mode').check()
  for (const d of ['right', 'down', 'left', 'up']) {
    await page.getByTestId(`sim-move-${d}`).click()
    await page.waitForTimeout(250) // 大於「移動最短間隔」150ms
  }
  const hud = page.locator('.hud')
  const moves = Number(await hud.locator('div', { hasText: '步數' }).locator('b').textContent())
  const bumps = Number(await hud.locator('div', { hasText: '撞牆' }).locator('b').textContent())
  expect(moves + bumps).toBe(4) // 每次傾斜不是移動一格就是撞牆
  await page.locator('.sim-item', { hasText: 'Lumos' }).getByRole('button', { name: '1 秒' }).click()
  await expect(page.getByText(/Lumos！下一步往/)).toBeVisible()
})

test('魔法迷宮：開始前完全遮住迷宮，遮擋範圍可以設定', async ({ page }) => {
  await page.goto('./#/p/maze/demo')
  await expect(page.getByTestId('maze-cover')).toBeVisible()
  const cells = page.locator('svg .cell')
  const hidden = page.locator('svg .cell.v0')
  await page.getByTestId('maze-vision').selectOption('1')
  await page.getByTestId('game-start').first().click()
  await expect(page.getByTestId('maze-cover')).toBeHidden()
  const total = await cells.count()
  // 視野 1 格：只看得到周圍幾格
  expect(total - (await hidden.count())).toBeLessThanOrEqual(9)
  // 不遮擋：全部格子都看得到
  await page.getByTestId('maze-vision').selectOption('-1')
  await expect(hidden).toHaveCount(0)
})

test('內建硬幣辨識：不需模型即可載入，出現校正面板，可切回學生模型', async ({ page }) => {
  await page.goto('./#/p/coin/model')
  await page.getByTestId('load-builtin').click()
  await expect(page.getByTestId('coin-vision-panel')).toBeVisible()
  await expect(page.getByText('內建預訓練辨識器（不需訓練）')).toBeVisible()
  await expect(page.locator('.labels .chip')).toHaveText(['1 元', '5 元', '10 元', '50 元', '背景／空白'])
  await page.getByTestId('ai-start').first().click()
  await expect(page.locator('[data-testid=coin-vision-panel] .measure')).not.toContainText('等待攝影機畫面', { timeout: 10000 })
  await page.getByTestId('ai-stop').first().click()
  // 實際 DEMO 沿用同一個辨識器，設定區出現校正面板
  await page.goto('./#/p/coin/demo')
  await expect(page.getByTestId('coin-vision-panel')).toBeVisible()
  // 卸載後回到一般模型載入
  await page.goto('./#/p/coin/model')
  await page.getByRole('button', { name: '卸載' }).click()
  await expect(page.getByTestId('coin-vision-panel')).toHaveCount(0)
  await expect(page.getByTestId('load-builtin')).toBeVisible()
})

test('PDF 簡報：空白狀態 → 選擇本機 PDF → 方向鍵換頁', async ({ page }) => {
  await page.goto('./#/p/dance/slides')
  await expect(page.getByText('這個專題的簡報尚未提供')).toBeVisible()
  await page.getByTestId('pdf-file-input').setInputFiles(fixture('sample.pdf'))
  await expect(page.locator('.pg')).toHaveText('1 / 2')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.pg')).toHaveText('2 / 2')
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.pg')).toHaveText('1 / 2')
})
