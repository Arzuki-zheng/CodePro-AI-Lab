<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { appState } from '@/stores/app'
import { useSerial } from '@/composables/useSerial'
import { BAUD_RATES, MICROBIT_USB_VENDOR_ID } from '@/services/serialService'
import { getProject } from '@/config/projects'
import { clockTime, hex4 } from '@/utils/format'
import type { LogDirection } from '@/types/serial'
import AppIcon from './AppIcon.vue'

const route = useRoute()
const { service, state, connected } = useSerial()
const project = computed(() => getProject(route.params.projectId as string | undefined))

const input = ref('')
const autoScroll = ref(true)
const filter = ref<'all' | 'rx' | 'tx'>('all')
const logEl = ref<HTMLElement | null>(null)
const history: string[] = []
let historyIndex = -1
const hasGranted = ref(false)

const DIR_LABEL: Record<LogDirection, string> = {
  tx: 'TX',
  rx: 'RX',
  sys: 'SYS',
  'sim-tx': 'SIM TX',
  'sim-rx': 'SIM RX',
  skip: 'SKIP',
}

const visible = computed(() => {
  const list = state.log.filter((e) => {
    if (filter.value === 'rx') return e.direction === 'rx' || e.direction === 'sim-rx'
    if (filter.value === 'tx') return e.direction === 'tx' || e.direction === 'sim-tx' || e.direction === 'skip'
    return true
  })
  return list.slice(-400)
})

/** 模擬接收用的範例指令（把「距離」「面額」等說明換成範例值） */
const simRxCommands = computed(() =>
  (project.value?.serial.fromMicrobit ?? [])
    .map((c) => (/[\u4e00-\u9fff]/.test(c.command) ? c.example : c.command))
    .filter((c): c is string => !!c),
)

const deviceLabel = computed(() => {
  const info = state.portInfo
  if (!info) return ''
  const name = info.usbVendorId === MICROBIT_USB_VENDOR_ID ? 'BBC micro:bit' : 'USB Serial 裝置'
  return `${name}（VID ${hex4(info.usbVendorId)} / PID ${hex4(info.usbProductId)}）`
})

watch(
  () => state.log.length,
  async () => {
    if (!autoScroll.value || !appState.terminalOpen) return
    await nextTick()
    if (logEl.value) logEl.value.scrollTop = logEl.value.scrollHeight
  },
)

watch(
  () => appState.terminalOpen,
  async (open) => {
    if (!open) return
    hasGranted.value = (await service.grantedPorts()).length > 0
    await nextTick()
    if (logEl.value) logEl.value.scrollTop = logEl.value.scrollHeight
  },
)

async function connect(reuse = false) {
  await service.connect({ baudRate: state.baudRate, reuse })
  hasGranted.value = (await service.grantedPorts()).length > 0
}

function sendInput() {
  const text = input.value.trim()
  if (!text) return
  service.send(text, { source: 'manual' })
  history.unshift(text)
  if (history.length > 50) history.pop()
  historyIndex = -1
  input.value = ''
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'ArrowUp' && history.length) {
    historyIndex = Math.min(history.length - 1, historyIndex + 1)
    input.value = history[historyIndex] ?? ''
    e.preventDefault()
  } else if (e.key === 'ArrowDown') {
    historyIndex = Math.max(-1, historyIndex - 1)
    input.value = historyIndex >= 0 ? (history[historyIndex] ?? '') : ''
    e.preventDefault()
  }
}

function quick(cmd: string) {
  service.send(cmd, { source: 'manual' })
}

function simulateRx(cmd: string) {
  service.injectSimulated(cmd)
}
</script>

