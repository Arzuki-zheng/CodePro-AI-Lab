<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, triggerRef, watch } from 'vue'
import type { ProjectConfig } from '@/types/project'
import { useAIRunner } from '@/composables/useAIRunner'
import { useClassMapping } from '@/composables/useClassMapping'
import { useSerial } from '@/composables/useSerial'
import { useVirtualDevice } from '@/composables/useVirtualDevice'
import { useDemoSetting } from '@/stores/projectSettings'
import { appState } from '@/stores/app'
import { duration, shortTime } from '@/utils/format'
import DemoShell from '@/components/DemoShell.vue'
import ThresholdControl from '@/components/ThresholdControl.vue'
import AppIcon from '@/components/AppIcon.vue'
import { DIR_LABEL, MazeGame, SpellGate, idx, parseMove, shortestPath, type Dir } from './logic'
import { createMazeVirtualDevice } from './virtualDevice'

const props = defineProps<{ project: ProjectConfig }>()
const runner = useAIRunner(props.project)
const mapping = useClassMapping(props.project)
const { send, onMessage, service } = useSerial()

// ───── 設定 ─────
const SIZES = { small: [7, 7], medium: [9, 9], large: [12, 12] } as const
type SizeKey = keyof typeof SIZES
const size = useDemoSetting<SizeKey>(runner.settings, 'size', 'medium')
const cooldownSec = useDemoSetting(runner.settings, 'cooldownSec', 2)
const muteMs = useDemoSetting(runner.settings, 'muteMs', 1500)
const moveIntervalMs = useDemoSetting(runner.settings, 'moveIntervalMs', 150)
const lumosSec = useDemoSetting(runner.settings, 'lumosSec', 4)
// 遮擋設定：玩家能看到多少迷宮（-1 代表不遮擋，僅供測試）
const visionRadius = useDemoSetting(runner.settings, 'visionRadius', 1)
const lumosRadius = useDemoSetting(runner.settings, 'lumosRadius', 2)
const rememberPath = useDemoSetting(runner.settings, 'rememberPath', true)
const teacherMode = ref(false)

// ───── 遊戲狀態 ─────
const gate = new SpellGate(cooldownSec.value * 1000, muteMs.value)
watch(cooldownSec, (v) => (gate.cooldownMs = v * 1000))
watch(muteMs, (v) => (gate.muteMs = v))

const game = shallowRef(newGame())
const now = ref(Date.now())
const lumosUntil = ref(0)
const hintDir = ref<Dir | null>(null)
const radar = ref<{ distance: number; at: number } | null>(null)
const bumpAt = ref(0)
const events = ref<{ t: number; text: string; tone?: string }[]>([])
let lastMoveAt = 0

function newGame() {
  const [w, h] = SIZES[size.value] ?? SIZES.medium
  return new MazeGame(w, h)
}

function log(text: string, tone?: string) {
  events.value.unshift({ t: Date.now(), text, tone })
  events.value.splice(30)
}

/** 會讓蜂鳴器發聲的指令：送出後暫停咒語辨識，避免回授 */
function sendWithBuzzer(cmd: string) {
  send(cmd, { source: 'app' })
  gate.mute()
}

function startGame() {
  game.value.start()
  triggerRef(game)
  if (runner.slot.status === 'ready' && !runner.running.value) void runner.start()
}

function pauseGame() {
  game.value.pause()
  triggerRef(game)
}

function resetGame() {
  game.value = newGame()
  gate.reset()
  lumosUntil.value = 0
  hintDir.value = null
  radar.value = null
  events.value = []
  service.resetDedupe()
  send('RESET', { source: 'app' })
  log('遊戲重新開始')
}

watch(size, () => resetGame())

