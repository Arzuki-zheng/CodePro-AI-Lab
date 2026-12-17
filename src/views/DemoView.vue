<script setup lang="ts">
import { computed, defineAsyncComponent, watch, type Component } from 'vue'
import type { ProjectConfig, ProjectId } from '@/types/project'
import { autoLoadPublishedModel } from '@/stores/models'

const props = defineProps<{ project: ProjectConfig }>()

const DEMOS: Record<ProjectId, Component> = {
  maze: defineAsyncComponent(() => import('@/projects/maze/MazeDemo.vue')),
  parking: defineAsyncComponent(() => import('@/projects/parking/ParkingDemo.vue')),
  lighting: defineAsyncComponent(() => import('@/projects/lighting/LightingDemo.vue')),
  coin: defineAsyncComponent(() => import('@/projects/coin/CoinDemo.vue')),
  dance: defineAsyncComponent(() => import('@/projects/dance/DanceDemo.vue')),
}

const demo = computed(() => DEMOS[props.project.id])
// 網站有公開模型時自動載入（使用者手動卸載後不再自動載入）
watch(() => props.project.id, (id) => void autoLoadPublishedModel(id), { immediate: true })
</script>

<template>
  <component :is="demo" :project="project" />
</template>
