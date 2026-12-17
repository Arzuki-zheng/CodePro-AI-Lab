/**
 * 智慧硬幣存錢筒的投幣流程（純 TypeScript，可自動化測試）。
 *
 * 正式金額來源：micro:bit 回傳的 TOTAL。網站在 AI 辨識完成時「不會」加錢。
 *
 * 防止重複計算：
 * - 送出 COIN:x 後進入「待投幣」狀態，期間不再送出新的面額。
 * - 一枚硬幣被接受後，AI 必須先看到「背景／沒有硬幣」一段時間（rearmMs），才會辨識下一枚。
 * - 超過 timeoutMs 沒有投幣，送出 COIN:CANCEL。
 * - 短時間內重複的 ACCEPTED（感測器重複觸發）只記一次歷史。
 */
import type { ClassScore } from '@/types/ai'
import type { SerialMessage } from '@/types/serial'
import { StableClassDetector, type StableResult } from '@/utils/stableDetector'
import { ackTarget, intArg } from '@/utils/protocol'

export type Denom = 1 | 5 | 10 | 50
export const DENOMS: Denom[] = [1, 5, 10, 50]
export const ROLE_TO_DENOM: Record<string, Denom> = { coin1: 1, coin5: 5, coin10: 10, coin50: 50 }

export function isDenom(v: number): v is Denom {
  return (DENOMS as number[]).includes(v)
}

export interface CoinOptions {
  threshold: number
  holdMs: number
  timeoutMs: number
  rearmMs: number
  duplicateWindowMs: number
}

export interface Pending {
  denom: Denom
  sentAt: number
  acked: boolean
}

export interface HistoryItem {
  id: number
  at: number
  denom: Denom | null
  total: number | null
  note: string
  tone: 'ok' | 'warn' | 'info'
}

export class CoinSession {
  pending: Pending | null = null
  /** micro:bit 回報的正式累積金額；null 代表尚未回報 */
  total: number | null = null
  counts: Record<Denom, number> = { 1: 0, 5: 0, 10: 0, 50: 0 }
  history: HistoryItem[] = []
  sensorCount = 0
  lastSensorAt: number | null = null
  armed = true
  private clearSince: number | null = null
  private lastAccepted: { denom: Denom; at: number } | null = null
  private detector: StableClassDetector
  private id = 0

  constructor(public options: CoinOptions) {
    this.detector = new StableClassDetector(options.threshold, options.holdMs)
  }

  setOptions(o: Partial<CoinOptions>): void {
    this.options = { ...this.options, ...o }
    this.detector.threshold = this.options.threshold
    this.detector.holdMs = this.options.holdMs
  }

  private add(item: Omit<HistoryItem, 'id'>) {
    this.history.unshift({ ...item, id: ++this.id })
    this.history.splice(50)
  }

  /**
   * 輸入 AI 結果。回傳 propose：網站「應該」送出的面額（由呼叫端送出成功後呼叫 markSent）。
   */
  updateAI(
    top: ClassScore | null,
    roleOf: (className: string) => string | null,
    now = Date.now(),
  ): { candidate: StableResult | null; propose: Denom | null } {
    const role = top && top.probability >= this.options.threshold ? roleOf(top.className) : null
    const denom = role ? ROLE_TO_DENOM[role] : undefined

    if (!denom) {
      // 背景、信心不足或未對應：視為「沒有硬幣」
      this.detector.reset()
      if (!this.armed) {
        this.clearSince ??= now
        if (now - this.clearSince >= this.options.rearmMs) {
          this.armed = true
          this.clearSince = null
        }
      }
      return { candidate: null, propose: null }
    }

    this.clearSince = null
    const { candidate, stable } = this.detector.update(top, now)
    if (this.pending || !this.armed) return { candidate, propose: null }
    if (!stable) return { candidate, propose: null }
    return { candidate, propose: denom }
  }

  markSent(denom: Denom, now = Date.now()): void {
    this.pending = { denom, sentAt: now, acked: false }
    this.armed = false
    this.detector.reset()
    this.add({ at: now, denom, total: null, note: `AI 辨識為 ${denom} 元，已傳送給 micro:bit，請投入硬幣`, tone: 'info' })
  }

  /** 定時檢查逾時；回傳需要送出的指令 */
  tick(now = Date.now()): string | null {
    if (this.pending && now - this.pending.sentAt > this.options.timeoutMs) {
      const d = this.pending.denom
      this.pending = null
      this.add({ at: now, denom: d, total: null, note: `等待投幣逾時，取消 ${d} 元`, tone: 'warn' })
      return 'COIN:CANCEL'
    }
    return null
  }

  cancel(now = Date.now()): string | null {
    if (!this.pending) return null
    const d = this.pending.denom
    this.pending = null
    this.add({ at: now, denom: d, total: null, note: `手動取消 ${d} 元`, tone: 'warn' })
    return 'COIN:CANCEL'
  }

  handleMessage(msg: SerialMessage, now = msg.time): void {
    const ack = ackTarget(msg)
    if (ack && this.pending && ack === `COIN:${this.pending.denom}`) {
      this.pending.acked = true
      return
    }
    switch (msg.command) {
      case 'SENSOR':
        if (msg.args[0] === 'DETECTED') {
          this.sensorCount++
          this.lastSensorAt = now
        }
        return
      case 'ACCEPTED': {
        const v = intArg(msg)
        if (v === null || !isDenom(v)) return
        if (this.lastAccepted && this.lastAccepted.denom === v && now - this.lastAccepted.at < this.options.duplicateWindowMs) {
          this.add({ at: now, denom: v, total: null, note: '短時間內重複的 ACCEPTED，已忽略（請檢查感測器去彈跳）', tone: 'warn' })
          return
        }
        this.lastAccepted = { denom: v, at: now }
        this.counts[v]++
        if (this.pending && this.pending.denom === v) {
          this.pending = null
          this.add({ at: now, denom: v, total: null, note: `micro:bit 已接受 ${v} 元`, tone: 'ok' })
        } else {
          this.add({ at: now, denom: v, total: null, note: `micro:bit 接受了 ${v} 元，但網站沒有對應的待投面額`, tone: 'warn' })
        }
        return
      }
      case 'TOTAL': {
        const v = intArg(msg)
        if (v === null || v < 0) return
        this.total = v
        const latest = this.history[0]
        if (latest && latest.tone === 'ok' && latest.total === null) latest.total = v
        return
      }
    }
  }

  reset(now = Date.now()): void {
    this.pending = null
    this.total = null
    this.counts = { 1: 0, 5: 0, 10: 0, 50: 0 }
    this.history = []
    this.sensorCount = 0
    this.lastSensorAt = null
    this.armed = true
    this.clearSince = null
    this.lastAccepted = null
    this.detector.reset()
    this.add({ at: now, denom: null, total: null, note: '已送出 RESET，等待 micro:bit 回報 TOTAL:0', tone: 'info' })
  }
}
