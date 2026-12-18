<script setup lang="ts">
const model = defineModel<number>({ required: true })
withDefaults(defineProps<{ label?: string; min?: number; max?: number; step?: number; unit?: 'percent' | 'seconds' | 'ms' | 'none'; hint?: string }>(), {
  label: '辨識信心門檻',
  min: 0.5,
  max: 0.99,
  step: 0.01,
  unit: 'percent',
  hint: '',
})
</script>

<template>
  <div class="tc field">
    <div class="tc-head">
      <label class="field-label">{{ label }}</label>
      <span class="tc-val tabular">
        <template v-if="unit === 'percent'">{{ Math.round(model * 100) }}%</template>
        <template v-else-if="unit === 'seconds'">{{ model }} 秒</template>
        <template v-else-if="unit === 'ms'">{{ model }} ms</template>
        <template v-else>{{ model }}</template>
      </span>
    </div>
    <input v-model.number="model" type="range" :min="min" :max="max" :step="step" :aria-label="label" />
    <p v-if="hint" class="small muted">{{ hint }}</p>
  </div>
</template>

<style scoped>
.tc-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}

.tc-val {
  font-weight: 700;
  font-size: 0.92rem;
  color: var(--accent);
}
</style>
