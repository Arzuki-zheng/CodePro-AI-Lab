/**
 * 三種 Teachable Machine 模型的載入器。
 *
 * 依照各函式庫實際支援的 API 實作，不假設三者相同：
 * - Image：@teachablemachine/image 的 load(url, metadata) / loadFromFiles(json, weights, metadata)
 * - Pose ：@teachablemachine/pose  的 load(url, metadata) / loadFromFiles(json, weights, metadata)
 *          （另外會從 Google 伺服器下載 PoseNet 骨架模型，需要網路）
 * - Audio：@tensorflow-models/speech-commands 的 create('BROWSER_FFT', undefined, 模型, metadata)
 *          模型可以是網址，或記憶體中的 ModelArtifacts（ZIP 載入時使用）
 */
import type { CustomMobileNet } from '@teachablemachine/image'
import type { CustomPoseNet } from '@teachablemachine/pose'
import type { SpeechCommandRecognizer } from '@tensorflow-models/speech-commands'
import type { AIKind, BuiltinRecognizerId, FrameOverlay } from '@/types/ai'
import { AI_KIND_SHORT } from '@/types/ai'
import { loadTf } from './runtime'
import { detectKind, labelsOf, normalizeModelBaseUrl, ModelFileError, type ModelFileSet } from './modelFiles'

/**
 * 影像辨識器的共同介面：Teachable Machine 的 CustomMobileNet，
 * 或內建的車牌 OCR、硬幣尺寸辨識都符合這個介面。
 */
export interface ImagePredictor {
  predict(input: HTMLVideoElement, flipped?: boolean): Promise<{ className: string; probability: number }[]>
  /** 最近一次預測的畫面標示（內建辨識器使用） */
  lastOverlay?: FrameOverlay
}

export interface ImageModelHandle {
  kind: 'image'
  labels: string[]
  modelName: string
  model: ImagePredictor
  /** 內建辨識器的代號；Teachable Machine 模型為 undefined */
  builtin?: BuiltinRecognizerId
  dispose(): void
}

export interface PoseModelHandle {
  kind: 'pose'
  labels: string[]
  modelName: string
  model: CustomPoseNet
  dispose(): void
}

export interface AudioModelHandle {
  kind: 'audio'
  labels: string[]
  modelName: string
  recognizer: SpeechCommandRecognizer
  dispose(): void
}

export type ModelHandle = ImageModelHandle | PoseModelHandle | AudioModelHandle

function assertKind(expected: AIKind, actual: AIKind | 'unknown') {
  if (actual === 'unknown') return // 無法判斷時交給函式庫載入，失敗會再回報
  if (actual !== expected) {
    throw new ModelFileError(
      `模型類型不符：這個專題需要「${AI_KIND_SHORT[expected]}」模型，但選擇的是「${AI_KIND_SHORT[actual]}」模型。`,
    )
  }
}

function toAbsoluteUrl(url: string): string {
  try {
    return new URL(url, window.location.href).href
  } catch {
    return url
  }
}

async function fetchMetadata(baseUrl: string): Promise<Record<string, unknown>> {
  let res: Response
  try {
    res = await fetch(baseUrl + 'metadata.json', { cache: 'no-store' })
  } catch {
    throw new ModelFileError(`無法連線到 ${baseUrl}metadata.json（網路中斷，或伺服器不允許跨網域讀取）。`)
  }
  if (!res.ok) throw new ModelFileError(`找不到 metadata.json（HTTP ${res.status}）：${baseUrl}metadata.json`)
  try {
    return (await res.json()) as Record<string, unknown>
  } catch {
    throw new ModelFileError('metadata.json 不是有效的 JSON。')
  }
}

function modelNameOf(metadata: Record<string, unknown>, fallback: string): string {
  const name = metadata.modelName
  return typeof name === 'string' && name && name !== 'untitled' ? name : fallback
}

// ───────────── 由網址載入 ─────────────

export async function loadModelFromUrl(expected: AIKind, url: string): Promise<ModelHandle> {
  const base = toAbsoluteUrl(normalizeModelBaseUrl(url))
  if (!base) throw new ModelFileError('請輸入模型網址。')
  await loadTf()
  const metadata = await fetchMetadata(base)
  assertKind(expected, detectKind(metadata))
  const modelUrl = base + 'model.json'
  const name = modelNameOf(metadata, base)

  if (expected === 'image') {
    const tmImage = await import('@teachablemachine/image')
    const model = await tmImage.load(modelUrl, metadata as unknown as tmImageMetadata)
    return imageHandle(model, name)
  }
  if (expected === 'pose') {
    const tmPose = await import('@teachablemachine/pose')
    const model = await tmPose.load(modelUrl, metadata as unknown as tmPoseMetadata)
    return poseHandle(model, name)
  }
  const speech = await import('@tensorflow-models/speech-commands')
  const recognizer = speech.create('BROWSER_FFT', undefined, modelUrl, metadata as never)
  await recognizer.ensureModelLoaded()
  return audioHandle(recognizer, name)
}

