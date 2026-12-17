/**
 * Web Serial 共用通訊模組（全站只有一個實例）。
 *
 * 通訊格式：UTF-8 純文字，一行一個指令，以 LF（\n）結尾，預設 115200 baud。
 *
 * 重點：
 * - 讀取：使用 reader.read() 迴圈 + LineParser 組合分段資料。
 * - 寫入：所有寫入排隊依序執行，每次取得 writer 後立即 releaseLock()。
 * - 斷線：先 cancel reader → 等讀取迴圈結束 → 等寫入佇列 → port.close()。
 * - 拔除：監聽 navigator.serial 的 disconnect 事件，以及讀取迴圈異常結束。
 * - 防洗版：dedupeKey 去重複 + 每秒最多 20 筆的速率限制。
 * - 虛擬 micro:bit：只在「模擬模式」使用，畫面上會明確標示，不會偽裝成實體連線。
 */
import { reactive } from 'vue'
import type {
  SendOptions,
  SerialLogEntry,
  SerialMessage,
  SerialPortInfoView,
  SerialStatus,
  LogDirection,
  VirtualDevice,
} from '@/types/serial'
import { LineParser } from '@/utils/lineParser'
import { parseMessage, sanitizeOutgoing } from '@/utils/protocol'
import { DedupeGate, RateLimiter } from '@/utils/commandGate'
import { errorMessage } from '@/utils/format'

export const DEFAULT_BAUD_RATE = 115200
export const BAUD_RATES = [9600, 19200, 38400, 57600, 115200, 230400]
/** BBC micro:bit（DAPLink）的 USB Vendor ID */
export const MICROBIT_USB_VENDOR_ID = 0x0d28
const MAX_LOG = 1000

export interface SerialState {
  supported: boolean
  status: SerialStatus
  baudRate: number
  portInfo: SerialPortInfoView | null
  error: string | null
  log: SerialLogEntry[]
  /** 目前啟用的虛擬 micro:bit 名稱（模擬模式）；null 代表沒有 */
  virtualDevice: string | null
  txCount: number
  rxCount: number
  skippedCount: number
  lastRxAt: number | null
}

type MessageListener = (msg: SerialMessage) => void

export class SerialService {
  readonly state: SerialState

  private api: Serial | undefined
  private port: SerialPort | null = null
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null
  private readLoopDone: Promise<void> | null = null
  private writeChain: Promise<void> = Promise.resolve()
  private parser = new LineParser()
  private decoder = new TextDecoder()
  private encoder = new TextEncoder()
  private listeners = new Set<MessageListener>()
  private dedupe = new DedupeGate()
  private limiter: RateLimiter
  private virtual: VirtualDevice | null = null
  private closing = false
  private logId = 0
  private readonly onApiDisconnect = (event: Event) => {
    if (this.port && event.target === this.port) {
      void this.handleLost('偵測到 USB 裝置已拔除')
    }
  }

  constructor(api?: Serial | null, options: { maxPerSecond?: number } = {}) {
    this.api = api === null ? undefined : (api ?? (typeof navigator !== 'undefined' ? navigator.serial : undefined))
    this.limiter = new RateLimiter(options.maxPerSecond ?? 20, 1000)
    this.state = reactive<SerialState>({
      supported: !!this.api,
      status: this.api ? 'disconnected' : 'unsupported',
      baudRate: DEFAULT_BAUD_RATE,
      portInfo: null,
      error: null,
      log: [],
      virtualDevice: null,
      txCount: 0,
      rxCount: 0,
      skippedCount: 0,
      lastRxAt: null,
    }) as SerialState
  }

  get isConnected(): boolean {
    return this.state.status === 'connected'
  }

  /** 已授權過的裝置（不需再次跳出選擇視窗） */
  async grantedPorts(): Promise<SerialPort[]> {
    if (!this.api) return []
    try {
      return await this.api.getPorts()
    } catch {
      return []
    }
  }

