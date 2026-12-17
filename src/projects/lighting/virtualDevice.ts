import { reactive } from 'vue'
import type { VirtualDevice } from '@/types/serial'

/**
 * 虛擬 micro:bit A + B（智慧燈光）：A 收到指令後回 ACK，
 * 模擬 Radio 傳給 B，B 控制燈後再由 A 回報 LIGHT_STATUS。
 * 可勾選「B 沒有回應」來測試網站不會假裝已關燈。
 */
export function createLightingVirtualDevice(emit: (line: string) => void) {
  const ui = reactive({ light: 'OFF' as 'ON' | 'OFF', receiverOffline: false, radioDelayMs: 400 })
  const timers = new Set<ReturnType<typeof setTimeout>>()
  const later = (ms: number, fn: () => void) => {
    const t = setTimeout(() => {
      timers.delete(t)
      fn()
    }, ms)
    timers.add(t)
  }
  const device: VirtualDevice = {
    name: '燈光 micro:bit A+B（虛擬）',
    receive(line) {
      later(50, () => emit(`ACK:${line}`))
      if (line === 'LIGHT:ON' || line === 'LIGHT:OFF') {
        const state = line.endsWith('ON') ? 'ON' : 'OFF'
        if (ui.receiverOffline) return
        later(ui.radioDelayMs, () => {
          ui.light = state
          emit(`LIGHT_STATUS:${state}`)
        })
      }
    },
    dispose() {
      timers.forEach(clearTimeout)
      timers.clear()
    },
  }
  return { device, ui }
}
