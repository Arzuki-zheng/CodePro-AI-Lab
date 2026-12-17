import { onScopeDispose, watch } from 'vue'
import type { ProjectId } from '@/types/project'
import { getModelHandle, useModelSlot } from '@/stores/models'
import { useProjectSettings } from '@/stores/projectSettings'
import { errorMessage } from '@/utils/format'
import type { MicrophoneController } from './useMicrophone'
import { createEngineState, createRateMeter, makeFrame, type AIEngine } from './aiEngine'

/**
 * Teachable Machine Audio（speech-commands BROWSER_FFT）即時辨識。
 *
 * - probabilityThreshold = 0、invokeCallbackOnNoiseAndUnknown = true、suppressionTimeMillis = 0：
 *   每次辨識都回傳所有類別的信心分數，讓畫面可以即時顯示；門檻判斷交給網站。
 * - overlapFactor 0.75：大約每 0.25 秒更新一次。
 * - 停止時呼叫 stopListening()，speech-commands 會關閉 AudioContext 並停止麥克風軌道。
 */
export function useAudioAI(id: ProjectId, mic: MicrophoneController): AIEngine {
  const state = createEngineState()
  const settings = useProjectSettings(id)
  const slot = useModelSlot(id)
  const meter = createRateMeter(state.rate)
  let token = 0
  let listeningRecognizer: { isListening(): boolean; stopListening(): Promise<void> } | null = null

  async function start(): Promise<boolean> {
    await stopAsync()
    const handle = getModelHandle(id)
    if (!handle || handle.kind !== 'audio') {
      state.error.value = '尚未載入聲音模型，請先在「模型測試」載入模型。'
      return false
    }
    const my = ++token
    state.error.value = null
    state.starting.value = true
    const recognizer = handle.recognizer
    const labels = handle.labels
    const deviceId = settings.micId || undefined
    try {
      await recognizer.listen(
        async (result) => {
          if (my !== token) return
          const raw = result.scores as Float32Array
          meter.tick()
          state.frame.value = makeFrame(
            labels.map((className, i) => ({ className, probability: raw[i] ?? 0 })),
            'model',
            0,
          )
        },
        {
          includeSpectrogram: false,
          probabilityThreshold: 0,
          invokeCallbackOnNoiseAndUnknown: true,
          overlapFactor: 0.75,
          suppressionTimeMillis: 0,
          audioTrackConstraints: deviceId ? { deviceId: { exact: deviceId } } : undefined,
        },
      )
      listeningRecognizer = recognizer
    } catch (err) {
      if (my === token) {
        state.starting.value = false
        const name = err instanceof DOMException ? err.name : ''
        state.error.value =
          name === 'NotAllowedError'
            ? '沒有麥克風權限。請允許這個網站使用麥克風後重新整理。'
            : `無法開始聲音辨識：${errorMessage(err)}`
      }
      return false
    }
    if (my !== token) {
      await safeStop(recognizer)
      return false
    }
    // 畫面上的音波（另一個串流，只用來顯示）
    await mic.start(deviceId)
    if (my !== token) {
      mic.stop()
      return false
    }
    state.starting.value = false
    state.running.value = true
    return true
  }

  async function safeStop(r: { isListening(): boolean; stopListening(): Promise<void> } | null) {
    if (!r) return
    try {
      if (r.isListening()) await r.stopListening()
    } catch {
      /* ignore */
    }
  }

  async function stopAsync(): Promise<void> {
    token++
    const r = listeningRecognizer
    listeningRecognizer = null
    state.running.value = false
    state.starting.value = false
    meter.reset()
    mic.stop()
    await safeStop(r)
  }

  function stop(): void {
    void stopAsync()
  }

  watch(() => slot.version, () => {
    if (state.running.value) stop()
    state.frame.value = null
  })
  onScopeDispose(stop)

  return { ...state, start, stop }
}