  /**
   * 連接 micro:bit。
   * @param reuse true 時優先使用先前已授權的裝置；找不到才跳出選擇視窗
   */
  async connect(options: { baudRate?: number; reuse?: boolean } = {}): Promise<boolean> {
    if (!this.api) {
      this.state.status = 'unsupported'
      this.state.error = '這個瀏覽器不支援 Web Serial，請使用桌面版 Chrome 或 Edge。'
      return false
    }
    if (this.state.status === 'connected' || this.state.status === 'connecting') return this.isConnected

    const baudRate = options.baudRate ?? this.state.baudRate
    this.state.baudRate = baudRate
    this.state.status = 'connecting'
    this.state.error = null

    let port: SerialPort | undefined
    try {
      if (options.reuse) {
        const granted = await this.grantedPorts()
        port = granted[0]
      }
      if (!port) port = await this.api.requestPort()
    } catch (err) {
      // 使用者在選擇視窗按「取消」：不是錯誤
      this.state.status = 'disconnected'
      const name = err instanceof DOMException ? err.name : ''
      if (name !== 'NotFoundError') this.state.error = `無法選擇裝置：${errorMessage(err)}`
      else this.addLog('sys', '已取消選擇裝置')
      return false
    }

    try {
      await port.open({ baudRate, dataBits: 8, stopBits: 1, parity: 'none', bufferSize: 4096 })
    } catch (err) {
      this.state.status = 'error'
      const msg = errorMessage(err)
      this.state.error = /already open|Failed to open/i.test(msg)
        ? `無法開啟連接埠：裝置可能正被其他程式使用（例如 MakeCode 網頁、其他分頁或序列埠監控軟體），請先關閉後再試。（${msg}）`
        : `無法開啟連接埠：${msg}`
      this.addLog('sys', this.state.error)
      return false
    }

    // 若有虛擬裝置，實體裝置連線後自動停用，避免兩邊同時收送
    this.detachVirtual()

    this.port = port
    this.closing = false
    this.parser.reset()
    this.decoder = new TextDecoder()
    this.dedupe.forget()
    this.limiter.reset()
    try {
      const info = port.getInfo()
      this.state.portInfo = { usbVendorId: info.usbVendorId, usbProductId: info.usbProductId }
    } catch {
      this.state.portInfo = {}
    }
    this.api.addEventListener('disconnect', this.onApiDisconnect)
    this.state.status = 'connected'
    this.addLog('sys', `已連線（${baudRate} baud）`)
    this.readLoopDone = this.readLoop(port)
    return true
  }

