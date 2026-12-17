<script setup lang="ts">
import type { ProjectConfig } from '@/types/project'
import PresentationViewer from '@/components/PresentationViewer.vue'

defineProps<{ project: ProjectConfig }>()
</script>

<template>
  <PresentationViewer :project="project" />
</template>
