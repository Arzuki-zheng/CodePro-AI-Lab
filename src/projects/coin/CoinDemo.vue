<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, triggerRef, watch } from 'vue'
import type { ProjectConfig } from '@/types/project'
import { useAIRunner } from '@/composables/useAIRunner'
import { useClassMapping } from '@/composables/useClassMapping'
import { useSerial } from '@/composables/useSerial'
import { useVirtualDevice } from '@/composables/useVirtualDevice'
import { useDemoSetting } from '@/stores/projectSettings'
import { appState } from '@/stores/app'
import { shortTime } from '@/utils/format'
import type { StableResult } from '@/utils/stableDetector'
import DemoShell from '@/components/DemoShell.vue'
import ThresholdControl from '@/components/ThresholdControl.vue'
import AppIcon from '@/components/AppIcon.vue'
import CoinVisionPanel from '@/components/CoinVisionPanel.vue'
import { CoinSession, DENOMS, ROLE_TO_DENOM } from './logic'
import { createCoinVirtualDevice } from './virtualDevice'

const props = defineProps<{ project: ProjectConfig }>()
const runner = useAIRunner(props.project)
const builtinCoin = computed(() => runner.slot.source?.type === 'builtin' && runner.slot.source.name === 'coin-vision')
const mapping = useClassMapping(props.project)
const { send, onMessage, linkAvailable } = useSerial()

const holdMs = useDemoSetting(runner.settings, 'holdMs', 800)
const timeoutSec = useDemoSetting(runner.settings, 'timeoutSec', 15)
const rearmMs = useDemoSetting(runner.settings, 'rearmMs', 700)

const session = shallowRef(
  new CoinSession({
    threshold: runner.settings.threshold,
    holdMs: holdMs.value,
    timeoutMs: timeoutSec.value * 1000,
    rearmMs: rearmMs.value,
    duplicateWindowMs: 800,
  }),
)
watch([() => runner.settings.threshold, holdMs, timeoutSec, rearmMs], () =>
  session.value.setOptions({ threshold: runner.settings.threshold, holdMs: holdMs.value, timeoutMs: timeoutSec.value * 1000, rearmMs: rearmMs.value }),
)

const candidate = ref<StableResult | null>(null)
const sendFailed = ref(false)
const now = ref(Date.now())
const sensorFlash = computed(() => !!session.value.lastSensorAt && now.value - session.value.lastSensorAt < 600)

watch(runner.frame, (frame) => {
  const s = session.value
  const { candidate: c, propose } = s.updateAI(frame?.top ?? null, mapping.role)
  candidate.value = c
  if (propose) {
    if (send(`COIN:${propose}`, { source: 'ai' })) {
      s.markSent(propose)
      sendFailed.value = false
    } else {
      sendFailed.value = true
    }
  }
  triggerRef(session)
})

onMessage((msg) => {
  session.value.handleMessage(msg)
  triggerRef(session)
})

function cancel() {
  const cmd = session.value.cancel()
  if (cmd) send(cmd, { source: 'manual' })
  triggerRef(session)
}

function reset() {
  send('RESET', { source: 'manual' })
  session.value.reset()
  triggerRef(session)
}

let timer: ReturnType<typeof setInterval> | null = null
onMounted(() => {
  timer = setInterval(() => {
    now.value = Date.now()
    const cmd = session.value.tick()
    if (cmd) {
      send(cmd, { source: 'app' })
      triggerRef(session)
    }
  }, 200)
})
onBeforeUnmount(() => timer && clearInterval(timer))

const vdev = shallowRef<ReturnType<typeof createCoinVirtualDevice> | null>(null)
useVirtualDevice(props.project, (emit) => {
  vdev.value = createCoinVirtualDevice(emit)
  return vdev.value.device
})

const show = computed(() => appState.displayMode === 'show')
const pending = computed(() => session.value.pending)
const timeLeft = computed(() => (pending.value ? Math.max(0, timeoutSec.value * 1000 - (now.value - pending.value.sentAt)) : 0))
const candidateDenom = computed(() => {
  const role = candidate.value ? mapping.role(candidate.value.className) : null
  return role ? ROLE_TO_DENOM[role] ?? null : null
})
</script>

