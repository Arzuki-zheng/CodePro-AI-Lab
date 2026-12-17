import { onScopeDispose, watch } from 'vue'
import type { ProjectConfig } from '@/types/project'
import type { VirtualDevice } from '@/types/serial'
import { useSimulationState } from '@/stores/simulation'
import { getSerialService } from '@/services/serialService'
import { toast } from '@/stores/app'

/**
 * 依「虛擬 micro:bit」開關，掛上或移除專題的虛擬裝置。
 * 實體 micro:bit 已連線時不允許啟用（避免兩邊同時收送）。
 */
export function useVirtualDevice(project: ProjectConfig, factory: (emit: (line: string) => void) => VirtualDevice) {
  const sim = useSimulationState(project.id)
  const serial = getSerialService()

  watch(
    () => sim.deviceEnabled,
    (on) => {
      if (on) {
        const device = factory((line) => serial.injectSimulated(line))
        if (!serial.attachVirtual(device)) {
          sim.deviceEnabled = false
          toast('實體 micro:bit 已連線，無法同時啟用虛擬 micro:bit。', 'warn')
        }
      } else {
        serial.detachVirtual()
      }
    },
    { immediate: true },
  )

  // 實體裝置連線後，虛擬裝置會被自動移除，同步關閉開關
  watch(
    () => serial.state.virtualDevice,
    (name) => {
      if (!name && sim.deviceEnabled) sim.deviceEnabled = false
    },
  )

  onScopeDispose(() => {
    if (sim.deviceEnabled) {
      sim.deviceEnabled = false
      serial.detachVirtual()
    }
  })

  return { sim }
}
