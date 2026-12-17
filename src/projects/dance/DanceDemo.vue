<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, triggerRef, watch } from 'vue'
import type { ProjectConfig } from '@/types/project'
import { useAIRunner } from '@/composables/useAIRunner'
import { useClassMapping } from '@/composables/useClassMapping'
import { useSerial } from '@/composables/useSerial'
import { useVirtualDevice } from '@/composables/useVirtualDevice'
import { useDemoSetting } from '@/stores/projectSettings'
import DemoShell from '@/components/DemoShell.vue'
import AppIcon from '@/components/AppIcon.vue'
import { DanceGame, DIFFICULTY, PAD_LABEL, POSE_LABEL, POSE_ROLES, parsePad, type Difficulty, type Pad, type PoseRole } from './logic'
import { createDanceVirtualDevice } from './virtualDevice'

const props = defineProps<{ project: ProjectConfig }>()
const runner = useAIRunner(props.project)
const mapping = useClassMapping(props.project)
const { send, onMessage } = useSerial()

const difficulty = useDemoSetting<Difficulty>(runner.settings, 'difficulty', 'normal')
const game = shallowRef(new DanceGame(difficulty.value))
const now = ref(Date.now())

function flush() {
  for (const line of game.value.drain()) send(line, { source: 'app' })
  triggerRef(game)
}

function start() {
  game.value = new DanceGame(difficulty.value)
  game.value.start()
  if (runner.slot.status === 'ready' && !runner.running.value) void runner.start()
  flush()
}

function stop() {
  game.value.stop()
  flush()
}

const currentPose = computed<PoseRole | null>(() => {
  const top = runner.frame.value?.top
  if (!top || top.probability < runner.settings.threshold) return null
  const role = mapping.role(top.className)
  return POSE_ROLES.includes(role as PoseRole) ? (role as PoseRole) : null
})

watch(runner.frame, () => {
  game.value.onPose(currentPose.value)
  flush()
})

onMessage((msg) => {
  const p = parsePad(msg.command, msg.args)
  if (!p) return
  game.value.onPad(p.pad, p.down)
  flush()
})

let timer: ReturnType<typeof setInterval> | null = null
onMounted(() => {
  timer = setInterval(() => {
    now.value = Date.now()
    const g = game.value
    if (g.phase === 'countdown' || g.phase === 'playing') {
      g.tick(now.value)
      flush()
    }
  }, 50)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
})
onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  if (game.value.phase === 'playing' || game.value.phase === 'countdown') {
    game.value.stop()
    flush()
  }
})

// ───── 虛擬 micro:bit ─────
const vdev = shallowRef<ReturnType<typeof createDanceVirtualDevice> | null>(null)
useVirtualDevice(props.project, (emit) => {
  vdev.value = createDanceVirtualDevice(emit)
  return vdev.value.device
})

const KEY_PAD: Record<string, Pad> = { ArrowLeft: 'LEFT', a: 'LEFT', A: 'LEFT', ArrowRight: 'RIGHT', l: 'RIGHT', L: 'RIGHT' }
function keyAllowed(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null
  return runner.sim.deviceEnabled && vdev.value && !(t && ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))
}
function onKeyDown(e: KeyboardEvent) {
  const pad = KEY_PAD[e.key]
  if (!pad || e.repeat || !keyAllowed(e)) return
  e.preventDefault()
  vdev.value!.setPad(pad, true)
}
function onKeyUp(e: KeyboardEvent) {
  const pad = KEY_PAD[e.key]
  if (!pad || !keyAllowed(e)) return
  vdev.value!.setPad(pad, false)
}

// ───── 顯示 ─────
const g = computed(() => game.value)
const step = computed(() => g.value.current)
const windowLeft = computed(() => {
  if (g.value.phase !== 'playing' || g.value.stepState !== 'active') return 0
  return Math.max(0, (g.value.stateUntil - now.value) / g.value.config.windowMs)
})
const countdown = computed(() => Math.max(1, Math.ceil((g.value.countdownUntil - now.value) / 1000)))
const feedbackVisible = computed(() => !!g.value.feedback && now.value - g.value.feedback.at < 900)
const poseMatch = computed(() => !!step.value && currentPose.value === step.value.pose && g.value.stepState === 'active')

/** 簡單的火柴人姿勢圖 */
const FIGURE: Record<PoseRole, string> = {
  raise: 'M50 30 L50 70 M50 70 L35 100 M50 70 L65 100 M50 40 L35 8 M50 40 L65 8',
  tpose: 'M50 30 L50 70 M50 70 L35 100 M50 70 L65 100 M50 40 L14 40 M50 40 L86 40',
  headhold: 'M50 30 L50 70 M50 70 L35 100 M50 70 L65 100 M50 40 L30 30 L40 14 M50 40 L70 30 L60 14',
}
</script>

