import { describe, expect, it } from 'vitest'
import { MockSerial } from './helpers/mockSerial'

describe('切換專題時釋放共用資源', () => {
  it('中斷 Serial、停用虛擬裝置與模擬模式；同一專題內切換分頁不受影響', async () => {
    const api = new MockSerial()
    Object.defineProperty(navigator, 'serial', { configurable: true, value: api })
    const { getSerialService } = await import('@/services/serialService')
    const { releaseProjectResources } = await import('@/services/projectSession')
    const { useSimulationState } = await import('@/stores/simulation')

    const serial = getSerialService()
    await releaseProjectResources('maze')
    await serial.connect()
    expect(serial.state.status).toBe('connected')

    // 同一個專題（例如從模型測試切到 DEMO）→ 保持連線
    await releaseProjectResources('maze')
    expect(serial.state.status).toBe('connected')

    const sim = useSimulationState('maze')
    sim.aiEnabled = true
    await releaseProjectResources('coin')
    expect(serial.state.status).toBe('disconnected')
    expect(api.port.closed).toBe(true)
    expect(sim.aiEnabled).toBe(false)

    serial.attachVirtual({ name: 'v', receive() {} })
    await releaseProjectResources('dance')
    expect(serial.state.virtualDevice).toBeNull()
  })
})
