import { reactive } from 'vue'
import type { VirtualDevice } from '@/types/serial'

/**
 * 虛擬 micro:bit（存錢筒）：依協定保存待投面額，按下「投入硬幣」時模擬紅外線感測器，
 * 回傳 SENSOR:DETECTED、ACCEPTED、TOTAL。只用於測試網站流程。
 */
export function createCoinVirtualDevice(emit: (line: string) => void) {
  const ui = reactive({ pending: null as number | null, total: 0 })
  const device: VirtualDevice = {
    name: '存錢筒 micro:bit（虛擬）',
    receive(line) {
      setTimeout(() => emit(`ACK:${line}`), 40)
      const m = /^COIN:(1|5|10|50)$/.exec(line)
      if (m) ui.pending = Number(m[1])
      else if (line === 'COIN:CANCEL') ui.pending = null
      else if (line === 'RESET') {
        ui.pending = null
        ui.total = 0
        setTimeout(() => emit('TOTAL:0'), 80)
      }
    },
  }
  /** 模擬硬幣通過紅外線感測器 */
  function insertCoin() {
    emit('SENSOR:DETECTED')
    if (ui.pending === null) return // 沒有待投面額：不計算
    const v = ui.pending
    ui.pending = null
    ui.total += v
    setTimeout(() => {
      emit(`ACCEPTED:${v}`)
      emit(`TOTAL:${ui.total}`)
    }, 60)
  }
  return { device, ui, insertCoin }
}
