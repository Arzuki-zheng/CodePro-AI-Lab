import { describe, expect, it } from 'vitest'
import {
  PLATE_NONE,
  PLATE_UNKNOWN,
  canonicalPlate,
  cleanPlateList,
  levenshtein,
  looksLikePlate,
  matchPlate,
  normalizePlate,
  plateScores,
} from '@/ai/builtin/plateText'
import {
  COIN_CLASS,
  COIN_DIAMETER_MM,
  COIN_LABELS,
  COIN_NONE,
  DEFAULT_CALIBRATION,
  classifyCoin,
  diameterMm,
  isCalibrated,
  measureCoin,
  recordCoinSample,
  type CoinCalibration,
  type CoinValue,
} from '@/ai/builtin/coinMeasure'
import { getProject } from '@/config/projects'
import { autoMapClasses } from '@/utils/classMapping'

// ───────────── 車牌文字 ─────────────

describe('車牌文字比對', () => {
  it('normalizePlate 只保留英數字並轉大寫', () => {
    expect(normalizePlate(' abc-1234 ')).toBe('ABC1234')
    expect(normalizePlate('ＡＢＣ－１２３４')).toBe('ABC1234')
  })

  it('canonicalPlate 合併容易認錯的字元', () => {
    expect(canonicalPlate('B0O-1IL')).toBe(canonicalPlate('800-111'))
    expect(canonicalPlate('S5')).toBe('55')
  })

  it('levenshtein', () => {
    expect(levenshtein('ABC', 'ABC')).toBe(0)
    expect(levenshtein('ABC', 'ABD')).toBe(1)
    expect(levenshtein('', 'AB')).toBe(2)
    expect(levenshtein('KITTEN', 'SITTING')).toBe(3)
  })

  it('完全相同（含相似字元）與前後多餘文字都能對應', () => {
    expect(matchPlate('ABC-1234', ['ABC-1234', 'XYZ-9876'])).toEqual({ plate: 'ABC-1234', distance: 0 })
    expect(matchPlate('A8C-I234', ['ABC-1234'])).toEqual({ plate: 'ABC-1234', distance: 0 })
    expect(matchPlate('TAIWAN ABC 1234', ['ABC-1234'])?.plate).toBe('ABC-1234')
  })

  it('5 碼以上容許 1 個字元誤差，較短的車牌必須完全相同', () => {
    expect(matchPlate('ABC-1294', ['ABC-1234'])).toEqual({ plate: 'ABC-1234', distance: 1 })
    expect(matchPlate('ABC-1299', ['ABC-1234'])).toBeNull()
    expect(matchPlate('AB-13', ['AB-12'])).toBeNull()
    expect(matchPlate('AB-12', ['AB-12'])?.plate).toBe('AB-12')
  })

  it('多個候選時選距離最小的', () => {
    expect(matchPlate('ABC-1235', ['ABC-1234', 'ABC-1235'])?.plate).toBe('ABC-1235')
  })

  it('looksLikePlate', () => {
    expect(looksLikePlate('XYZ-9876')).toBe(true)
    expect(looksLikePlate('HELLO')).toBe(false)
    expect(looksLikePlate('12')).toBe(false)
  })

  it('plateScores：登記車牌、未登記車牌與無車牌', () => {
    const reg = ['ABC-1234', 'XYZ-9876']
    const top = (s: { className: string; probability: number }[]) => s.reduce((a, b) => (b.probability > a.probability ? b : a))

    const hit = plateScores('ABC-1234', 90, reg)
    expect(hit.map((s) => s.className)).toEqual([...reg, PLATE_UNKNOWN, PLATE_NONE])
    expect(top(hit)).toEqual({ className: 'ABC-1234', probability: 1 })

    const fuzzy = plateScores('ABC-1294', 80, reg)
    expect(top(fuzzy).className).toBe('ABC-1234')
    expect(top(fuzzy).probability).toBeCloseTo(0.85)

    const unknown = plateScores('QQQ-5555', 85, reg)
    expect(top(unknown).className).toBe(PLATE_UNKNOWN)

    expect(top(plateScores('', 0, reg)).className).toBe(PLATE_NONE)
    expect(top(plateScores('~~~', 95, reg)).className).toBe(PLATE_NONE)
    // 低信心的讀取結果不會超過門檻
    const low = plateScores('ABC-1234', 40, reg)
    expect(low.find((s) => s.className === 'ABC-1234')!.probability).toBeLessThan(0.5)
    expect(top(low).className).toBe(PLATE_NONE)
  })

  it('cleanPlateList 去空白、轉大寫、去除重複與太短的項目', () => {
    expect(cleanPlateList([' abc-1234', 'ABC1234', 'a8c-1234', 'x', 'xyz 9876'])).toEqual(['ABC-1234', 'XYZ9876'])
  })

  it('「無車牌」對應到停車專題的背景角色，「未登記車牌」不是背景', () => {
    const project = getProject('parking')!
    const mapping = autoMapClasses(project.roles, ['ABC-1234', PLATE_UNKNOWN, PLATE_NONE])
    expect(mapping.background).toEqual([PLATE_NONE])
  })
})

// ───────────── 硬幣尺寸＋顏色 ─────────────

const SIZE = 240
const PX_PER_MM = 3.6
const COLORS: Record<CoinValue, [number, number, number]> = {
  1: [175, 120, 70], // 銅色
  5: [190, 190, 195], // 銀色
  10: [192, 192, 196],
  50: [215, 175, 60], // 金色
}

