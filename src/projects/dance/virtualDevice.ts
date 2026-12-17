import { reactive } from 'vue'
import type { VirtualDevice } from '@/types/serial'

/** 虛擬 micro:bit（跳舞機）：顯示收到的 TARGET / RESULT / SCORE，踏板由畫面按鈕或鍵盤模擬 */
export function createDanceVirtualDevice(emit: (line: string) => void) {
  const ui = reactive({ target: '' as '' | 'LEFT' | 'RIGHT', result: '', score: 0, running: false, pads: { LEFT: false, RIGHT: false } })
  const device: VirtualDevice = {
    name: '跳舞機 micro:bit（虛擬）',
    receive(line) {
      const [cmd, arg] = line.split(':')
      if (cmd === 'TARGET' && (arg === 'LEFT' || arg === 'RIGHT')) ui.target = arg
      else if (cmd === 'RESULT') ui.result = arg ?? ''
      else if (cmd === 'SCORE') ui.score = Number(arg) || 0
      else if (line === 'GAME:START') ui.running = true
      else if (line === 'GAME:STOP') {
        ui.running = false
        ui.target = ''
      }
    },
  }
  function setPad(pad: 'LEFT' | 'RIGHT', down: boolean) {
    if (ui.pads[pad] === down) return
    ui.pads[pad] = down
    emit(`PAD:${pad}:${down ? 'DOWN' : 'UP'}`)
  }
  return { device, ui, setPad }
}
