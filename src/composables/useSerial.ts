import { computed, getCurrentScope, onScopeDispose } from 'vue'
import { getSerialService } from '@/services/serialService'
import type { SerialMessage } from '@/types/serial'

/**
 * 取得全站共用的 Serial 服務。
 * 在元件內呼叫 onMessage() 時，元件卸載會自動取消訂閱，避免切換專題後仍處理舊訊息。
 */
export function useSerial() {
  const service = getSerialService()
  const state = service.state

  function onMessage(handler: (msg: SerialMessage) => void): () => void {
    const off = service.onMessage(handler)
    if (getCurrentScope()) onScopeDispose(off)
    return off
  }

  return {
    service,
    state,
    connected: computed(() => state.status === 'connected'),
    /** 實體裝置或虛擬裝置（模擬）任一可收送 */
    linkAvailable: computed(() => state.status === 'connected' || state.virtualDevice !== null),
    simulated: computed(() => state.status !== 'connected' && state.virtualDevice !== null),
    connect: service.connect.bind(service),
    disconnect: service.disconnect.bind(service),
    send: service.send.bind(service),
    onMessage,
  }
}