  private async readLoop(port: SerialPort): Promise<void> {
    while (port.readable && !this.closing) {
      const reader = port.readable.getReader()
      this.reader = reader
      try {
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          if (value && value.length) this.handleChunk(this.decoder.decode(value, { stream: true }))
        }
      } catch (err) {
        // BreakError / FramingError 等可恢復錯誤：port.readable 會重新建立，繼續讀取
        if (!this.closing) this.addLog('sys', `讀取錯誤：${errorMessage(err)}`)
      } finally {
        try {
          reader.releaseLock()
        } catch {
          /* ignore */
        }
        this.reader = null
      }
    }
    if (!this.closing && this.port === port) {
      void this.handleLost('裝置連線中斷（可能已拔除 USB）')
    }
  }

  private handleChunk(text: string): void {
    for (const line of this.parser.push(text)) {
      this.state.rxCount++
      this.state.lastRxAt = Date.now()
      this.addLog('rx', line)
      this.emit(parseMessage(line, 'device'))
    }
  }

  private emit(msg: SerialMessage): void {
    for (const listener of [...this.listeners]) {
      try {
        listener(msg)
      } catch (err) {
        this.addLog('sys', `處理訊息時發生錯誤：${errorMessage(err)}`)
      }
    }
  }

  /** 中斷連線並釋放所有資源（讀取鎖、寫入鎖、連接埠） */
  async disconnect(reason = '已中斷連線'): Promise<void> {
    const port = this.port
    if (!port) {
      if (this.state.status !== 'unsupported') this.state.status = 'disconnected'
      return
    }
    this.closing = true
    try {
      await this.reader?.cancel()
    } catch {
      /* ignore */
    }
    try {
      await this.readLoopDone
    } catch {
      /* ignore */
    }
    try {
      await this.writeChain
    } catch {
      /* ignore */
    }
    try {
      await port.close()
    } catch {
      /* 裝置已拔除時 close 可能失敗，忽略 */
    }
    this.cleanup()
    this.addLog('sys', reason)
  }

  private async handleLost(message: string): Promise<void> {
    if (!this.port || this.closing) return
    const port = this.port
    this.closing = true
    try {
      await this.reader?.cancel()
    } catch {
      /* ignore */
    }
    try {
      await port.close()
    } catch {
      /* ignore */
    }
    this.cleanup()
    this.state.error = message
    this.addLog('sys', message)
  }

  private cleanup(): void {
    this.api?.removeEventListener('disconnect', this.onApiDisconnect)
    this.port = null
    this.reader = null
    this.readLoopDone = null
    this.writeChain = Promise.resolve()
    this.parser.reset()
    this.dedupe.forget()
    this.state.portInfo = null
    this.state.status = 'disconnected'
    this.closing = false
  }

  /**
   * 傳送一行指令（自動加上 \n）。
   * 回傳 true 代表已排入傳送；false 代表未連線、被去重複或超過速率而略過。
   */
  send(line: string, options: SendOptions = {}): boolean {
    const text = sanitizeOutgoing(line)
    if (!text) return false
    const source = options.source ?? 'app'
    const realTarget = this.isConnected && this.port
    const virtualTarget = !realTarget && this.virtual

    if (!realTarget && !virtualTarget) {
      if (source === 'manual' || source === 'test') this.addLog('sys', `未連線，未送出：${text}`)
      return false
    }

    if (options.dedupeKey && !this.dedupe.shouldSend(options.dedupeKey, text, options.dedupeWindowMs ?? Number.POSITIVE_INFINITY)) {
      this.state.skippedCount++
      return false
    }

    if (!this.limiter.tryAcquire()) {
      this.state.skippedCount++
      this.addLog('skip', `超過每秒傳送上限，略過：${text}`)
      return false
    }

    this.state.txCount++
    if (virtualTarget && this.virtual) {
      this.addLog('sim-tx', text)
      const device = this.virtual
      queueMicrotask(() => device.receive(text))
      return true
    }

    this.addLog('tx', text)
    const port = this.port
    this.writeChain = this.writeChain
      .then(async () => {
        if (!port || !port.writable) throw new Error('連接埠無法寫入')
        const writer = port.writable.getWriter()
        try {
          await writer.write(this.encoder.encode(text + '\n'))
        } finally {
          writer.releaseLock()
        }
      })
      .catch((err) => {
        this.addLog('sys', `傳送失敗（${text}）：${errorMessage(err)}`)
      })
    return true
  }

  /** 清除某個 dedupe key，讓下一次相同指令可以再送出（例如遊戲重新開始） */
  resetDedupe(key?: string): void {
    this.dedupe.forget(key)
  }

  onMessage(listener: MessageListener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  // ───────────── 虛擬 micro:bit（模擬模式） ─────────────

  attachVirtual(device: VirtualDevice): boolean {
    if (this.isConnected) return false
    this.detachVirtual()
    this.virtual = device
    this.state.virtualDevice = device.name
    this.addLog('sys', `已啟用虛擬 micro:bit（模擬）：${device.name}`)
    return true
  }

  detachVirtual(): void {
    if (!this.virtual) return
    try {
      this.virtual.dispose?.()
    } catch {
      /* ignore */
    }
    this.addLog('sys', `已停用虛擬 micro:bit：${this.virtual.name}`)
    this.virtual = null
    this.state.virtualDevice = null
  }

  /**
   * 模擬「從 micro:bit 收到一行」：用於虛擬裝置及模擬輸入按鈕。
   * 訊息會標示為 simulator 來源，Terminal 以「SIM RX」顯示。
   */
  injectSimulated(line: string): void {
    const text = line.trim()
    if (!text) return
    this.addLog('sim-rx', text)
    this.emit(parseMessage(text, 'simulator'))
  }

  // ───────────── 紀錄 ─────────────

  addLog(direction: LogDirection, text: string): void {
    this.state.log.push({ id: ++this.logId, time: Date.now(), direction, text })
    if (this.state.log.length > MAX_LOG) this.state.log.splice(0, this.state.log.length - MAX_LOG)
  }

  clearLog(): void {
    this.state.log.splice(0)
    this.state.txCount = 0
    this.state.rxCount = 0
    this.state.skippedCount = 0
  }
}

let singleton: SerialService | null = null

export function getSerialService(): SerialService {
  if (!singleton) singleton = new SerialService()
  return singleton
}
