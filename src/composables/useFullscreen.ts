import { onScopeDispose, ref, type Ref } from 'vue'

/** 指定元素的全螢幕切換（離開頁面時自動退出） */
export function useFullscreen(target: Ref<HTMLElement | null>) {
  const isFullscreen = ref(false)

  const sync = () => {
    isFullscreen.value = !!document.fullscreenElement && document.fullscreenElement === target.value
  }
  document.addEventListener('fullscreenchange', sync)

  async function enter() {
    if (!target.value || !document.fullscreenEnabled) return
    try {
      await target.value.requestFullscreen()
    } catch {
      /* 使用者拒絕或瀏覽器不允許 */
    }
  }

  async function exit() {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen()
      } catch {
        /* ignore */
      }
    }
  }

  async function toggle() {
    if (isFullscreen.value) await exit()
    else await enter()
  }

  onScopeDispose(() => {
    document.removeEventListener('fullscreenchange', sync)
    if (isFullscreen.value) void exit()
  })

  return { isFullscreen, enter, exit, toggle }
}