<template>
  <section
    class="terminal"
    :class="{ open: appState.terminalOpen, hidden: appState.displayMode === 'show' && !appState.terminalOpen }"
    aria-label="Serial Terminal"
  >
    <button class="term-bar" type="button" :aria-expanded="appState.terminalOpen" @click="appState.terminalOpen = !appState.terminalOpen">
      <AppIcon name="terminal" :size="16" />
      <b>Serial Terminal</b>
      <span class="chip" :class="connected ? 'ok' : state.virtualDevice ? 'sim' : ''">
        <span class="dot" />
        {{ connected ? '已連線' : state.virtualDevice ? '虛擬 micro:bit（模擬）' : state.status === 'unsupported' ? '瀏覽器不支援' : '未連線' }}
      </span>
      <span class="muted small tabular">TX {{ state.txCount }} · RX {{ state.rxCount }}<template v-if="state.skippedCount"> · 略過 {{ state.skippedCount }}</template></span>
      <span class="spacer" />
      <AppIcon :name="appState.terminalOpen ? 'chevron-down' : 'chevron-up'" :size="16" />
    </button>

    <div v-if="appState.terminalOpen" class="term-body">
      <div class="term-controls row wrap">
        <template v-if="state.status !== 'unsupported'">
          <button v-if="!connected" class="btn primary sm" type="button" :disabled="state.status === 'connecting'" @click="connect(false)">
            <AppIcon name="usb" :size="15" />選擇裝置並連線
          </button>
          <button v-if="!connected && hasGranted" class="btn sm" type="button" :disabled="state.status === 'connecting'" @click="connect(true)">
            重新連線上次裝置
          </button>
          <button v-if="connected" class="btn sm danger" type="button" @click="service.disconnect()">中斷連線</button>
          <label class="row small">
            Baud
            <select v-model.number="state.baudRate" class="select sm-select" :disabled="connected" aria-label="Baud Rate">
              <option v-for="b in BAUD_RATES" :key="b" :value="b">{{ b }}</option>
            </select>
          </label>
          <span v-if="deviceLabel" class="small muted">{{ deviceLabel }}</span>
        </template>
        <span v-else class="small" style="color: var(--err)">此瀏覽器不支援 Web Serial，請使用桌面版 Chrome 或 Edge（需 https:// 或 localhost）。</span>
        <span class="spacer" />
        <select v-model="filter" class="select sm-select" aria-label="篩選">
          <option value="all">全部</option>
          <option value="rx">只看接收</option>
          <option value="tx">只看傳送</option>
        </select>
        <label class="check small"><input v-model="autoScroll" type="checkbox" />自動捲動</label>
        <button class="btn sm" type="button" @click="service.clearLog()"><AppIcon name="trash" :size="14" />清除</button>
      </div>

      <p v-if="state.error" class="notice err small">{{ state.error }}</p>

      <div ref="logEl" class="term-log" role="log" aria-live="off">
        <div v-if="visible.length === 0" class="muted small empty">尚無紀錄。連線後，micro:bit 傳來的每一行訊息都會顯示在這裡。</div>
        <div v-for="e in visible" :key="e.id" class="log-line" :class="e.direction">
          <span class="t">{{ clockTime(e.time) }}</span>
          <span class="d">{{ DIR_LABEL[e.direction] }}</span>
          <span class="x">{{ e.text }}</span>
        </div>
      </div>

      <form class="term-input row" @submit.prevent="sendInput">
        <input
          v-model="input"
          class="input mono"
          placeholder="輸入指令，例如 LIGHT:ON（Enter 送出，自動加上換行 \n）"
          aria-label="手動輸入指令"
          @keydown="onKey"
        />
        <button class="btn primary" type="submit" :disabled="!input.trim()"><AppIcon name="send" :size="15" />送出</button>
      </form>

      <div v-if="project" class="quick">
        <span class="small muted">{{ project.shortTitle }} 常用指令：</span>
        <button v-for="cmd in project.serial.quickCommands" :key="cmd" class="btn sm mono" type="button" @click="quick(cmd)">{{ cmd }}</button>
      </div>
      <div v-if="project && state.virtualDevice" class="quick sim-quick">
        <span class="small" style="color: var(--sim)">模擬「micro:bit 傳來」：</span>
        <button v-for="cmd in simRxCommands" :key="cmd" class="btn sm mono" type="button" @click="simulateRx(cmd)">
          {{ cmd }}
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.terminal {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 60;
  background: var(--surface);
  border-top: 1px solid var(--border);
  box-shadow: 0 -6px 20px rgb(0 0 0 / 8%);
}

.terminal.hidden {
  display: none;
}

.term-bar {
  width: 100%;
  height: 44px;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 20px;
  border: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
  cursor: pointer;
}

.term-body {
  display: grid;
  gap: 10px;
  padding: 4px 20px 16px;
  max-height: min(48vh, 460px);
  grid-template-rows: auto auto 1fr auto auto auto;
}

.sm-select {
  height: 30px;
  font-size: 0.85rem;
}

.term-log {
  overflow: auto;
  min-height: 140px;
  max-height: 260px;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 8px 10px;
  font-family: var(--mono);
  font-size: 0.82rem;
  line-height: 1.55;
}

.empty {
  font-family: var(--font);
}

.log-line {
  display: grid;
  grid-template-columns: 104px 58px 1fr;
  gap: 8px;
  white-space: pre-wrap;
  word-break: break-all;
}

.log-line .t {
  color: var(--text-3);
}

.log-line .d {
  font-weight: 700;
}

.log-line.tx .d {
  color: #2f80ed;
}

.log-line.rx .d {
  color: var(--ok);
}

.log-line.sys .d,
.log-line.sys .x {
  color: var(--text-3);
}

.log-line.skip .d,
.log-line.skip .x {
  color: var(--warn);
}

.log-line.sim-tx .d,
.log-line.sim-rx .d {
  color: var(--sim);
}

.term-input .input {
  flex: 1;
}

.quick {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
</style>
