// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { SerialService } from '@/services/serialService'
import type { SerialMessage } from '@/types/serial'
import { MockSerial, tick } from './helpers/mockSerial'

function setup(options?: { maxPerSecond?: number }) {
  const api = new MockSerial()
  const service = new SerialService(api as unknown as Serial, options)
  const messages: SerialMessage[] = []
  service.onMessage((m) => messages.push(m))
  return { api, service, messages }
}

describe('SerialService', () => {
  it('不支援 Web Serial 時不會崩潰，並顯示原因', async () => {
    const service = new SerialService(null)
    expect(service.state.status).toBe('unsupported')
    expect(await service.connect()).toBe(false)
    expect(service.state.error).toContain('Web Serial')
    expect(service.send('LIGHT:ON', { source: 'manual' })).toBe(false)
  })

  it('連線時使用 115200 baud，並顯示瀏覽器提供的 USB 資訊（不偽造 COM 名稱）', async () => {
    const { api, service } = setup()
    expect(await service.connect()).toBe(true)
    expect(api.port.openedWith?.baudRate).toBe(115200)
    expect(service.state.status).toBe('connected')
    expect(service.state.portInfo).toEqual({ usbVendorId: 0x0d28, usbProductId: 0x0204 })
    await service.disconnect()
  })

  it('使用者取消選擇視窗：回到未連線且不算錯誤', async () => {
    const { api, service } = setup()
    api.cancelPicker = true
    expect(await service.connect()).toBe(false)
    expect(service.state.status).toBe('disconnected')
    expect(service.state.error).toBeNull()
  })

  it('正確組合分段資料與多筆訊息，包含被切開的 UTF-8 中文', async () => {
    const { api, service, messages } = setup()
    await service.connect()
    api.port.push('MOVE:U')
    api.port.push('P\nMOVE:LEFT\r\nTOT')
    const bytes = new TextEncoder().encode('AL:5\n狀態:開\n')
    api.port.pushBytes(bytes.slice(0, 7))
    api.port.pushBytes(bytes.slice(7, 12)) // 切在中文字的中間
    api.port.pushBytes(bytes.slice(12))
    await tick(10)
    expect(messages.map((m) => m.raw)).toEqual(['MOVE:UP', 'MOVE:LEFT', 'TOTAL:5', '狀態:開'])
    expect(messages[0]!.origin).toBe('device')
    expect(service.state.rxCount).toBe(4)
    await service.disconnect()
  })

  it('傳送時自動加上 \\n，且依序寫入', async () => {
    const { api, service } = setup()
    await service.connect()
    expect(service.send('LIGHT:ON')).toBe(true)
    expect(service.send('LIGHT:OFF')).toBe(true)
    await tick(10)
    expect(api.port.written).toEqual(['LIGHT:ON\n', 'LIGHT:OFF\n'])
    await service.disconnect()
  })

  it('AI 指令去重複：相同指令不會在每個畫面重複送出', async () => {
    const { api, service } = setup()
    await service.connect()
    for (let i = 0; i < 30; i++) service.send('COIN:5', { source: 'ai', dedupeKey: 'coin' })
    service.send('COIN:10', { source: 'ai', dedupeKey: 'coin' })
    await tick(10)
    expect(api.port.written).toEqual(['COIN:5\n', 'COIN:10\n'])
    expect(service.state.skippedCount).toBe(29)
    await service.disconnect()
  })

  it('每秒傳送上限：超過的訊息會被略過並記錄', async () => {
    const { api, service } = setup({ maxPerSecond: 5 })
    await service.connect()
    for (let i = 0; i < 8; i++) service.send(`SCORE:${i}`)
    await tick(10)
    expect(api.port.written.length).toBe(5)
    expect(service.state.log.some((e) => e.direction === 'skip')).toBe(true)
    await service.disconnect()
  })

  it('中斷連線會釋放讀寫鎖並關閉連接埠', async () => {
    const { api, service } = setup()
    await service.connect()
    service.send('RESET')
    expect(api.listenerCount('disconnect')).toBe(1)
    await service.disconnect()
    expect(api.port.closed).toBe(true) // close() 只有在沒有鎖定時才會成功
    expect(service.state.status).toBe('disconnected')
    expect(api.listenerCount('disconnect')).toBe(0)
    // 可以再次連線
    expect(await service.connect()).toBe(true)
    await service.disconnect()
  })

  it('偵測 USB 拔除：狀態變為未連線並顯示訊息，之後送出不會崩潰', async () => {
    const { api, service } = setup()
    await service.connect()
    const port = api.port
    port.unplug()
    api.fireDisconnect(port)
    await tick(20)
    expect(service.state.status).toBe('disconnected')
    expect(service.state.error).toMatch(/拔除|中斷/)
    expect(service.send('LIGHT:ON', { source: 'ai' })).toBe(false)
  })

  it('未連線時 AI 指令不送出也不洗版；手動指令會提示', () => {
    const { service } = setup()
    expect(service.send('LIGHT:ON', { source: 'ai' })).toBe(false)
    expect(service.state.log.length).toBe(0)
    service.send('LIGHT:ON', { source: 'manual' })
    expect(service.state.log.at(-1)?.text).toContain('未連線')
  })

  it('虛擬 micro:bit（模擬）：明確標示，不改變實體連線狀態', async () => {
    const { service, messages } = setup()
    const receive = vi.fn((line: string) => service.injectSimulated(`ACK:${line}`))
    expect(service.attachVirtual({ name: '測試裝置', receive })).toBe(true)
    expect(service.state.status).toBe('disconnected')
    expect(service.state.virtualDevice).toBe('測試裝置')
    expect(service.send('LIGHT:ON')).toBe(true)
    await tick(0)
    expect(receive).toHaveBeenCalledWith('LIGHT:ON')
    expect(messages[0]).toMatchObject({ raw: 'ACK:LIGHT:ON', origin: 'simulator' })
    expect(service.state.log.map((e) => e.direction)).toContain('sim-tx')
    expect(service.state.log.map((e) => e.direction)).toContain('sim-rx')
    service.detachVirtual()
    expect(service.send('LIGHT:ON', { source: 'ai' })).toBe(false)
  })

  it('實體裝置連線後，虛擬裝置自動停用', async () => {
    const { service } = setup()
    service.attachVirtual({ name: 'v', receive() {} })
    await service.connect()
    expect(service.state.virtualDevice).toBeNull()
    expect(service.attachVirtual({ name: 'v2', receive() {} })).toBe(false)
    await service.disconnect()
  })

  it('監聽者丟出錯誤時不影響其他監聽者', async () => {
    const { api, service, messages } = setup()
    service.onMessage(() => {
      throw new Error('boom')
    })
    await service.connect()
    api.port.push('WIN\n')
    await tick(10)
    expect(messages.map((m) => m.raw)).toEqual(['WIN'])
    await service.disconnect()
  })
})
