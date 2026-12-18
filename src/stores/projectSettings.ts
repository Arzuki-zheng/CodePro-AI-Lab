import { computed, reactive, watch } from 'vue'
import type { ProjectId } from '@/types/project'
import type { BuiltinRecognizerId } from '@/types/ai'
import type { ClassMapping } from '@/utils/classMapping'
import { loadJSON, saveJSON } from '@/utils/storage'
import { PROJECTS } from '@/config/projects'

/**
 * 每個專題的使用者設定（存在這台電腦的瀏覽器 localStorage，不會上傳）。
 */
export interface ProjectSettings {
  /** 老師設定的模型網址（例如 Teachable Machine 分享連結） */
  modelUrl: string
  /** 使用內建辨識器（車牌 OCR、硬幣尺寸）；空字串代表使用 Teachable Machine 模型 */
  recognizer: '' | BuiltinRecognizerId
  /** 辨識信心門檻 0~1 */
  threshold: number
  /** 類別角色對應（key: 角色，value: 模型類別名稱） */
  mapping: ClassMapping
  /** 以「模型類別清單」記錄 mapping 是針對哪一組類別設定的 */
  mappingLabels: string[]
  /** 攝影機畫面是否鏡像（Teachable Machine 預設鏡像） */
  mirror: boolean
  cameraId: string
  micId: string
  /** 各專題 DEMO 的額外設定 */
  demo: Record<string, unknown>
}

const defaults = (id: ProjectId): ProjectSettings => {
  const p = PROJECTS.find((x) => x.id === id)
  return {
    modelUrl: p?.defaultModelUrl ?? '',
    recognizer: '',
    threshold: 0.8,
    mapping: {},
    mappingLabels: [],
    mirror: true,
    cameraId: '',
    micId: '',
    demo: {},
  }
}

const cache = new Map<ProjectId, ProjectSettings>()

export function useProjectSettings(id: ProjectId): ProjectSettings {
  let s = cache.get(id)
  if (!s) {
    const stored = loadJSON<Partial<ProjectSettings>>(`settings.${id}`, {})
    s = reactive({ ...defaults(id), ...stored, demo: { ...(stored.demo ?? {}) } }) as ProjectSettings
    cache.set(id, s)
    watch(s, (v) => saveJSON(`settings.${id}`, v), { deep: true })
  }
  return s
}

/** 讀取 DEMO 專用設定（帶預設值） */
export function demoSetting<T>(settings: ProjectSettings, key: string, fallback: T): T {
  const v = settings.demo[key]
  return (v === undefined ? fallback : v) as T
}

/** DEMO 設定的可寫 computed（自動存到 localStorage） */
export function useDemoSetting<T>(settings: ProjectSettings, key: string, fallback: T) {
  return computed<T>({
    get: () => demoSetting(settings, key, fallback),
    set: (v: T) => {
      settings.demo[key] = v
    },
  })
}
