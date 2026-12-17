import { onScopeDispose, watch } from 'vue'
import type { ProjectId } from '@/types/project'
import type { PoseKeypoint } from '@/types/ai'
import { getModelHandle, useModelSlot } from '@/stores/models'
import { useProjectSettings } from '@/stores/projectSettings'
import { errorMessage } from '@/utils/format'
import type { CameraController } from './useCamera'
import { createEngineState, createRateMeter, makeFrame, type AIEngine } from './aiEngine'

/** PoseNet 的輸入解析度（Teachable Machine Pose 預設 257） */
export const POSE_CANVAS_SIZE = 257

/**
 * Teachable Machine Pose 即時推論。
 * 和 Teachable Machine 網站相同：先把攝影機畫面裁成正方形（並依設定鏡像），
 * 再交給 PoseNet 找關鍵點，最後由學生訓練的分類器判斷姿勢。
 */
export function usePoseAI(id: ProjectId, camera: CameraController, options: { maxFps?: number } = {}): AIEngine {
  const state = createEngineState()
  const settings = useProjectSettings(id)
  const slot = useModelSlot(id)
  const meter = createRateMeter(state.rate)
  const interval = 1000 / (options.maxFps ?? 12)
  let raf = 0
  let token = 0
  let busy = false
  let lastRun = 0
  let canvas: HTMLCanvasElement | null = null

  function capture(video: HTMLVideoElement): HTMLCanvasElement {
    if (!canvas) {
      canvas = document.createElement('canvas')
      canvas.width = canvas.height = POSE_CANVAS_SIZE
    }
    const ctx = canvas.getContext('2d')!
    const w = video.videoWidth
    const h = video.videoHeight
    const side = Math.min(w, h)
    const sx = (w - side) / 2
    const sy = (h - side) / 2
    ctx.save()
    if (settings.mirror) {
      ctx.translate(POSE_CANVAS_SIZE, 0)
      ctx.scale(-1, 1)
    }
    ctx.drawImage(video, sx, sy, side, side, 0, 0, POSE_CANVAS_SIZE, POSE_CANVAS_SIZE)
    ctx.restore()
    return canvas
  }

  async function start(): Promise<boolean> {
    stop()
    const handle = getModelHandle(id)
    if (!handle || handle.kind !== 'pose') {
      state.error.value = '尚未載入姿態模型，請先在「模型測試」載入模型。'
      return false
    }
    state.error.value = null
    state.starting.value = true
    const my = ++token
    const ok = camera.active.value || (await camera.start(settings.cameraId || undefined))
    if (my !== token) return false
    state.starting.value = false
    if (!ok) {
      state.error.value = camera.error.value
      return false
    }
    state.running.value = true
    meter.reset()
    const loop = (now: number) => {
      if (my !== token) return
      raf = requestAnimationFrame(loop)
      if (busy || now - lastRun < interval || !camera.ready()) return
      const h = getModelHandle(id)
      const video = camera.videoEl.value
      if (!h || h.kind !== 'pose' || !video) return
      busy = true
      lastRun = now
      const t0 = performance.now()
      const input = capture(video)
      h.model
        .estimatePose(input, false)
        .then(async ({ pose, posenetOutput }) => {
          const preds = await h.model.predict(posenetOutput)
          if (my !== token) return
          const dt = performance.now() - t0
          state.inferenceMs.value = dt
          meter.tick()
          const keypoints: PoseKeypoint[] | undefined = pose?.keypoints.map((k) => ({
            part: k.part,
            score: k.score,
            position: { x: k.position.x, y: k.position.y },
          }))
          state.frame.value = makeFrame(
            preds.map((p) => ({ className: String(p.className), probability: p.probability })),
            'model',
            dt,
            { keypoints, sourceSize: { width: POSE_CANVAS_SIZE, height: POSE_CANVAS_SIZE } },
          )
        })
        .catch((err) => {
          if (my !== token) return
          state.error.value = `推論失敗：${errorMessage(err)}`
          stop()
        })
        .finally(() => {
          busy = false
        })
    }
    raf = requestAnimationFrame(loop)
    return true
  }

  function stop(): void {
    token++
    cancelAnimationFrame(raf)
    state.running.value = false
    state.starting.value = false
    busy = false
    meter.reset()
    camera.stop()
  }

  watch(() => slot.version, () => {
    if (state.running.value) stop()
    state.frame.value = null
  })
  onScopeDispose(stop)

  return { ...state, start, stop }
}
