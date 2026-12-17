/**
 * 魔法迷宮的遊戲邏輯（純 TypeScript，不依賴畫面，方便自動化測試）。
 */
export type Dir = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT'
export const DIRS: Dir[] = ['UP', 'RIGHT', 'DOWN', 'LEFT']
export const DELTA: Record<Dir, [number, number]> = { UP: [0, -1], DOWN: [0, 1], LEFT: [-1, 0], RIGHT: [1, 0] }
/** 牆壁位元：每個格子用 4 個位元記錄四面牆是否存在 */
export const WALL: Record<Dir, number> = { UP: 1, RIGHT: 2, DOWN: 4, LEFT: 8 }
const OPPOSITE: Record<Dir, Dir> = { UP: 'DOWN', DOWN: 'UP', LEFT: 'RIGHT', RIGHT: 'LEFT' }
export const DIR_LABEL: Record<Dir, string> = { UP: '上', DOWN: '下', LEFT: '左', RIGHT: '右' }

export interface Point {
  x: number
  y: number
}

export interface Maze {
  width: number
  height: number
  /** walls[y * width + x]：牆壁位元 */
  walls: number[]
  start: Point
  exit: Point
  seed: number
}

/** 可重現的亂數（同一個 seed 會產生同一座迷宮） */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const idx = (m: Pick<Maze, 'width'>, x: number, y: number) => y * m.width + x

export function inBounds(m: Pick<Maze, 'width' | 'height'>, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < m.width && y < m.height
}

export function canMove(m: Maze, p: Point, dir: Dir): boolean {
  const [dx, dy] = DELTA[dir]
  if (!inBounds(m, p.x + dx, p.y + dy)) return false
  return (m.walls[idx(m, p.x, p.y)]! & WALL[dir]) === 0
}

/** 以「遞迴回溯法」產生完美迷宮（任兩格之間只有一條路） */
export function generateMaze(width: number, height: number, seed = Date.now() & 0xffffffff): Maze {
  const rand = mulberry32(seed)
  const walls = new Array<number>(width * height).fill(15)
  const visited = new Array<boolean>(width * height).fill(false)
  const stack: Point[] = [{ x: 0, y: 0 }]
  visited[0] = true
  while (stack.length) {
    const cur = stack[stack.length - 1]!
    const options = DIRS.filter((d) => {
      const [dx, dy] = DELTA[d]
      const nx = cur.x + dx
      const ny = cur.y + dy
      return inBounds({ width, height }, nx, ny) && !visited[ny * width + nx]
    })
    if (!options.length) {
      stack.pop()
      continue
    }
    const d = options[Math.floor(rand() * options.length)]!
    const [dx, dy] = DELTA[d]
    const next = { x: cur.x + dx, y: cur.y + dy }
    walls[cur.y * width + cur.x]! &= ~WALL[d]
    walls[next.y * width + next.x]! &= ~WALL[OPPOSITE[d]]
    visited[next.y * width + next.x] = true
    stack.push(next)
  }
  const base: Maze = { width, height, walls, start: { x: 0, y: 0 }, exit: { x: width - 1, y: height - 1 }, seed }
  // 出口放在離起點最遠的格子，讓迷宮更有挑戰性
  const dist = bfsDistances(base, base.start)
  let far = base.exit
  let best = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const d = dist[y * width + x]!
      const onEdge = x === 0 || y === 0 || x === width - 1 || y === height - 1
      if (onEdge && d > best) {
        best = d
        far = { x, y }
      }
    }
  }
  base.exit = far
  return base
}

/** BFS：計算每一格到 from 的最短步數（無法到達為 -1） */
export function bfsDistances(m: Maze, from: Point): number[] {
  const dist = new Array<number>(m.width * m.height).fill(-1)
  const queue: Point[] = [from]
  dist[idx(m, from.x, from.y)] = 0
  let head = 0
  while (head < queue.length) {
    const cur = queue[head++]!
    const d = dist[idx(m, cur.x, cur.y)]!
    for (const dir of DIRS) {
      if (!canMove(m, cur, dir)) continue
      const [dx, dy] = DELTA[dir]
      const nx = cur.x + dx
      const ny = cur.y + dy
      const i = idx(m, nx, ny)
      if (dist[i] === -1) {
        dist[i] = d + 1
        queue.push({ x: nx, y: ny })
      }
    }
  }
  return dist
}

/** 依「到出口的距離表」找出下一步正確方向 */
export function nextStepToward(m: Maze, distToExit: number[], p: Point): Dir | null {
  const d = distToExit[idx(m, p.x, p.y)]!
  if (d <= 0) return null
  for (const dir of DIRS) {
    if (!canMove(m, p, dir)) continue
    const [dx, dy] = DELTA[dir]
    if (distToExit[idx(m, p.x + dx, p.y + dy)] === d - 1) return dir
  }
  return null
}

