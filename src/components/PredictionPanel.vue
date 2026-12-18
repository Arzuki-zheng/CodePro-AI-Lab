<script setup lang="ts">
import { computed } from 'vue'
import type { PredictionFrame } from '@/types/ai'
import { percent } from '@/utils/format'

/**
 * AI 即時辨識結果：所有類別的「信心分數」進度條。
 * 注意：信心分數是模型對「這一次輸入」的判斷機率，不是模型整體準確率。
 */
const props = withDefaults(
  defineProps<{
    frame: PredictionFrame | null
    labels: string[]
    threshold: number
    running?: boolean
    rate?: number
    inferenceMs?: number
    /** className → 角色名稱（例如 "Lumos（照明咒）"） */
    roleNames?: Record<string, string>
    size?: 'normal' | 'large'
    title?: string
    showFooter?: boolean
  }>(),
  { running: false, rate: 0, inferenceMs: 0, roleNames: () => ({}), size: 'normal', title: 'AI 即時辨識結果', showFooter: true },
)

const rows = computed(() => {
  const scores = new Map((props.frame?.scores ?? []).map((s) => [s.className, s.probability]))
  const names = props.labels.length ? props.labels : [...scores.keys()]
  return names.map((name) => ({ name, p: scores.get(name) ?? 0 }))
})

const top = computed(() => props.frame?.top ?? null)
const confident = computed(() => !!top.value && top.value.probability >= props.threshold)
const isSim = computed(() => props.frame?.source === 'simulation')
</script>

<template>
  <section class="pred" :class="[size, { sim: isSim }]" aria-label="AI 即時辨識結果">
    <header class="pred-head">
      <h3>{{ title }}</h3>
      <span v-if="isSim" class="chip sim" title="這是手動產生的模擬資料，不是 AI 推論結果">模擬資料・非 AI 推論</span>
      <span v-else-if="running && frame" class="chip ok"><span class="dot" />AI 推論中</span>
      <span v-else-if="running" class="chip warn">等待第一筆結果…</span>
      <span v-else class="chip">未啟動</span>
    </header>

    <div class="pred-top" :class="{ confident, sim: isSim }">
      <template v-if="top">
        <div class="pt-label">{{ confident ? '目前判斷' : '信心不足（低於門檻）' }}</div>
        <div class="pt-name">{{ top.className }}</div>
        <div v-if="roleNames[top.className]" class="pt-role">{{ roleNames[top.className] }}</div>
        <div class="pt-score tabular">信心分數 {{ percent(top.probability) }}</div>
      </template>
      <template v-else>
        <div class="pt-label">目前判斷</div>
        <div class="pt-name muted">—</div>
      </template>
    </div>

    <ul class="bars">
      <li v-for="r in rows" :key="r.name" class="bar-row" :class="{ best: top?.className === r.name, pass: r.p >= threshold }">
        <div class="bar-meta">
          <span class="bar-name" :title="r.name">{{ r.name }}</span>
          <span v-if="roleNames[r.name]" class="bar-role">{{ roleNames[r.name] }}</span>
          <span class="spacer" />
          <span class="bar-val tabular">{{ percent(r.p) }}</span>
        </div>
        <div class="bar-track">
          <div class="bar-fill" :style="{ width: `${(r.p * 100).toFixed(1)}%` }" />
          <div class="bar-threshold" :style="{ left: `${threshold * 100}%` }" :title="`門檻 ${percent(threshold, 0)}`" />
        </div>
      </li>
      <li v-if="rows.length === 0" class="muted small">尚未載入模型，沒有類別可顯示。</li>
    </ul>

    <footer v-if="showFooter" class="pred-foot small muted tabular">
      <span>門檻 {{ percent(threshold, 0) }}</span>
      <!-- 一律顯示，避免啟動辨識時頁尾換行造成版面跳動 -->
      <span>更新 {{ running && !isSim ? rate.toFixed(1) : '—' }} 次/秒</span>
      <span>推論 {{ running && !isSim && inferenceMs > 0 ? inferenceMs.toFixed(0) : '—' }} ms</span>
      <span class="spacer" />
      <span title="信心分數是模型對這一次輸入的判斷機率，不代表模型的整體準確率">※ 信心分數 ≠ 準確率</span>
    </footer>
  </section>
</template>

<style scoped>
.pred {
  display: grid;
  gap: 12px;
}

.pred-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.pred-head h3 {
  font-size: 0.98rem;
}

.pred-top {
  /* 固定高度：啟動辨識、出現角色名稱時不會把下方長條往下推 */
  min-height: 122px;
  display: grid;
  align-content: center;
  border-radius: var(--radius);
  padding: 12px 14px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  transition: background 0.2s, border-color 0.2s;
}

.pred-top.confident {
  background: var(--accent-soft);
  border-color: var(--accent-line);
}

.pred-top.sim {
  background-image: repeating-linear-gradient(-45deg, var(--sim-soft) 0 10px, transparent 10px 20px);
  border-color: color-mix(in srgb, var(--sim) 40%, transparent);
}

.pt-label {
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--text-3);
  letter-spacing: 0.04em;
}

.pt-name {
  font-size: 1.6rem;
  font-weight: 800;
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.confident .pt-name {
  color: var(--accent);
}

.pt-role {
  font-size: 0.85rem;
  color: var(--text-2);
}

.pt-score {
  font-size: 0.88rem;
  color: var(--text-2);
  margin-top: 2px;
}

.bars {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 10px;
}

.bar-meta {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 0.9rem;
}

.bar-name {
  font-weight: 600;
  max-width: 60%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bar-role {
  font-size: 0.75rem;
  color: var(--text-3);
}

.bar-val {
  font-weight: 700;
  font-size: 0.88rem;
}

.bar-track {
  position: relative;
  height: 10px;
  border-radius: 6px;
  background: var(--surface-3);
  overflow: hidden;
  margin-top: 4px;
}

.bar-fill {
  height: 100%;
  background: color-mix(in srgb, var(--text-3) 70%, transparent);
  border-radius: 6px;
  transition: width 0.12s linear;
}

.bar-row.best .bar-fill {
  background: color-mix(in srgb, var(--accent) 60%, transparent);
}

.bar-row.best.pass .bar-fill {
  background: var(--accent);
}

.bar-row.best .bar-name {
  color: var(--accent);
}

.bar-threshold {
  position: absolute;
  top: -2px;
  bottom: -2px;
  width: 2px;
  background: var(--text);
  opacity: 0.35;
}

.pred.sim .bar-fill {
  background-image: repeating-linear-gradient(-45deg, rgb(255 255 255 / 30%) 0 6px, transparent 6px 12px);
}

.pred-foot {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  border-top: 1px solid var(--border);
  padding-top: 8px;
}

/* 成果展示模式：放大 */
.pred.large .pt-name {
  font-size: 2.4rem;
}

.pred.large .pred-top {
  min-height: 150px;
}

.pred.large .bar-meta {
  font-size: 1.05rem;
}

.pred.large .bar-track {
  height: 14px;
}
</style>
