import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ModelHandle } from '@/ai/loaders'
import { __setModelHandleForTest, autoLoadPublishedModel, getModelHandle, unloadModel, useModelSlot } from '@/stores/models'

const handle = (dispose: () => void) =>
  ({ kind: 'image', labels: ['A', 'B'], modelName: 't', model: {}, dispose }) as unknown as ModelHandle

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('模型狀態', () => {
  it('模型的 dispose 丟出錯誤時仍能卸載（Teachable Machine 0.8 + tfjs 1.3 的已知問題）', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    __setModelHandleForTest('parking', handle(() => {
      throw new TypeError("Cannot read properties of undefined (reading 'dispose')")
    }))
    expect(useModelSlot('parking').status).toBe('ready')
    unloadModel('parking')
    expect(useModelSlot('parking').status).toBe('empty')
    expect(getModelHandle('parking')).toBeNull()
  })

  it('手動卸載後不會自動載入公開模型', async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    __setModelHandleForTest('coin', handle(() => {}))
    unloadModel('coin')
    expect(await autoLoadPublishedModel('coin')).toBe(false)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('已經有模型時不會自動載入公開模型', async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    __setModelHandleForTest('lighting', handle(() => {}))
    expect(await autoLoadPublishedModel('lighting')).toBe(false)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('網站沒有公開模型時不會載入', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('not found', { status: 404 })))
    expect(await autoLoadPublishedModel('maze')).toBe(false)
    expect(useModelSlot('maze').status).toBe('empty')
  })
})
