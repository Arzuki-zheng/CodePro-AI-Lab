<script setup lang="ts">
import { computed, watch } from 'vue'
import type { ProjectConfig } from '@/types/project'
import { autoLoadPublishedModel } from '@/stores/models'
import { useAIRunner } from '@/composables/useAIRunner'
import { useClassMapping } from '@/composables/useClassMapping'
import { appState } from '@/stores/app'
import ModelLoader from '@/components/ModelLoader.vue'
import ClassMappingEditor from '@/components/ClassMappingEditor.vue'
import AIInputPanel from '@/components/AIInputPanel.vue'
import PredictionPanel from '@/components/PredictionPanel.vue'
import ThresholdControl from '@/components/ThresholdControl.vue'
import SimulationPanel from '@/components/SimulationPanel.vue'
import PlateOcrPanel from '@/components/PlateOcrPanel.vue'
import CoinVisionPanel from '@/components/CoinVisionPanel.vue'

const props = defineProps<{ project: ProjectConfig }>()
const runner = useAIRunner(props.project)
const mapping = useClassMapping(props.project)
// 網站有公開模型時自動載入（使用者手動卸載後不再自動載入）
watch(() => props.project.id, (id) => void autoLoadPublishedModel(id), { immediate: true })
const builtin = computed(() => (runner.slot.source?.type === 'builtin' ? runner.slot.source.name : null))
</script>

<template>
  <div class="model-test">
    <div class="col">
      <ModelLoader :project="project" />
      <ClassMappingEditor v-if="runner.slot.labels.length || runner.sim.aiEnabled" :project="project" :api="mapping" />
    </div>
    <div class="col">
      <section class="panel">
        <header class="panel-head">
          <h3>{{ project.aiKind === 'audio' ? '麥克風輸入' : '攝影機輸入' }}</h3>
          <span v-if="project.aiKind === 'pose'" class="small muted">含人體骨架與關鍵點</span>
        </header>
        <div class="panel-body"><AIInputPanel :runner="runner" /></div>
      </section>
      <PlateOcrPanel v-if="builtin === 'plate-ocr'" :project="project" />
      <CoinVisionPanel v-if="builtin === 'coin-vision'" />
    </div>
    <div class="col">
      <section class="panel">
        <div class="panel-body stack">
          <PredictionPanel
            :frame="runner.frame.value"
            :labels="runner.labels.value"
            :threshold="runner.settings.threshold"
            :running="runner.running.value"
            :rate="runner.engine.rate.value"
            :inference-ms="runner.engine.inferenceMs.value"
            :role-names="mapping.roleNames.value"
          />
          <ThresholdControl v-model="runner.settings.threshold" hint="最高分的類別必須超過門檻，網站才會把它當成「確定的判斷」。" />
        </div>
      </section>
      <SimulationPanel v-if="appState.displayMode === 'dev'" :runner="runner" />
    </div>
  </div>
</template>

<style scoped>
.model-test {
  display: grid;
  grid-template-columns: minmax(300px, 1.05fr) minmax(300px, 1fr) minmax(300px, 1fr);
  gap: 16px;
  align-items: start;
}

.col {
  display: grid;
  gap: 16px;
  /* 避免攝影機、麥克風畫面或長類別名稱撐破欄寬 */
  min-width: 0;
}

@media (max-width: 1200px) {
  .model-test {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }

  .col:first-child {
    grid-column: 1 / -1;
  }
}
</style>