// ───── micro:bit 傾斜移動 ─────
onMessage((msg) => {
  const dir = parseMove(msg.command, msg.args)
  if (!dir) return
  const t = Date.now()
  if (t - lastMoveAt < moveIntervalMs.value) return // 傾斜時 micro:bit 可能連續送很多次
  lastMoveAt = t
  const g = game.value
  const r = g.move(dir, t)
  if (r.result === 'blocked') {
    bumpAt.value = t
    sendWithBuzzer('COLLISION')
    log(`往${DIR_LABEL[dir]}撞牆`, 'err')
  } else if (r.result === 'moved') {
    if (r.won) {
      sendWithBuzzer('WIN')
      log('抵達出口！', 'ok')
    }
  }
  triggerRef(game)
})

// ───── AI 咒語 ─────
watch(runner.frame, (frame) => {
  const g = game.value
  if (!frame?.top || g.phase !== 'playing') return
  if (frame.top.probability < runner.settings.threshold) return
  const role = mapping.role(frame.top.className)
  if (role !== 'lumos' && role !== 'revelio') return
  const t = Date.now()
  if (!gate.canCast(role, t)) return
  gate.cast(role, t)
  const tag = frame.source === 'simulation' ? '（模擬）' : ''
  if (role === 'lumos') {
    const dir = g.castLumos()
    hintDir.value = dir
    lumosUntil.value = t + lumosSec.value * 1000
    if (dir) sendWithBuzzer(`LUMOS:${dir}`)
    log(`Lumos${tag}：下一步往${dir ? DIR_LABEL[dir] : '—'}`, 'accent')
  } else {
    const d = g.castRevelio()
    radar.value = { distance: d, at: t }
    sendWithBuzzer(`RADAR:${d}`)
    log(`Revelio${tag}：距離出口 ${d} 步`, 'accent')
  }
  triggerRef(game)
})

// ───── 計時 ─────
let clock: ReturnType<typeof setInterval> | null = null
onMounted(() => {
  clock = setInterval(() => (now.value = Date.now()), 100)
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  if (clock) clearInterval(clock)
  window.removeEventListener('keydown', onKey)
})

// ───── 虛擬 micro:bit（模擬） ─────
const vdev = shallowRef<ReturnType<typeof createMazeVirtualDevice> | null>(null)
useVirtualDevice(props.project, () => {
  vdev.value = createMazeVirtualDevice()
  return vdev.value.device
})

function simMove(dir: Dir) {
  service.injectSimulated(`MOVE:${dir}`)
}

function onKey(e: KeyboardEvent) {
  if (!runner.sim.deviceEnabled) return
  const t = e.target as HTMLElement | null
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return
  const map: Record<string, Dir> = { ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT' }
  const dir = map[e.key]
  if (dir) {
    e.preventDefault()
    simMove(dir)
  }
}

// ───── 畫面計算 ─────
const CELL = 40
const maze = computed(() => game.value.maze)
const lumosActive = computed(() => now.value < lumosUntil.value)
const radarActive = computed(() => !!radar.value && now.value - radar.value.at < 2600)
const bumping = computed(() => now.value - bumpAt.value < 350)
const muted = computed(() => {
  void now.value
  return gate.muted()
})

const visibility = computed(() => {
  void now.value
  const g = game.value
  const m = g.maze
  const vis = new Array<number>(m.width * m.height).fill(0) // 0 看不見、1 記憶、2 看得見
  if (teacherMode.value || visionRadius.value < 0) return vis.fill(2)
  if (rememberPath.value) for (const i of g.visited) vis[i] = 1
  const radius = lumosActive.value ? Math.max(visionRadius.value, lumosRadius.value) : visionRadius.value
  for (let y = 0; y < m.height; y++) {
    for (let x = 0; x < m.width; x++) {
      if (Math.abs(x - g.pos.x) + Math.abs(y - g.pos.y) <= radius) vis[idx(m, x, y)] = 2
    }
  }
  return vis
})

const cells = computed(() => {
  const m = maze.value
  const out: { x: number; y: number; v: number; walls: number }[] = []
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) out.push({ x, y, v: visibility.value[idx(m, x, y)]!, walls: m.walls[idx(m, x, y)]! })
  return out
})

