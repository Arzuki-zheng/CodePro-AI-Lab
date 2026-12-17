/**
 * 模擬測試模式（每個專題一份，不會被儲存；重新整理後一律關閉）。
 *
 * - aiEnabled：由老師手動產生「模擬 AI 預測」，畫面會標示「模擬」，
 *   絕不會被當成真正的模型推論結果。
 * - deviceEnabled：啟用「虛擬 micro:bit」，在沒有硬體時驗證網站邏輯，
 *   連線狀態會顯示為「虛擬裝置（模擬）」，不是實體連線。
 */
import { reactive } from 'vue'
import type { ProjectId } from '@/types/project'

export interface SimulationState {
  aiEnabled: boolean
  /** 模擬的類別分數（className → 0~1） */
  scores: Record<string, number>
  deviceEnabled: boolean
}

const states = new Map<ProjectId, SimulationState>()

export function useSimulationState(id: ProjectId): SimulationState {
  let s = states.get(id)
  if (!s) {
    s = reactive<SimulationState>({ aiEnabled: false, scores: {}, deviceEnabled: false })
    states.set(id, s)
  }
  return s
}

export function resetAllSimulations(): void {
  for (const s of states.values()) {
    s.aiEnabled = false
    s.deviceEnabled = false
    s.scores = {}
  }
}
