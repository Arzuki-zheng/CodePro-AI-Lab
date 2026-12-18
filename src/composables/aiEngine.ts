import { ref, shallowRef, type Ref, type ShallowRef } from 'vue'
import type { ClassScore, FrameOverlay, PredictionFrame, PredictionSource, PoseKeypoint } from '@/types/ai'
import { topOf } from '@/utils/stableDetector'

/** 三種 AI composable 共用的介面 */
export interface AIEngine {
  frame: ShallowRef<PredictionFrame | null>
  running: Ref<boolean>
  starting: Ref<boolean>
  error: Ref<string | null>
  /** 每秒產生的預測次數 */
  rate: Ref<number>
  /** 最近一次推論耗時（毫秒） */
  inferenceMs: Ref<number>
  start(): Promise<boolean>
  stop(): void
}

export function createEngineState() {
  return {
    frame: shallowRef<PredictionFrame | null>(null),
    running: ref(false),
    starting: ref(false),
    error: ref<string | null>(null),
    rate: ref(0),
    inferenceMs: ref(0),
  }
}

export function makeFrame(
  scores: ClassScore[],
  source: PredictionSource,
  inferenceMs: number,
  extra: { keypoints?: PoseKeypoint[]; sourceSize?: { width: number; height: number }; overlay?: FrameOverlay } = {},
): PredictionFrame {
  return { scores, top: topOf(scores), source, timestamp: Date.now(), inferenceMs, ...extra }
}

/** 計算每秒更新次數（指數平滑） */
export function createRateMeter(target: Ref<number>) {
  let last = 0
  return {
    tick(now = performance.now()) {
      if (last) {
        const inst = 1000 / Math.max(1, now - last)
        target.value = target.value ? target.value * 0.8 + inst * 0.2 : inst
      }
      last = now
    },
    reset() {
      last = 0
      target.value = 0
    },
  }
}
