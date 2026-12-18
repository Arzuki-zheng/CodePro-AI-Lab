/**
 * 內建「車牌 OCR」辨識器：使用 Tesseract.js（預訓練的英文 OCR 模型）讀出車牌文字，
 * 再與老師登記的車牌清單比對。不需要學生訓練模型。
 *
 * - 影像只在瀏覽器中處理，不會上傳。
 * - 第一次使用時會從 jsDelivr CDN 下載 Tesseract 引擎與英文模型（約 4 MB），之後由瀏覽器快取。
 * - 只讀取畫面中央的「車牌框」範圍，請把車牌卡片放在框內。
 */
import { reactive } from 'vue'
import type { FrameOverlay } from '@/types/ai'
import type { ImageModelHandle, ImagePredictor } from '../loaders'
import { PLATE_NONE, PLATE_UNKNOWN, matchPlate, plateScores } from './plateText'

/** 車牌框：相對於畫面中央正方形的位置（0~1） */
export const PLATE_BOX = { x: 0.06, y: 0.33, w: 0.88, h: 0.34 }

export const plateOcrState = reactive({
  /** 最近一次讀到的文字 */
  lastText: '',
  lastConfidence: 0,
  /** 對應到的登記車牌；沒有對應時為空字串 */
  lastMatch: '',
  lastAt: 0,
})

const OUT_WIDTH = 960

/** 把車牌框範圍裁切、放大並轉成高對比灰階，提高 OCR 準確度 */
function prepare(video: HTMLVideoElement, canvas: HTMLCanvasElement): boolean {
  const vw = video.videoWidth
  const vh = video.videoHeight
  if (!vw || !vh) return false
  const side = Math.min(vw, vh)
  const sx = (vw - side) / 2 + PLATE_BOX.x * side
  const sy = (vh - side) / 2 + PLATE_BOX.y * side
  const sw = PLATE_BOX.w * side
  const sh = PLATE_BOX.h * side
  canvas.width = OUT_WIDTH
  canvas.height = Math.round((OUT_WIDTH * sh) / sw)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return false
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const d = img.data
  const gray = new Uint8ClampedArray(d.length / 4)
  const hist = new Uint32Array(256)
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    const g = (d[i]! * 299 + d[i + 1]! * 587 + d[i + 2]! * 114) / 1000
    gray[j] = g
    hist[gray[j]!]!++
  }
  // 以 2% / 98% 百分位做對比拉伸
  const total = gray.length
  let lo = 0
  let hi = 255
  for (let acc = 0; lo < 255 && (acc += hist[lo]!) < total * 0.02; lo++);
  for (let acc = 0; hi > 0 && (acc += hist[hi]!) < total * 0.02; hi--);
  const range = Math.max(1, hi - lo)
  let sum = 0
  for (let j = 0; j < gray.length; j++) {
    const v = ((gray[j]! - lo) * 255) / range
    gray[j] = v
    sum += gray[j]!
  }
  // Tesseract 對「白底黑字」效果最好；整體偏暗時反轉
  const invert = sum / gray.length < 110
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    const v = invert ? 255 - gray[j]! : gray[j]!
    d[i] = d[i + 1] = d[i + 2] = v
  }
  ctx.putImageData(img, 0, 0)
  return true
}

export async function createPlateOcrHandle(getPlates: () => string[]): Promise<ImageModelHandle> {
  const Tesseract = await import('tesseract.js')
  const worker = await Tesseract.createWorker('eng', Tesseract.OEM.LSTM_ONLY)
  await worker.setParameters({
    tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-',
    tessedit_pageseg_mode: Tesseract.PSM.SINGLE_LINE,
  })
  const canvas = document.createElement('canvas')

  const guide: FrameOverlay = { boxes: [{ ...PLATE_BOX, label: '把車牌放在框內', tone: 'guide' }] }

  const model: ImagePredictor = {
    lastOverlay: guide,
    async predict(video: HTMLVideoElement) {
      const plates = getPlates()
      if (!prepare(video, canvas)) return plateScores('', 0, plates)
      const { data } = await worker.recognize(canvas)
      const text = data.text.replace(/\s+/g, ' ').trim()
      const match = matchPlate(text, plates)
      plateOcrState.lastText = text
      plateOcrState.lastConfidence = data.confidence
      plateOcrState.lastMatch = match?.plate ?? ''
      plateOcrState.lastAt = Date.now()
      const scores = plateScores(text, data.confidence, plates)
      const top = scores.reduce((a, b) => (b.probability > a.probability ? b : a))
      model.lastOverlay =
        top.className === PLATE_NONE
          ? guide
          : {
              boxes: [
                {
                  ...PLATE_BOX,
                  label: top.className === PLATE_UNKNOWN ? `未登記：${text}` : `${top.className}（讀到 ${text}）`,
                  tone: top.className === PLATE_UNKNOWN ? 'warn' : 'ok',
                },
              ],
            }
      return scores
    },
  }

  return {
    kind: 'image',
    labels: [...getPlates(), PLATE_UNKNOWN, PLATE_NONE],
    modelName: '內建車牌 OCR（Tesseract.js）',
    model,
    builtin: 'plate-ocr',
    dispose: () => void worker.terminate(),
  }
}
