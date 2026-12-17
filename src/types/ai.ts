/** AI 模型類型：對應 Teachable Machine 的三種專案 */
export type AIKind = 'image' | 'audio' | 'pose'

export const AI_KIND_LABEL: Record<AIKind, string> = {
  image: 'Teachable Machine Image（影像分類）',
  audio: 'Teachable Machine Audio（聲音辨識）',
  pose: 'Teachable Machine Pose（姿態辨識）',
}

export const AI_KIND_SHORT: Record<AIKind, string> = {
  image: '影像分類',
  audio: '聲音辨識',
  pose: '姿態辨識',
}

/** 單一類別的「信心分數」（模型對這一次輸入的輸出機率，不是模型準確率） */
export interface ClassScore {
  className: string
  probability: number
}

/**
 * 預測來源：
 * - model：真的由已載入的 TensorFlow.js 模型推論而來
 * - simulation：老師／學生在「模擬測試模式」手動產生，畫面上必須明確標示
 */
export type PredictionSource = 'model' | 'simulation'

export interface PoseKeypoint {
  part: string
  score: number
  position: { x: number; y: number }
}

export interface PredictionFrame {
  scores: ClassScore[]
  top: ClassScore | null
  source: PredictionSource
  timestamp: number
  /** 單次推論耗時（毫秒）；模擬資料為 0 */
  inferenceMs: number
  /** Pose 模型的人體關鍵點（座標以輸入畫面像素為單位） */
  keypoints?: PoseKeypoint[]
  /** 產生關鍵點時的來源畫面寬高 */
  sourceSize?: { width: number; height: number }
}

export type ModelStatus = 'empty' | 'loading' | 'ready' | 'error'

export type ModelSourceInfo =
  | { type: 'url'; url: string }
  | { type: 'files'; names: string[] }
  | { type: 'local-dev'; path: string }
  | { type: 'published'; id: string }
