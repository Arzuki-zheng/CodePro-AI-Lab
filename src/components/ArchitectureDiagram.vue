<script setup lang="ts">
import type { ArchitectureNode } from '@/types/project'
import AppIcon from './AppIcon.vue'

defineProps<{ nodes: ArchitectureNode[] }>()

const ICON: Record<ArchitectureNode['kind'], string> = {
  input: 'camera',
  ai: 'cpu',
  web: 'monitor',
  serial: 'usb',
  microbit: 'microbit',
  hardware: 'settings',
  radio: 'radio',
}
const GROUP: Record<ArchitectureNode['kind'], string> = {
  input: '輸入',
  ai: 'AI（瀏覽器）',
  web: '網站',
  serial: '通訊',
  microbit: 'micro:bit',
  hardware: '硬體',
  radio: '無線',
}
</script>

<template>
  <ol class="arch" aria-label="系統架構圖">
    <template v-for="(n, i) in nodes" :key="n.id">
      <li class="node" :class="n.kind">
        <span class="n-group">{{ GROUP[n.kind] }}</span>
        <span class="n-icon"><AppIcon :name="n.id === 'mic' ? 'mic' : ICON[n.kind]" :size="20" /></span>
        <b>{{ n.label }}</b>
        <span class="small muted">{{ n.detail }}</span>
      </li>
      <li v-if="i < nodes.length - 1" class="arrow" aria-hidden="true"><AppIcon name="arrow" :size="18" /></li>
    </template>
  </ol>
</template>

<style scoped>
.arch {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: stretch;
  gap: 8px;
}

.node {
  flex: 1 1 140px;
  max-width: 220px;
  display: grid;
  gap: 4px;
  align-content: start;
  padding: 12px;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background: var(--surface);
}

.n-group {
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: var(--text-3);
}

.n-icon {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  display: grid;
  place-items: center;
  background: var(--surface-2);
  color: var(--text-2);
}

.node.ai .n-icon,
.node.web .n-icon {
  background: var(--accent-soft);
  color: var(--accent);
}

.node.ai,
.node.web {
  border-color: var(--accent-line);
}

.node.microbit .n-icon,
.node.hardware .n-icon,
.node.radio .n-icon {
  background: color-mix(in srgb, #16a34a 14%, transparent);
  color: #16a34a;
}

.arrow {
  display: grid;
  place-items: center;
  color: var(--text-3);
}
</style>
