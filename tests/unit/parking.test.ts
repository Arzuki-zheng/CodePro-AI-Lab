import { describe, expect, it } from 'vitest'
import { PlateGateController, parseGate } from '@/projects/parking/logic'

const bg = (c: string) => c === 'Background'
const allow = (c: string) => c === 'ABC-1234'
const plate = (className: string, probability = 0.95) => ({ className, probability })

function make() {
  return new PlateGateController({ threshold: 0.8, holdMs: 1000, leaveMs: 1500, cooldownMs: 8000 })
}

describe('車牌閘門決策', () => {
  it('穩定後才決定，允許名單內 → ALLOW，其他 → DENY', () => {
    const c = make()
    expect(c.update(plate('ABC-1234'), bg, allow, 0).decision).toBeNull()
    expect(c.update(plate('ABC-1234'), bg, allow, 500).decision).toBeNull()
    const d = c.update(plate('ABC-1234'), bg, allow, 1000).decision!
    expect(d).toMatchObject({ plate: 'ABC-1234', allowed: true })

    const c2 = make()
    c2.update(plate('XYZ-0000'), bg, allow, 0)
    expect(c2.update(plate('XYZ-0000'), bg, allow, 1000).decision?.allowed).toBe(false)
  })

  it('同一車牌持續在鏡頭前不會重複觸發馬達', () => {
    const c = make()
    c.update(plate('ABC-1234'), bg, allow, 0)
    expect(c.update(plate('ABC-1234'), bg, allow, 1000).decision).not.toBeNull()
    let count = 0
    for (let t = 1100; t < 30000; t += 100) if (c.update(plate('ABC-1234'), bg, allow, t).decision) count++
    expect(count).toBe(0)
  })

  it('車牌離開後、且過了冷卻時間，才會再次觸發', () => {
    const c = make()
    c.update(plate('ABC-1234'), bg, allow, 0)
    c.update(plate('ABC-1234'), bg, allow, 1000) // 觸發
    // 離開 2 秒
    c.update(plate('Background'), bg, allow, 2000)
    c.update(plate('Background'), bg, allow, 4000)
    // 仍在冷卻（8 秒）
    c.update(plate('ABC-1234'), bg, allow, 5000)
    expect(c.update(plate('ABC-1234'), bg, allow, 6500).decision).toBeNull()
    // 再離開，冷卻結束後回來
    c.update(plate('Background'), bg, allow, 7000)
    c.update(plate('Background'), bg, allow, 9000)
    c.update(plate('ABC-1234'), bg, allow, 9500)
    expect(c.update(plate('ABC-1234'), bg, allow, 10500).decision).not.toBeNull()
  })

  it('信心不足或背景不會觸發', () => {
    const c = make()
    for (let t = 0; t < 5000; t += 100) {
      expect(c.update(plate('ABC-1234', 0.6), bg, allow, t).decision).toBeNull()
      expect(c.update(plate('Background'), bg, allow, t + 50).decision).toBeNull()
    }
  })

  it('解析 GATE 回報', () => {
    expect(parseGate('GATE', ['OPEN'])).toBe('open')
    expect(parseGate('GATE', ['CLOSED'])).toBe('closed')
    expect(parseGate('ACK', ['OPEN'])).toBeNull()
  })
})
