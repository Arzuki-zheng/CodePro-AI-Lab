import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick } from 'vue'
import { useCamera } from '@/composables/useCamera'
import { useMicrophone } from '@/composables/useMicrophone'
import { useImageAI } from '@/composables/useImageAI'
import { useAudioAI } from '@/composables/useAudioAI'
import { useAIRunner } from '@/composables/useAIRunner'
import { __setModelHandleForTest } from '@/stores/models'
import { useSimulationState } from '@/stores/simulation'
import { getProject } from '@/config/projects'
import type { ModelHandle } from '@/ai/loaders'

function fakeTrack() {
  return { stop: vi.fn(), getSettings: () => ({ deviceId: 'dev-1' }), addEventListener: vi.fn(), readyState: 'live' }
}
function fakeStream() {
  const tracks = [fakeTrack()]
  return { tracks, getTracks: () => tracks, getVideoTracks: () => tracks, getAudioTracks: () => tracks }
}

let streams: ReturnType<typeof fakeStream>[] = []
const contexts: { close: ReturnType<typeof vi.fn>; state: string }[] = []

beforeEach(() => {
  streams = []
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: vi.fn(async () => {
        const s = fakeStream()
        streams.push(s)
        return s
      }),
      enumerateDevices: vi.fn(async () => []),
    },
  })
  ;(globalThis as unknown as { AudioContext: unknown }).AudioContext = class {
    state = 'running'
    close = vi.fn(async () => {
      this.state = 'closed'
    })
    constructor() {
      contexts.push(this)
    }
    createMediaStreamSource() {
      return { connect: vi.fn() }
    }
    createAnalyser() {
      return { fftSize: 2048, smoothingTimeConstant: 0, disconnect: vi.fn(), getFloatTimeDomainData: vi.fn() }
    }
  }
})

afterEach(() => {
  __setModelHandleForTest('parking', null)
  __setModelHandleForTest('maze', null)
})

const fakeVideo = () =>
  ({ readyState: 4, videoWidth: 640, videoHeight: 480, srcObject: null, muted: false, playsInline: false, play: vi.fn(async () => {}), pause: vi.fn() }) as unknown as HTMLVideoElement

describe('攝影機、麥克風與推論迴圈的資源釋放', () => {
  it('useCamera：元件卸載（scope 結束）時停止所有影像軌道', async () => {
    const scope = effectScope()
    const camera = scope.run(() => useCamera())!
    expect(await camera.start()).toBe(true)
    expect(camera.active.value).toBe(true)
    scope.stop()
    expect(streams[0]!.tracks[0]!.stop).toHaveBeenCalled()
    expect(camera.active.value).toBe(false)
  })

  it('useCamera：權限被拒時顯示友善訊息，不會崩潰', async () => {
    navigator.mediaDevices.getUserMedia = vi.fn(async () => {
      throw new DOMException('denied', 'NotAllowedError')
    })
    const scope = effectScope()
    const camera = scope.run(() => useCamera())!
    expect(await camera.start()).toBe(false)
    expect(camera.error.value).toContain('權限')
    scope.stop()
  })

  it('useMicrophone：停止時關閉 AudioContext 與麥克風軌道', async () => {
    const scope = effectScope()
    const mic = scope.run(() => useMicrophone())!
    expect(await mic.start()).toBe(true)
    scope.stop()
    expect(streams[0]!.tracks[0]!.stop).toHaveBeenCalled()
    expect(contexts.at(-1)!.close).toHaveBeenCalled()
  })

  it('useImageAI：推論迴圈產生「model」來源的結果；卸載後迴圈停止且釋放攝影機', async () => {
    const predict = vi.fn(async () => [
      { className: 'A', probability: 0.9 },
      { className: 'B', probability: 0.1 },
    ])
    __setModelHandleForTest('parking', { kind: 'image', labels: ['A', 'B'], modelName: 't', model: { predict }, dispose() {} } as unknown as ModelHandle)
    const scope = effectScope()
    const { camera, ai } = scope.run(() => {
      const camera = useCamera()
      camera.videoEl.value = fakeVideo()
      return { camera, ai: useImageAI('parking', camera, { maxFps: 60 }) }
    })!
    expect(await ai.start()).toBe(true)
    await vi.waitFor(() => expect(ai.frame.value?.top?.className).toBe('A'), { timeout: 2000 })
    expect(ai.frame.value?.source).toBe('model')
    scope.stop()
    const calls = predict.mock.calls.length
    await new Promise((r) => setTimeout(r, 120))
    expect(predict.mock.calls.length).toBe(calls)
    expect(camera.active.value).toBe(false)
    expect(streams[0]!.tracks[0]!.stop).toHaveBeenCalled()
  })

  it('useImageAI：沒有模型時不會啟動，並提示先載入模型', async () => {
    const scope = effectScope()
    const ai = scope.run(() => useImageAI('parking', useCamera()))!
    expect(await ai.start()).toBe(false)
    expect(ai.error.value).toContain('尚未載入')
    expect(streams.length).toBe(0) // 不會開啟攝影機
    scope.stop()
  })

  it('useAudioAI：卸載時呼叫 stopListening 並釋放顯示用麥克風', async () => {
    let listening = false
    const stopListening = vi.fn(async () => {
      listening = false
    })
    const recognizer = {
      listen: vi.fn(async (cb: (r: { scores: Float32Array }) => void, _config?: Record<string, unknown>) => {
        listening = true
        cb({ scores: new Float32Array([0.1, 0.85, 0.05]) })
      }),
      isListening: () => listening,
      stopListening,
      wordLabels: () => ['Background Noise', 'Lumos', 'Revelio'],
    }
    __setModelHandleForTest('maze', { kind: 'audio', labels: ['Background Noise', 'Lumos', 'Revelio'], modelName: 't', recognizer, dispose() {} } as unknown as ModelHandle)
    const scope = effectScope()
    const ai = scope.run(() => useAudioAI('maze', useMicrophone()))!
    expect(await ai.start()).toBe(true)
    expect(ai.frame.value?.top).toEqual({ className: 'Lumos', probability: expect.closeTo(0.85, 5) })
    const cfg = recognizer.listen.mock.calls[0]![1]
    expect(cfg).toMatchObject({ probabilityThreshold: 0, invokeCallbackOnNoiseAndUnknown: true, suppressionTimeMillis: 0 })
    scope.stop()
    await nextTick()
    await vi.waitFor(() => expect(stopListening).toHaveBeenCalled())
    expect(streams.every((s) => s.tracks.every((t) => t.stop.mock.calls.length > 0))).toBe(true)
  })

  it('模擬模式：預測標示為 simulation，且不會開啟攝影機', async () => {
    const project = getProject('coin')!
    const scope = effectScope()
    const runner = scope.run(() => useAIRunner(project))!
    const sim = useSimulationState('coin')
    sim.aiEnabled = true
    await nextTick()
    sim.scores = { '1 元': 0, '5 元': 0.93, '10 元': 0.02, '背景／空白': 0.05 }
    await vi.waitFor(() => expect(runner.frame.value?.top?.className).toBe('5 元'), { timeout: 1000 })
    expect(runner.frame.value?.source).toBe('simulation')
    expect(streams.length).toBe(0)
    sim.aiEnabled = false
    scope.stop()
    expect(runner.frame.value).toBeNull()
  })
})