const pathCells = computed(() => (teacherMode.value ? shortestPath(maze.value, game.value.distToExit, game.value.pos).slice(1, -1) : []))
const exitVisible = computed(() => visibility.value[idx(maze.value, maze.value.exit.x, maze.value.exit.y)] === 2)
const elapsed = computed(() => {
  void now.value
  return game.value.elapsed()
})
const radarRadius = computed(() => {
  if (!radar.value) return 0
  return Math.min(1, (now.value - radar.value.at) / 1400) * CELL * 4
})

function wallLines(c: { x: number; y: number; walls: number }) {
  const x0 = c.x * CELL
  const y0 = c.y * CELL
  const l: [number, number, number, number][] = []
  if (c.walls & 1) l.push([x0, y0, x0 + CELL, y0])
  if (c.walls & 2) l.push([x0 + CELL, y0, x0 + CELL, y0 + CELL])
  if (c.walls & 4) l.push([x0, y0 + CELL, x0 + CELL, y0 + CELL])
  if (c.walls & 8) l.push([x0, y0, x0, y0 + CELL])
  return l
}

const ARROW_ROT: Record<Dir, number> = { UP: -90, RIGHT: 0, DOWN: 90, LEFT: 180 }
const show = computed(() => appState.displayMode === 'show')
</script>

