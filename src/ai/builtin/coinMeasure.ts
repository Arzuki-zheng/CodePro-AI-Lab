/**
 * 硬幣「尺寸＋顏色」辨識（純函式，可自動化測試）。不需要訓練模型。
 *
 * 原理：攝影機固定高度往下拍，硬幣在畫面中的直徑和實際直徑成正比。
 *   新臺幣直徑：1 元 20 mm、5 元 22 mm、10 元 26 mm、50 元 28 mm。
 * 1. 和背景比較，找出畫面中最大、形狀接近圓形的物體。
 * 2. 用面積換算直徑（像素），並計算中央區域的平均顏色。
 * 3. 和校正資料比對：只校正一枚硬幣時用「標準直徑」推算；
 *    四種硬幣都記錄過時，同時比對直徑與顏色，更準確。
 */

export type CoinValue = 1 | 5 | 10 | 50
export const COIN_VALUES: CoinValue[] = [1, 5, 10, 50]
export const COIN_DIAMETER_MM: Record<CoinValue, number> = { 1: 20, 5: 22, 10: 26, 50: 28 }
export const COIN_CLASS: Record<CoinValue, string> = { 1: '1 元', 5: '5 元', 10: '10 元', 50: '50 元' }
/** 沒有硬幣（與硬幣專題的「背景／空白」角色自動配對） */
export const COIN_NONE = '背景／空白'
export const COIN_LABELS = [...COIN_VALUES.map((v) => COIN_CLASS[v]), COIN_NONE]

export interface CoinMeasurement {
  found: boolean
  /** 沒找到硬幣的原因（顯示給使用者） */
  reason?: string
  /** 中心與直徑，單位為處理畫面的像素 */
  cx: number
  cy: number
  diameter: number
  size: number
  hue: number
  sat: number
  val: number
}

export interface CoinSample {
  diameter: number
  hue: number
  sat: number
}

export interface CoinCalibration {
  /** 處理畫面中每公釐的像素數；尚未校正為 null */
  pxPerMm: number | null
  /** 各面額實際記錄的特徵 */
  samples: Partial<Record<CoinValue, CoinSample>>
  /** 前景判斷門檻（RGB 差異總和），越小越靈敏 */
  threshold: number
}

export const DEFAULT_CALIBRATION: CoinCalibration = { pxPerMm: null, samples: {}, threshold: 60 }

const EMPTY: Omit<CoinMeasurement, 'found' | 'reason'> = { cx: 0, cy: 0, diameter: 0, size: 0, hue: 0, sat: 0, val: 0 }

function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  let h = 0
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  return { h, s: max === 0 ? 0 : d / max, v: max / 255 }
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)] ?? 0
}

/**
 * 在 size×size 的 RGBA 影像中找出硬幣。
 * background：事先擷取的空白背景（同尺寸）；沒有時以畫面邊緣的顏色當作背景。
 */
