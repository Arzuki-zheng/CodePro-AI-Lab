/**
 * 解析使用者選擇的模型檔案（ZIP 或 model.json + metadata.json + weights.bin）。
 *
 * Teachable Machine 匯出的 TensorFlow.js 模型包含：
 *   - model.json     模型結構與權重清單（weightsManifest）
 *   - weights.bin    權重
 *   - metadata.json  類別名稱等資訊
 * Image / Pose 的 metadata 有 labels 與 packageName；Audio 的 metadata 有 wordLabels。
 */
import type { AIKind } from '@/types/ai'

export interface ModelFileSet {
  modelJson: File
  metadata: File
  weights: File[]
  modelJsonParsed: ModelJson
  metadataParsed: Record<string, unknown>
  kind: AIKind | 'unknown'
  labels: string[]
  names: string[]
}

export interface ModelJson {
  modelTopology?: unknown
  format?: string
  weightsManifest?: { paths: string[]; weights: unknown[] }[]
  [key: string]: unknown
}

export class ModelFileError extends Error {}

const basename = (p: string) => p.split(/[\\/]/).pop() ?? p

export function detectKind(metadata: Record<string, unknown>): AIKind | 'unknown' {
  const pkg = String(metadata.packageName ?? '').toLowerCase()
  if (pkg.includes('pose')) return 'pose'
  if (pkg.includes('image')) return 'image'
  if (Array.isArray(metadata.wordLabels) || 'tfjsSpeechCommandsVersion' in metadata) return 'audio'
  // 舊版 Image metadata 可能沒有 packageName，但有 labels 與 imageSize
  if (Array.isArray(metadata.labels) && 'imageSize' in metadata) return 'image'
  if (Array.isArray(metadata.labels) && 'modelSettings' in metadata) return 'pose'
  return 'unknown'
}

export function labelsOf(metadata: Record<string, unknown>): string[] {
  const list = (metadata.wordLabels ?? metadata.labels ?? metadata.words) as unknown
  return Array.isArray(list) ? list.map(String) : []
}

async function readJson<T>(file: File, label: string): Promise<T> {
  try {
    return JSON.parse(await file.text()) as T
  } catch {
    throw new ModelFileError(`${label} 不是有效的 JSON 檔案：${file.name}`)
  }
}

async function expandZip(zipFile: File): Promise<File[]> {
  const { default: JSZip } = await import('jszip')
  let zip: InstanceType<typeof JSZip>
  try {
    zip = await JSZip.loadAsync(await zipFile.arrayBuffer())
  } catch {
    throw new ModelFileError(`無法解壓縮 ${zipFile.name}，請確認是 Teachable Machine 匯出的 ZIP 檔。`)
  }
  const out: File[] = []
  const entries = Object.values(zip.files).filter((f) => !f.dir && !f.name.startsWith('__MACOSX/'))
  for (const entry of entries) {
    const data = await entry.async('arraybuffer')
    // tf.io.browserFiles 以「檔名」比對 weightsManifest，所以只保留檔名，去掉 ZIP 內的資料夾路徑
    out.push(new File([data], basename(entry.name)))
  }
  return out
}

/** 由使用者選擇的檔案（可包含 ZIP）整理出完整的模型檔案組 */
export async function collectModelFiles(input: File[]): Promise<ModelFileSet> {
  if (input.length === 0) throw new ModelFileError('沒有選擇任何檔案。')

  if (input.some((f) => f.name.toLowerCase().endsWith('.tm'))) {
    throw new ModelFileError(
      '.tm 是 Teachable Machine 的「專案檔」，不是可推論的模型。請在 Teachable Machine 開啟專案後，選擇「匯出模型 → TensorFlow.js → 下載我的模型」，再載入下載的 ZIP。',
    )
  }

  const files: File[] = []
  for (const f of input) {
    if (f.name.toLowerCase().endsWith('.zip')) files.push(...(await expandZip(f)))
    else files.push(f)
  }

  const byName = new Map<string, File>()
  for (const f of files) byName.set(basename(f.name).toLowerCase(), f)

  const modelJson = byName.get('model.json')
  const metadata = byName.get('metadata.json')
  const missing: string[] = []
  if (!modelJson) missing.push('model.json')
  if (!metadata) missing.push('metadata.json')
  if (!modelJson || !metadata) {
    throw new ModelFileError(`缺少模型檔案：${missing.join('、')}。請選擇 Teachable Machine 匯出的 ZIP，或同時選取 model.json、metadata.json、weights.bin。`)
  }

  const modelJsonParsed = await readJson<ModelJson>(modelJson, 'model.json')
  const metadataParsed = await readJson<Record<string, unknown>>(metadata, 'metadata.json')
  if (!modelJsonParsed.modelTopology || !Array.isArray(modelJsonParsed.weightsManifest)) {
    throw new ModelFileError('model.json 缺少 modelTopology 或 weightsManifest，可能不是 TensorFlow.js Layers 模型。')
  }

  const weightPaths = modelJsonParsed.weightsManifest.flatMap((g) => g.paths ?? [])
  const weights: File[] = []
  const missingWeights: string[] = []
  for (const p of weightPaths) {
    const f = byName.get(basename(p).toLowerCase())
    if (f) weights.push(f)
    else missingWeights.push(basename(p))
  }
  if (missingWeights.length) {
    throw new ModelFileError(`缺少權重檔案：${missingWeights.join('、')}（model.json 中有列出）。`)
  }

  return {
    modelJson,
    metadata,
    weights,
    modelJsonParsed,
    metadataParsed,
    kind: detectKind(metadataParsed),
    labels: labelsOf(metadataParsed),
    names: files.map((f) => basename(f.name)),
  }
}

/** 把模型網址整理成資料夾網址（結尾為 /） */
export function normalizeModelBaseUrl(url: string): string {
  let u = url.trim()
  if (!u) return u
  u = u.replace(/[?#].*$/, '')
  u = u.replace(/(model|metadata)\.json$/i, '')
  if (!u.endsWith('/')) u += '/'
  return u
}
