import { describe, expect, it } from 'vitest'
import { LineParser } from '@/utils/lineParser'
import { ackTarget, intArg, parseMessage, sanitizeOutgoing } from '@/utils/protocol'
import { Cooldown, DedupeGate, RateLimiter } from '@/utils/commandGate'
import { StableClassDetector, topOf } from '@/utils/stableDetector'
import { autoMapClasses, missingRoles, roleOf, sanitizeMapping } from '@/utils/classMapping'
import { PROJECTS, getProject } from '@/config/projects'

describe('LineParser：資料分段與多筆訊息', () => {
  it('把被切開的一行組合起來', () => {
    const p = new LineParser()
    expect(p.push('MOVE:')).toEqual([])
    expect(p.push('UP')).toEqual([])
    expect(p.push('\n')).toEqual(['MOVE:UP'])
  })

  it('一次收到多行，並去除 CR 與空行', () => {
    const p = new LineParser()
    expect(p.push('A\r\nB\n\n  C  \nD')).toEqual(['A', 'B', 'C'])
    expect(p.pending).toBe('D')
    expect(p.push('\n')).toEqual(['D'])
  })

  it('沒有換行時不會無限增長', () => {
    const p = new LineParser(10)
    expect(p.push('0123456789ABC')).toEqual(['0123456789ABC'])
    expect(p.pending).toBe('')
  })
})

describe('protocol', () => {
  it('解析指令與參數（大寫、去空白）', () => {
    const m = parseMessage(' pad:left:down ')
    expect(m.command).toBe('PAD')
    expect(m.args).toEqual(['LEFT', 'DOWN'])
    expect(m.raw).toBe('pad:left:down')
  })

  it('整數參數與 ACK 目標', () => {
    expect(intArg(parseMessage('TOTAL:36'))).toBe(36)
    expect(intArg(parseMessage('TOTAL:abc'))).toBeNull()
    expect(ackTarget(parseMessage('ACK:LIGHT:OFF'))).toBe('LIGHT:OFF')
    expect(ackTarget(parseMessage('TOTAL:1'))).toBeNull()
  })

  it('送出的指令不能夾帶換行（避免一次插入多筆指令）', () => {
    expect(sanitizeOutgoing('LIGHT:ON\nLIGHT:OFF')).toBe('LIGHT:ON LIGHT:OFF')
  })
})

describe('commandGate', () => {
  it('DedupeGate：相同指令在時間窗內只送一次', () => {
    const g = new DedupeGate()
    expect(g.shouldSend('k', 'A', 1000, 0)).toBe(true)
    expect(g.shouldSend('k', 'A', 1000, 500)).toBe(false)
    expect(g.shouldSend('k', 'B', 1000, 600)).toBe(true)
    expect(g.shouldSend('k', 'B', 1000, 1700)).toBe(true)
  })

  it('RateLimiter：每秒上限', () => {
    const r = new RateLimiter(3, 1000)
    expect([0, 1, 2, 3].map((t) => r.tryAcquire(t))).toEqual([true, true, true, false])
    expect(r.tryAcquire(1001)).toBe(true)
  })

  it('Cooldown', () => {
    const c = new Cooldown(100)
    expect(c.ready(0)).toBe(true)
    c.trigger(0)
    expect(c.ready(50)).toBe(false)
    expect(c.remaining(50)).toBe(50)
    expect(c.ready(100)).toBe(true)
  })
})

describe('StableClassDetector', () => {
  it('同一類別維持超過 holdMs 才算穩定；換類別或信心不足會重新計時', () => {
    const d = new StableClassDetector(0.8, 500)
    expect(d.update({ className: 'A', probability: 0.9 }, 0).stable).toBeNull()
    expect(d.update({ className: 'A', probability: 0.9 }, 400).stable).toBeNull()
    expect(d.update({ className: 'A', probability: 0.9 }, 500).stable?.className).toBe('A')
    expect(d.update({ className: 'B', probability: 0.95 }, 600).stable).toBeNull()
    expect(d.update({ className: 'B', probability: 0.5 }, 1200).candidate).toBeNull()
    expect(d.update({ className: 'B', probability: 0.95 }, 1300).stable).toBeNull()
  })

  it('topOf', () => {
    expect(topOf([{ className: 'a', probability: 0.2 }, { className: 'b', probability: 0.7 }])?.className).toBe('b')
    expect(topOf([])).toBeNull()
  })
})

describe('Class Mapping', () => {
  const roles = getProject('coin')!.roles

  it('依名稱自動配對，不修改學生的類別名稱', () => {
    const labels = ['10元', '5 元', ' 1元', '背景']
    const m = autoMapClasses(roles, labels)
    expect(m.coin10).toEqual(['10元'])
    expect(m.coin5).toEqual(['5 元'])
    expect(m.coin1).toEqual([' 1元'])
    expect(m.background).toEqual(['背景'])
    expect(roleOf(m, '5 元')).toBe('coin5')
    expect(missingRoles(roles, m)).toEqual([])
  })

  it('配對不到時列為缺少；換模型後移除不存在的類別', () => {
    const m = autoMapClasses(roles, ['Class 1', 'Class 2'])
    expect(missingRoles(roles, m).map((r) => r.key)).toEqual(['coin1', 'coin5', 'coin10', 'background'])
    const cleaned = sanitizeMapping(roles, { coin1: ['舊類別'] }, ['Class 1'])
    expect(cleaned.coin1).toEqual([])
  })

  it('學生實際使用的類別名稱（塊、雜訊、noise、玩電腦、睡覺）能自動配對', () => {
    const coin = autoMapClasses(roles, ['50 塊', '10 塊', '5 塊', '1 塊', '雜訊'])
    expect(coin).toMatchObject({ coin1: ['1 塊'], coin5: ['5 塊'], coin10: ['10 塊'], coin50: ['50 塊'], background: ['雜訊'] })
    expect(missingRoles(roles, coin)).toEqual([])

    const lightingRoles = getProject('lighting')!.roles
    const light = autoMapClasses(lightingRoles, ['玩電腦', '睡覺', '看書', '蛤?'])
    expect(light).toMatchObject({ computer: ['玩電腦'], resting: ['睡覺'], reading: ['看書'], empty: [] })
    expect(missingRoles(lightingRoles, light)).toEqual([])

    const parking = autoMapClasses(getProject('parking')!.roles, ['teacher', 'mom', 'friend', 'dad', 'old car', 'noise'])
    expect(parking.background).toEqual(['noise'])

    const maze = autoMapClasses(getProject('maze')!.roles, ['Background Noise', 'alhohamora', 'lumos', 'revelio'])
    expect(maze).toMatchObject({ lumos: ['lumos'], revelio: ['revelio'], background: ['Background Noise'] })
  })

  it('五個專題設定完整', () => {
    expect(PROJECTS.map((p) => p.id)).toEqual(['maze', 'parking', 'lighting', 'coin', 'dance'])
    expect(PROJECTS.map((p) => p.aiKind)).toEqual(['audio', 'image', 'image', 'image', 'pose'])
    for (const p of PROJECTS) {
      expect(p.serial.quickCommands.length).toBeGreaterThan(0)
      expect(p.intro.goals.length).toBeGreaterThan(0)
    }
  })
})
