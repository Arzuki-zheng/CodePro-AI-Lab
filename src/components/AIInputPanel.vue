<script setup lang="ts">
import { computed, onMounted } from 'vue'
import type { AIRunner } from '@/composables/useAIRunner'
import CameraPreview from './CameraPreview.vue'
import AudioVisualizer from './AudioVisualizer.vue'
import AppIcon from './AppIcon.vue'

/** AI 輸入區：攝影機畫面或麥克風音波，加上裝置選擇與啟動／停止 */
const props = withDefaults(defineProps<{ runner: AIRunner; controls?: boolean }>(), { controls: true })

const r = props.runner
const kind = r.project.aiKind
const modelReady = computed(() => r.slot.status === 'ready')
const engineError = computed(() => r.engine.error.value)
const devices = computed(() => (kind === 'audio' ? (r.mic?.devices.value ?? []) : (r.camera?.devices.value ?? [])))
const deviceId = computed({
  get: () => (kind === 'audio' ? r.settings.micId : r.settings.cameraId),
  set: (v: string) => {
    if (kind === 'audio') r.settings.micId = v
    else r.settings.cameraId = v
    if (r.engine.running.value) void r.start()
  },
})

onMounted(() => {
  if (kind === 'audio') void r.mic?.refreshDevices()
  else void r.camera?.refreshDevices()
})
</script>

<template>
  <div class="ai-input">
    <CameraPreview
      v-if="kind !== 'audio' && runner.camera"
      :camera="runner.camera"
      :mirror="runner.settings.mirror"
      :frame="runner.frame.value"
      :show-pose="kind === 'pose'"
    />
    <AudioVisualizer
      v-else-if="runner.mic"
      :analyser="runner.mic.analyser.value"
      :level="runner.mic.level.value"
      :error="runner.mic.error.value"
    />

    <div v-if="controls" class="ai-controls">
      <div class="row">
        <button
          v-if="!runner.engine.running.value"
          class="btn primary"
          type="button"
          :disabled="!modelReady || runner.engine.starting.value"
          data-testid="ai-start"
          @click="runner.start()"
        >
          <AppIcon name="play" :size="15" />{{ runner.engine.starting.value ? '啟動中…' : '啟動辨識' }}
        </button>
        <button v-else class="btn" type="button" data-testid="ai-stop" @click="runner.stop()"><AppIcon name="stop" :size="15" />停止辨識</button>
        <select v-model="deviceId" class="select dev-select" :aria-label="kind === 'audio' ? '選擇麥克風' : '選擇攝影機'">
          <option value="">預設{{ kind === 'audio' ? '麥克風' : '攝影機' }}</option>
          <option v-for="d in devices" :key="d.deviceId" :value="d.deviceId">{{ d.label }}</option>
        </select>
      </div>
      <label v-if="kind !== 'audio'" class="check small">
        <input v-model="runner.settings.mirror" type="checkbox" />鏡像畫面（與 Teachable Machine 預設相同）
      </label>
      <p v-if="!modelReady && !runner.sim.aiEnabled" class="small muted">請先載入模型才能啟動辨識。</p>
      <p v-if="engineError" class="notice err small" role="alert">{{ engineError }}</p>
    </div>
  </div>
</template>

<style scoped>
/* 欄寬由外層決定：裝置名稱很長時不可撐破版面 */
.ai-input {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  min-width: 0;
}

.ai-controls {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
}

.dev-select {
  flex: 1 1 0;
  width: 0;
  min-width: 0;
  text-overflow: ellipsis;
}
</style>