function scene(opts: { cx?: number; cy?: number; d?: number; color?: [number, number, number]; rect?: [number, number, number, number] } = {}) {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4)
  const { cx = 120, cy = 120, d = 0, color = [200, 200, 200], rect } = opts
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const k = (y * SIZE + x) * 4
      const inCircle = d > 0 && (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= (d / 2) ** 2
      const inRect = rect && x >= rect[0] && x < rect[0] + rect[2] && y >= rect[1] && y < rect[1] + rect[3]
      const c = inCircle || inRect ? color : [28, 30, 34]
      data[k] = c[0]!
      data[k + 1] = c[1]!
      data[k + 2] = c[2]!
      data[k + 3] = 255
    }
  }
  return data
}

const coin = (v: CoinValue, extra: { cx?: number; cy?: number } = {}) =>
  measureCoin(scene({ d: COIN_DIAMETER_MM[v] * PX_PER_MM, color: COLORS[v], ...extra }), SIZE, { threshold: 60 })

const best = (s: { className: string; probability: number }[]) => s.reduce((a, b) => (b.probability > a.probability ? b : a))

describe('硬幣量測', () => {
  it('量出圓形的位置、直徑與顏色', () => {
    const m = coin(10, { cx: 110, cy: 130 })
    expect(m.found).toBe(true)
    expect(Math.abs(m.cx - 110)).toBeLessThan(1)
    expect(Math.abs(m.cy - 130)).toBeLessThan(1)
    expect(m.diameter / (26 * PX_PER_MM)).toBeGreaterThan(0.97)
    expect(m.diameter / (26 * PX_PER_MM)).toBeLessThan(1.03)
    expect(coin(50).sat).toBeGreaterThan(0.5)
    expect(coin(5).sat).toBeLessThan(0.1)
  })

  it('沒有硬幣、超出畫面、形狀不對時不判斷', () => {
    expect(measureCoin(scene(), SIZE, { threshold: 60 })).toMatchObject({ found: false, reason: '沒有偵測到硬幣' })
    expect(coin(10, { cx: 20 })).toMatchObject({ found: false, reason: '硬幣超出畫面，請放在中央' })
    const bar = measureCoin(scene({ rect: [60, 100, 120, 30] }), SIZE, { threshold: 60 })
    expect(bar.found).toBe(false)
    expect(bar.reason).toMatch(/形狀/)
    const square = measureCoin(scene({ rect: [80, 80, 70, 70] }), SIZE, { threshold: 60 })
    expect(square.found).toBe(false)
  })

  it('可使用擷取的空白背景', () => {
    const bg = scene()
    const m = measureCoin(scene({ d: 90, color: [60, 60, 60] }), SIZE, { threshold: 40, background: bg })
    expect(m.found).toBe(true)
    expect(m.diameter).toBeGreaterThan(85)
  })
})

describe('硬幣分類與校正', () => {
  it('尚未校正時一律判為背景', () => {
    expect(isCalibrated(DEFAULT_CALIBRATION)).toBe(false)
    expect(best(classifyCoin(coin(10), DEFAULT_CALIBRATION)).className).toBe(COIN_NONE)
  })

  it('只用一枚 10 元校正，就能用尺寸分辨四種面額', () => {
    const cal = recordCoinSample(DEFAULT_CALIBRATION, 10, coin(10))
    expect(cal.pxPerMm).toBeCloseTo(PX_PER_MM, 1)
    expect(diameterMm(coin(1), cal)).toBeCloseTo(20, 0)
    for (const v of [1, 5, 10, 50] as CoinValue[]) {
      const scores = classifyCoin(coin(v), cal)
      expect(scores.map((s) => s.className)).toEqual(COIN_LABELS)
      expect(best(scores).className).toBe(COIN_CLASS[v])
    }
  })

  it('四種面額都校正後，顏色差太多的物體判為背景', () => {
    let cal: CoinCalibration = DEFAULT_CALIBRATION
    for (const v of [1, 5, 10, 50] as CoinValue[]) cal = recordCoinSample(cal, v, coin(v))
    for (const v of [1, 5, 10, 50] as CoinValue[]) expect(best(classifyCoin(coin(v), cal)).className).toBe(COIN_CLASS[v])
    // 50 元大小但藍色的圓片
    const blue = measureCoin(scene({ d: 28 * PX_PER_MM, color: [40, 90, 220] }), SIZE, { threshold: 60 })
    expect(best(classifyCoin(blue, cal)).className).toBe(COIN_NONE)
  })

  it('大小完全不符時判為背景', () => {
    const cal = recordCoinSample(DEFAULT_CALIBRATION, 10, coin(10))
    const big = measureCoin(scene({ d: 40 * PX_PER_MM, color: COLORS[10] }), SIZE, { threshold: 60 })
    expect(best(classifyCoin(big, cal)).className).toBe(COIN_NONE)
  })

  it('硬幣類別會自動對應到硬幣專題的角色', () => {
    const project = getProject('coin')!
    const mapping = autoMapClasses(project.roles, COIN_LABELS)
    expect(mapping).toMatchObject({ coin1: ['1 元'], coin5: ['5 元'], coin10: ['10 元'], coin50: ['50 元'], background: [COIN_NONE] })
  })
})
