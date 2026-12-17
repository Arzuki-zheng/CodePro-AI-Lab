<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import type { ProjectConfig } from '@/types/project'
import { errorMessage } from '@/utils/format'
import { useFullscreen } from '@/composables/useFullscreen'
import AppIcon from './AppIcon.vue'
import EmptyState from './EmptyState.vue'

/**
 * PDF 簡報展示（PDF.js）。
 * 來源優先順序：
 *   1. 使用者選擇的本機 PDF
 *   2. （開發模式）local-presentations/<專題 id>.pdf —— 不會部署
 *   3. public/presentations/<檔名>.pdf —— 已確認可公開的簡報
 * 都沒有時顯示空白狀態，不會產生虛構簡報。
 */
const props = defineProps<{ project: ProjectConfig }>()

const stage = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const doc = shallowRef<PDFDocumentProxy | null>(null)
const page = ref(1)
const total = ref(0)
const zoom = ref(1) // 1 = 符合畫面
const loading = ref(false)
const error = ref<string | null>(null)
const sourceLabel = ref('')
const checked = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)
const { isFullscreen, toggle: toggleFullscreen } = useFullscreen(stage)
let renderTask: RenderTask | null = null
let objectUrl: string | null = null
let resizeObserver: ResizeObserver | null = null

const candidates = computed(() => {
  const list: { url: string; label: string }[] = []
  if (import.meta.env.DEV) list.push({ url: `/__local/presentations/${props.project.id}.pdf`, label: `local-presentations/${props.project.id}.pdf（僅開發）` })
  list.push({ url: `${import.meta.env.BASE_URL}presentations/${props.project.presentationFile}`, label: `presentations/${props.project.presentationFile}` })
  return list
})

async function pdfjs() {
  const lib = await import('pdfjs-dist')
  if (!lib.GlobalWorkerOptions.workerSrc) {
    const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
    lib.GlobalWorkerOptions.workerSrc = worker.default
  }
  return lib
}

async function open(source: { url?: string; data?: ArrayBuffer }, label: string) {
  loading.value = true
  error.value = null
  try {
    const lib = await pdfjs()
    const task = source.data ? lib.getDocument({ data: new Uint8Array(source.data) }) : lib.getDocument({ url: source.url! })
    const next = await task.promise
    await doc.value?.destroy()
    doc.value = next
    total.value = next.numPages
    page.value = 1
    zoom.value = 1
    sourceLabel.value = label
    await nextTick()
    await render()
  } catch (err) {
    error.value = `無法開啟 PDF：${errorMessage(err)}`
  } finally {
    loading.value = false
  }
}

async function exists(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: 'HEAD', cache: 'no-store' })
    const type = res.headers.get('content-type') ?? ''
    // 開發伺服器對不存在的路徑可能回傳 index.html，所以同時檢查內容類型
    return res.ok && !type.includes('text/html')
  } catch {
    return false
  }
}

async function findDefault() {
  checked.value = false
  for (const c of candidates.value) {
    if (await exists(c.url)) {
      await open({ url: c.url }, c.label)
      break
    }
  }
  checked.value = true
}

async function onFile(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  if (objectUrl) URL.revokeObjectURL(objectUrl)
  objectUrl = null
  await open({ data: await file.arrayBuffer() }, `本機檔案：${file.name}`)
  if (fileInput.value) fileInput.value.value = ''
}

async function render() {
  const d = doc.value
  const c = canvas.value
  const s = stage.value
  if (!d || !c || !s) return
  renderTask?.cancel()
  const p = await d.getPage(page.value)
  const base = p.getViewport({ scale: 1 })
  const availW = s.clientWidth - 32
  const availH = (isFullscreen.value ? window.innerHeight : s.clientHeight) - 32
  const fit = Math.max(0.1, Math.min(availW / base.width, availH / base.height))
  const scale = fit * zoom.value
  const dpr = window.devicePixelRatio || 1
  const viewport = p.getViewport({ scale: scale * dpr })
  c.width = Math.floor(viewport.width)
  c.height = Math.floor(viewport.height)
  c.style.width = `${Math.floor(viewport.width / dpr)}px`
  c.style.height = `${Math.floor(viewport.height / dpr)}px`
  renderTask = p.render({ canvas: c, viewport })
  try {
    await renderTask.promise
  } catch (err) {
    if ((err as { name?: string }).name !== 'RenderingCancelledException') error.value = errorMessage(err)
  }
}

function go(delta: number) {
  if (!doc.value) return
  const next = Math.min(total.value, Math.max(1, page.value + delta))
  if (next !== page.value) page.value = next
}

function setZoom(z: number) {
  zoom.value = Math.min(4, Math.max(0.4, Math.round(z * 10) / 10))
}

