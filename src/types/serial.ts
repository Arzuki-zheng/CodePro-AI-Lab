export type SerialStatus = 'unsupported' | 'disconnected' | 'connecting' | 'connected' | 'error'

export type LogDirection = 'tx' | 'rx' | 'sys' | 'sim-rx' | 'sim-tx' | 'skip'

export interface SerialLogEntry {
  id: number
  time: number
  direction: LogDirection
  text: string
}

/** 解析後的一行 Serial 訊息，例如 "PAD:LEFT:DOWN" → command=PAD, args=[LEFT, DOWN] */
export interface SerialMessage {
  raw: string
  command: string
  args: string[]
  /** 'device'：實體 micro:bit；'simulator'：虛擬 micro:bit（模擬模式） */
  origin: 'device' | 'simulator'
  time: number
}

export type SendSource = 'ai' | 'app' | 'manual' | 'test'

export interface SendOptions {
  source?: SendSource
  /**
   * 去重複鍵：同一個 key 的訊息若與上一次相同，且在 windowMs 內，就不再送出。
   * AI 推論每秒會產生很多次結果，必須搭配這個機制避免洗版。
   */
  dedupeKey?: string
  dedupeWindowMs?: number
}

export interface SerialPortInfoView {
  usbVendorId?: number
  usbProductId?: number
}

/** 虛擬 micro:bit：只在模擬模式中使用，用來在沒有硬體時驗證網站邏輯 */
export interface VirtualDevice {
  name: string
  /** 網站送出一行指令給虛擬裝置 */
  receive(line: string): void
  dispose?(): void
}
