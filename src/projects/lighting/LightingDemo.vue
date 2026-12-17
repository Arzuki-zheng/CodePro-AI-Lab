<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { ProjectConfig } from '@/types/project'
import { useAIRunner } from '@/composables/useAIRunner'
import { useClassMapping } from '@/composables/useClassMapping'
import { useSerial } from '@/composables/useSerial'
import { useVirtualDevice } from '@/composables/useVirtualDevice'
import { useDemoSetting } from '@/stores/projectSettings'
import { shortTime } from '@/utils/format'
import DemoShell from '@/components/DemoShell.vue'
import ThresholdControl from '@/components/ThresholdControl.vue'
import AppIcon from '@/components/AppIcon.vue'
import { LightingController, parseLightStatus, type LightCmd, type LightingOutput } from './logic'
import { createLightingVirtualDevice } from './virtualDevice'

const props = defineProps<{ project: ProjectConfig }>()
const runner = useAIRunner(props.project)
const mapping = useClassMapping(props.project)
const { send, onMessage, linkAvailable } = useSerial()

const restSec = useDemoSetting(runner.settings, 'restSec', 10)
const emptyTurnsOff = useDemoSetting(runner.settings, 'emptyTurnsOff', false)

const controller = new LightingController({
  threshold: runner.settings.threshold,
  restMs: restSec.value * 1000,
  emptyTurnsOff: emptyTurnsOff.value,
})
watch([() => runner.settings.threshold, restSec, emptyTurnsOff], () => {
  controller.options = { threshold: runner.settings.threshold, restMs: restSec.value * 1000, emptyTurnsOff: emptyTurnsOff.value }
})

const mode = ref(controller.mode)
const output = ref<LightingOutput>({ command: null, countdownMs: null, reason: '尚未開始' })
const confirmed = ref<LightCmd | null>(null)
const confirmedAt = ref<number | null>(null)
const lastSent = ref<{ cmd: LightCmd; at: number; manual: boolean; acked: boolean } | null>(null)
const lastFailed = ref<LightCmd | null>(null)
const history = ref<{ at: number; text: string; tone: string }[]>([])
const now = ref(Date.now())

const currentRole = computed(() => {
  const top = runner.frame.value?.top
  if (!top || top.probability < runner.settings.threshold) return null
  return mapping.role(top.className)
})
const ROLE_TEXT: Record<string, string> = { reading: '看書', computer: '使用電腦', resting: '趴下休息', empty: '無人' }

function log(text: string, tone = '') {
  history.value.unshift({ at: Date.now(), text, tone })
  history.value.splice(20)
}

function issue(cmd: LightCmd, manual: boolean) {
  const ok = send(`LIGHT:${cmd}`, { source: manual ? 'manual' : 'ai' })
  if (ok) {
    controller.markSent(cmd)
    lastSent.value = { cmd, at: Date.now(), manual, acked: false }
    lastFailed.value = null
    log(`${manual ? '手動' : 'AI 自動'}送出 LIGHT:${cmd}`, 'accent')
  } else {
    lastFailed.value = cmd
  }
}

function evaluate() {
  now.value = Date.now()
  const top = runner.frame.value?.top
  const out = controller.update({
    role: currentRole.value,
    probability: top?.probability ?? 0,
    aiActive: runner.running.value && runner.ageMs.value < 2000,
    linkOk: linkAvailable.value,
  })
  output.value = out
  if (out.command) issue(out.command, false)
}

onMessage((msg) => {
  const s = parseLightStatus(msg.command, msg.args)
  if (s) {
    confirmed.value = s
    confirmedAt.value = Date.now()
    log(`接收端確認：燈已${s === 'ON' ? '開' : '關'}`, 'ok')
    return
  }
  if (msg.command === 'ACK' && lastSent.value && msg.args.join(':') === `LIGHT:${lastSent.value.cmd}`) lastSent.value.acked = true
})

function manual(cmd: LightCmd) {
  controller.manual(cmd)
  mode.value = controller.mode
  issue(cmd, true)
}

function setAuto() {
  controller.setAuto()
  mode.value = controller.mode
  log('回到自動模式')
}

let timer: ReturnType<typeof setInterval> | null = null
onMounted(() => (timer = setInterval(evaluate, 200)))
onBeforeUnmount(() => timer && clearInterval(timer))

const vdev = shallowRef<ReturnType<typeof createLightingVirtualDevice> | null>(null)
useVirtualDevice(props.project, (emit) => {
  vdev.value = createLightingVirtualDevice(emit)
  return vdev.value.device
})

