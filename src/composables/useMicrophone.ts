import { onScopeDispose, ref, shallowRef } from 'vue'

export type MicrophoneController = ReturnType<typeof useMicrophone>

function micError(err: unknown): string {
  const name = err instanceof DOMException ? err.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return '沒有麥克風權限。請允許這個網站使用麥克風後重新整理。'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return '找不到麥克風，請確認麥克風已連接。'
  if (name === 'NotReadableError') return '麥克風正被其他程式使用，請關閉後再試。'
  return `無法開啟麥克風：${err instanceof Error ? err.message : String(err)}`
}

/**
 * 麥克風音量與音波（給畫面顯示用）。
 * 語音辨識（speech-commands）會自己另外開一個麥克風串流；兩者都會在停止時釋放。
 */
export function useMicrophone() {
  const analyser = shallowRef<AnalyserNode | null>(null)
  const active = ref(false)
  const error = ref<string | null>(null)
  const level = ref(0)
  const devices = ref<{ deviceId: string; label: string }[]>([])
  const currentDeviceId = ref('')
  let stream: MediaStream | null = null
  let ctx: AudioContext | null = null
  let timer: ReturnType<typeof setInterval> | null = null
  let token = 0

  async function refreshDevices(): Promise<void> {
    if (!navigator.mediaDevices?.enumerateDevices) return
    try {
      const list = await navigator.mediaDevices.enumerateDevices()
      devices.value = list
        .filter((d) => d.kind === 'audioinput')
        .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `麥克風 ${i + 1}` }))
    } catch {
      /* ignore */
    }
  }

  async function start(deviceId?: string): Promise<boolean> {
    stop()
    const my = ++token
    error.value = null
    if (!navigator.mediaDevices?.getUserMedia) {
      error.value = '這個瀏覽器無法使用麥克風。請使用 Chrome / Edge，並透過 https:// 或 localhost 開啟網站。'
      return false
    }
    try {
      const audio: MediaTrackConstraints = { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      if (deviceId) audio.deviceId = { exact: deviceId }
      const s = await navigator.mediaDevices.getUserMedia({ audio, video: false })
      if (my !== token) {
        s.getTracks().forEach((t) => t.stop())
        return false
      }
      stream = s
      currentDeviceId.value = s.getAudioTracks()[0]?.getSettings().deviceId ?? deviceId ?? ''
      ctx = new AudioContext()
      const source = ctx.createMediaStreamSource(s)
      const node = ctx.createAnalyser()
      node.fftSize = 2048
      node.smoothingTimeConstant = 0.6
      source.connect(node)
      analyser.value = node
      const buf = new Float32Array(node.fftSize)
      timer = setInterval(() => {
        node.getFloatTimeDomainData(buf)
        let sum = 0
        for (let i = 0; i < buf.length; i++) sum += buf[i]! * buf[i]!
        const rms = Math.sqrt(sum / buf.length)
        level.value = Math.min(1, rms * 4)
      }, 66)
      active.value = true
      void refreshDevices()
      return true
    } catch (err) {
      if (my === token) error.value = micError(err)
      return false
    }
  }

  function stop(): void {
    token++
    if (timer) clearInterval(timer)
    timer = null
    stream?.getTracks().forEach((t) => t.stop())
    stream = null
    analyser.value?.disconnect()
    analyser.value = null
    if (ctx && ctx.state !== 'closed') void ctx.close()
    ctx = null
    active.value = false
    level.value = 0
  }

  onScopeDispose(stop)

  return { analyser, active, error, level, devices, currentDeviceId, start, stop, refreshDevices }
}