type tmImageMetadata = Parameters<typeof import('@teachablemachine/image').load>[1]
type tmPoseMetadata = Parameters<typeof import('@teachablemachine/pose').load>[1]

// ───────────── 由本機檔案載入（ZIP 或個別檔案） ─────────────

export async function loadModelFromFiles(expected: AIKind, set: ModelFileSet): Promise<ModelHandle> {
  assertKind(expected, set.kind)
  await loadTf()
  const name = modelNameOf(set.metadataParsed, set.modelJson.name)

  if (expected === 'image' || expected === 'pose') {
    if (set.weights.length !== 1) {
      throw new ModelFileError(`Teachable Machine 匯出的${AI_KIND_SHORT[expected]}模型應只有一個 weights.bin，但這個模型有 ${set.weights.length} 個權重檔。`)
    }
    const weights = set.weights[0]!
    if (expected === 'image') {
      const tmImage = await import('@teachablemachine/image')
      const model = await tmImage.loadFromFiles(set.modelJson, weights, set.metadata)
      return imageHandle(model, name)
    }
    const tmPose = await import('@teachablemachine/pose')
    const model = await tmPose.loadFromFiles(set.modelJson, weights, set.metadata)
    return poseHandle(model, name)
  }

  // Audio：speech-commands 0.4.1 支援直接傳入 ModelArtifacts 與 metadata 物件
  const weightSpecs = (set.modelJsonParsed.weightsManifest ?? []).flatMap((g) => g.weights)
  const buffers = await Promise.all(set.weights.map((w) => w.arrayBuffer()))
  const total = buffers.reduce((n, b) => n + b.byteLength, 0)
  const weightData = new Uint8Array(total)
  let offset = 0
  for (const b of buffers) {
    weightData.set(new Uint8Array(b), offset)
    offset += b.byteLength
  }
  const artifacts = {
    modelTopology: set.modelJsonParsed.modelTopology as object,
    weightSpecs: weightSpecs as never[],
    weightData: weightData.buffer,
  }
  const speech = await import('@tensorflow-models/speech-commands')
  const recognizer = speech.create('BROWSER_FFT', undefined, artifacts as never, set.metadataParsed as never)
  await recognizer.ensureModelLoaded()
  return audioHandle(recognizer, name)
}

// ───────────── handles ─────────────

/**
 * Teachable Machine 0.8.x 的 dispose() 在 tfjs 1.3.1 下會丟出
 * 「Cannot read properties of undefined (reading 'dispose')」。
 * 卸載／換模型不能因此失敗：先嘗試官方 dispose，失敗時改為直接釋放內部的 tfjs 模型。
 */
function safeDispose(model: unknown): void {
  const m = model as { dispose?: () => void; model?: { dispose?: () => void } }
  try {
    m.dispose?.()
    return
  } catch {
    /* 改用下面的方式 */
  }
  try {
    m.model?.dispose?.()
  } catch {
    /* 權重可能已釋放，忽略 */
  }
}

function imageHandle(model: CustomMobileNet, name: string): ImageModelHandle {
  return {
    kind: 'image',
    labels: model.getClassLabels().map(String),
    modelName: name,
    model,
    dispose: () => safeDispose(model),
  }
}

function poseHandle(model: CustomPoseNet, name: string): PoseModelHandle {
  return {
    kind: 'pose',
    labels: model.getClassLabels().map(String),
    modelName: name,
    model,
    dispose: () => safeDispose(model),
  }
}

function audioHandle(recognizer: SpeechCommandRecognizer, name: string): AudioModelHandle {
  return {
    kind: 'audio',
    labels: recognizer.wordLabels().map(String),
    modelName: name,
    recognizer,
    dispose: () => {
      try {
        if (recognizer.isListening()) void recognizer.stopListening()
      } catch {
        /* ignore */
      }
      // speech-commands 0.4.1 沒有公開 dispose；釋放 tfjs 模型的權重
      safeDispose((recognizer as unknown as { model?: unknown }).model)
    },
  }
}

export { labelsOf }
