<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'
import SerialTerminal from '@/components/SerialTerminal.vue'
import ToastHost from '@/components/ToastHost.vue'
import { getProject } from '@/config/projects'
import { appState } from '@/stores/app'

const route = useRoute()
const project = computed(() => getProject(route.params.projectId as string | undefined))
const accentStyle = computed(() =>
  project.value ? { '--accent': project.value.accent, '--accent-contrast': project.value.accentContrast } : {},
)
</script>

<template>
  <div class="app" :style="accentStyle" :class="{ 'show-mode': appState.displayMode === 'show' }">
    <AppHeader />
    <main class="app-main">
      <RouterView />
    </main>
    <SerialTerminal />
    <ToastHost />
  </div>
</template>

<style scoped>
.app {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.app-main {
  flex: 1;
  padding-bottom: 56px; /* Serial Terminal 收合列 */
}
</style>
