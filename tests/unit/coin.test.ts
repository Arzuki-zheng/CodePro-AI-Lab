import { describe, expect, it } from 'vitest'
import { CoinSession } from '@/projects/coin/logic'
import { parseMessage } from '@/utils/protocol'

const roleOf = (c: string) => ({ '1 元': 'coin1', '5 元': 'coin5', '10 元': 'coin10', 背景: 'background' })[c] ?? null
const top = (className: string, probability = 0.95) => ({ className, probability })
const msg = (line: string, t: number) => parseMessage(line, 'device', t)

function make() {
  return new CoinSession({ threshold: 0.8, holdMs: 800, timeoutMs: 15000, rearmMs: 700, duplicateWindowMs: 800 })
}

/** 讓 AI 穩定辨識到某個面額並送出 */
function detect(s: CoinSession, cls: string, t0: number) {
  s.updateAI(top(cls), roleOf, t0)
  const r = s.updateAI(top(cls), roleOf, t0 + 800)
  if (r.propose) s.markSent(r.propose, t0 + 800)
  return r.propose
}

describe('硬幣存錢筒流程', () => {
  it('AI 辨識完成時不加錢；金額以 micro:bit 回報的 TOTAL 為準', () => {
    const s = make()
    expect(detect(s, '10 元', 0)).toBe(10)
    expect(s.pending?.denom).toBe(10)
    expect(s.total).toBeNull() // 還沒投幣，不會加錢
    s.handleMessage(msg('ACK:COIN:10', 900))
    expect(s.pending?.acked).toBe(true)
    s.handleMessage(msg('SENSOR:DETECTED', 2000))
    s.handleMessage(msg('ACCEPTED:10', 2010))
    s.handleMessage(msg('TOTAL:10', 2020))
    expect(s.pending).toBeNull()
    expect(s.total).toBe(10)
    expect(s.counts[10]).toBe(1)
    expect(s.sensorCount).toBe(1)
  })

  it('支援 50 元（模型有 50 元類別時）', () => {
    const s = make()
    const roleOf50 = (c: string) => (c === '50 塊' ? 'coin50' : null)
    s.updateAI(top('50 塊'), roleOf50, 0)
    const r = s.updateAI(top('50 塊'), roleOf50, 800)
    expect(r.propose).toBe(50)
    s.markSent(50, 800)
    s.handleMessage(msg('ACK:COIN:50', 900))
    expect(s.pending?.acked).toBe(true)
    s.handleMessage(msg('ACCEPTED:50', 2000))
    s.handleMessage(msg('TOTAL:50', 2010))
    expect(s.counts[50]).toBe(1)
    expect(s.total).toBe(50)
    s.handleMessage(msg('ACCEPTED:20', 3000)) // 不支援的面額會被忽略
    expect(Object.values(s.counts).reduce((a, b) => a + b, 0)).toBe(1)
  })

  it('待投幣期間不會送出新的面額', () => {
    const s = make()
    detect(s, '5 元', 0)
    s.updateAI(top('1 元'), roleOf, 2000)
    expect(s.updateAI(top('1 元'), roleOf, 3000).propose).toBeNull()
  })

  it('同一枚硬幣還在鏡頭前不會重複計算：必須先移開（rearm）', () => {
    const s = make()
    detect(s, '5 元', 0)
    s.handleMessage(msg('ACCEPTED:5', 1000))
    s.handleMessage(msg('TOTAL:5', 1001))
    // 硬幣仍在鏡頭前
    for (let t = 1100; t < 5000; t += 100) expect(s.updateAI(top('5 元'), roleOf, t).propose).toBeNull()
    // 移開 700ms 後才重新啟用
    s.updateAI(top('背景'), roleOf, 5000)
    s.updateAI(top('背景'), roleOf, 5700)
    expect(s.armed).toBe(true)
    expect(detect(s, '5 元', 6000)).toBe(5)
  })

  it('超過等待時間會送出 COIN:CANCEL', () => {
    const s = make()
    detect(s, '1 元', 0)
    expect(s.tick(10000)).toBeNull()
    expect(s.tick(15801)).toBe('COIN:CANCEL')
    expect(s.pending).toBeNull()
    expect(s.history[0]!.note).toContain('逾時')
  })

  it('感測器重複觸發造成的重複 ACCEPTED 只記一次', () => {
    const s = make()
    detect(s, '10 元', 0)
    s.handleMessage(msg('ACCEPTED:10', 1000))
    s.handleMessage(msg('ACCEPTED:10', 1200))
    expect(s.counts[10]).toBe(1)
    expect(s.history[0]!.tone).toBe('warn')
  })

  it('沒有待投面額時收到 ACCEPTED 會標示警告；格式錯誤的訊息被忽略', () => {
    const s = make()
    s.handleMessage(msg('ACCEPTED:5', 0))
    expect(s.history[0]!.tone).toBe('warn')
    s.handleMessage(msg('TOTAL:abc', 10))
    s.handleMessage(msg('ACCEPTED:3', 20))
    expect(s.total).toBeNull()
  })

  it('信心不足不會辨識；重置後金額需等待 micro:bit 回報', () => {
    const s = make()
    s.updateAI(top('10 元', 0.5), roleOf, 0)
    expect(s.updateAI(top('10 元', 0.5), roleOf, 2000).propose).toBeNull()
    s.handleMessage(msg('TOTAL:36', 3000))
    s.reset(4000)
    expect(s.total).toBeNull()
    s.handleMessage(msg('TOTAL:0', 4100))
    expect(s.total).toBe(0)
  })
})