function onKey(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
  if (!doc.value) return
  if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(e.key)) {
    go(1)
    e.preventDefault()
  } else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) {
    go(-1)
    e.preventDefault()
  } else if (e.key === 'Home') {
    page.value = 1
  } else if (e.key === 'End') {
    page.value = total.value
  } else if (e.key === 'f' || e.key === 'F') {
    void toggleFullscreen()
  }
}

watch([page, zoom, isFullscreen], () => void render())

onMounted(() => {
  window.addEventListener('keydown', onKey)
  if (stage.value) {
    resizeObserver = new ResizeObserver(() => void render())
    resizeObserver.observe(stage.value)
  }
  void findDefault()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  resizeObserver?.disconnect()
  renderTask?.cancel()
  void doc.value?.destroy()
  if (objectUrl) URL.revokeObjectURL(objectUrl)
})
</script>

<template>
  <section class="viewer">
    <div class="viewer-bar row wrap">
      <button class="btn sm" type="button" :disabled="!doc || page <= 1" title="上一頁（←）" @click="go(-1)"><AppIcon name="chevron-left" />上一頁</button>
      <span class="pg tabular" aria-live="polite">{{ doc ? `${page} / ${total}` : '— / —' }}</span>
      <button class="btn sm" type="button" :disabled="!doc || page >= total" title="下一頁（→）" @click="go(1)">下一頁<AppIcon name="chevron-right" /></button>
      <span class="sep" />
      <button class="btn sm icon-only" type="button" :disabled="!doc" title="縮小" @click="setZoom(zoom - 0.1)"><AppIcon name="zoom-out" /></button>
      <button class="btn sm" type="button" :disabled="!doc" title="符合畫面" @click="setZoom(1)">{{ Math.round(zoom * 100) }}%</button>
      <button class="btn sm icon-only" type="button" :disabled="!doc" title="放大" @click="setZoom(zoom + 0.1)"><AppIcon name="zoom-in" /></button>
      <span class="sep" />
      <button class="btn sm" type="button" :disabled="!doc" title="全螢幕（F）" @click="toggleFullscreen()"><AppIcon name="fullscreen" />全螢幕</button>
      <span class="spacer" />
      <span v-if="sourceLabel" class="small muted src">{{ sourceLabel }}</span>
      <button class="btn sm" type="button" @click="fileInput?.click()"><AppIcon name="upload" :size="14" />選擇本機 PDF</button>
      <input ref="fileInput" type="file" accept="application/pdf,.pdf" class="sr-only" data-testid="pdf-file-input" @change="onFile" />
    </div>

    <div ref="stage" class="stage" :class="{ fs: isFullscreen }" tabindex="0" aria-label="簡報畫面（可用方向鍵換頁）">
      <canvas v-show="doc" ref="canvas" class="pdf-canvas" />
      <div v-if="!doc" class="stage-empty">
        <div v-if="loading || !checked" class="muted">正在尋找簡報…</div>
        <EmptyState
          v-else
          icon="slides"
          title="這個專題的簡報尚未提供"
          :text="`完成後請把 PDF 放到 public/presentations/${project.presentationFile}（確認可公開），或在發表時用右上角「選擇本機 PDF」直接開啟。`"
        >
          <button class="btn primary" type="button" @click="fileInput?.click()"><AppIcon name="upload" :size="16" />選擇本機 PDF</button>
        </EmptyState>
      </div>
      <p v-if="error" class="notice err small err-float">{{ error }}</p>
      <div v-if="isFullscreen && doc" class="fs-pg tabular">{{ page }} / {{ total }}</div>
    </div>
    <p class="small muted hint">鍵盤：<kbd>←</kbd> <kbd>→</kbd> 換頁，<kbd>F</kbd> 全螢幕，<kbd>Esc</kbd> 離開全螢幕。</p>
  </section>
</template>

<style scoped>
.viewer {
  display: grid;
  gap: 12px;
}

.viewer-bar {
  gap: 8px;
}

.pg {
  min-width: 70px;
  text-align: center;
  font-weight: 700;
}

.sep {
  width: 1px;
  height: 22px;
  background: var(--border);
}

.src {
  max-width: 320px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.stage {
  position: relative;
  height: calc(100vh - var(--header-h) - 260px);
  min-height: 420px;
  display: grid;
  place-items: center;
  overflow: auto;
  border-radius: var(--radius-l);
  background: var(--surface-2);
  border: 1px solid var(--border);
  outline: none;
}

.stage.fs {
  height: 100vh;
  background: #000;
  border: 0;
  border-radius: 0;
}

.pdf-canvas {
  box-shadow: var(--shadow-l);
  background: #fff;
}

.stage-empty {
  padding: 24px;
}

.err-float {
  position: absolute;
  bottom: 12px;
  left: 12px;
  right: 12px;
}

.fs-pg {
  position: absolute;
  right: 18px;
  bottom: 14px;
  color: #fff;
  background: rgb(0 0 0 / 50%);
  padding: 2px 10px;
  border-radius: 6px;
  font-size: 0.85rem;
}
</style>
