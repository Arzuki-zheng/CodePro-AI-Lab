/**
 * 防止 AI 推論結果在每一個畫面都送出 Serial 指令。
 *
 * - DedupeGate：同一個 key 的指令若與上次相同且在時間窗內，就略過。
 * - RateLimiter：每秒最多送出 N 筆，超過的直接丟棄（並在 Terminal 顯示）。
 */
export class DedupeGate {
  private last = new Map<string, { value: string; time: number }>()

  /** 回傳 true 代表可以送出 */
  shouldSend(key: string, value: string, windowMs: number, now = Date.now()): boolean {
    const prev = this.last.get(key)
    if (prev && prev.value === value && now - prev.time < windowMs) return false
    this.last.set(key, { value, time: now })
    return true
  }

  forget(key?: string): void {
    if (key === undefined) this.last.clear()
    else this.last.delete(key)
  }
}

export class RateLimiter {
  private stamps: number[] = []

  constructor(
    private readonly maxPerWindow = 20,
    private readonly windowMs = 1000,
  ) {}

  tryAcquire(now = Date.now()): boolean {
    this.stamps = this.stamps.filter((t) => now - t < this.windowMs)
    if (this.stamps.length >= this.maxPerWindow) return false
    this.stamps.push(now)
    return true
  }

  reset(): void {
    this.stamps = []
  }
}

/** 單一動作的冷卻時間（例如咒語觸發、車牌觸發） */
export class Cooldown {
  private until = 0

  constructor(public durationMs: number) {}

  ready(now = Date.now()): boolean {
    return now >= this.until
  }

  trigger(now = Date.now(), durationMs = this.durationMs): void {
    this.until = now + durationMs
  }

  remaining(now = Date.now()): number {
    return Math.max(0, this.until - now)
  }

  reset(): void {
    this.until = 0
  }
}
