import { onScopeDispose, watch } from 'vue'
import type { ProjectId } from '@/types/project'
import { getModelHandle, useModelSlot } from '@/stores/models'
import { useProjectSettings } from '@/stores/projectSettings'
import { errorMessage } from '@/utils/format'
import type { CameraController } from './useCamera'
import { createEngineState, createRateMeter, makeFrame, type AIEngine } from './aiEngine'

/**
 * Teachable Machine Image 即時推論。
 * 使用 requestAnimationFrame 迴圈並限制最高頻率；上一次推論還沒結束時不會重疊執行。
 * 離開頁面時自動停止推論迴圈並釋放攝影機。
 */
export function useImageAI(id: ProjectId, camera: CameraController, options: { maxFps?: number } = {}): AIEngine {
  const state = createEngineState()
  const settings = useProjectSettings(id)
  const slot = useModelSlot(id)
  const meter = createRateMeter(state.rate)
  const interval = 1000 / (options.maxFps ?? 15)
  let raf = 0
  let token = 0
  let busy = false
  let lastRun = 0

  async function start(): Promise<boolean> {
    stop()
    const handle = getModelHandle(id)
    if (!handle || handle.kind !== 'image') {
      state.error.value = '尚未載入影像模型，請先在「模型測試」載入模型。'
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
      if (!h || h.kind !== 'image' || !video) return
      busy = true
      lastRun = now
      const t0 = performance.now()
      h.model
        .predict(video, settings.mirror)
        .then((preds) => {
          if (my !== token) return
          const dt = performance.now() - t0
          state.inferenceMs.value = dt
          meter.tick()
          state.frame.value = makeFrame(
            preds.map((p) => ({ className: String(p.className), probability: p.probability })),
            'model',
            dt,
            { overlay: h.model.lastOverlay },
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

  // 模型被換掉或卸載時停止
  watch(() => slot.version, () => {
    if (state.running.value) stop()
    state.frame.value = null
  })
  onScopeDispose(stop)

  return { ...state, start, stop }
}
