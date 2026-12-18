/**
 * 模型狀態（每個專題一份）。
 * 模型在「模型測試」與「實際 DEMO」分頁之間共用，不需要重新載入；
 * 推論迴圈、攝影機與麥克風則由各分頁自行啟動並在離開時釋放。
 */
import { reactive } from 'vue'
import type { AIKind, BuiltinRecognizerId, ModelSourceInfo, ModelStatus } from '@/types/ai'
import type { ProjectId } from '@/types/project'
import { getProject } from '@/config/projects'
import { demoSetting, useProjectSettings } from '@/stores/projectSettings'
import { errorMessage } from '@/utils/format'
import type { ModelHandle } from '@/ai/loaders'
import type { ModelFileSet } from '@/ai/modelFiles'

export interface ModelSlot {
  status: ModelStatus
  kind: AIKind
  labels: string[]
  modelName: string
  source: ModelSourceInfo | null
  error: string | null
  loadedAt: number | null
  /** 每次重新載入 +1，讓使用中的推論迴圈知道模型換了 */
  version: number
  loadMs: number | null
}

const slots = new Map<ProjectId, ModelSlot>()
/** 實際模型物件不放進 reactive，避免 Vue Proxy 包住 tfjs 物件 */
const handles = new Map<ProjectId, ModelHandle>()
const pending = new Map<ProjectId, number>()

/** 釋放模型失敗時不可影響卸載或換模型 */
function disposeQuietly(handle: ModelHandle | undefined): void {
  try {
    handle?.dispose()
  } catch (err) {
    console.warn('釋放模型時發生錯誤（已忽略）', err)
  }
}

export function useModelSlot(id: ProjectId): ModelSlot {
  let slot = slots.get(id)
  if (!slot) {
    const project = getProject(id)!
    slot = reactive<ModelSlot>({
      status: 'empty',
      kind: project.aiKind,
      labels: [],
      modelName: '',
      source: null,
      error: null,
      loadedAt: null,
      version: 0,
      loadMs: null,
    })
    slots.set(id, slot)
  }
  return slot
}

export function getModelHandle(id: ProjectId): ModelHandle | null {
  return handles.get(id) ?? null
}

async function runLoad(id: ProjectId, source: ModelSourceInfo, loader: () => Promise<ModelHandle>): Promise<boolean> {
  const slot = useModelSlot(id)
  const ticket = (pending.get(id) ?? 0) + 1
  pending.set(id, ticket)
  slot.status = 'loading'
  slot.error = null
  const t0 = performance.now()
  try {
    const handle = await loader()
    if (pending.get(id) !== ticket) {
      disposeQuietly(handle) // 已有更新的載入請求
      return false
    }
    const old = handles.get(id)
    handles.set(id, handle)
    disposeQuietly(old)
    slot.labels = handle.labels
    slot.modelName = handle.modelName
    slot.source = source
    slot.loadedAt = Date.now()
    slot.loadMs = Math.round(performance.now() - t0)
    slot.status = 'ready'
    slot.version++
    // 記住使用者選的是內建辨識器還是 Teachable Machine 模型
    useProjectSettings(id).recognizer = source.type === 'builtin' ? source.name : ''
    return true
  } catch (err) {
    if (pending.get(id) !== ticket) return false
    slot.status = handles.has(id) ? 'ready' : 'error'
    slot.error = friendlyLoadError(err)
    return false
  }
}

export function friendlyLoadError(err: unknown): string {
  const msg = errorMessage(err)
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) {
    return `下載失敗：${msg}。請確認網路連線與網址；Pose 模型另外需要從 storage.googleapis.com 下載 PoseNet。`
  }
  if (/Weight file with basename/i.test(msg)) return `權重檔名稱與 model.json 不一致：${msg}`
  return msg
}

export function loadModelFromUrl(id: ProjectId, url: string): Promise<boolean> {
  const slot = useModelSlot(id)
  return runLoad(id, { type: 'url', url }, async () => {
    const { loadModelFromUrl: load } = await import('@/ai/loaders')
    return load(slot.kind, url)
  })
}

export function loadModelFromLocalDev(id: ProjectId, path: string): Promise<boolean> {
  const slot = useModelSlot(id)
  return runLoad(id, { type: 'local-dev', path }, async () => {
    const { loadModelFromUrl: load } = await import('@/ai/loaders')
    return load(slot.kind, `/__local/models/${path}/`)
  })
}

// ── 網站公開模型（public/published-models/，由 scripts/publish-models.mjs 產生） ──

export interface PublishedModelInfo {
  kind: AIKind
  labels: string[]
  modelName: string
  publishedAt: string
}