export function measureCoin(
  data: Uint8ClampedArray,
  size: number,
  options: { threshold: number; background?: Uint8ClampedArray | null },
): CoinMeasurement {
  const n = size * size
  const bg = options.background && options.background.length === data.length ? options.background : null
  let br = 0
  let bgG = 0
  let bb = 0
  if (!bg) {
    const rs: number[] = []
    const gs: number[] = []
    const bs: number[] = []
    for (let i = 0; i < size; i += 2) {
      for (const [x, y] of [[i, 0], [i, size - 1], [0, i], [size - 1, i]] as const) {
        const k = (y * size + x) * 4
        rs.push(data[k]!)
        gs.push(data[k + 1]!)
        bs.push(data[k + 2]!)
      }
    }
    br = median(rs)
    bgG = median(gs)
    bb = median(bs)
  }

  // 1. 前景遮罩
  let mask = new Uint8Array(n)
  for (let p = 0, k = 0; p < n; p++, k += 4) {
    const r0 = bg ? bg[k]! : br
    const g0 = bg ? bg[k + 1]! : bgG
    const b0 = bg ? bg[k + 2]! : bb
    const diff = Math.abs(data[k]! - r0) + Math.abs(data[k + 1]! - g0) + Math.abs(data[k + 2]! - b0)
    mask[p] = diff > options.threshold ? 1 : 0
  }

  // 2. 侵蝕再膨脹（去除雜點）
  const morph = (src: Uint8Array, erode: boolean) => {
    const out = new Uint8Array(n)
    for (let y = 1; y < size - 1; y++) {
      for (let x = 1; x < size - 1; x++) {
        const p = y * size + x
        const a = src[p]!
        const nb = [src[p - 1]!, src[p + 1]!, src[p - size]!, src[p + size]!]
        out[p] = erode ? (a && nb.every(Boolean) ? 1 : 0) : a || nb.some(Boolean) ? 1 : 0
      }
    }
    return out
  }
  mask = morph(morph(mask, true), false)

  // 3. 找最大的連通區域
  const label = new Int32Array(n)
  const stack = new Int32Array(n)
  let best = { area: 0, minX: 0, maxX: 0, minY: 0, maxY: 0, sx: 0, sy: 0 }
  let id = 0
  for (let start = 0; start < n; start++) {
    if (!mask[start] || label[start]) continue
    id++
    let top = 0
    stack[top++] = start
    label[start] = id
    const c = { area: 0, minX: size, maxX: 0, minY: size, maxY: 0, sx: 0, sy: 0 }
    while (top > 0) {
      const p = stack[--top]!
      const x = p % size
      const y = (p - x) / size
      c.area++
      c.sx += x
      c.sy += y
      if (x < c.minX) c.minX = x
      if (x > c.maxX) c.maxX = x
      if (y < c.minY) c.minY = y
      if (y > c.maxY) c.maxY = y
      const nbs = [x > 0 ? p - 1 : -1, x < size - 1 ? p + 1 : -1, y > 0 ? p - size : -1, y < size - 1 ? p + size : -1]
      for (const q of nbs) {
        if (q >= 0 && mask[q] && !label[q]) {
          label[q] = id
          stack[top++] = q
        }
      }
    }
    if (c.area > best.area) best = c
  }

  if (best.area < n * 0.003) return { found: false, reason: '沒有偵測到硬幣', ...EMPTY, size }
  if (best.minX <= 2 || best.minY <= 2 || best.maxX >= size - 3 || best.maxY >= size - 3) {
    return { found: false, reason: '硬幣超出畫面，請放在中央', ...EMPTY, size }
  }
  const bw = best.maxX - best.minX + 1
  const bh = best.maxY - best.minY + 1
  const aspect = bw / bh
  const fill = best.area / (bw * bh)
  if (aspect < 0.75 || aspect > 1.33 || fill < 0.6 || fill > 0.95) {
    return { found: false, reason: '形狀不像硬幣（可能有陰影、手指或多個物體）', ...EMPTY, size }
  }

  // 4. 直徑與中央區域顏色
  const cx = best.sx / best.area
  const cy = best.sy / best.area
  const diameter = 2 * Math.sqrt(best.area / Math.PI)
  const inner = (diameter / 2) * 0.7
  let r = 0
  let g = 0
  let b = 0
  let count = 0
  for (let y = Math.floor(cy - inner); y <= Math.ceil(cy + inner); y++) {
    for (let x = Math.floor(cx - inner); x <= Math.ceil(cx + inner); x++) {
      if (x < 0 || y < 0 || x >= size || y >= size) continue
      if ((x - cx) ** 2 + (y - cy) ** 2 > inner * inner) continue
      const k = (y * size + x) * 4
      r += data[k]!
      g += data[k + 1]!
      b += data[k + 2]!
      count++
    }
  }
  const hsv = rgbToHsv(r / Math.max(1, count), g / Math.max(1, count), b / Math.max(1, count))
  return { found: true, cx, cy, diameter, size, hue: hsv.h, sat: hsv.s, val: hsv.v }
}

const hueDistance = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360
  return d > 180 ? 360 - d : d
}

/** 換算成公釐；尚未校正時為 null */
export function diameterMm(m: CoinMeasurement, cal: CoinCalibration): number | null {
  return m.found && cal.pxPerMm ? m.diameter / cal.pxPerMm : null
}

export function isCalibrated(cal: CoinCalibration): boolean {
  return !!cal.pxPerMm || Object.keys(cal.samples).length > 0
}

/** 依量測結果與校正資料，計算各面額的信心分數（類別順序同 COIN_LABELS） */
export function classifyCoin(m: CoinMeasurement, cal: CoinCalibration): { className: string; probability: number }[] {
  const out = (scores: Partial<Record<string, number>>) => COIN_LABELS.map((className) => ({ className, probability: scores[className] ?? 0 }))
  if (!m.found || !isCalibrated(cal)) return out({ [COIN_NONE]: 1 })

  const like: Partial<Record<CoinValue, number>> = {}
  for (const v of COIN_VALUES) {
    const sample = cal.samples[v]
    const expected = sample?.diameter ?? (cal.pxPerMm ? COIN_DIAMETER_MM[v] * cal.pxPerMm : null)
    if (!expected) continue
    const z = (m.diameter - expected) / (0.035 * expected)
    let e = Math.exp(-(z * z) / 2)
    if (sample) {
      const ds = (m.sat - sample.sat) / 0.1
      const dh = Math.min(m.sat, sample.sat) > 0.12 ? hueDistance(m.hue, sample.hue) / 25 : 0
      e *= Math.exp(-(ds * ds + dh * dh) / 2)
    }
    like[v] = e
  }
  // 「都不像」的保留分數：形狀像硬幣但大小顏色都對不上時，判定為沒有硬幣
  const none = 0.02
  const total = Object.values(like).reduce((a, b) => a + b, 0) + none
  const scores: Record<string, number> = { [COIN_NONE]: none / total }
  for (const v of COIN_VALUES) scores[COIN_CLASS[v]] = (like[v] ?? 0) / total
  return out(scores)
}

/** 記錄一枚已知面額的硬幣：更新該面額特徵，並重新計算像素／公釐比例 */
export function recordCoinSample(cal: CoinCalibration, value: CoinValue, m: CoinMeasurement): CoinCalibration {
  if (!m.found) return cal
  const samples = { ...cal.samples, [value]: { diameter: m.diameter, hue: m.hue, sat: m.sat } }
  const ratios = COIN_VALUES.filter((v) => samples[v]).map((v) => samples[v]!.diameter / COIN_DIAMETER_MM[v])
  return { ...cal, samples, pxPerMm: ratios.reduce((a, b) => a + b, 0) / ratios.length }
}
