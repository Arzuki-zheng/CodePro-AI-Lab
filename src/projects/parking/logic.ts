/**
 * 車牌智慧閘門的決策邏輯（純 TypeScript，可自動化測試）。
 *
 * 防止同一台車持續觸發馬達：
 * 1. 穩定時間：同一車牌連續維持在門檻以上 holdMs 才做決定。
 * 2. 離開才重新觸發：做出決定後，該車牌必須「離開畫面」leaveMs 以上，才可能再次觸發。
 * 3. 冷卻時間：同一車牌兩次觸發之間至少間隔 cooldownMs。
 */
import type { ClassScore } from '@/types/ai'
import { StableClassDetector, type StableResult } from '@/utils/stableDetector'

export interface PlateDecision {
  plate: string
  probability: number
  allowed: boolean
  at: number
}

export interface GateOptions {
  threshold: number
  holdMs: number
  leaveMs: number
  cooldownMs: number
}

export class PlateGateController {
  private detector: StableClassDetector
  private blockedPlate: string | null = null
  private awaySince: number | null = null
  private lastTrigger = new Map<string, number>()

  constructor(public options: GateOptions) {
    this.detector = new StableClassDetector(options.threshold, options.holdMs)
  }

  setOptions(o: Partial<GateOptions>): void {
    this.options = { ...this.options, ...o }
    this.detector.threshold = this.options.threshold
    this.detector.holdMs = this.options.holdMs
  }

  /** 目前被鎖定（等待離開）的車牌 */
  get waitingToLeave(): string | null {
    return this.blockedPlate
  }

  update(
    top: ClassScore | null,
    isBackground: (className: string) => boolean,
    isAllowed: (className: string) => boolean,
    now = Date.now(),
  ): { candidate: StableResult | null; decision: PlateDecision | null } {
    const plateTop = top && !isBackground(top.className) && top.probability >= this.options.threshold ? top : null

    // 鎖定的車牌是否已經離開畫面
    if (this.blockedPlate) {
      if (plateTop?.className === this.blockedPlate) {
        this.awaySince = null
      } else {
        this.awaySince ??= now
        if (now - this.awaySince >= this.options.leaveMs) {
          this.blockedPlate = null
          this.awaySince = null
        }
      }
    }

    const { candidate, stable } = this.detector.update(plateTop, now)
    if (!stable) return { candidate, decision: null }
    if (stable.className === this.blockedPlate) return { candidate, decision: null }
    const last = this.lastTrigger.get(stable.className)
    if (last !== undefined && now - last < this.options.cooldownMs) return { candidate, decision: null }

    this.lastTrigger.set(stable.className, now)
    this.blockedPlate = stable.className
    this.awaySince = null
    this.detector.reset()
    return {
      candidate,
      decision: { plate: stable.className, probability: stable.probability, allowed: isAllowed(stable.className), at: now },
    }
  }

  reset(): void {
    this.detector.reset()
    this.blockedPlate = null
    this.awaySince = null
    this.lastTrigger.clear()
  }
}

export type GateStatus = 'unknown' | 'open' | 'closed'

/** 解析 micro:bit 回報的閘門狀態 */
export function parseGate(command: string, args: string[]): GateStatus | null {
  if (command !== 'GATE') return null
  if (args[0] === 'OPEN') return 'open'
  if (args[0] === 'CLOSED' || args[0] === 'CLOSE') return 'closed'
  return null
}
