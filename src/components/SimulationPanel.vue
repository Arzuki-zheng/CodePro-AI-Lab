<script setup lang="ts">
import { ref } from 'vue'
import type { AIRunner } from '@/composables/useAIRunner'
import AppIcon from './AppIcon.vue'

/**
 * 模擬測試模式：手動產生「模擬的 AI 預測」來驗證應用邏輯。
 * 開啟後所有預測都會標示為「模擬資料」，不會被當成真正的 AI 推論。
 */
const props = defineProps<{ runner: AIRunner }>()
const strength = ref(0.92)
let pulseTimer: ReturnType<typeof setTimeout> | null = null

function distribute(main: string | null, p: number) {
  const labels = props.runner.labels.value
  const others = labels.filter((l) => l !== main)
  const rest = main ? (1 - p) / Math.max(1, others.length) : 1 / Math.max(1, labels.length)
  props.runner.sim.scores = Object.fromEntries(labels.map((l) => [l, l === main ? p : rest]))
}

function setMain(label: string) {
  if (pulseTimer) clearTimeout(pulseTimer)
  distribute(label, strength.value)
}

function pulse(label: string) {
  if (pulseTimer) clearTimeout(pulseTimer)
  const prev = { ...props.runner.sim.scores }
  distribute(label, strength.value)
  pulseTimer = setTimeout(() => {
    props.runner.sim.scores = prev
  }, 1000)
}

function lowConfidence() {
  if (pulseTimer) clearTimeout(pulseTimer)
  distribute(null, 0)
}
</script>

<template>
  <section class="simp panel" :class="{ on: runner.sim.aiEnabled }">
    <header class="panel-head">
      <h3><AppIcon name="sparkles" :size="16" /> 模擬 AI 結果</h3>
      <label class="check small">
        <input v-model="runner.sim.aiEnabled" type="checkbox" data-testid="sim-ai-toggle" />
        啟用
      </label>
    </header>
    <div class="panel-body stack">
      <p class="small muted">沒有模型或攝影機時，可以手動產生預測來測試專題邏輯。啟用後畫面會標示「模擬資料」，且會暫停真正的 AI 推論。</p>
      <template v-if="runner.sim.aiEnabled">
        <div class="field">
          <label class="field-label">模擬信心分數：{{ Math.round(strength * 100) }}%</label>
          <input v-model.number="strength" type="range" min="0.3" max="1" step="0.01" aria-label="模擬信心分數" />
        </div>
        <div class="sim-grid">
          <div v-for="l in runner.labels.value" :key="l" class="sim-item">
            <span class="sim-name" :title="l">{{ l }}</span>
            <button class="btn sm" type="button" :data-testid="`sim-set-${l}`" @click="setMain(l)">持續</button>
            <button class="btn sm" type="button" @click="pulse(l)">1 秒</button>
          </div>
        </div>
        <button class="btn sm" type="button" @click="lowConfidence">模擬「信心不足」</button>
      </template>
    </div>
  </section>
</template>

<style scoped>
.simp.on {
  border-color: color-mix(in srgb, var(--sim) 50%, transparent);
}

.simp.on .panel-head {
  background-image: repeating-linear-gradient(-45deg, var(--sim-soft) 0 10px, transparent 10px 20px);
  border-top-left-radius: var(--radius-l);
  border-top-right-radius: var(--radius-l);
}

.simp h3 {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--sim);
}

.sim-grid {
  display: grid;
  gap: 6px;
}

.sim-item {
  display: flex;
  align-items: center;
  gap: 6px;
}

.sim-name {
  flex: 1;
  font-size: 0.88rem;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
