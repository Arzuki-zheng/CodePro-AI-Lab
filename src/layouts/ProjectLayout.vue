<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { getProject } from '@/config/projects'
import { PROJECT_TABS } from '@/router'
import { AI_KIND_SHORT } from '@/types/ai'
import { appState } from '@/stores/app'
import { useModelSlot } from '@/stores/models'
import AppIcon from '@/components/AppIcon.vue'

const route = useRoute()
const project = computed(() => getProject(route.params.projectId as string)!)
const slot = computed(() => useModelSlot(project.value.id))
const compact = computed(() => appState.displayMode === 'show' && route.name === 'demo')
</script>

<template>
  <div class="project" :data-project="project.id">
    <div class="proj-head" :class="{ compact }">
      <div class="container proj-head-inner">
        <div class="proj-title">
          <span class="proj-icon"><AppIcon :name="project.icon" :size="compact ? 20 : 26" /></span>
          <div>
            <div v-if="!compact" class="proj-kicker">PROJECT {{ project.no }} · AI {{ AI_KIND_SHORT[project.aiKind] }}</div>
            <h1>{{ project.title }}</h1>
          </div>
        </div>
        <nav class="tabs" aria-label="專題分頁">
          <RouterLink
            v-for="t in PROJECT_TABS"
            :key="t.name"
            class="tab"
            :to="{ name: t.name, params: { projectId: project.id } }"
            :class="{ active: route.name === t.name }"
          >
            <AppIcon :name="t.icon" :size="16" />
            {{ t.label }}
            <span v-if="t.name === 'model'" class="tab-dot" :class="slot.status" :title="slot.status === 'ready' ? '模型已載入' : '尚未載入模型'" />
          </RouterLink>
        </nav>
      </div>
    </div>
    <div class="container proj-body">
      <RouterView v-slot="{ Component }">
        <component :is="Component" :key="`${project.id}-${String(route.name)}`" :project="project" />
      </RouterView>
    </div>
  </div>
</template>

<style scoped>
.proj-head {
  border-bottom: 1px solid var(--border);
  background:
    linear-gradient(90deg, color-mix(in srgb, var(--accent) 10%, transparent), transparent 60%),
    var(--surface);
}

.proj-head-inner {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  padding-top: 18px;
  flex-wrap: wrap;
}

.proj-head.compact .proj-head-inner {
  padding-top: 8px;
  align-items: center;
}

.proj-title {
  display: flex;
  gap: 14px;
  align-items: center;
  padding-bottom: 14px;
}

.compact .proj-title {
  padding-bottom: 8px;
}

.proj-icon {
  width: 48px;
  height: 48px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  color: var(--accent-contrast);
  background: var(--accent);
}

.compact .proj-icon {
  width: 36px;
  height: 36px;
  border-radius: 10px;
}

.proj-kicker {
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: var(--accent);
}

h1 {
  font-size: 1.45rem;
}

.compact h1 {
  font-size: 1.15rem;
}

.tabs {
  display: flex;
  gap: 2px;
}

.tab {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 10px 14px 12px;
  color: var(--text-2);
  font-weight: 600;
  font-size: 0.93rem;
  border-bottom: 3px solid transparent;
  text-decoration: none !important;
}

.compact .tab {
  padding: 8px 12px 9px;
}

.tab:hover {
  color: var(--text);
}

.tab.active {
  color: var(--accent);
  border-bottom-color: var(--accent);
}

.tab-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--text-3);
  opacity: 0.6;
}

.tab-dot.ready {
  background: var(--ok);
  opacity: 1;
}

.tab-dot.error {
  background: var(--err);
  opacity: 1;
}

.proj-body {
  padding-top: 20px;
  padding-bottom: 24px;
}
</style>
