import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import App from '@/App.vue'
import { createAppRouter } from '@/router'
import { PROJECTS } from '@/config/projects'

/** 等到畫面出現指定文字（分頁是延遲載入的，CI 較慢時需要多等一下） */
async function waitText(wrapper: { text(): string }, text: string) {
  await vi.waitFor(() => expect(wrapper.text()).toContain(text), { timeout: 5000, interval: 20 })
}

async function settle() {
  for (let i = 0; i < 12; i++) {
    await flushPromises()
    await new Promise((r) => setTimeout(r, 5))
  }
}

describe('網站導覽', () => {
  it('首頁顯示五個專題入口', async () => {
    const router = createAppRouter()
    router.push('/')
    await router.isReady()
    const wrapper = mount(App, { global: { plugins: [router] }, attachTo: document.body })
    await settle()
    for (const p of PROJECTS) expect(wrapper.find(`[data-testid="home-card-${p.id}"]`).text()).toContain(p.title)
    wrapper.unmount()
  })

  it('五個專題 × 四個分頁都能正常顯示，且不會顯示虛假的連線或 AI 結果', { timeout: 30000 }, async () => {
    const router = createAppRouter()
    router.push('/')
    await router.isReady()
    const wrapper = mount(App, { global: { plugins: [router] }, attachTo: document.body })
    for (const p of PROJECTS) {
      await router.push({ name: 'intro', params: { projectId: p.id } })
      await settle()
      await waitText(wrapper, '系統架構圖')
      expect(wrapper.text()).toContain(p.title)
      expect(wrapper.text()).toContain('專題動機')
      expect(wrapper.text()).toContain('系統架構圖')

      await router.push({ name: 'model', params: { projectId: p.id } })
      await settle()
      await waitText(wrapper, '尚未載入模型')
      expect(wrapper.text()).toContain('尚未載入模型')
      expect(wrapper.find('[data-testid="ai-start"]').attributes('disabled')).toBeDefined()

      await router.push({ name: 'demo', params: { projectId: p.id } })
      await settle()
      await waitText(wrapper, 'AI：尚未載入模型')
      expect(wrapper.text()).toContain('AI：尚未載入模型')
      expect(wrapper.text()).toMatch(/micro:bit 未連線|不支援 Web Serial/)
      expect(wrapper.text()).not.toContain('micro:bit 已連線')
      expect(wrapper.text()).not.toContain('AI 推論中')

      await router.push({ name: 'slides', params: { projectId: p.id } })
      await settle()
      await waitText(wrapper, '這個專題的簡報尚未提供')
      expect(wrapper.text()).toContain('這個專題的簡報尚未提供')
    }
    wrapper.unmount()
  })

  it('錯誤的專題網址顯示找不到頁面', async () => {
    const router = createAppRouter()
    router.push('/p/unknown/demo')
    await router.isReady()
    const wrapper = mount(App, { global: { plugins: [router] } })
    await settle()
    expect(wrapper.text()).toContain('找不到這個頁面')
    wrapper.unmount()
  })
})
