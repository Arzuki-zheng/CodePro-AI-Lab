import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import type { ProjectConfig } from '@/types/project'
import type { PredictionFrame } from '@/types/ai'
import { useModelSlot } from '@/stores/models'
import { useProjectSettings } from '@/stores/projectSettings'
import { useSimulationState } from '@/stores/simulation'
import { useCamera } from './useCamera'
import { useMicrophone } from './useMicrophone'
import { useImageAI } from './useImageAI'
import { usePoseAI } from './usePoseAI'
import { useAudioAI } from './useAudioAI'
import { makeFrame, type AIEngine } from './aiEngine'

/** 沒有載入模型時，模擬模式使用的類別名稱 */
export function simulationLabels(project: ProjectConfig, modelLabels: string[]): string[] {
  if (modelLabels.length) return modelLabels
  if (project.id === 'parking') return ['車牌 A（模擬）', '車牌 B（模擬）', '車牌 C（模擬）', 'Background']
  return project.roles.map((r) => r.expected[0] ?? r.label)
}

/**
 * 統一的 AI 執行器：依專題的 AI 類型選擇 Image / Pose / Audio，
 * 並整合「模擬測試模式」。所有資源在元件卸載時自動釋放。
 */
export function useAIRunner(project: ProjectConfig) {
  const slot = useModelSlot(project.id)
  const settings = useProjectSettings(project.id)
  const sim = useSimulationState(project.id)

  const camera = project.aiKind === 'audio' ? null : useCamera()
  const mic = project.aiKind === 'audio' ? useMicrophone() : null

  let engine: AIEngine
  if (project.aiKind === 'image') engine = useImageAI(project.id, camera!)
  else if (project.aiKind === 'pose') engine = usePoseAI(project.id, camera!)
  else engine = useAudioAI(project.id, mic!)

  // ───── 模擬模式：以固定頻率產生「標示為模擬」的預測 ─────
  const simFrame = shallowRef<PredictionFrame | null>(null)
  const labels = computed(() => simulationLabels(project, slot.labels))
  let simTimer: ReturnType<typeof setInterval> | null = null

  function simTick() {
    const scores = labels.value.map((className) => ({ className, probability: sim.scores[className] ?? 0 }))
    simFrame.value = makeFrame(scores, 'simulation', 0)
  }

  function startSim() {
    if (simTimer) return
    engine.stop()
    if (Object.keys(sim.scores).length === 0 && labels.value.length) {
      // 預設：最後一個（通常是背景）為主
      const bg = labels.value[labels.value.length - 1]!
      sim.scores = Object.fromEntries(labels.value.map((l) => [l, l === bg ? 0.9 : 0.1 / Math.max(1, labels.value.length - 1)]))
    }
    simTick()
    simTimer = setInterval(simTick, 100)
  }

  function stopSim() {
    if (simTimer) clearInterval(simTimer)
    simTimer = null
    simFrame.value = null
  }

  watch(
    () => sim.aiEnabled,
    (on) => (on ? startSim() : stopSim()),
    { immediate: true },
  )

  const frame = computed<PredictionFrame | null>(() => (sim.aiEnabled ? simFrame.value : engine.frame.value))
  const running = computed(() => sim.aiEnabled || engine.running.value)
  const threshold = computed(() => settings.threshold)
  /** 最高分且超過門檻的類別名稱；信心不足時為 null */
  const confident = computed(() => {
    const top = frame.value?.top
    return top && top.probability >= settings.threshold ? top.className : null
  })

  async function start(): Promise<boolean> {
    if (sim.aiEnabled) sim.aiEnabled = false
    return engine.start()
  }

  function stop() {
    engine.stop()
  }

  const ageMs = ref(0)
  const ageTimer = setInterval(() => {
    ageMs.value = frame.value ? Date.now() - frame.value.timestamp : Number.POSITIVE_INFINITY
  }, 250)

  onScopeDispose(() => {
    stopSim()
    clearInterval(ageTimer)
    engine.stop()
  })

  return {
    project,
    slot,
    settings,
    sim,
    camera,
    mic,
    engine,
    frame,
    running,
    threshold,
    confident,
    labels,
    /** 最近一次預測距今的毫秒數；用來判斷 AI 是否「失去更新」 */
    ageMs,
    start,
    stop,
  }
}

export type AIRunner = ReturnType<typeof useAIRunner>
