<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { ProjectConfig } from '@/types/project'
import { useAIRunner } from '@/composables/useAIRunner'
import { useClassMapping } from '@/composables/useClassMapping'
import { useSerial } from '@/composables/useSerial'
import { useVirtualDevice } from '@/composables/useVirtualDevice'
import { useDemoSetting } from '@/stores/projectSettings'
import { appState } from '@/stores/app'
import { ackTarget } from '@/utils/protocol'
import { percent, shortTime } from '@/utils/format'
import type { StableResult } from '@/utils/stableDetector'
import DemoShell from '@/components/DemoShell.vue'
import ThresholdControl from '@/components/ThresholdControl.vue'
import AppIcon from '@/components/AppIcon.vue'
import PlateOcrPanel from '@/components/PlateOcrPanel.vue'
import { PLATE_UNKNOWN } from '@/ai/builtin/plateText'
import { PlateGateController, parseGate, type GateStatus, type PlateDecision } from './logic'
import { createParkingVirtualDevice } from './virtualDevice'

const props = defineProps<{ project: ProjectConfig }>()
const runner = useAIRunner(props.project)
const builtinOcr = computed(() => runner.slot.source?.type === 'builtin' && runner.slot.source.name === 'plate-ocr')
const mapping = useClassMapping(props.project)
const { send, onMessage, linkAvailable } = useSerial()

// ───── 設定 ─────
const holdMs = useDemoSetting(runner.settings, 'holdMs', 1200)
const leaveMs = useDemoSetting(runner.settings, 'leaveMs', 1500)
const cooldownSec = useDemoSetting(runner.settings, 'cooldownSec', 8)
const allowed = useDemoSetting<string[]>(runner.settings, 'allowed', [])
const enabled = ref(true)

const backgroundClasses = computed(() => mapping.mapping.value.background ?? [])
const plates = computed(() => mapping.labels.value.filter((l) => !backgroundClasses.value.includes(l)))
const isBackground = (c: string) => backgroundClasses.value.includes(c)
// 「未登記車牌」永遠拒絕，不能加入允許名單
const allowablePlates = computed(() => plates.value.filter((p) => p !== PLATE_UNKNOWN))
const isAllowed = (c: string) => c !== PLATE_UNKNOWN && allowed.value.includes(c)

const controller = new PlateGateController({
  threshold: runner.settings.threshold,
  holdMs: holdMs.value,
  leaveMs: leaveMs.value,
  cooldownMs: cooldownSec.value * 1000,
})
watch([() => runner.settings.threshold, holdMs, leaveMs, cooldownSec], () =>
  controller.setOptions({ threshold: runner.settings.threshold, holdMs: holdMs.value, leaveMs: leaveMs.value, cooldownMs: cooldownSec.value * 1000 }),
)

// ───── 狀態 ─────
interface LogRow {
  id: number
  at: number
  plate: string
  probability: number | null
  action: 'ALLOW' | 'DENY' | 'OPEN' | 'CLOSE' | 'RESET'
  manual: boolean
  sent: boolean
  ack: boolean
  simulated: boolean
}
const candidate = ref<StableResult | null>(null)
const lastDecision = ref<PlateDecision | null>(null)
const gate = ref<GateStatus>('unknown')
const gateReportedAt = ref<number | null>(null)
const records = ref<LogRow[]>([])
const now = ref(Date.now())
let rowId = 0

function issue(action: LogRow['action'], plate: string, probability: number | null, manual: boolean, simulated = false) {
  const sent = send(action, { source: manual ? 'manual' : 'ai' })
  records.value.unshift({ id: ++rowId, at: Date.now(), plate, probability, action, manual, sent, ack: false, simulated })
  records.value.splice(50)
}

watch(runner.frame, (frame) => {
  if (!enabled.value) return
  const { candidate: c, decision } = controller.update(frame?.top ?? null, isBackground, isAllowed)
  candidate.value = c
  if (decision) {
    lastDecision.value = decision
    issue(decision.allowed ? 'ALLOW' : 'DENY', decision.plate, decision.probability, false, frame?.source === 'simulation')
  }
})

onMessage((msg) => {
  const g = parseGate(msg.command, msg.args)
  if (g) {
    gate.value = g
    gateReportedAt.value = Date.now()
    return
  }
  const target = ackTarget(msg)
  if (target) {
    const row = records.value.find((r) => r.action === target && r.sent && !r.ack)
    if (row) row.ack = true
  }
})