<template>
  <DemoShell :runner="runner" :mapping="mapping" :virtual-device-name="vdev?.device.name">
    <template #status>
      <span class="chip" :class="g.padDown.LEFT ? 'ok' : ''" data-testid="pad-left"><span class="dot" />左踏板{{ g.padDown.LEFT ? '踩下' : '放開' }}</span>
      <span class="chip" :class="g.padDown.RIGHT ? 'ok' : ''" data-testid="pad-right"><span class="dot" />右踏板{{ g.padDown.RIGHT ? '踩下' : '放開' }}</span>
    </template>
    <template #controls>
      <select v-model="difficulty" class="select" :disabled="g.phase === 'playing' || g.phase === 'countdown'" aria-label="難度">
        <option v-for="(d, k) in DIFFICULTY" :key="k" :value="k">{{ d.label }}（{{ d.windowMs / 1000 }} 秒／拍，{{ d.steps }} 拍）</option>
      </select>
      <button v-if="g.phase === 'idle' || g.phase === 'finished'" class="btn sm primary" type="button" data-testid="dance-start" @click="start">
        <AppIcon name="play" :size="14" />開始遊戲
      </button>
      <button v-else class="btn sm" type="button" @click="stop"><AppIcon name="stop" :size="14" />結束</button>
    </template>

    <div class="dance">
      <div class="hud tabular">
        <div><span>分數</span><b data-testid="dance-score">{{ g.score }}</b></div>
        <div><span>Combo</span><b>{{ g.combo }}</b></div>
        <div><span>正確</span><b class="ok">{{ g.correct }}</b></div>
        <div><span>錯誤</span><b class="err">{{ g.wrong }}</b></div>
        <div><span>進度</span><b>{{ Math.max(0, g.index + 1) }} / {{ g.steps.length || g.config.steps }}</b></div>
      </div>

      <div class="stage">
        <template v-if="step && (g.phase === 'playing')">
          <div class="target" :class="g.stepState">
            <div class="t-pose" :class="{ match: poseMatch }">
              <svg viewBox="0 0 100 110" width="150" height="165" aria-hidden="true">
                <circle cx="50" cy="20" r="10" class="fig-head" />
                <path :d="FIGURE[step.pose]" class="fig" />
              </svg>
              <div class="t-label">{{ POSE_LABEL[step.pose] }}</div>
              <div class="t-check small">{{ poseMatch ? '✓ 姿勢正確' : currentPose ? `目前：${POSE_LABEL[currentPose]}` : '等待姿勢…' }}</div>
            </div>
            <div class="t-plus">+</div>
            <div class="t-pad">
              <div class="pads">
                <div class="pad" :class="{ target: step.pad === 'LEFT', down: g.padDown.LEFT }">
                  <AppIcon name="arrow-left" :size="40" :stroke="3" /><span>左</span>
                </div>
                <div class="pad" :class="{ target: step.pad === 'RIGHT', down: g.padDown.RIGHT }">
                  <AppIcon name="arrow-right" :size="40" :stroke="3" /><span>右</span>
                </div>
              </div>
              <div class="t-label">踩{{ PAD_LABEL[step.pad] }}邊</div>
            </div>
          </div>
          <div class="window"><div class="window-fill" :style="{ width: `${windowLeft * 100}%` }" /></div>
        </template>

        <div v-if="feedbackVisible && g.feedback" class="feedback" :class="g.feedback.kind">
          {{ g.feedback.kind === 'correct' ? `正確！+${g.feedback.points}` : `錯誤：${g.feedback.text}` }}
        </div>

        <div v-if="g.phase === 'idle'" class="overlay">
          <h2>AI 體感跳舞機</h2>
          <p>每一拍要擺出指定姿勢，同時踩下指定踏板。姿勢、踏板、時間三個條件都正確才得分！</p>
          <button class="btn primary lg" type="button" @click="start"><AppIcon name="play" />開始遊戲</button>
        </div>
        <div v-else-if="g.phase === 'countdown'" class="overlay"><div class="cd tabular">{{ countdown }}</div></div>
        <div v-else-if="g.phase === 'finished'" class="overlay result" data-testid="dance-result">
          <div class="rank">{{ g.rank() }}</div>
          <h2>遊戲結束</h2>
          <div class="res-grid tabular">
            <div><span>分數</span><b>{{ g.score }}</b></div>
            <div><span>最高 Combo</span><b>{{ g.maxCombo }}</b></div>
            <div><span>正確</span><b>{{ g.correct }}</b></div>
            <div><span>錯誤</span><b>{{ g.wrong }}</b></div>
            <div><span>正確率</span><b>{{ Math.round(g.accuracy() * 100) }}%</b></div>
          </div>
          <button class="btn primary lg" type="button" @click="start"><AppIcon name="reset" />再玩一次</button>
        </div>
      </div>
    </div>

    <template #device>
      <div v-if="vdev" class="stack small">
        <div>LED：<b>{{ vdev.ui.target ? `${PAD_LABEL[vdev.ui.target]}邊亮` : '熄' }}</b>　結果：<b>{{ vdev.ui.result || '—' }}</b>　分數：<b>{{ vdev.ui.score }}</b></div>
        <div class="row">
          <button
            v-for="p in (['LEFT', 'RIGHT'] as Pad[])"
            :key="p"
            class="btn sm"
            :class="{ primary: vdev.ui.pads[p] }"
            type="button"
            :data-testid="`sim-pad-${p}`"
            @pointerdown="vdev.setPad(p, true)"
            @pointerup="vdev.setPad(p, false)"
            @pointerleave="vdev.setPad(p, false)"
          >
            按住＝踩{{ PAD_LABEL[p] }}踏板
          </button>
        </div>
        <p class="muted">鍵盤：<kbd>←</kbd>/<kbd>A</kbd> 左踏板、<kbd>→</kbd>/<kbd>L</kbd> 右踏板。</p>
      </div>
    </template>
  </DemoShell>
