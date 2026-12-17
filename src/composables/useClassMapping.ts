import { computed, watch } from 'vue'
import type { ProjectConfig } from '@/types/project'
import { useModelSlot } from '@/stores/models'
import { useProjectSettings } from '@/stores/projectSettings'
import { autoMapClasses, missingRoles, roleOf, sanitizeMapping, type ClassMapping } from '@/utils/classMapping'
import { simulationLabels } from './useAIRunner'

/**
 * Class Mapping：把「學生模型的實際類別名稱」對應到「網站功能角色」。
 * 學生的類別名稱不會被修改。新模型載入（類別清單改變）時會自動重新配對一次。
 */
export function useClassMapping(project: ProjectConfig) {
  const slot = useModelSlot(project.id)
  const settings = useProjectSettings(project.id)

  /** 有模型用模型類別；沒有模型時（模擬模式）用預設名稱 */
  const labels = computed(() => simulationLabels(project, slot.labels))

  watch(
    labels,
    (list) => {
      const same = list.length === settings.mappingLabels.length && list.every((l, i) => l === settings.mappingLabels[i])
      if (!same) {
        settings.mapping = autoMapClasses(project.roles, list)
        settings.mappingLabels = [...list]
      }
    },
    { immediate: true },
  )

  const mapping = computed<ClassMapping>(() => sanitizeMapping(project.roles, settings.mapping, labels.value))

  const roleNames = computed<Record<string, string>>(() => {
    const out: Record<string, string> = {}
    for (const role of project.roles) for (const c of mapping.value[role.key] ?? []) out[c] = role.label
    return out
  })

  const missing = computed(() => missingRoles(project.roles, mapping.value))

  function role(className: string | null | undefined): string | null {
    return roleOf(mapping.value, className)
  }

  function setRole(key: string, classes: string[]) {
    settings.mapping = { ...settings.mapping, [key]: classes }
  }

  function resetAuto() {
    settings.mapping = autoMapClasses(project.roles, labels.value)
  }

  return { labels, mapping, roleNames, missing, role, setRole, resetAuto }
}

export type ClassMappingApi = ReturnType<typeof useClassMapping>
