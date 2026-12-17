import type { ClassScore } from '@/types/ai'

export interface StableResult {
  className: string
  probability: number
  /** 這個類別已經連續維持的毫秒數 */
  heldMs: number
}

/**
 * 判斷「辨識結果是否穩定」：同一個類別必須連續維持在門檻以上一段時間。
 * 用於車牌、硬幣、休息判斷等需要避免誤觸發的情境。
 */
export class StableClassDetector {
  private candidate: string | null = null
  private since = 0
  private lastProbability = 0

  constructor(
    public threshold: number,
    public holdMs: number,
  ) {}

  /**
   * 輸入最新的最高分類別，回傳目前狀態：
   * - candidate：目前正在累積的類別（信心不足時為 null）
   * - stable：已經穩定（維持超過 holdMs）的結果，否則為 null
   */
  update(top: ClassScore | null, now = Date.now()): { candidate: StableResult | null; stable: StableResult | null } {
    if (!top || top.probability < this.threshold) {
      this.candidate = null
      return { candidate: null, stable: null }
    }
    if (top.className !== this.candidate) {
      this.candidate = top.className
      this.since = now
    }
    this.lastProbability = top.probability
    const heldMs = now - this.since
    const current: StableResult = { className: top.className, probability: this.lastProbability, heldMs }
    return { candidate: current, stable: heldMs >= this.holdMs ? current : null }
  }

  reset(): void {
    this.candidate = null
    this.since = 0
    this.lastProbability = 0
  }
}

/** 由分數陣列找出最高分的類別 */
export function topOf(scores: ClassScore[]): ClassScore | null {
  let best: ClassScore | null = null
  for (const s of scores) {
    if (!best || s.probability > best.probability) best = s
  }
  return best
}
