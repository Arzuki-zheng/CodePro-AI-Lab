<script setup lang="ts">
import AppIcon from './AppIcon.vue'

withDefaults(defineProps<{ icon?: string; title: string; text?: string; compact?: boolean }>(), { icon: 'info', text: '', compact: false })
</script>

<template>
  <div class="empty-state" :class="{ compact }">
    <div class="es-icon"><AppIcon :name="icon" :size="compact ? 22 : 30" :stroke="1.6" /></div>
    <h3>{{ title }}</h3>
    <p v-if="text" class="muted">{{ text }}</p>
    <div v-if="$slots.default" class="es-actions"><slot /></div>
  </div>
</template>

<style scoped>
.empty-state {
  display: grid;
  justify-items: center;
  text-align: center;
  gap: 10px;
  padding: 48px 24px;
}

.empty-state.compact {
  padding: 24px 16px;
  gap: 6px;
}

.es-icon {
  width: 60px;
  height: 60px;
  border-radius: 16px;
  display: grid;
  place-items: center;
  color: var(--accent);
  background: var(--accent-soft);
}

.compact .es-icon {
  width: 44px;
  height: 44px;
  border-radius: 12px;
}

h3 {
  font-size: 1.05rem;
}

.compact h3 {
  font-size: 0.95rem;
}

p {
  max-width: 520px;
  font-size: 0.92rem;
}

.es-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: center;
  margin-top: 6px;
}
</style>
