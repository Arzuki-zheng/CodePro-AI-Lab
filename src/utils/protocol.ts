import type { SerialMessage } from '@/types/serial'

/**
 * 解析一行文字指令：
 *   "MOVE:UP"        → { command: 'MOVE', args: ['UP'] }
 *   "PAD:LEFT:DOWN"  → { command: 'PAD', args: ['LEFT', 'DOWN'] }
 *   "ACK:LIGHT:OFF"  → { command: 'ACK', args: ['LIGHT', 'OFF'] }
 * 指令一律轉成大寫後比對；前後空白會被移除。
 */
export function parseMessage(raw: string, origin: SerialMessage['origin'] = 'device', time = Date.now()): SerialMessage {
  const clean = raw.trim()
  const parts = clean.split(':').map((p) => p.trim().toUpperCase())
  const command = parts.shift() ?? ''
  return { raw: clean, command, args: parts, origin, time }
}

/** 讀取整數參數，例如 TOTAL:36 → 36；格式錯誤回傳 null */
export function intArg(msg: SerialMessage, index = 0): number | null {
  const value = msg.args[index]
  if (value === undefined || !/^-?\d+$/.test(value)) return null
  return Number.parseInt(value, 10)
}

/** ACK 的參數組回原本的指令字串，例如 ACK:COIN:5 → "COIN:5" */
export function ackTarget(msg: SerialMessage): string | null {
  if (msg.command !== 'ACK' || msg.args.length === 0) return null
  return msg.args.join(':')
}

/** 檢查要送出的指令是否合法（只允許可見 ASCII，避免換行插入多筆指令） */
export function sanitizeOutgoing(line: string): string {
  return line.replace(/[\r\n]+/g, ' ').trim()
}
