/**
 * 體感跳舞機遊戲引擎（純 TypeScript，可自動化測試）。
 *
 * 一拍（step）得分的條件，必須「同時」成立：
 *   1. AI 姿態辨識為指定姿勢（信心超過門檻，且是最近 poseFreshMs 內的結果）
 *   2. 指定踏板在這一拍開始「之後」被踩下，而且目前仍踩著
 *   3. 在這一拍的時間窗內完成
 * 每一拍只會判定一次（正確或錯誤），不會重複計分。
 * 引擎把要送給 micro:bit 的指令放進 outbox，由畫面負責送出。
 */
import { mulberry32 } from '../maze/logic'

export type Pad = 'LEFT' | 'RIGHT'
export type PoseRole = 'raise' | 'tpose' | 'headhold'
export const POSE_ROLES: PoseRole[] = ['raise', 'tpose', 'headhold']
export const POSE_LABEL: Record<PoseRole, string> = { raise: '舉手', tpose: '平舉', headhold: '抱頭' }
export const PAD_LABEL: Record<Pad, string> = { LEFT: '左', RIGHT: '右' }

export type Difficulty = 'easy' | 'normal' | 'hard'
export const DIFFICULTY: Record<Difficulty, { label: string; windowMs: number; gapMs: number; steps: number }> = {
  easy: { label: '簡單', windowMs: 4000, gapMs: 1200, steps: 10 },
  normal: { label: '普通', windowMs: 3000, gapMs: 900, steps: 14 },
  hard: { label: '困難', windowMs: 2000, gapMs: 600, steps: 18 },
}

export interface Step {
  pose: PoseRole
  pad: Pad
}

export type Phase = 'idle' | 'countdown' | 'playing' | 'finished'
export type StepState = 'active' | 'correct' | 'wrong' | 'gap'

export interface Feedback {
  kind: 'correct' | 'wrong'
  text: string
  points: number
  at: number
}

export function generateSteps(count: number, seed = Date.now()): Step[] {
  const rand = mulberry32(seed)
  const steps: Step[] = []
  for (let i = 0; i < count; i++) {
    let s: Step
    do {
      s = { pose: POSE_ROLES[Math.floor(rand() * POSE_ROLES.length)]!, pad: rand() < 0.5 ? 'LEFT' : 'RIGHT' }
    } while (i > 0 && steps[i - 1]!.pose === s.pose && steps[i - 1]!.pad === s.pad)
    steps.push(s)
  }
  return steps
}

export class DanceGame {
  phase: Phase = 'idle'
  difficulty: Difficulty
  steps: Step[] = []
  index = -1
  stepState: StepState = 'gap'
  stepStart = 0
  stateUntil = 0
  countdownUntil = 0
  score = 0
  combo = 0
  maxCombo = 0
  correct = 0
  wrong = 0
  feedback: Feedback | null = null
  padDown: Record<Pad, boolean> = { LEFT: false, RIGHT: false }
  padDownAt: Record<Pad, number> = { LEFT: 0, RIGHT: 0 }
  pose: { role: PoseRole | null; at: number } = { role: null, at: 0 }
  outbox: string[] = []
  poseFreshMs = 600
  countdownMs = 3000

  constructor(difficulty: Difficulty = 'normal') {
    this.difficulty = difficulty
  }

  get config() {
    return DIFFICULTY[this.difficulty]
  }

  get current(): Step | null {
    return this.steps[this.index] ?? null
  }

  start(now = Date.now(), seed = now): void {
    this.steps = generateSteps(this.config.steps, seed)
    this.index = -1
    this.score = 0
    this.combo = 0
    this.maxCombo = 0
    this.correct = 0
    this.wrong = 0
    this.feedback = null
    this.phase = 'countdown'
    this.countdownUntil = now + this.countdownMs
    this.outbox.push('GAME:START', 'SCORE:0')
  }