let publishedIndex: Promise<Partial<Record<ProjectId, PublishedModelInfo>>> | null = null
/** 使用者手動卸載過的專題，不再自動載入 */
const autoLoadSuppressed = new Set<ProjectId>()

/** 讀取網站公開模型清單；沒有公開模型時回傳空物件 */
export function fetchPublishedModels(): Promise<Partial<Record<ProjectId, PublishedModelInfo>>> {
  publishedIndex ??= (async () => {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}published-models/index.json`, { cache: 'no-cache' })
      if (!res.ok) return {}
      const data = (await res.json()) as { models?: Partial<Record<ProjectId, PublishedModelInfo>> }
      return data.models ?? {}
    } catch {
      return {}
    }
  })()
  return publishedIndex
}

export function publishedModelUrl(id: ProjectId): string {
  return `${import.meta.env.BASE_URL}published-models/${id}/`
}

export function loadPublishedModel(id: ProjectId): Promise<boolean> {
  const slot = useModelSlot(id)
  autoLoadSuppressed.delete(id)
  return runLoad(id, { type: 'published', id }, async () => {
    const { loadModelFromUrl: load } = await import('@/ai/loaders')
    return load(slot.kind, publishedModelUrl(id))
  })
}

// ── 內建辨識器（車牌 OCR、硬幣尺寸＋顏色）──

/** 老師登記的車牌（車牌 OCR 使用） */
export function registeredPlates(id: ProjectId): string[] {
  return demoSetting<string[]>(useProjectSettings(id), 'ocrPlates', [])
}

export function loadBuiltinModel(id: ProjectId, name: BuiltinRecognizerId): Promise<boolean> {
  autoLoadSuppressed.delete(id)
  return runLoad(id, { type: 'builtin', name }, async () => {
    if (name === 'plate-ocr') {
      const { createPlateOcrHandle } = await import('@/ai/builtin/plateOcr')
      return createPlateOcrHandle(() => registeredPlates(id))
    }
    const { createCoinVisionHandle } = await import('@/ai/builtin/coinVision')
    return createCoinVisionHandle()
  })
}

/** 登記車牌改變時更新類別清單（不重新載入、不中斷辨識） */
export function refreshBuiltinLabels(id: ProjectId): void {
  const handle = handles.get(id)
  if (handle?.kind !== 'image' || handle.builtin !== 'plate-ocr') return
  const labels = [...registeredPlates(id), ...handle.labels.slice(-2)]
  handle.labels = labels
  useModelSlot(id).labels = labels
}

/**
 * 進入「模型測試」或「實際 DEMO」時呼叫：目前沒有載入任何模型、使用者也沒有手動卸載過時，
 * 依上次的選擇載入內建辨識器，否則載入網站的公開模型（如果有）。
 */
export async function autoLoadPublishedModel(id: ProjectId): Promise<boolean> {
  const slot = useModelSlot(id)
  if (slot.status !== 'empty' || autoLoadSuppressed.has(id)) return false
  const builtin = useProjectSettings(id).recognizer
  if (builtin && getProject(id)?.builtinRecognizer?.id === builtin) return loadBuiltinModel(id, builtin)
  const index = await fetchPublishedModels()
  const info = index[id]
  if (!info || info.kind !== slot.kind) return false
  // 等待清單期間使用者可能已經自行載入模型
  if (slot.status !== 'empty' || autoLoadSuppressed.has(id)) return false
  return loadPublishedModel(id)
}

export function loadModelFromFiles(id: ProjectId, files: File[]): Promise<boolean> {
  const slot = useModelSlot(id)
  return runLoad(id, { type: 'files', names: files.map((f) => f.name) }, async () => {
    const [{ collectModelFiles }, { loadModelFromFiles: load }] = await Promise.all([
      import('@/ai/modelFiles'),
      import('@/ai/loaders'),
    ])
    const set: ModelFileSet = await collectModelFiles(files)
    return load(slot.kind, set)
  })
}

export function unloadModel(id: ProjectId): void {
  const slot = useModelSlot(id)
  autoLoadSuppressed.add(id)
  useProjectSettings(id).recognizer = ''
  pending.set(id, (pending.get(id) ?? 0) + 1)
  disposeQuietly(handles.get(id))
  handles.delete(id)
  slot.status = 'empty'
  slot.labels = []
  slot.modelName = ''
  slot.source = null
  slot.error = null
  slot.loadedAt = null
  slot.loadMs = null
  slot.version++
}

/** 測試用：直接放入一個 handle */
export function __setModelHandleForTest(id: ProjectId, handle: ModelHandle | null): void {
  const slot = useModelSlot(id)
  if (handle) {
    handles.set(id, handle)
    slot.labels = handle.labels
    slot.status = 'ready'
  } else {
    handles.delete(id)
    slot.status = 'empty'
  }
  slot.version++
}
