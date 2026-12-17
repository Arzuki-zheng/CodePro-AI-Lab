/**
 * 智慧教室燈光的控制邏輯（純 TypeScript，可自動化測試）。
 *
 * 規則：
 * - 自動模式：看書／使用電腦 → 開燈；趴下休息「持續」達 restMs → 關燈。
 * - 信心不足、AI 停止、micro:bit 失去連線時，倒數歸零且「不會」自動關燈。
 * - 手動模式優先：手動模式下完全不依 AI 送出指令。
 * - 指令只在狀態改變時送出一次，不會每個畫面重複傳送。
 */
export type LightCmd = 'ON' | 'OFF'
export type LightMode = 'auto' | 'manual'

export interface LightingInput {
  /** 角色：reading / computer / resting / empty / null（信心不足或未對應） */
  role: string | null
  probability: number
  aiActive: boolean
  linkOk: boolean
}

export interface LightingOutput {
  command: LightCmd | null
  /** 關燈倒數剩餘毫秒；沒有在倒數時為 null */
  countdownMs: number | null
  reason: string
}

export interface LightingOptions {
  threshold: number
  restMs: number
  /** 「無人」是否也倒數關燈 */
  emptyTurnsOff: boolean
}

export class LightingController {
  mode: LightMode = 'auto'
  /** 網站最後一次「成功送出」的指令 */
  lastSent: LightCmd | null = null
  private offSince: number | null = null

  constructor(public options: LightingOptions) {}

  update(input: LightingInput, now = Date.now()): LightingOutput {
    if (this.mode === 'manual') {
      this.offSince = null
      return { command: null, countdownMs: null, reason: '手動模式：不依 AI 自動控制' }
    }
    if (!input.aiActive) {
      this.offSince = null
      return { command: null, countdownMs: null, reason: 'AI 未運作：不自動關燈' }
    }
    if (!input.linkOk) {
      this.offSince = null
      return { command: null, countdownMs: null, reason: 'micro:bit 未連線：不自動關燈' }
    }
    if (!input.role || input.probability < this.options.threshold) {
      this.offSince = null
      return { command: null, countdownMs: null, reason: '信心不足：維持目前燈光' }
    }
    if (input.role === 'reading' || input.role === 'computer') {
      this.offSince = null
      return {
        command: this.lastSent === 'ON' ? null : 'ON',
        countdownMs: null,
        reason: input.role === 'reading' ? '正在看書：需要照明' : '正在使用電腦：需要照明',
      }
    }
    const offCandidate = input.role === 'resting' || (input.role === 'empty' && this.options.emptyTurnsOff)
    if (!offCandidate) {
      this.offSince = null
      return { command: null, countdownMs: null, reason: '無人：維持目前燈光' }
    }
    this.offSince ??= now
    const left = this.options.restMs - (now - this.offSince)
    if (left <= 0) {
      return {
        command: this.lastSent === 'OFF' ? null : 'OFF',
        countdownMs: 0,
        reason: input.role === 'resting' ? '休息時間已達設定秒數：關燈' : '無人時間已達設定秒數：關燈',
      }
    }
    return { command: null, countdownMs: left, reason: input.role === 'resting' ? '趴下休息中，倒數關燈' : '無人，倒數關燈' }
  }

  markSent(cmd: LightCmd): void {
    this.lastSent = cmd
  }

  /** 手動控制：切換為手動模式（手動優先） */
  manual(cmd: LightCmd): LightCmd {
    this.mode = 'manual'
    this.offSince = null
    return cmd
  }

  setAuto(): void {
    this.mode = 'auto'
    this.offSince = null
    // 回到自動模式時重新依 AI 判斷，允許再次送出
    this.lastSent = null
  }

  reset(): void {
    this.offSince = null
    this.lastSent = null
  }
}

/** 解析接收端回報：LIGHT_STATUS:ON / OFF */
export function parseLightStatus(command: string, args: string[]): LightCmd | null {
  if (command !== 'LIGHT_STATUS') return null
  return args[0] === 'ON' ? 'ON' : args[0] === 'OFF' ? 'OFF' : null
}
