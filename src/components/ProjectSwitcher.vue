<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { PROJECTS } from '@/config/projects'
import AppIcon from './AppIcon.vue'

/** 上方導覽列的專題切換：保留目前所在的分頁（例如從 A 專題 DEMO 直接切到 B 專題 DEMO） */
const route = useRoute()
const currentTab = computed(() => {
  const n = route.name
  return n === 'intro' || n === 'model' || n === 'demo' || n === 'slides' ? n : 'intro'
})
const currentId = computed(() => route.params.projectId as string | undefined)
</script>

<template>
  <nav class="switcher" aria-label="切換專題">
    <RouterLink
      v-for="p in PROJECTS"
      :key="p.id"
      :to="{ name: currentTab, params: { projectId: p.id } }"
      class="sw-item"
      :class="{ active: p.id === currentId }"
      :style="{ '--c': p.accent }"
      :title="p.title"
      :aria-label="`${p.no} ${p.title}`"
    >
      <span class="sw-icon"><AppIcon :name="p.icon" :size="16" /></span>
      <span class="sw-no">{{ p.no }}</span>
      <span class="sw-name">{{ p.shortTitle }}</span>
    </RouterLink>
  </nav>
</template>

<style scoped>
.switcher {
  display: flex;
  gap: 4px;
  overflow-x: auto;
  scrollbar-width: none;
}

.sw-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 10px;
  border-radius: 8px;
  color: var(--text-2);
  font-weight: 600;
  font-size: 0.88rem;
  white-space: nowrap;
  border: 1px solid transparent;
  text-decoration: none !important;
}

.sw-item:hover {
  background: var(--surface-2);
  color: var(--text);
}

.sw-item.active {
  color: var(--c);
  background: color-mix(in srgb, var(--c) 12%, transparent);
  border-color: color-mix(in srgb, var(--c) 30%, transparent);
}

.sw-icon {
  display: grid;
  place-items: center;
  color: var(--c);
}

.sw-no {
  font-family: var(--mono);
  font-size: 0.75rem;
  opacity: 0.7;
}

@media (max-width: 1280px) {
  .sw-name {
    display: none;
  }

  .sw-item.active .sw-name {
    display: inline;
  }
}
</style>