  stop(now = Date.now()): void {
    if (this.phase === 'idle' || this.phase === 'finished') return
    this.phase = 'finished'
    this.stateUntil = now
    this.outbox.push('GAME:STOP')
  }

  private activate(i: number, now: number) {
    this.index = i
    this.stepState = 'active'
    this.stepStart = now
    this.stateUntil = now + this.config.windowMs
    this.outbox.push(`TARGET:${this.steps[i]!.pad}`)
  }

  private resolve(ok: boolean, text: string, now: number) {
    if (this.stepState !== 'active') return
    this.stepState = ok ? 'correct' : 'wrong'
    let points = 0
    if (ok) {
      this.combo++
      this.maxCombo = Math.max(this.maxCombo, this.combo)
      this.correct++
      const speedBonus = Math.round(50 * Math.max(0, 1 - (now - this.stepStart) / this.config.windowMs))
      points = 100 + Math.min(this.combo - 1, 10) * 10 + speedBonus
      this.score += points
    } else {
      this.combo = 0
      this.wrong++
    }
    this.feedback = { kind: ok ? 'correct' : 'wrong', text, points, at: now }
    this.stateUntil = now + this.config.gapMs
    this.outbox.push(ok ? 'RESULT:CORRECT' : 'RESULT:WRONG', `SCORE:${this.score}`)
  }

  tick(now = Date.now()): void {
    if (this.phase === 'countdown' && now >= this.countdownUntil) {
      this.phase = 'playing'
      this.activate(0, now)
      return
    }
    if (this.phase !== 'playing') return
    if (this.stepState === 'active') {
      this.check(now)
      if (this.stepState === 'active' && now >= this.stateUntil) this.resolve(false, '超過時間', now)
      return
    }
    if (now >= this.stateUntil) {
      if (this.index + 1 >= this.steps.length) {
        this.phase = 'finished'
        this.outbox.push('GAME:STOP')
      } else {
        this.activate(this.index + 1, now)
      }
    }
  }

  onPose(role: PoseRole | null, now = Date.now()): void {
    this.pose = { role, at: now }
    if (this.phase === 'playing') this.check(now)
  }

  onPad(pad: Pad, down: boolean, now = Date.now()): void {
    this.padDown[pad] = down
    if (down) this.padDownAt[pad] = now
    if (this.phase !== 'playing' || this.stepState !== 'active' || !down) return
    const step = this.current!
    if (pad !== step.pad) {
      this.resolve(false, `踩錯踏板（應該踩${PAD_LABEL[step.pad]}邊）`, now)
      return
    }
    this.check(now)
  }

  /** 三個條件同時成立才得分 */
  private check(now: number): void {
    if (this.stepState !== 'active') return
    const step = this.current
    if (!step || now > this.stateUntil) return
    const poseOk = this.pose.role === step.pose && now - this.pose.at <= this.poseFreshMs
    const padOk = this.padDown[step.pad] && this.padDownAt[step.pad] >= this.stepStart
    if (poseOk && padOk) this.resolve(true, `正確！${POSE_LABEL[step.pose]} + ${PAD_LABEL[step.pad]}踏板`, now)
  }

  drain(): string[] {
    const out = this.outbox
    this.outbox = []
    return out
  }

  accuracy(): number {
    const n = this.correct + this.wrong
    return n === 0 ? 0 : this.correct / n
  }

  rank(): string {
    const a = this.accuracy()
    if (a >= 0.9) return 'S'
    if (a >= 0.75) return 'A'
    if (a >= 0.55) return 'B'
    return 'C'
  }
}

export function parsePad(command: string, args: string[]): { pad: Pad; down: boolean } | null {
  if (command !== 'PAD') return null
  const pad = args[0]
  const state = args[1]
  if ((pad !== 'LEFT' && pad !== 'RIGHT') || (state !== 'DOWN' && state !== 'UP')) return null
  return { pad, down: state === 'DOWN' }
}