// ───── 顯示 ─────
const pending = computed(() => !!lastSent.value && (confirmedAt.value ?? 0) < lastSent.value.at)
const pendingLong = computed(() => pending.value && now.value - (lastSent.value?.at ?? 0) > 3000)
const lightOn = computed(() => confirmed.value === 'ON')
const countdownSec = computed(() => (output.value.countdownMs === null ? null : Math.ceil(output.value.countdownMs / 1000)))
const countdownRatio = computed(() => (output.value.countdownMs === null ? 0 : 1 - output.value.countdownMs / (restSec.value * 1000)))
</script>

<template>
  <DemoShell :runner="runner" :mapping="mapping" :virtual-device-name="vdev?.device.name">
    <template #status>
      <span class="chip" :class="confirmed === 'ON' ? 'ok' : confirmed === 'OFF' ? '' : 'warn'">
        燈光：{{ confirmed === null ? '尚未確認' : confirmed === 'ON' ? '開（已確認）' : '關（已確認）' }}
      </span>
      <span class="chip" :class="mode === 'manual' ? 'warn' : 'accent'">{{ mode === 'manual' ? '手動模式' : '自動模式' }}</span>
    </template>
    <template #controls>
      <button class="btn sm" type="button" data-testid="light-on" @click="manual('ON')"><AppIcon name="bulb" :size="14" />手動開燈</button>
      <button class="btn sm" type="button" data-testid="light-off" @click="manual('OFF')">手動關燈</button>
      <button class="btn sm" type="button" :disabled="mode === 'auto'" @click="setAuto">回到自動模式</button>
    </template>

    <div class="light">
      <div class="room-wrap">
        <svg viewBox="0 0 640 330" class="room" :class="{ on: lightOn, unknown: confirmed === null }" role="img" :aria-label="`教室燈光${confirmed === null ? '尚未確認' : lightOn ? '開' : '關'}`">
          <rect x="0" y="0" width="640" height="330" class="wall" />
          <rect x="0" y="262" width="640" height="68" class="floor" />
          <rect x="470" y="70" width="120" height="90" rx="4" class="window" />
          <!-- 燈 -->
          <g v-for="i in 3" :key="i" :transform="`translate(${i * 160}, 0)`">
            <polygon points="-70,40 70,40 150,262 -150,262" class="beam" />
            <rect x="-48" y="22" width="96" height="16" rx="5" class="lamp" />
          </g>
          <!-- 桌椅與學生 -->
          <rect x="190" y="200" width="260" height="14" rx="3" class="desk" />
          <rect x="205" y="214" width="10" height="48" class="desk-leg" />
          <rect x="425" y="214" width="10" height="48" class="desk-leg" />
          <g v-if="currentRole && currentRole !== 'empty'" class="student">
            <circle :cx="320" :cy="currentRole === 'resting' ? 186 : 140" r="22" class="head" />
            <rect v-if="currentRole !== 'resting'" x="296" y="160" width="48" height="42" rx="12" class="body" />
            <rect v-else x="270" y="190" width="100" height="14" rx="7" class="body" />
            <rect v-if="currentRole === 'reading'" x="335" y="186" width="54" height="14" rx="2" class="book" />
            <rect v-if="currentRole === 'computer'" x="350" y="160" width="60" height="40" rx="3" class="laptop" />
          </g>
          <text v-if="confirmed === null" x="320" y="120" text-anchor="middle" class="unknown-q">?</text>
        </svg>
        <div class="state-card">
          <div class="sc-label">AI 判斷的狀態</div>
          <div class="sc-value">{{ currentRole ? ROLE_TEXT[currentRole] ?? currentRole : '信心不足／未判斷' }}</div>
          <div class="small muted">{{ output.reason }}</div>
        </div>
        <div v-if="countdownSec !== null" class="countdown" data-testid="light-countdown">
          <svg viewBox="0 0 80 80" width="86" height="86">
            <circle cx="40" cy="40" r="34" class="cd-track" />
            <circle cx="40" cy="40" r="34" class="cd-fill" :style="{ strokeDashoffset: `${213.6 * (1 - countdownRatio)}` }" />
          </svg>
          <div class="cd-text tabular"><b>{{ countdownSec }}</b><span>秒後關燈</span></div>
        </div>
      </div>

      <div v-if="pending && lastSent" class="notice" :class="pendingLong ? 'warn' : ''">
        <AppIcon name="send" :size="16" />
        已送出 LIGHT:{{ lastSent.cmd }}{{ lastSent.acked ? '（micro:bit A 已收到 ACK）' : '' }}，
        {{ pendingLong ? '尚未收到接收端 LIGHT_STATUS 確認，燈光實際狀態未知。' : '等待接收端確認…' }}
      </div>
      <div v-else-if="lastFailed" class="notice warn"><AppIcon name="alert" :size="16" />micro:bit 未連線：LIGHT:{{ lastFailed }} 沒有送出。</div>

      <p class="notice small"><AppIcon name="alert" :size="16" />安全：開發與展示一律使用低電壓 LED 模擬燈光，不可自行連接市電。</p>

      <ul class="hist small">
        <li v-for="(h, i) in history.slice(0, 6)" :key="i" :class="h.tone"><span class="muted tabular">{{ shortTime(h.at) }}</span> {{ h.text }}</li>
      </ul>
    </div>

    <template #settings>
      <ThresholdControl v-model="restSec" label="休息判定時間" :min="3" :max="120" :step="1" unit="seconds" hint="連續辨識為「趴下休息」達到這個秒數才會關燈。" />
      <label class="check small"><input v-model="emptyTurnsOff" type="checkbox" />「無人」也倒數關燈</label>
    </template>

    <template #device>
      <div v-if="vdev" class="stack small">
        <div>接收端 B 的燈：<b>{{ vdev.ui.light === 'ON' ? '開' : '關' }}</b></div>
        <label class="check"><input v-model="vdev.ui.receiverOffline" type="checkbox" />模擬「B 沒有回應」（Radio 斷線）</label>
        <label class="field">Radio 延遲（ms）<input v-model.number="vdev.ui.radioDelayMs" type="number" min="0" max="5000" class="input" /></label>
      </div>
    </template>
  </DemoShell>
