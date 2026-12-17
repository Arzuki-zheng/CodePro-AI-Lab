import { onScopeDispose, ref, shallowRef, watch } from 'vue'

export type CameraController = ReturnType<typeof useCamera>

function cameraError(err: unknown): string {
  const name = err instanceof DOMException ? err.name : ''
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return '沒有攝影機權限。請點網址列左側的圖示，允許這個網站使用攝影機後重新整理。'
    case 'NotFoundError':
    case 'OverconstrainedError':
      return '找不到攝影機，請確認攝影機已連接，或改選其他攝影機。'
    case 'NotReadableError':
    case 'AbortError':
      return '攝影機正被其他程式使用（例如視訊軟體或另一個分頁），請關閉後再試。'
    default:
      return `無法開啟攝影機：${err instanceof Error ? err.message : String(err)}`
  }
}

/**
 * 攝影機控制。元件卸載（離開分頁、切換專題）時會自動停止所有影像軌道，釋放攝影機。
 */
export function useCamera() {
  const videoEl = shallowRef<HTMLVideoElement | null>(null)
  const stream = shallowRef<MediaStream | null>(null)
  const active = ref(false)
  const starting = ref(false)
  const error = ref<string | null>(null)
  const devices = ref<{ deviceId: string; label: string }[]>([])
  const currentDeviceId = ref('')
  let token = 0

  async function refreshDevices(): Promise<void> {
    if (!navigator.mediaDevices?.enumerateDevices) return
    try {
      const list = await navigator.mediaDevices.enumerateDevices()
      devices.value = list
        .filter((d) => d.kind === 'videoinput')
        .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `攝影機 ${i + 1}` }))
    } catch {
      /* ignore */
    }
  }

  async function attach(): Promise<void> {
    const el = videoEl.value
    const s = stream.value
    if (!el || !s) return
    if (el.srcObject !== s) el.srcObject = s
    el.muted = true
    el.playsInline = true
    try {
      await el.play()
    } catch {
      /* 元件切換時 play() 可能被中斷，忽略 */
    }
  }

  async function start(deviceId?: string): Promise<boolean> {
    stop()
    const my = ++token
    error.value = null
    if (!navigator.mediaDevices?.getUserMedia) {
      error.value = '這個瀏覽器無法使用攝影機。請使用 Chrome / Edge，並透過 https:// 或 localhost 開啟網站。'
      return false
    }
    starting.value = true
    try {
      const video: MediaTrackConstraints = { width: { ideal: 640 }, height: { ideal: 480 } }
      if (deviceId) video.deviceId = { exact: deviceId }
      const s = await navigator.mediaDevices.getUserMedia({ video, audio: false })
      if (my !== token) {
        s.getTracks().forEach((t) => t.stop())
        return false
      }
      stream.value = s
      const track = s.getVideoTracks()[0]
      currentDeviceId.value = track?.getSettings().deviceId ?? deviceId ?? ''
      track?.addEventListener('ended', () => {
        if (stream.value === s) {
          error.value = '攝影機已中斷連線。'
          stop()
        }
      })
      active.value = true
      await attach()
      void refreshDevices()
      return true
    } catch (err) {
      if (my === token) error.value = cameraError(err)
      return false
    } finally {
      if (my === token) starting.value = false
    }
  }

  function stop(): void {
    token++
    stream.value?.getTracks().forEach((t) => t.stop())
    stream.value = null
    if (videoEl.value) {
      videoEl.value.pause()
      videoEl.value.srcObject = null
    }
    active.value = false
    starting.value = false
  }

  /** 等待影像有畫面（videoWidth > 0） */
  function ready(): boolean {
    const el = videoEl.value
    return !!el && el.readyState >= 2 && el.videoWidth > 0
  }

  watch(videoEl, () => void attach())
  onScopeDispose(stop)

  return { videoEl, stream, active, starting, error, devices, currentDeviceId, start, stop, ready, refreshDevices }
}
