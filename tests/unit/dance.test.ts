import { describe, expect, it } from 'vitest'
import { DanceGame, generateSteps, parsePad } from '@/projects/dance/logic'

function started(difficulty: 'easy' | 'normal' | 'hard' = 'normal') {
  const g = new DanceGame(difficulty)
  g.start(0, 1)
  expect(g.drain()).toEqual(['GAME:START', 'SCORE:0'])
  g.tick(3000) // 倒數結束
  expect(g.phase).toBe('playing')
  const out = g.drain()
  expect(out).toEqual([`TARGET:${g.current!.pad}`])
  return g
}

describe('跳舞機計分', () => {
  it('姿勢＋踏板＋時間內 三者同時成立才得分', () => {
    const g = started()
    const s = g.current!
    g.onPose(s.pose, 3100)
    expect(g.stepState).toBe('active') // 只有姿勢，還沒踩
    g.onPad(s.pad, true, 3200)
    expect(g.stepState).toBe('correct')
    expect(g.score).toBeGreaterThanOrEqual(100)
    expect(g.drain()).toEqual(['RESULT:CORRECT', `SCORE:${g.score}`])
  })

  it('只有踏板正確但姿勢不對 → 不得分，超時判錯', () => {
    const g = started()
    const s = g.current!
    const wrongPose = (['raise', 'tpose', 'headhold'] as const).find((p) => p !== s.pose)!
    g.onPose(wrongPose, 3100)
    g.onPad(s.pad, true, 3200)
    expect(g.stepState).toBe('active')
    g.tick(3000 + g.config.windowMs)
    expect(g.stepState).toBe('wrong')
    expect(g.score).toBe(0)
    expect(g.feedback?.text).toContain('超過時間')
  })

  it('踩錯踏板立即判錯', () => {
    const g = started()
    const s = g.current!
    g.onPad(s.pad === 'LEFT' ? 'RIGHT' : 'LEFT', true, 3100)
    expect(g.stepState).toBe('wrong')
    expect(g.combo).toBe(0)
  })

  it('同一拍不會重複計分', () => {
    const g = started()
    const s = g.current!
    g.onPose(s.pose, 3100)
    g.onPad(s.pad, true, 3150)
    const score = g.score
    g.onPad(s.pad, false, 3200)
    g.onPad(s.pad, true, 3250)
    g.onPose(s.pose, 3300)
    g.tick(3400)
    expect(g.score).toBe(score)
    expect(g.correct).toBe(1)
  })

  it('上一拍一直踩著的踏板不算：必須在這一拍開始後踩下', () => {
    const g = new DanceGame('easy')
    g.start(0, 1)
    const s = g.steps[0]!
    // 倒數期間就一直踩著目標踏板
    g.onPad(s.pad, true, 2000)
    g.tick(3000)
    expect(g.phase).toBe('playing')
    g.onPose(s.pose, 3100)
    g.tick(3150)
    expect(g.stepState).toBe('active')
    g.onPad(s.pad, false, 3200)
    g.onPad(s.pad, true, 3300)
    expect(g.stepState).toBe('correct')
  })

  it('姿勢結果過舊（超過 poseFreshMs）不算', () => {
    const g = started()
    const s = g.current!
    g.onPose(s.pose, 3000)
    g.onPad(s.pad, true, 3000 + g.poseFreshMs + 50)
    expect(g.stepState).toBe('active')
  })

  it('Combo 加成與完整遊戲流程', () => {
    const g = started('easy')
    let t = 3000
    while (g.phase === 'playing') {
      if (g.stepState === 'active') {
        const s = g.current!
        g.onPose(s.pose, t + 10)
        g.onPad(s.pad, true, t + 20)
        g.onPad(s.pad, false, t + 30)
      }
      t += 100
      g.tick(t)
    }
    expect(g.phase).toBe('finished')
    expect(g.correct).toBe(g.config.steps)
    expect(g.maxCombo).toBe(g.config.steps)
    expect(g.rank()).toBe('S')
    expect(g.drain()).toContain('GAME:STOP')
  })

  it('題目不會連續完全相同；解析 PAD 訊息', () => {
    const steps = generateSteps(50, 3)
    for (let i = 1; i < steps.length; i++) expect(steps[i]).not.toEqual(steps[i - 1])
    expect(parsePad('PAD', ['LEFT', 'DOWN'])).toEqual({ pad: 'LEFT', down: true })
    expect(parsePad('PAD', ['RIGHT', 'UP'])).toEqual({ pad: 'RIGHT', down: false })
    expect(parsePad('PAD', ['MIDDLE', 'UP'])).toBeNull()
  })
})
