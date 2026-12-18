/**
 * 內建「硬幣尺寸＋顏色」辨識器：把攝影機畫面交給 coinMeasure 量測，不需要訓練模型。
 * 校正資料存在這台電腦的瀏覽器（localStorage）。
 */
import { reactive, watch } from 'vue'
import type { FrameOverlay } from '@/types/ai'
import { loadJSON, saveJSON } from '@/utils/storage'
import type { ImageModelHandle, ImagePredictor } from '../loaders'
import {
  COIN_LABELS,
  COIN_NONE,
  DEFAULT_CALIBRATION,
  classifyCoin,
  diameterMm,
  measureCoin,
  recordCoinSample,
  type CoinCalibration,
  type CoinMeasurement,
  type CoinValue,
} from './coinMeasure'

/** 處理畫面大小（正方形，像素） */
export const COIN_PROCESS_SIZE = 240

export const coinVisionState = reactive({
  calibration: { ...DEFAULT_CALIBRATION, ...loadJSON<Partial<CoinCalibration>>('coinVision.calibration', {}) } as CoinCalibration,
  last: null as CoinMeasurement | null,
  backgroundCaptured: false,
})

watch(
  () => coinVisionState.calibration,
  (c) => saveJSON('coinVision.calibration', c),
  { deep: true },
)

let background: Uint8ClampedArray | null = null
let captureNext = false

/** 下一個畫面當作「空白背景」（鏡頭下請不要放硬幣） */
export function captureCoinBackground(): void {
  captureNext = true
}

export function clearCoinBackground(): void {
  background = null
  coinVisionState.backgroundCaptured = false
}

/** 用目前畫面中的硬幣校正；回傳是否成功 */
export function calibrateCoin(value: CoinValue): boolean {
  const m = coinVisionState.last
  if (!m?.found) return false
  coinVisionState.calibration = recordCoinSample(coinVisionState.calibration, value, m)
  return true
}

export function resetCoinCalibration(): void {
  coinVisionState.calibration = { ...DEFAULT_CALIBRATION, threshold: coinVisionState.calibration.threshold }
}

export function createCoinVisionHandle(): ImageModelHandle {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = COIN_PROCESS_SIZE
  const ctx = canvas.getContext('2d', { willReadFrequently: true })

  const model: ImagePredictor = {
    lastOverlay: undefined,
    async predict(video: HTMLVideoElement) {
      const vw = video.videoWidth
      const vh = video.videoHeight
      if (!ctx || !vw || !vh) return classifyCoin({ found: false } as CoinMeasurement, coinVisionState.calibration)
      const side = Math.min(vw, vh)
      ctx.drawImage(video, (vw - side) / 2, (vh - side) / 2, side, side, 0, 0, COIN_PROCESS_SIZE, COIN_PROCESS_SIZE)
      const { data } = ctx.getImageData(0, 0, COIN_PROCESS_SIZE, COIN_PROCESS_SIZE)
      if (captureNext) {
        background = new Uint8ClampedArray(data)
        captureNext = false
        coinVisionState.backgroundCaptured = true
      }
      const cal = coinVisionState.calibration
      const m = measureCoin(data, COIN_PROCESS_SIZE, { threshold: cal.threshold, background })
      coinVisionState.last = m
      const scores = classifyCoin(m, cal)
      const top = scores.reduce((a, b) => (b.probability > a.probability ? b : a))
      let overlay: FrameOverlay | undefined
      if (m.found) {
        const mm = diameterMm(m, cal)
        const S = COIN_PROCESS_SIZE
        overlay = {
          circles: [
            {
              cx: m.cx / S,
              cy: m.cy / S,
              r: m.diameter / 2 / S,
              label: `${top.className === COIN_NONE ? '無法判斷' : top.className}${mm ? ` · ${mm.toFixed(1)} mm` : ''}`,
              tone: top.className === COIN_NONE ? 'warn' : 'ok',
            },
          ],
        }
      }
      model.lastOverlay = overlay
      return scores
    },
  }

  return {
    kind: 'image',
    labels: [...COIN_LABELS],
    modelName: '內建硬幣尺寸＋顏色辨識',
    model,
    builtin: 'coin-vision',
    dispose: () => {
      background = null
      coinVisionState.backgroundCaptured = false
      coinVisionState.last = null
    },
  }
}
