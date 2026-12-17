import { reactive } from 'vue'
import type { VirtualDevice } from '@/types/serial'

/**
 * 虛擬 micro:bit（魔法迷宮）：只用來在沒有硬體時測試網站。
 * 它只會「顯示」收到的指令（LED 箭頭、蜂鳴器提示），不代表學生的 MakeCode 程式。
 */
export function createMazeVirtualDevice() {
  const ui = reactive({ led: '', buzzer: '', received: [] as string[] })
  let timer: ReturnType<typeof setTimeout> | null = null
  const flash = (text: string) => {
    ui.buzzer = text
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => (ui.buzzer = ''), 1200)
  }
  const device: VirtualDevice = {
    name: '魔法迷宮 micro:bit（虛擬）',
    receive(line) {
      ui.received.unshift(line)
      ui.received.splice(8)
      const [cmd, arg] = line.split(':')
      if (cmd === 'LUMOS') {
        ui.led = arg ?? ''
        flash('嗶～（Lumos）')
      } else if (cmd === 'RADAR') {
        const d = Number(arg)
        flash(d <= 3 ? '嗶嗶嗶嗶（很近）' : d <= 8 ? '嗶－嗶－（中等）' : '嗶———（很遠）')
      } else if (cmd === 'COLLISION') {
        flash('咚！（撞牆）')
      } else if (cmd === 'WIN') {
        ui.led = 'WIN'
        flash('♪ 勝利音樂')
      } else if (cmd === 'RESET') {
        ui.led = ''
        ui.buzzer = ''
      }
    },
    dispose() {
      if (timer) clearTimeout(timer)
    },
  }
  return { device, ui }
}