function manual(action: 'OPEN' | 'CLOSE' | 'RESET') {
  issue(action, '（手動）', null, true)
  if (action === 'RESET') {
    controller.reset()
    lastDecision.value = null
  }
}

function clearRecords() {
  records.value = []
}

let clock: ReturnType<typeof setInterval> | null = null
onMounted(() => (clock = setInterval(() => (now.value = Date.now()), 200)))
onBeforeUnmount(() => clock && clearInterval(clock))

// ───── 虛擬 micro:bit ─────
const vdev = shallowRef<ReturnType<typeof createParkingVirtualDevice> | null>(null)
useVirtualDevice(props.project, (emit) => {
  vdev.value = createParkingVirtualDevice(emit)
  return vdev.value.device
})

// ───── 畫面 ─────
const show = computed(() => appState.displayMode === 'show')
const decisionFresh = computed(() => !!lastDecision.value && now.value - lastDecision.value.at < 6000)
const lastRow = computed(() => records.value[0] ?? null)
const awaitingGate = computed(() => {
  const r = lastRow.value
  if (!r || !r.sent || (r.action !== 'ALLOW' && r.action !== 'OPEN')) return false
  return gate.value !== 'open' && now.value - r.at < 5000 && (gateReportedAt.value ?? 0) < r.at
})
const stability = computed(() => (candidate.value ? Math.min(1, candidate.value.heldMs / holdMs.value) : 0))
const carPlate = computed(() => candidate.value?.className ?? (decisionFresh.value ? lastDecision.value?.plate : null) ?? null)

function toggleAllowed(p: string) {
  allowed.value = allowed.value.includes(p) ? allowed.value.filter((x) => x !== p) : [...allowed.value, p]
}
</script>

