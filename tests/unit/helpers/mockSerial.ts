/** 測試用的 Web Serial 模擬（以真正的 Web Streams 實作，行為貼近瀏覽器） */
export class MockPort {
  readable: ReadableStream<Uint8Array> | null = null
  writable: WritableStream<Uint8Array> | null = null
  written: string[] = []
  openedWith: SerialOptions | null = null
  closed = false
  private controller: ReadableStreamDefaultController<Uint8Array> | null = null

  async open(options: SerialOptions) {
    if (this.openedWith && !this.closed) throw new DOMException('The port is already open.', 'InvalidStateError')
    this.openedWith = options
    this.closed = false
    this.readable = new ReadableStream<Uint8Array>({ start: (c) => (this.controller = c) })
    this.writable = new WritableStream<Uint8Array>({
      write: (chunk) => {
        this.written.push(new TextDecoder().decode(chunk))
      },
    })
  }

  async close() {
    // 與瀏覽器相同：仍有 reader / writer 鎖定時無法關閉
    if (this.readable?.locked) throw new TypeError('Cannot close: readable stream is locked')
    if (this.writable?.locked) throw new TypeError('Cannot close: writable stream is locked')
    this.closed = true
    this.readable = null
    this.writable = null
  }

  getInfo() {
    return { usbVendorId: 0x0d28, usbProductId: 0x0204 }
  }

  push(text: string) {
    this.controller?.enqueue(new TextEncoder().encode(text))
  }

  pushBytes(bytes: Uint8Array) {
    this.controller?.enqueue(bytes)
  }

  /** 模擬 USB 被拔除：讀取失敗、readable 消失 */
  unplug() {
    this.controller?.error(new DOMException('The device has been lost.', 'NetworkError'))
    this.readable = null
    this.writable = null
  }
}

export class MockSerial {
  port = new MockPort()
  cancelPicker = false
  granted: MockPort[] = []
  private listeners = new Map<string, Set<(e: { target: unknown }) => void>>()

  async requestPort() {
    if (this.cancelPicker) throw new DOMException('No port selected by the user.', 'NotFoundError')
    this.granted = [this.port]
    return this.port
  }

  async getPorts() {
    return this.granted
  }

  addEventListener(type: string, fn: (e: { target: unknown }) => void) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set())
    this.listeners.get(type)!.add(fn)
  }

  removeEventListener(type: string, fn: (e: { target: unknown }) => void) {
    this.listeners.get(type)?.delete(fn)
  }

  listenerCount(type: string) {
    return this.listeners.get(type)?.size ?? 0
  }

  fireDisconnect(port: MockPort) {
    for (const fn of this.listeners.get('disconnect') ?? []) fn({ target: port })
  }
}

export const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms))