<template>
  <DemoShell :runner="runner" :mapping="mapping" :virtual-device-name="vdev?.device.name">
    <template #status>
      <span class="chip" :class="game.phase === 'playing' ? 'ok' : game.phase === 'won' ? 'accent' : ''">
        {{ { ready: '準備開始', playing: '遊戲中', paused: '已暫停', won: '已通關' }[game.phase] }}
      </span>
      <span v-if="muted" class="chip warn" title="剛送出會讓蜂鳴器發聲的指令，暫停咒語辨識避免誤觸發">咒語辨識暫停中</span>
    </template>

    <template #controls>
      <label class="check small"><input v-model="teacherMode" type="checkbox" data-testid="teacher-mode" />老師觀察模式</label>
      <button v-if="game.phase !== 'playing' && game.phase !== 'won'" class="btn sm primary" type="button" data-testid="game-start" @click="startGame">
        <AppIcon name="play" :size="14" />{{ game.phase === 'paused' ? '繼續' : '開始遊戲' }}
      </button>
      <button v-if="game.phase === 'playing'" class="btn sm" type="button" @click="pauseGame"><AppIcon name="pause" :size="14" />暫停</button>
      <button class="btn sm" type="button" data-testid="game-reset" @click="resetGame"><AppIcon name="reset" :size="14" />重新開始</button>
    </template>

    <div class="maze-wrap">
      <div class="hud tabular">
        <div><span>時間</span><b>{{ duration(elapsed) }}</b></div>
        <div><span>步數</span><b>{{ game.moves }}</b></div>
        <div><span>撞牆</span><b>{{ game.collisions }}</b></div>
        <div class="spell lumos">
          <span>Lumos</span><b>{{ game.lumosCount }}</b>
          <em>{{ gate.cooldownLeft('lumos', now) > 0 ? `冷卻 ${(gate.cooldownLeft('lumos', now) / 1000).toFixed(1)}s` : '可施放' }}</em>
        </div>
        <div class="spell revelio">
          <span>Revelio</span><b>{{ game.revelioCount }}</b>
          <em>{{ gate.cooldownLeft('revelio', now) > 0 ? `冷卻 ${(gate.cooldownLeft('revelio', now) / 1000).toFixed(1)}s` : '可施放' }}</em>
        </div>
        <div v-if="radar"><span>雷達距離</span><b>{{ radar.distance }} 步</b></div>
      </div>

      <div class="board" :class="{ bump: bumping }">
        <svg
          :viewBox="`-4 -4 ${maze.width * CELL + 8} ${maze.height * CELL + 8}`"
          class="maze-svg"
          role="img"
          :aria-label="`迷宮 ${maze.width}×${maze.height}，玩家位置 (${game.pos.x}, ${game.pos.y})`"
        >
          <defs>
            <radialGradient id="glow">
              <stop offset="0%" stop-color="#fff6c8" stop-opacity="0.95" />
              <stop offset="60%" stop-color="#ffd76a" stop-opacity="0.35" />
              <stop offset="100%" stop-color="#ffd76a" stop-opacity="0" />
            </radialGradient>
          </defs>
          <rect :width="maze.width * CELL" :height="maze.height * CELL" class="floor" />
          <!-- 格子 -->
          <rect
            v-for="c in cells"
            :key="`c${c.x}-${c.y}`"
            :x="c.x * CELL"
            :y="c.y * CELL"
            :width="CELL"
            :height="CELL"
            :class="['cell', `v${c.v}`]"
          />
          <!-- 老師模式：最短路徑 -->
          <rect v-for="p in pathCells" :key="`p${p.x}-${p.y}`" :x="p.x * CELL + 14" :y="p.y * CELL + 14" width="12" height="12" rx="3" class="path" />
          <!-- 牆壁 -->
          <template v-for="c in cells" :key="`w${c.x}-${c.y}`">
            <template v-if="c.v > 0">
              <line v-for="(l, i) in wallLines(c)" :key="i" :x1="l[0]" :y1="l[1]" :x2="l[2]" :y2="l[3]" :class="['wall', `v${c.v}`]" />
            </template>
          </template>
          <!-- 出口 -->
          <g v-if="exitVisible" :transform="`translate(${maze.exit.x * CELL + CELL / 2}, ${maze.exit.y * CELL + CELL / 2})`">
            <rect x="-13" y="-13" width="26" height="26" rx="5" class="exit" />
            <text y="5" text-anchor="middle" class="exit-text">出口</text>
          </g>
          <!-- Lumos 光暈 -->
          <circle
            v-if="lumosActive"
            :cx="game.pos.x * CELL + CELL / 2"
            :cy="game.pos.y * CELL + CELL / 2"
            :r="CELL * 2.6"
            fill="url(#glow)"
            class="lumos-glow"
          />
          <!-- Revelio 雷達 -->
          <circle
            v-if="radarActive"
            :cx="game.pos.x * CELL + CELL / 2"
            :cy="game.pos.y * CELL + CELL / 2"
            :r="radarRadius"
            class="radar"
          />
          <!-- 玩家 -->
          <g :transform="`translate(${game.pos.x * CELL + CELL / 2}, ${game.pos.y * CELL + CELL / 2})`" class="player-g">
            <circle r="11" class="player" />
            <circle r="4" class="player-core" />
            <g v-if="lumosActive && hintDir" :transform="`rotate(${ARROW_ROT[hintDir]})`">
              <path d="M16 -7 L30 0 L16 7 Z" class="hint-arrow" />
            </g>
          </g>
        </svg>

        <div v-if="game.phase === 'ready'" class="overlay cover" data-testid="maze-cover">
          <h2>魔法迷宮</h2>
          <p>傾斜 micro:bit 移動，念出 <b>Lumos</b> 照亮道路、<b>Revelio</b> 啟動雷達。</p>
          <button class="btn primary lg" type="button" @click="startGame"><AppIcon name="play" />開始遊戲</button>
        </div>
        <div v-else-if="game.phase === 'paused'" class="overlay cover">
          <h2>已暫停</h2>
          <button class="btn primary lg" type="button" @click="startGame"><AppIcon name="play" />繼續</button>
        </div>
        <div v-else-if="game.phase === 'won'" class="overlay won" data-testid="maze-won">
          <h2>成功逃出迷宮！</h2>
          <p class="tabular">時間 {{ duration(elapsed) }} · {{ game.moves }} 步 · 撞牆 {{ game.collisions }} 次 · Lumos {{ game.lumosCount }} 次 · Revelio {{ game.revelioCount }} 次</p>
          <button class="btn primary lg" type="button" @click="resetGame"><AppIcon name="reset" />再玩一次</button>
        </div>
      </div>

      <div v-if="lumosActive && hintDir" class="banner lumos">Lumos！下一步往「{{ DIR_LABEL[hintDir] }}」</div>
      <div v-else-if="radarActive && radar" class="banner revelio">Revelio！出口還有 {{ radar.distance }} 步</div>

      <ul v-if="!show" class="events small">
        <li v-for="(e, i) in events.slice(0, 6)" :key="i" :class="e.tone"><span class="muted tabular">{{ shortTime(e.t) }}</span> {{ e.text }}</li>
        <li v-if="events.length === 0" class="muted">傾斜 micro:bit（MOVE:UP / DOWN / LEFT / RIGHT）開始探索。</li>
      </ul>
    </div>

    <template #settings>
      <div class="field">
        <label class="field-label">迷宮大小</label>
        <select v-model="size" class="select">
          <option value="small">小（7×7）</option>
          <option value="medium">中（9×9）</option>
          <option value="large">大（12×12）</option>
        </select>
      </div>
      <ThresholdControl v-model="cooldownSec" label="咒語冷卻時間" :min="0.5" :max="6" :step="0.5" unit="seconds" />
      <ThresholdControl v-model="muteMs" label="蜂鳴器後暫停辨識" :min="0" :max="4000" :step="100" unit="ms" hint="送出 COLLISION / LUMOS / RADAR / WIN 後暫停咒語辨識，避免蜂鳴器聲音觸發咒語。" />
      <ThresholdControl v-model="moveIntervalMs" label="移動最短間隔" :min="0" :max="800" :step="10" unit="ms" />
      <ThresholdControl v-model="lumosSec" label="Lumos 照明時間" :min="1" :max="10" :step="1" unit="seconds" />
      <fieldset class="field cover-settings">
        <legend class="field-label">遮擋設定（玩家能看到多少迷宮）</legend>
        <label class="field-label small" for="maze-vision">平時視野</label>
        <select id="maze-vision" v-model.number="visionRadius" class="select" data-testid="maze-vision">
          <option :value="0">完全遮蔽：只看得到自己所在的格子</option>
          <option :value="1">旁邊一格（預設）</option>
          <option :value="2">旁邊兩格</option>
          <option :value="3">旁邊三格</option>
          <option :value="-1">不遮擋：顯示整個迷宮（僅供測試）</option>
        </select>
        <label class="field-label small" for="maze-lumos-radius">Lumos 照明範圍</label>
        <select id="maze-lumos-radius" v-model.number="lumosRadius" class="select">
          <option :value="0">不照亮，只顯示方向箭頭</option>
          <option :value="1">一格</option>
          <option :value="2">兩格（預設）</option>
          <option :value="3">三格</option>
          <option :value="4">四格</option>
        </select>
        <label class="check small"><input v-model="rememberPath" type="checkbox" data-testid="maze-remember" />顯示走過的路（關閉後走過的地方會再變黑）</label>
        <p class="small muted">遊戲開始前與暫停時，迷宮會完全遮住。「老師觀察模式」會顯示整個迷宮與最短路徑，展示時請勿讓玩家看到。</p>
      </fieldset>
    </template>

    <template #device>
      <div v-if="vdev" class="vdev">
        <div class="row">
          <span class="small">LED：</span>
          <b class="mono">{{ vdev.ui.led ? (vdev.ui.led === 'WIN' ? '★' : DIR_LABEL[vdev.ui.led as Dir] ?? vdev.ui.led) : '—' }}</b>
          <span class="small">蜂鳴器：</span><b class="small">{{ vdev.ui.buzzer || '—' }}</b>
        </div>
        <div class="pad">
          <span />
          <button class="btn sm" type="button" data-testid="sim-move-up" @click="simMove('UP')"><AppIcon name="arrow-up" :size="14" /></button>
          <span />
          <button class="btn sm" type="button" data-testid="sim-move-left" @click="simMove('LEFT')"><AppIcon name="arrow-left" :size="14" /></button>
          <button class="btn sm" type="button" data-testid="sim-move-down" @click="simMove('DOWN')"><AppIcon name="arrow-down" :size="14" /></button>
          <button class="btn sm" type="button" data-testid="sim-move-right" @click="simMove('RIGHT')"><AppIcon name="arrow-right" :size="14" /></button>
        </div>
        <p class="small muted">也可以用鍵盤方向鍵模擬傾斜（送出 MOVE:方向）。</p>
      </div>
    </template>
  </DemoShell>