<template>
  <DemoShell :runner="runner" :mapping="mapping" :virtual-device-name="vdev?.device.name">
    <template #status>
      <span class="chip" :class="gate === 'open' ? 'ok' : gate === 'closed' ? '' : 'warn'">
        閘門：{{ gate === 'open' ? '開啟（micro:bit 回報）' : gate === 'closed' ? '關閉（micro:bit 回報）' : '尚未回報' }}
      </span>
    </template>
    <template #controls>
      <label class="check small"><input v-model="enabled" type="checkbox" />AI 自動判斷</label>
      <button class="btn sm" type="button" data-testid="gate-open" @click="manual('OPEN')">手動開門</button>
      <button class="btn sm" type="button" data-testid="gate-close" @click="manual('CLOSE')">手動關門</button>
      <button class="btn sm" type="button" @click="manual('RESET')"><AppIcon name="reset" :size="14" />重置</button>
    </template>

    <div class="park">
      <div class="decision" :class="decisionFresh ? (lastDecision!.allowed ? 'allow' : 'deny') : 'idle'" data-testid="gate-decision">
        <template v-if="decisionFresh && lastDecision">
          <AppIcon :name="lastDecision.allowed ? 'check' : 'x'" :size="40" :stroke="3" />
          <div>
            <div class="d-title">{{ lastDecision.allowed ? '允許通行' : '拒絕通行' }}</div>
            <div class="d-sub">車牌類別「{{ lastDecision.plate }}」· 信心分數 {{ percent(lastDecision.probability) }}</div>
          </div>
        </template>
        <template v-else>
          <AppIcon name="gate" :size="36" />
          <div>
            <div class="d-title">等待車輛</div>
            <div class="d-sub">把車牌卡片放到攝影機前</div>
          </div>
        </template>
      </div>

      <div v-if="candidate" class="stab">
        <span class="small">辨識穩定中：<b>{{ candidate.className }}</b></span>
        <div class="stab-track"><div class="stab-fill" :style="{ width: `${stability * 100}%` }" /></div>
      </div>
      <p v-else-if="controller.waitingToLeave" class="small muted">「{{ controller.waitingToLeave }}」已處理，請把車牌移開後才會再次判斷。</p>

      <!-- 閘門動畫 -->
      <svg class="scene" viewBox="0 0 640 260" role="img" :aria-label="`閘門目前${gate === 'open' ? '開啟' : '關閉'}`">
        <rect x="0" y="190" width="640" height="70" class="road" />
        <line x1="0" y1="225" x2="640" y2="225" class="lane" />
        <!-- 車輛 -->
        <g v-if="carPlate" class="car" :class="{ pass: gate === 'open' }">
          <rect x="40" y="130" width="190" height="62" rx="14" class="car-body" />
          <rect x="70" y="104" width="120" height="40" rx="10" class="car-top" />
          <circle cx="85" cy="196" r="17" class="wheel" />
          <circle cx="190" cy="196" r="17" class="wheel" />
          <rect x="198" y="150" width="52" height="24" rx="3" class="plate" />
          <text x="224" y="166" text-anchor="middle" class="plate-text">{{ carPlate.slice(0, 6) }}</text>
        </g>
        <!-- 崗亭與燈號 -->
        <rect x="430" y="70" width="60" height="122" rx="6" class="booth" />
        <circle cx="460" cy="96" r="11" :class="['lamp', lastDecision && decisionFresh && !lastDecision.allowed ? 'red-on' : 'red']" />
        <circle cx="460" cy="124" r="11" :class="['lamp', gate === 'open' ? 'green-on' : 'green']" />
        <!-- 柵欄 -->
        <g :transform="`rotate(${gate === 'open' ? -80 : 0} 420 150)`" class="arm-g">
          <rect x="250" y="144" width="172" height="12" rx="6" class="arm" :class="{ unknown: gate === 'unknown' }" />
          <rect v-for="i in 5" :key="i" :x="250 + i * 30" y="144" width="14" height="12" class="arm-stripe" />
        </g>
        <circle cx="420" cy="150" r="9" class="pivot" />
      </svg>
      <p v-if="awaitingGate" class="notice small">指令已送出，等待 micro:bit 回報閘門狀態（GATE:OPEN）…</p>
      <p v-else-if="lastRow && !lastRow.sent" class="notice warn small">micro:bit 未連線：「{{ lastRow.action }}」沒有送出，閘門不會動作。</p>
      <p v-else-if="gate === 'unknown'" class="small muted">閘門畫面以 micro:bit 回報的 GATE:OPEN / GATE:CLOSED 為準；尚未收到回報時以灰色表示。</p>

      <!-- 通行紀錄 -->
      <div class="records">
        <div class="row">
          <h3>最近通行紀錄</h3>
          <span class="spacer" />
          <button v-if="records.length" class="btn sm ghost" type="button" @click="clearRecords">清除</button>
        </div>
        <table class="table">
          <thead>
            <tr><th>時間</th><th>車牌類別</th><th>信心分數</th><th>結果</th><th>micro:bit</th></tr>
          </thead>
          <tbody>
            <tr v-for="r in records.slice(0, show ? 5 : 10)" :key="r.id">
              <td class="tabular">{{ shortTime(r.at) }}</td>
              <td>{{ r.plate }}<span v-if="r.simulated" class="chip sim tiny">模擬</span></td>
              <td class="tabular">{{ r.probability === null ? '—' : percent(r.probability) }}</td>
              <td>
                <span class="chip" :class="r.action === 'ALLOW' || r.action === 'OPEN' ? 'ok' : r.action === 'DENY' ? 'err' : ''">
                  {{ { ALLOW: '允許', DENY: '拒絕', OPEN: '手動開門', CLOSE: '手動關門', RESET: '重置' }[r.action] }}
                </span>
              </td>
              <td class="small">{{ !r.sent ? '未送出（未連線）' : r.ack ? '已確認 ACK' : '已送出' }}</td>
            </tr>
            <tr v-if="records.length === 0"><td colspan="5" class="muted small">尚無紀錄</td></tr>
          </tbody>
        </table>
      </div>
      <p v-if="builtinOcr" class="small muted">目前使用內建車牌 OCR（Tesseract.js 預訓練模型）讀出車牌文字，再和登記的車牌比對。</p>
      <p v-else class="small muted">目前使用學生訓練的「固定車牌影像分類」模型，只認得訓練過的車牌；可在「模型測試」改用內建車牌 OCR。</p>
    </div>

    <template #settings>
      <PlateOcrPanel v-if="builtinOcr" :project="project" compact />
      <div v-else class="field">
        <span class="field-label">允許通行的車牌類別</span>
        <label v-for="p in allowablePlates" :key="p" class="check small">
          <input type="checkbox" :checked="allowed.includes(p)" @change="toggleAllowed(p)" />{{ p }}
        </label>
        <p v-if="allowablePlates.length === 0" class="small muted">載入模型後會列出車牌類別。</p>
        <p v-else-if="allowed.length === 0" class="small" style="color: var(--warn)">尚未勾選任何允許車牌：所有車牌都會被拒絕。</p>
      </div>
      <ThresholdControl v-model="holdMs" label="辨識穩定時間" :min="300" :max="4000" :step="100" unit="ms" />
      <ThresholdControl v-model="leaveMs" label="車牌離開判定時間" :min="300" :max="4000" :step="100" unit="ms" />
      <ThresholdControl v-model="cooldownSec" label="同一車牌冷卻時間" :min="2" :max="60" :step="1" unit="seconds" />
      <p v-if="!linkAvailable" class="small muted">micro:bit 未連線時，網站仍會判斷，但指令不會送出。</p>
    </template>

    <template #device>
      <div v-if="vdev" class="stack small">
        <div>閘門：<b>{{ vdev.ui.gate === 'open' ? '開' : '關' }}</b>　LED：<b>{{ vdev.ui.led === 'green' ? '綠' : vdev.ui.led === 'red' ? '紅' : '熄' }}</b></div>
        <label class="field">自動關門秒數 <input v-model.number="vdev.ui.autoCloseSec" type="number" min="1" max="20" class="input" /></label>
        <label class="check"><input v-model="vdev.ui.silent" type="checkbox" />模擬「沒有回報」（測試未確認狀態）</label>
      </div>
    </template>
  </DemoShell>
