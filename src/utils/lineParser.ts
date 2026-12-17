/**
 * 把 Serial 收到的「片段文字」組合成完整的一行一行訊息。
 *
 * USB Serial 傳輸時，一行訊息可能被切成好幾段收到，也可能一次收到好幾行，
 * 所以必須用緩衝區累積，直到看到換行符號 LF（\n）才算一行完成。
 * 也會順便去掉 Windows 常見的 CR（\r）。
 */
export class LineParser {
  private buffer = ''

  constructor(private readonly maxLineLength = 512) {}

  /** 輸入一段文字，回傳這一段中完成的所有行（不含換行符號） */
  push(chunk: string): string[] {
    this.buffer += chunk
    const lines: string[] = []
    let index = this.buffer.indexOf('\n')
    while (index !== -1) {
      const line = this.buffer.slice(0, index).replace(/\r/g, '').trim()
      this.buffer = this.buffer.slice(index + 1)
      if (line.length > 0) lines.push(line)
      index = this.buffer.indexOf('\n')
    }
    // 防止裝置一直送資料卻沒有換行，造成緩衝區無限增長
    if (this.buffer.length > this.maxLineLength) {
      const overflow = this.buffer.replace(/\r/g, '').trim()
      this.buffer = ''
      if (overflow.length > 0) lines.push(overflow)
    }
    return lines
  }

  /** 尚未完成（還沒收到換行）的內容 */
  get pending(): string {
    return this.buffer
  }

  reset(): void {
    this.buffer = ''
  }
}
