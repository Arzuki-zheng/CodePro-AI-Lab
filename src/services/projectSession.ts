/**
 * 切換專題時釋放共用資源。
 *
 * 攝影機、麥克風與推論迴圈由各頁面元件在卸載時自動釋放（onScopeDispose）；
 * 這裡負責「跨頁面」的共用資源：
 * - Serial：中斷與上一個專題 micro:bit 的連線，避免把指令送到錯誤的裝置。
 * - 虛擬 micro:bit 與模擬模式：全部關閉。
 */
import type { ProjectId } from '@/types/project'
import { getSerialService } from './serialService'
import { resetAllSimulations } from '@/stores/simulation'
import { toast } from '@/stores/app'

let activeProject: ProjectId | null = null

export function currentProjectId(): ProjectId | null {
  return activeProject
}

export async function releaseProjectResources(next: ProjectId): Promise<void> {
  const prev = activeProject
  activeProject = next
  if (prev === null || prev === next) return
  const serial = getSerialService()
  resetAllSimulations()
  serial.detachVirtual()
  if (serial.isConnected) {
    await serial.disconnect('切換專題，已中斷 Serial 連線')
    toast('已切換專題：為避免指令送錯裝置，Serial 已中斷，請重新連接此專題的 micro:bit。', 'warn', 6000)
  }
}
