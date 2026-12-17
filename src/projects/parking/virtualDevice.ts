import { reactive } from 'vue'
import type { VirtualDevice } from '@/types/serial'

/**
 * 虛擬 micro:bit（智慧閘門）：模擬一個「依協定回應」的裝置，
 * 用來在沒有硬體時測試網站流程。不是學生的 MakeCode 解答。
 */
export function createParkingVirtualDevice(emit: (line: string) => void) {
  const ui = reactive({ gate: 'closed' as 'open' | 'closed', led: '' as '' | 'green' | 'red', autoCloseSec: 3, silent: false })
  const timers = new Set<ReturnType<typeof setTimeout>>()
  const later = (ms: number, fn: () => void) => {
    const t = setTimeout(() => {
      timers.delete(t)
      fn()
    }, ms)
    timers.add(t)
  }
  const reply = (line: string, ms = 60) => later(ms, () => !ui.silent && emit(line))
  const open = () => {
    ui.gate = 'open'
    reply('GATE:OPEN', 400)
    later(400 + ui.autoCloseSec * 1000, () => {
      ui.gate = 'closed'
      ui.led = ''
      if (!ui.silent) emit('GATE:CLOSED')
    })
  }
  const device: VirtualDevice = {
    name: '智慧閘門 micro:bit（虛擬）',
    receive(line) {
      reply(`ACK:${line}`)
      if (line === 'ALLOW') {
        ui.led = 'green'
        open()
      } else if (line === 'OPEN') {
        open()
      } else if (line === 'DENY') {
        ui.led = 'red'
        later(1500, () => (ui.led = ''))
      } else if (line === 'CLOSE' || line === 'RESET') {
        ui.gate = 'closed'
        ui.led = ''
        reply('GATE:CLOSED', 400)
      }
    },
    dispose() {
      timers.forEach(clearTimeout)
      timers.clear()
    },
  }
  return { device, ui }
}
