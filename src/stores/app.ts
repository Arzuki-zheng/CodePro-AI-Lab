import { reactive, watch } from 'vue'
import { loadJSON, saveJSON } from '@/utils/storage'

export type Theme = 'light' | 'dark'
/** dev：開發模式（完整資訊與除錯工具）；show：成果展示模式 */
export type DisplayMode = 'dev' | 'show'

interface AppState {
  theme: Theme
  displayMode: DisplayMode
  terminalOpen: boolean
  toasts: { id: number; text: string; tone: 'info' | 'warn' | 'error' }[]
}

function initialTheme(): Theme {
  if (typeof document !== 'undefined') {
    const t = document.documentElement.dataset.theme
    if (t === 'dark' || t === 'light') return t
  }
  return 'light'
}

export const appState = reactive<AppState>({
  theme: initialTheme(),
  displayMode: loadJSON<DisplayMode>('displayMode', 'dev'),
  terminalOpen: false,
  toasts: [],
})

watch(
  () => appState.theme,
  (t) => {
    document.documentElement.dataset.theme = t
    try {
      localStorage.setItem('codepro.theme', t)
    } catch {
      /* ignore */
    }
  },
)
watch(
  () => appState.displayMode,
  (m) => saveJSON('displayMode', m),
)

let toastId = 0
export function toast(text: string, tone: 'info' | 'warn' | 'error' = 'info', ms = 4000): void {
  const id = ++toastId
  appState.toasts.push({ id, text, tone })
  setTimeout(() => {
    const i = appState.toasts.findIndex((t) => t.id === id)
    if (i >= 0) appState.toasts.splice(i, 1)
  }, ms)
}
