<script setup lang="ts">
import type { ProjectConfig } from '@/types/project'
import type { ClassMappingApi } from '@/composables/useClassMapping'
import AppIcon from './AppIcon.vue'

const props = defineProps<{ project: ProjectConfig; api: ClassMappingApi }>()

function toggle(key: string, cls: string, multiple: boolean) {
  const cur = props.api.mapping.value[key] ?? []
  if (multiple) props.api.setRole(key, cur.includes(cls) ? cur.filter((c) => c !== cls) : [...cur, cls])
}

function choose(key: string, value: string) {
  props.api.setRole(key, value ? [value] : [])
}
</script>

<template>
  <section class="panel mapping">
    <header class="panel-head">
      <h3>類別對應（Class Mapping）</h3>
      <button class="btn sm ghost" type="button" title="依類別名稱重新自動配對" @click="api.resetAuto()"><AppIcon name="reset" :size="14" />自動配對</button>
    </header>
    <div class="panel-body stack">
      <p class="small muted">把模型的實際類別對應到網站功能。學生的類別名稱不會被修改；設定只存在這台電腦。</p>
      <div v-for="role in project.roles" :key="role.key" class="map-row">
        <div class="map-role">
          <b>{{ role.label }}</b>
          <span v-if="role.optional" class="muted small">（選用）</span>
          <p v-if="role.description" class="small muted">{{ role.description }}</p>
        </div>
        <div v-if="role.multiple" class="map-multi">
          <label v-for="c in api.labels.value" :key="c" class="check small">
            <input type="checkbox" :checked="(api.mapping.value[role.key] ?? []).includes(c)" @change="toggle(role.key, c, true)" />
            {{ c }}
          </label>
        </div>
        <select
          v-else
          class="select"
          :value="api.mapping.value[role.key]?.[0] ?? ''"
          :aria-label="`${role.label} 對應的類別`"
          @change="choose(role.key, ($event.target as HTMLSelectElement).value)"
        >
          <option value="">（未對應）</option>
          <option v-for="c in api.labels.value" :key="c" :value="c">{{ c }}</option>
        </select>
      </div>
      <p v-if="api.missing.value.length" class="notice warn small">
        <AppIcon name="alert" :size="16" />尚未對應：{{ api.missing.value.map((r) => r.label).join('、') }}。這些功能在 DEMO 中不會被 AI 觸發。
      </p>
    </div>
  </section>
</template>

<style scoped>
.map-row {
  display: grid;
  grid-template-columns: 1fr minmax(160px, 1fr);
  gap: 12px;
  align-items: start;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--border);
}

.map-row:last-of-type {
  border-bottom: 0;
}

.map-multi {
  display: grid;
  gap: 4px;
}
</style>