</template>

<style scoped>
.light {
  display: grid;
  gap: 12px;
  padding: 16px;
}

.room-wrap {
  position: relative;
}

.room {
  width: 100%;
  border-radius: var(--radius-l);
  display: block;
}

.wall {
  fill: #1b2133;
  transition: fill 0.6s;
}

.room.on .wall {
  fill: #fdf6e3;
}

.floor {
  fill: #2a2f3f;
  transition: fill 0.6s;
}

.room.on .floor {
  fill: #e6d3b3;
}

.window {
  fill: #2b3a5c;
}

.room.on .window {
  fill: #bfdbfe;
}

.beam {
  fill: #ffe9a3;
  opacity: 0;
  transition: opacity 0.6s;
}

.room.on .beam {
  opacity: 0.35;
}

.lamp {
  fill: #4b5266;
  transition: fill 0.4s;
}

.room.on .lamp {
  fill: #fff3c4;
  filter: drop-shadow(0 0 10px #ffd76a);
}

.room.unknown .lamp {
  fill: #6b7280;
  stroke: #9ca3af;
  stroke-dasharray: 4 3;
}

.desk {
  fill: #8b5e34;
}

.desk-leg {
  fill: #6b4423;
}

.head {
  fill: #f4c7a1;
}

.body {
  fill: var(--accent);
}

.book {
  fill: #3b82f6;
}

.laptop {
  fill: #94a3b8;
}

.unknown-q {
  font-size: 64px;
  font-weight: 800;
  fill: #9ca3af;
}

.state-card {
  position: absolute;
  left: 14px;
  top: 14px;
  padding: 10px 14px;
  border-radius: var(--radius);
  background: color-mix(in srgb, var(--surface) 90%, transparent);
  box-shadow: var(--shadow);
  max-width: 60%;
}

.sc-label {
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--text-3);
}

.sc-value {
  font-size: 1.4rem;
  font-weight: 800;
  color: var(--accent);
}

.countdown {
  position: absolute;
  right: 14px;
  top: 14px;
  display: grid;
  place-items: center;
}

.countdown svg {
  transform: rotate(-90deg);
}

.cd-track {
  fill: color-mix(in srgb, var(--surface) 90%, transparent);
  stroke: var(--surface-3);
  stroke-width: 8;
}

.cd-fill {
  fill: none;
  stroke: var(--accent);
  stroke-width: 8;
  stroke-linecap: round;
  stroke-dasharray: 213.6;
  transition: stroke-dashoffset 0.2s linear;
}

.cd-text {
  position: absolute;
  display: grid;
  justify-items: center;
  line-height: 1.1;
}

.cd-text b {
  font-size: 1.5rem;
}

.cd-text span {
  font-size: 0.62rem;
  color: var(--text-2);
}

.hist {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 2px;
}

.hist .ok {
  color: var(--ok);
}

.hist .accent {
  color: var(--accent);
}
</style>
