<script setup lang="ts">
import { appState } from '@/stores/app'
import AppIcon from './AppIcon.vue'
</script>

<template>
  <div class="toasts" role="status" aria-live="polite">
    <TransitionGroup name="toast">
      <div v-for="t in appState.toasts" :key="t.id" class="toast" :class="t.tone">
        <AppIcon :name="t.tone === 'info' ? 'info' : 'alert'" />
        <span>{{ t.text }}</span>
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.toasts {
  position: fixed;
  top: calc(var(--header-h) + 12px);
  right: 16px;
  display: grid;
  gap: 8px;
  z-index: 100;
  max-width: 420px;
}

.toast {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 12px 14px;
  border-radius: var(--radius);
  background: var(--surface);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-l);
  font-size: 0.9rem;
}

.toast.warn {
  border-left: 4px solid var(--warn);
}

.toast.error {
  border-left: 4px solid var(--err);
}

.toast-enter-active,
.toast-leave-active {
  transition: all 0.2s ease;
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
</style>
