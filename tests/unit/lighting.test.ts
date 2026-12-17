import { describe, expect, it } from 'vitest'
import { LightingController, parseLightStatus, type LightingInput } from '@/projects/lighting/logic'

const input = (role: string | null, probability = 0.95, extra: Partial<LightingInput> = {}): LightingInput => ({
  role,
  probability,
  aiActive: true,
  linkOk: true,
  ...extra,
})

function make() {
  return new LightingController({ threshold: 0.8, restMs: 10000, emptyTurnsOff: false })
}

describe('智慧燈光控制', () => {
  it('看書或使用電腦 → 開燈；狀態不變時不重複送出', () => {
    const c = make()
    expect(c.update(input('reading'), 0).command).toBe('ON')
    c.markSent('ON')
    expect(c.update(input('computer'), 100).command).toBeNull()
  })

  it('趴下休息必須持續達指定秒數才關燈，並提供倒數', () => {
    const c = make()
    c.markSent('ON')
    expect(c.update(input('resting'), 0)).toMatchObject({ command: null, countdownMs: 10000 })
    expect(c.update(input('resting'), 6000).countdownMs).toBe(4000)
    expect(c.update(input('resting'), 9999).command).toBeNull()
    expect(c.update(input('resting'), 10000).command).toBe('OFF')
    c.markSent('OFF')
    expect(c.update(input('resting'), 12000).command).toBeNull()
  })

  it('休息中斷（醒來看書）倒數重新計算', () => {
    const c = make()
    c.update(input('resting'), 0)
    c.update(input('reading'), 8000)
    expect(c.update(input('resting'), 9000).countdownMs).toBe(10000)
  })

  it('信心不足、AI 停止、micro:bit 斷線時不會自動關燈，且倒數歸零', () => {
    const c = make()
    c.update(input('resting'), 0)
    expect(c.update(input('resting', 0.5), 11000).command).toBeNull()
    expect(c.update(input('resting'), 11100).countdownMs).toBe(10000)
    expect(c.update(input('resting', 0.95, { aiActive: false }), 30000).command).toBeNull()
    expect(c.update(input('resting', 0.95, { linkOk: false }), 60000).command).toBeNull()
    expect(c.update(input('resting'), 60100).countdownMs).toBe(10000)
  })

  it('手動控制優先：手動模式下 AI 不會送出任何指令', () => {
    const c = make()
    c.manual('OFF')
    c.markSent('OFF')
    expect(c.mode).toBe('manual')
    expect(c.update(input('reading'), 0).command).toBeNull()
    c.setAuto()
    expect(c.update(input('reading'), 100).command).toBe('ON')
  })

  it('「無人」預設不關燈，勾選後才倒數', () => {
    const c = make()
    c.markSent('ON')
    expect(c.update(input('empty'), 0).countdownMs).toBeNull()
    expect(c.update(input('empty'), 20000).command).toBeNull()
    c.options.emptyTurnsOff = true
    c.update(input('empty'), 30000)
    expect(c.update(input('empty'), 40000).command).toBe('OFF')
  })

  it('解析接收端回報', () => {
    expect(parseLightStatus('LIGHT_STATUS', ['ON'])).toBe('ON')
    expect(parseLightStatus('LIGHT_STATUS', ['OFF'])).toBe('OFF')
    expect(parseLightStatus('ACK', ['LIGHT', 'ON'])).toBeNull()
  })
})