<template>
  <DemoShell :runner="runner" :mapping="mapping" :virtual-device-name="vdev?.device.name">
    <template #status>
      <span class="chip" :class="sensorFlash ? 'ok' : ''" data-testid="ir-status">
        <span class="dot" />紅外線：{{ sensorFlash ? '偵測到硬幣' : '待命' }}（{{ session.sensorCount }} 次）
      </span>
    </template>
    <template #controls>
      <button class="btn sm" type="button" :disabled="!pending" @click="cancel">取消待投幣</button>
      <button class="btn sm" type="button" data-testid="coin-reset" @click="reset"><AppIcon name="reset" :size="14" />金額歸零</button>
    </template>

    <div class="coin">
      <div class="top">
        <div class="total-card">
          <div class="tc-label">累積存款（micro:bit 回報）</div>
          <div class="tc-value tabular" data-testid="coin-total">
            <template v-if="session.total !== null">NT$ {{ session.total }}</template>
            <template v-else><span class="muted">—</span></template>
          </div>
          <div v-if="session.total === null" class="small muted">尚未收到 TOTAL，金額以 micro:bit 回報為準</div>
        </div>
        <div class="pending-card" :class="{ active: !!pending }" data-testid="coin-pending">
          <div class="tc-label">目前待投幣面額</div>
          <template v-if="pending">
            <div class="pc-value"><span class="coin-badge" :class="`d${pending.denom}`">{{ pending.denom }}</span>請投入 {{ pending.denom }} 元</div>
            <div class="small muted">{{ pending.acked ? 'micro:bit 已收到（ACK）' : '已送出，等待 ACK' }} · 剩 {{ Math.ceil(timeLeft / 1000) }} 秒</div>
            <div class="bar"><div class="bar-fill" :style="{ width: `${(timeLeft / (timeoutSec * 1000)) * 100}%` }" /></div>
          </template>
          <template v-else>
            <div class="pc-value muted">無</div>
            <div class="small muted">
              <template v-if="!session.armed">請先把硬幣移開鏡頭，再放下一枚</template>
              <template v-else-if="candidateDenom">辨識中：{{ candidateDenom }} 元</template>
              <template v-else>把硬幣放在攝影機前</template>
            </div>
            <div v-if="candidate && candidateDenom" class="bar"><div class="bar-fill" :style="{ width: `${Math.min(1, candidate.heldMs / holdMs) * 100}%` }" /></div>
          </template>
        </div>
      </div>

      <p v-if="sendFailed && !linkAvailable" class="notice warn small"><AppIcon name="alert" :size="16" />micro:bit 未連線：辨識結果沒有送出，也不會計算金額。</p>

      <div class="counts">
        <div v-for="d in DENOMS" :key="d" class="count">
          <span class="coin-badge lg" :class="`d${d}`">{{ d }}</span>
          <div><div class="small muted">{{ d }} 元</div><b class="tabular">{{ session.counts[d] }} 枚</b></div>
        </div>
      </div>

      <div class="hist">
        <h3>投幣歷史</h3>
        <ul>
          <li v-for="h in session.history.slice(0, show ? 6 : 12)" :key="h.id" :class="h.tone">
            <span class="muted tabular">{{ shortTime(h.at) }}</span>
            <span>{{ h.note }}</span>
            <span v-if="h.total !== null" class="tabular total-tag">累積 {{ h.total }} 元</span>
          </li>
          <li v-if="session.history.length === 0" class="muted">尚無紀錄</li>
        </ul>
      </div>
    </div>

    <template #settings>
      <CoinVisionPanel v-if="builtinCoin" compact />
      <ThresholdControl v-model="holdMs" label="辨識穩定時間" :min="300" :max="3000" :step="100" unit="ms" />
      <ThresholdControl v-model="timeoutSec" label="投幣等待時間（逾時取消）" :min="5" :max="60" :step="1" unit="seconds" />
      <ThresholdControl v-model="rearmMs" label="下一枚硬幣前需移開" :min="200" :max="3000" :step="100" unit="ms" hint="避免同一枚硬幣還在鏡頭前時被重複辨識。" />
    </template>

    <template #device>
      <div v-if="vdev" class="stack small">
        <div>待投面額：<b>{{ vdev.ui.pending ?? '無' }}</b>　累積：<b>{{ vdev.ui.total }}</b> 元</div>
        <button class="btn sm" type="button" data-testid="sim-insert-coin" @click="vdev.insertCoin()">投入硬幣（觸發紅外線）</button>
      </div>
    </template>
  </DemoShell>
</template>

<style scoped>
.coin {
  display: grid;
  gap: 14px;
  padding: 16px;
}

.top {
  display: grid;
  grid-template-columns: 1.2fr 1fr;
  gap: 14px;
}

.total-card,
.pending-card {
  padding: 18px 20px;
  border-radius: var(--radius-l);
  background: var(--surface-2);
  display: grid;
  gap: 6px;
  align-content: start;
}

.total-card {
  background: color-mix(in srgb, var(--accent) 12%, var(--surface));
  border: 1px solid var(--accent-line);
}

.pending-card.active {
  background: color-mix(in srgb, #f59e0b 16%, var(--surface));
  border: 1px solid color-mix(in srgb, #f59e0b 40%, transparent);
}

.tc-label {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--text-3);
}

.tc-value {
  font-size: 3rem;
  font-weight: 800;
  color: var(--accent);
  line-height: 1.1;
}

.pc-value {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 1.4rem;
  font-weight: 800;
}

.bar {
  height: 6px;
  border-radius: 4px;
  background: var(--surface-3);
  overflow: hidden;
}

.bar-fill {
  height: 100%;
  background: var(--accent);
  transition: width 0.2s linear;
}

.counts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
  gap: 12px;
}

.count {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: var(--radius);
  border: 1px solid var(--border);
}

.count b {
  font-size: 1.3rem;
}

.coin-badge {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  display: inline-grid;
  place-items: center;
  font-weight: 800;
  font-size: 0.9rem;
  color: #3b2a00;
  background: radial-gradient(circle at 35% 30%, #fde68a, #d4a017);
  box-shadow: inset 0 0 0 3px rgb(0 0 0 / 12%);
}

.coin-badge.d1 {
  background: radial-gradient(circle at 35% 30%, #fde68a, #c08a12);
}

.coin-badge.d5 {
  color: #1f2937;
  background: radial-gradient(circle at 35% 30%, #f3f4f6, #9ca3af);
}

.coin-badge.d10 {
  color: #1f2937;
  background: radial-gradient(circle at 35% 30%, #fef3c7, #b45309 90%);
}

.coin-badge.lg {
  width: 48px;
  height: 48px;
  font-size: 1.1rem;
}

.hist h3 {
  font-size: 0.98rem;
  margin-bottom: 6px;
}

.hist ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 4px;
  font-size: 0.9rem;
}

.hist li {
  display: flex;
  gap: 10px;
}

.hist li.ok {
  color: var(--ok);
}

.hist li.warn {
  color: var(--warn);
}

.total-tag {
  margin-left: auto;
  font-weight: 700;
}
</style>