</template>

<style scoped>
.maze-wrap {
  display: grid;
  gap: 12px;
  padding: 14px;
}

.hud {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.hud > div {
  display: grid;
  min-width: 78px;
  padding: 6px 12px;
  border-radius: var(--radius);
  background: var(--surface-2);
}

.hud span {
  font-size: 0.72rem;
  color: var(--text-3);
  font-weight: 700;
}

.hud b {
  font-size: 1.2rem;
}

.hud em {
  font-style: normal;
  font-size: 0.72rem;
  color: var(--text-3);
}

.hud .spell {
  border-left: 3px solid var(--accent);
}

.hud .revelio {
  border-left-color: #38bdf8;
}

.board {
  position: relative;
  border-radius: var(--radius-l);
  overflow: hidden;
  background: #0a0818;
  display: grid;
  place-items: center;
  padding: 12px;
  transition: box-shadow 0.15s;
}

.board.bump {
  box-shadow: inset 0 0 0 4px #ff5a5a;
}

.maze-svg {
  width: 100%;
  max-height: calc(100vh - 360px);
  min-height: 360px;
}

.floor {
  fill: #0d0b1f;
}

.cell.v0 {
  fill: #07060f;
}

.cell.v1 {
  fill: #17142e;
}

.cell.v2 {
  fill: #2a2452;
}

.path {
  fill: #ffd76a;
  opacity: 0.55;
}

.wall {
  stroke-linecap: round;
  stroke-width: 4;
}

.wall.v1 {
  stroke: #4b4380;
}

.wall.v2 {
  stroke: #b7a8ff;
}

.exit {
  fill: #22c55e;
}

.exit-text {
  fill: #052e14;
  font-size: 10px;
  font-weight: 800;
}

.player {
  fill: var(--accent);
  stroke: #fff;
  stroke-width: 2.5;
}

.player-core {
  fill: #fff;
}

.player-g {
  transition: transform 0.12s ease-out;
}

.hint-arrow {
  fill: #ffd76a;
  stroke: #fff6c8;
  stroke-width: 1.5;
}

.lumos-glow {
  pointer-events: none;
  mix-blend-mode: screen;
}

.radar {
  fill: none;
  stroke: #38bdf8;
  stroke-width: 3;
  opacity: 0.8;
}

.overlay {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 12px;
  text-align: center;
  color: #fff;
  background: rgb(8 6 20 / 72%);
  backdrop-filter: blur(2px);
  padding: 24px;
}

/* 開始前與暫停時完全遮住迷宮，避免玩家先看到路線 */
.overlay.cover {
  background: #08061a;
  backdrop-filter: none;
}

.cover-settings {
  display: grid;
  gap: 6px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 10px 12px;
  margin: 0;
}

.cover-settings legend {
  padding: 0 4px;
}

.overlay h2 {
  font-size: 2rem;
}

.overlay.won h2 {
  color: #ffd76a;
}

.banner {
  text-align: center;
  font-weight: 800;
  font-size: 1.15rem;
  padding: 8px;
  border-radius: var(--radius);
}

.banner.lumos {
  background: color-mix(in srgb, #ffd76a 25%, transparent);
}

.banner.revelio {
  background: color-mix(in srgb, #38bdf8 22%, transparent);
}

.events {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 2px;
}

.events .err {
  color: var(--err);
}

.events .ok {
  color: var(--ok);
}

.events .accent {
  color: var(--accent);
}

.vdev {
  display: grid;
  gap: 8px;
}

.pad {
  display: grid;
  grid-template-columns: repeat(3, 40px);
  gap: 4px;
}
</style>
