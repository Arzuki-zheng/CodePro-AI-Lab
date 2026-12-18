<script setup lang="ts">
import { computed, ref } from 'vue'
import type { AIRunner } from '@/composables/useAIRunner'
import type { ClassMappingApi } from '@/composables/useClassMapping'
import { useSerial } from '@/composables/useSerial'
import { useFullscreen } from '@/composables/useFullscreen'
import { appState } from '@/stores/app'
import AIInputPanel from './AIInputPanel.vue'
import PredictionPanel from './PredictionPanel.vue'
import ConnectionStatus from './ConnectionStatus.vue'
import SimulationPanel from './SimulationPanel.vue'
import ThresholdControl from './ThresholdControl.vue'
import AppIcon from './AppIcon.vue'

/**
 * 實際 DEMO 的統一版面：
 *   上方：AI 與 micro:bit 連線狀態、硬體狀態、啟動／暫停／重置
 *   左側：AI 輸入（攝影機或麥克風音波）
 *   中間：專題的遊戲或應用畫面（主要展示區）
 *   右側：AI 即時辨識結果、各類別信心分數，以及（開發模式）設定
 */
const props = withDefaults(defineProps<{ runner: AIRunner; mapping: ClassMappingApi; virtualDeviceName?: string }>(), {
  virtualDeviceName: '',
})

const root = ref<HTMLElement | null>(null)
const { isFullscreen, toggle } = useFullscreen(root)
const { service, state: serialState, connected } = useSerial()
const show = computed(() => appState.displayMode === 'show')

const aiChip = computed(() => {
  const r = props.runner
  if (r.sim.aiEnabled) return { tone: 'sim', text: 'AI：模擬資料' }
  if (r.engine.running.value) return { tone: 'ok', text: 'AI：辨識中' }
  if (r.slot.status === 'loading') return { tone: 'warn', text: 'AI：模型載入中' }
  if (r.slot.status === 'ready') return { tone: 'warn', text: 'AI：已載入，未啟動' }
  return { tone: 'err', text: 'AI：尚未載入模型' }
})

async function connectSerial() {
  const reuse = (await service.grantedPorts()).length > 0
  await service.connect({ reuse })
}
</script>

<template>
  <div ref="root" class="demo" :class="{ show, fs: isFullscreen }">
    <!-- 狀態列 -->
    <div class="demo-status">
      <span class="chip" :class="aiChip.tone"><span class="dot" />{{ aiChip.text }}</span>
      <ConnectionStatus @click="appState.terminalOpen = !appState.terminalOpen" />
      <button v-if="!connected && serialState.status !== 'unsupported'" class="btn sm" type="button" data-testid="demo-connect" @click="connectSerial">
        <AppIcon name="usb" :size="14" />連接 micro:bit
      </button>
      <slot name="status" />
      <span class="spacer" />
      <slot name="controls" />
      <button class="btn sm" type="button" :title="isFullscreen ? '離開全螢幕' : '全螢幕'" @click="toggle()">
        <AppIcon :name="isFullscreen ? 'exit-fullscreen' : 'fullscreen'" :size="15" />{{ isFullscreen ? '離開全螢幕' : '全螢幕' }}
      </button>
    </div>

    <div v-if="runner.sim.aiEnabled || runner.sim.deviceEnabled" class="notice sim small sim-banner">
      <AppIcon name="alert" :size="16" />
      模擬測試模式：
      <template v-if="runner.sim.aiEnabled">AI 結果為手動產生的模擬資料；</template>
      <template v-if="runner.sim.deviceEnabled">硬體訊息來自虛擬 micro:bit（{{ virtualDeviceName || '模擬' }}），不是實體裝置。</template>
    </div>

    <div class="demo-grid">
      <!-- 左：AI 輸入 -->
      <aside class="demo-left panel">
        <div class="panel-body">
          <AIInputPanel :runner="runner" :controls="!show || !runner.engine.running.value" />
        </div>
      </aside>

      <!-- 中：主要展示區 -->
      <section class="demo-main panel">
        <slot />
      </section>

      <!-- 右：AI 結果與設定 -->
      <aside class="demo-right">
        <section class="panel">
          <div class="panel-body">
            <PredictionPanel
              :frame="runner.frame.value"
              :labels="runner.labels.value"
              :threshold="runner.settings.threshold"
              :running="runner.running.value"
              :rate="runner.engine.rate.value"
              :inference-ms="runner.engine.inferenceMs.value"
              :role-names="mapping.roleNames.value"
              :size="show ? 'large' : 'normal'"
              :show-footer="!show"
            />
          </div>
        </section>
        <template v-if="!show">
          <section class="panel">
            <header class="panel-head"><h3>專題設定</h3></header>
            <div class="panel-body stack">
              <ThresholdControl v-model="runner.settings.threshold" />
              <slot name="settings" />
              <p v-if="mapping.missing.value.length" class="notice warn small">
                <AppIcon name="alert" :size="16" />類別尚未對應：{{ mapping.missing.value.map((r) => r.label).join('、') }}（請到「模型測試」設定）
              </p>
            </div>
          </section>
          <section class="panel">
            <header class="panel-head">
              <h3><AppIcon name="microbit" :size="16" /> 虛擬 micro:bit</h3>
              <label class="check small">
                <input v-model="runner.sim.deviceEnabled" type="checkbox" :disabled="connected" data-testid="sim-device-toggle" />
                啟用
              </label>
            </header>
            <div class="panel-body stack">
              <p class="small muted">沒有硬體時，用網站內建的模擬裝置測試通訊流程。所有訊息在 Terminal 中以「SIM」標示。</p>
              <slot v-if="runner.sim.deviceEnabled" name="device" />
            </div>
          </section>
          <SimulationPanel :runner="runner" />
          <slot name="debug" />
        </template>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.demo {
  display: grid;
  gap: 14px;
}

.demo.fs {
  background: var(--bg);
  padding: 16px;
  overflow: auto;
}

.demo-status {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-radius: var(--radius-l);
  background: var(--surface);
  border: 1px solid var(--border);
}

.sim-banner {
  align-items: center;
}

.demo-grid {
  display: grid;
  grid-template-columns: minmax(240px, 300px) minmax(0, 1fr) minmax(280px, 340px);
  gap: 14px;
  align-items: start;
}

.demo.show .demo-grid {
  grid-template-columns: minmax(240px, 320px) minmax(0, 1fr) minmax(300px, 380px);
}

/* 格線子元素預設 min-width:auto，內容（canvas、select）會撐破欄寬 */
.demo-grid > * {
  min-width: 0;
}

.demo-main {
  min-height: 520px;
  overflow: hidden;
}

.demo-right {
  display: grid;
  gap: 14px;
}

@media (max-width: 1180px) {
  .demo-grid,
  .demo.show .demo-grid {
    grid-template-columns: minmax(220px, 280px) minmax(0, 1fr);
  }

  .demo-right {
    grid-column: 1 / -1;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  }
}
</style>
