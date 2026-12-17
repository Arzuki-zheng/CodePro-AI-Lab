import { describe, expect, it } from 'vitest'
import { DELTA, MazeGame, SpellGate, bfsDistances, canMove, generateMaze, nextStepToward, parseMove, shortestPath, type Dir } from '@/projects/maze/logic'

describe('迷宮產生與 BFS', () => {
  it('同一個 seed 產生同一座迷宮，且每一格都能到達（完美迷宮）', () => {
    const a = generateMaze(9, 9, 42)
    const b = generateMaze(9, 9, 42)
    expect(a.walls).toEqual(b.walls)
    const dist = bfsDistances(a, a.start)
    expect(dist.every((d) => d >= 0)).toBe(true)
    // 完美迷宮：通道數 = 格子數 - 1
    let passages = 0
    for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) {
      if (canMove(a, { x, y }, 'RIGHT')) passages++
      if (canMove(a, { x, y }, 'DOWN')) passages++
    }
    expect(passages).toBe(80)
  })

  it('外圍一定是牆，牆壁兩側一致', () => {
    const m = generateMaze(7, 5, 7)
    for (let x = 0; x < 7; x++) {
      expect(canMove(m, { x, y: 0 }, 'UP')).toBe(false)
      expect(canMove(m, { x, y: 4 }, 'DOWN')).toBe(false)
    }
    for (let y = 0; y < 5; y++) for (let x = 0; x < 6; x++) {
      expect(canMove(m, { x, y }, 'RIGHT')).toBe(canMove(m, { x: x + 1, y }, 'LEFT'))
    }
  })

  it('依 BFS 距離一步一步走到出口，每步距離減 1', () => {
    const m = generateMaze(10, 10, 123)
    const toExit = bfsDistances(m, m.exit)
    const path = shortestPath(m, toExit, m.start)
    expect(path.at(-1)).toEqual(m.exit)
    expect(path.length - 1).toBe(toExit[m.start.y * m.width + m.start.x])
    const dir = nextStepToward(m, toExit, m.start)!
    const [dx, dy] = DELTA[dir]
    expect(toExit[(m.start.y + dy) * m.width + m.start.x + dx]).toBe(toExit[m.start.y * m.width + m.start.x]! - 1)
  })
})

describe('MazeGame', () => {
  it('撞牆、移動、Lumos 提示與 Revelio 距離、通關', () => {
    const g = new MazeGame(6, 6, 99)
    const m = g.maze
    const blocked = (['UP', 'DOWN', 'LEFT', 'RIGHT'] as Dir[]).find((d) => !canMove(m, g.pos, d))!
    expect(g.move(blocked, 0).result).toBe('blocked')
    expect(g.collisions).toBe(1)
    expect(g.phase).toBe('playing') // 第一次移動自動開始

    const startDist = g.castRevelio()
    expect(startDist).toBe(g.distance())
    let steps = 0
    while (g.phase === 'playing') {
      const hint = g.castLumos()!
      expect(g.move(hint, 1000 + steps).result).toBe('moved')
      steps++
    }
    expect(g.phase).toBe('won')
    expect(steps).toBe(startDist)
    expect(g.move('UP').result).toBe('ignored')
    expect(g.lumosCount).toBe(steps)
    expect(g.revelioCount).toBe(1)
  })

  it('暫停時不能移動，計時扣除暫停時間', () => {
    const g = new MazeGame(5, 5, 1)
    g.start(0)
    g.pause(1000)
    expect(g.move('RIGHT', 1500).result).toBe('ignored')
    g.start(3000)
    expect(g.elapsed(4000)).toBe(2000)
  })
})

describe('SpellGate：咒語冷卻與蜂鳴器靜音', () => {
  it('冷卻時間內同一咒語不會重複觸發，不同咒語各自計算', () => {
    const s = new SpellGate(2000, 1500)
    expect(s.canCast('lumos', 0)).toBe(true)
    s.cast('lumos', 0)
    expect(s.canCast('lumos', 1000)).toBe(false)
    expect(s.canCast('revelio', 1000)).toBe(true)
    expect(s.canCast('lumos', 2000)).toBe(true)
  })

  it('送出蜂鳴器指令後暫停辨識，避免蜂鳴器聲音觸發咒語', () => {
    const s = new SpellGate(100, 1500)
    s.mute(0)
    expect(s.canCast('lumos', 1000)).toBe(false)
    expect(s.canCast('revelio', 1499)).toBe(false)
    expect(s.canCast('lumos', 1500)).toBe(true)
  })

  it('解析 MOVE 指令', () => {
    expect(parseMove('MOVE', ['LEFT'])).toBe('LEFT')
    expect(parseMove('MOVE', ['JUMP'])).toBeNull()
    expect(parseMove('PAD', ['LEFT'])).toBeNull()
  })
})