</template>

<style scoped>
.dance {
  display: grid;
  gap: 12px;
  padding: 16px;
}

.hud {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.hud > div {
  display: grid;
  min-width: 88px;
  padding: 6px 14px;
  border-radius: var(--radius);
  background: var(--surface-2);
}

.hud span {
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--text-3);
}

.hud b {
  font-size: 1.4rem;
}

.hud .ok {
  color: var(--ok);
}

.hud .err {
  color: var(--err);
}

.stage {
  position: relative;
  min-height: 420px;
  border-radius: var(--radius-l);
  background:
    radial-gradient(circle at 50% 0%, color-mix(in srgb, var(--accent) 28%, transparent), transparent 70%),
    #120a1c;
  color: #fff;
  display: grid;
  align-content: center;
  gap: 18px;
  padding: 24px;
  overflow: hidden;
}

.target {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  justify-items: center;
  gap: 12px;
  transition: opacity 0.2s;
}

.target.correct,
.target.wrong {
  opacity: 0.55;
}

.t-pose,
.t-pad {
  display: grid;
  justify-items: center;
  gap: 6px;
}

.fig {
  fill: none;
  stroke: #fff;
  stroke-width: 6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.fig-head {
  fill: #fff;
}

.t-pose.match .fig,
.t-pose.match .fig-head {
  stroke: #5ee7a4;
  fill: none;
}

.t-pose.match .fig-head {
  fill: #5ee7a4;
}

.t-label {
  font-size: 1.8rem;
  font-weight: 800;
}

.t-check {
  color: #c9c3e0;
}

.t-plus {
  font-size: 2.5rem;
  font-weight: 800;
  color: #c9c3e0;
}

.pads {
  display: flex;
  gap: 12px;
}

.pad {
  width: 110px;
  height: 110px;
  border-radius: 16px;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 4px;
  font-weight: 800;
  border: 3px solid rgb(255 255 255 / 20%);
  color: rgb(255 255 255 / 40%);
  transition: all 0.1s;
}

.pad.target {
  border-color: var(--accent);
  color: #fff;
  box-shadow: 0 0 24px color-mix(in srgb, var(--accent) 60%, transparent);
}

.pad.down {
  background: color-mix(in srgb, #5ee7a4 35%, transparent);
  border-color: #5ee7a4;
  color: #fff;
}

.window {
  height: 10px;
  border-radius: 6px;
  background: rgb(255 255 255 / 12%);
  overflow: hidden;
}

.window-fill {
  height: 100%;
  background: linear-gradient(90deg, #f43f5e, #f59e0b, #5ee7a4);
}

.feedback {
  position: absolute;
  top: 18px;
  left: 50%;
  transform: translateX(-50%);
  font-size: 1.6rem;
  font-weight: 800;
  padding: 6px 18px;
  border-radius: 999px;
}

.feedback.correct {
  background: #16a34a;
}

.feedback.wrong {
  background: #dc2626;
}

.overlay {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  text-align: center;
  gap: 12px;
  padding: 24px;
  background: rgb(10 5 18 / 78%);
}

.overlay h2 {
  font-size: 2rem;
}

.cd {
  font-size: 7rem;
  font-weight: 900;
  color: var(--accent);
}

.rank {
  font-size: 5rem;
  font-weight: 900;
  color: #ffd76a;
  line-height: 1;
}

.res-grid {
  display: grid;
  grid-template-columns: repeat(5, auto);
  gap: 18px;
}

.res-grid div {
  display: grid;
}

.res-grid span {
  font-size: 0.75rem;
  color: #c9c3e0;
}

.res-grid b {
  font-size: 1.6rem;
}
</style>