</template>

<style scoped>
.park {
  display: grid;
  gap: 14px;
  padding: 16px;
}

.decision {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 16px 20px;
  border-radius: var(--radius-l);
  background: var(--surface-2);
  color: var(--text-2);
  transition: background 0.2s;
}

.decision.allow {
  background: color-mix(in srgb, #16a34a 18%, transparent);
  color: #15803d;
}

.decision.deny {
  background: color-mix(in srgb, #dc2626 16%, transparent);
  color: #b91c1c;
}

:root[data-theme='dark'] .decision.allow {
  color: #4ade80;
}

:root[data-theme='dark'] .decision.deny {
  color: #f87171;
}

.d-title {
  font-size: 1.8rem;
  font-weight: 800;
}

.d-sub {
  color: var(--text-2);
}

.stab {
  display: grid;
  gap: 4px;
}

.stab-track {
  height: 6px;
  border-radius: 4px;
  background: var(--surface-3);
  overflow: hidden;
}

.stab-fill {
  height: 100%;
  background: var(--accent);
  transition: width 0.1s linear;
}

.scene {
  width: 100%;
  background: linear-gradient(#dbeafe, #eff6ff);
  border-radius: var(--radius-l);
}

:root[data-theme='dark'] .scene {
  background: linear-gradient(#0f1a33, #16213d);
}

.road {
  fill: #475569;
}

.lane {
  stroke: #e2e8f0;
  stroke-width: 4;
  stroke-dasharray: 24 18;
}

.car {
  transition: transform 1.2s ease-in;
}

.car.pass {
  transform: translateX(420px);
}

.car-body {
  fill: var(--accent);
}

.car-top {
  fill: color-mix(in srgb, var(--accent) 70%, white);
}

.wheel {
  fill: #1e293b;
  stroke: #94a3b8;
  stroke-width: 4;
}

.plate {
  fill: #fff;
  stroke: #1e293b;
  stroke-width: 2;
}

.plate-text {
  font-size: 11px;
  font-weight: 800;
  font-family: var(--mono);
  fill: #0f172a;
}

.booth {
  fill: #334155;
}

.lamp.red {
  fill: #4b1d1d;
}

.lamp.red-on {
  fill: #ef4444;
  filter: drop-shadow(0 0 6px #ef4444);
}

.lamp.green {
  fill: #12361f;
}

.lamp.green-on {
  fill: #22c55e;
  filter: drop-shadow(0 0 6px #22c55e);
}

.arm-g {
  transition: transform 0.7s ease-in-out;
}

.arm {
  fill: #f8fafc;
  stroke: #334155;
  stroke-width: 1.5;
}

.arm.unknown {
  opacity: 0.45;
  stroke-dasharray: 5 4;
}

.arm-stripe {
  fill: #ef4444;
}

.pivot {
  fill: #0f172a;
}

.records h3 {
  font-size: 0.98rem;
}

.tiny {
  height: 18px;
  font-size: 0.68rem;
  margin-left: 6px;
  padding: 0 6px;
}
</style>