/** 從某一格沿最短路徑走到出口的所有格子 */
export function shortestPath(m: Maze, distToExit: number[], from: Point): Point[] {
  const path: Point[] = [from]
  let cur = from
  for (let guard = 0; guard < m.width * m.height; guard++) {
    const dir = nextStepToward(m, distToExit, cur)
    if (!dir) break
    const [dx, dy] = DELTA[dir]
    cur = { x: cur.x + dx, y: cur.y + dy }
    path.push(cur)
  }
  return path
}

export type GamePhase = 'ready' | 'playing' | 'paused' | 'won'

export interface MoveResult {
  result: 'moved' | 'blocked' | 'ignored'
  won: boolean
}

/** 魔法迷宮遊戲狀態 */
export class MazeGame {
  maze: Maze
  distToExit: number[]
  pos: Point
  phase: GamePhase = 'ready'
  moves = 0
  collisions = 0
  lumosCount = 0
  revelioCount = 0
  visited = new Set<number>()
  startedAt: number | null = null
  pausedTotal = 0
  pausedAt: number | null = null
  finishedAt: number | null = null

  constructor(width: number, height: number, seed?: number) {
    this.maze = generateMaze(width, height, seed)
    this.distToExit = bfsDistances(this.maze, this.maze.exit)
    this.pos = { ...this.maze.start }
    this.visited.add(idx(this.maze, this.pos.x, this.pos.y))
  }

  start(now = Date.now()): void {
    if (this.phase === 'ready') {
      this.phase = 'playing'
      this.startedAt = now
    } else if (this.phase === 'paused') {
      this.phase = 'playing'
      if (this.pausedAt !== null) this.pausedTotal += now - this.pausedAt
      this.pausedAt = null
    }
  }

  pause(now = Date.now()): void {
    if (this.phase === 'playing') {
      this.phase = 'paused'
      this.pausedAt = now
    }
  }

  elapsed(now = Date.now()): number {
    if (this.startedAt === null) return 0
    const end = this.finishedAt ?? this.pausedAt ?? now
    return Math.max(0, end - this.startedAt - this.pausedTotal)
  }

  move(dir: Dir, now = Date.now()): MoveResult {
    if (this.phase === 'ready') this.start(now)
    if (this.phase !== 'playing') return { result: 'ignored', won: false }
    if (!canMove(this.maze, this.pos, dir)) {
      this.collisions++
      return { result: 'blocked', won: false }
    }
    const [dx, dy] = DELTA[dir]
    this.pos = { x: this.pos.x + dx, y: this.pos.y + dy }
    this.moves++
    this.visited.add(idx(this.maze, this.pos.x, this.pos.y))
    if (this.pos.x === this.maze.exit.x && this.pos.y === this.maze.exit.y) {
      this.phase = 'won'
      this.finishedAt = now
      return { result: 'moved', won: true }
    }
    return { result: 'moved', won: false }
  }

  /** 目前位置到出口的最短步數（BFS） */
  distance(): number {
    return this.distToExit[idx(this.maze, this.pos.x, this.pos.y)] ?? -1
  }

  hint(): Dir | null {
    return nextStepToward(this.maze, this.distToExit, this.pos)
  }

  castLumos(): Dir | null {
    this.lumosCount++
    return this.hint()
  }

  castRevelio(): number {
    this.revelioCount++
    return this.distance()
  }
}

/**
 * 咒語觸發閘門：
 * - 冷卻時間：同一個咒語觸發後一段時間內不再觸發（一句話常會連續被辨識好幾次）。
 * - 靜音時間：網站送出會讓蜂鳴器發聲的指令後，暫停辨識，避免蜂鳴器聲音被當成咒語。
 */
export class SpellGate {
  private last: Record<string, number> = {}
  private muteUntil = 0

  constructor(
    public cooldownMs = 2000,
    public muteMs = 1500,
  ) {}

  muted(now = Date.now()): boolean {
    return now < this.muteUntil
  }

  canCast(spell: string, now = Date.now()): boolean {
    if (this.muted(now)) return false
    const t = this.last[spell]
    return t === undefined || now - t >= this.cooldownMs
  }

  cast(spell: string, now = Date.now()): void {
    this.last[spell] = now
  }

  mute(now = Date.now(), ms = this.muteMs): void {
    this.muteUntil = Math.max(this.muteUntil, now + ms)
  }

  cooldownLeft(spell: string, now = Date.now()): number {
    const t = this.last[spell]
    return t === undefined ? 0 : Math.max(0, this.cooldownMs - (now - t))
  }

  reset(): void {
    this.last = {}
    this.muteUntil = 0
  }
}

/** 解析 micro:bit 傳來的 MOVE 指令 */
export function parseMove(command: string, args: string[]): Dir | null {
  if (command !== 'MOVE') return null
  const d = args[0]
  return d === 'UP' || d === 'DOWN' || d === 'LEFT' || d === 'RIGHT' ? d : null
}
