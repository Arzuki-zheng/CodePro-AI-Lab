<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { ProjectConfig } from '@/types/project'
import { AI_KIND_LABEL } from '@/types/ai'
import {
  fetchPublishedModels,
  loadBuiltinModel,
  loadModelFromFiles,
  loadModelFromLocalDev,
  loadModelFromUrl,
  loadPublishedModel,
  unloadModel,
  useModelSlot,
  type PublishedModelInfo,
} from '@/stores/models'
import { useProjectSettings } from '@/stores/projectSettings'
import AppIcon from './AppIcon.vue'

const props = defineProps<{ project: ProjectConfig }>()

const slot = useModelSlot(props.project.id)
const settings = useProjectSettings(props.project.id)
const urlInput = ref(settings.modelUrl)
const dragging = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)
const isDev = import.meta.env.DEV

interface LocalModel {
  folder: string
  path: string
  kind: string
  labels: string[]
}
const localModels = ref<LocalModel[]>([])

const sourceText = computed(() => {
  const s = slot.source
  if (!s) return ''
  if (s.type === 'url') return `網址：${s.url}`
  if (s.type === 'local-dev') return `本機資料夾：local-models/${s.path}`
  if (s.type === 'published') return '網站公開模型（自動載入）'
  if (s.type === 'builtin') return '內建預訓練辨識器（不需訓練）'
  return `本機檔案：${s.names.join('、')}`
})

const relevantLocal = computed(() =>
  localModels.value
    .filter((m) => m.kind === props.project.aiKind || m.kind === 'unknown')
    .sort((a, b) => Number(b.folder === props.project.id) - Number(a.folder === props.project.id)),
)

const published = ref<PublishedModelInfo | null>(null)
const builtin = computed(() => props.project.builtinRecognizer ?? null)
const builtinActive = computed(() => slot.source?.type === 'builtin')

function useBuiltin() {
  if (!builtin.value) return
  // OCR 需要看到正向的文字，關閉鏡像
  if (builtin.value.id === 'plate-ocr') settings.mirror = false
  void loadBuiltinModel(props.project.id, builtin.value.id)
}

onMounted(async () => {
  const index = await fetchPublishedModels()
  const info = index[props.project.id]
  published.value = info && info.kind === props.project.aiKind ? info : null
  if (!isDev) return
  try {
    const res = await fetch('/__local/models/index.json', { cache: 'no-store' })
    if (res.ok) localModels.value = ((await res.json()) as { models: LocalModel[] }).models
  } catch {
    /* 開發伺服器沒有提供時忽略 */
  }
})

async function onFiles(list: FileList | File[] | null) {
  const files = list ? Array.from(list) : []
  if (!files.length) return
  await loadModelFromFiles(props.project.id, files)
  if (fileInput.value) fileInput.value.value = ''
}

function onDrop(e: DragEvent) {
  dragging.value = false
  void onFiles(e.dataTransfer?.files ?? null)
}

async function loadUrl() {
  const url = urlInput.value.trim()
  if (!url) return
  const ok = await loadModelFromUrl(props.project.id, url)
  if (ok) settings.modelUrl = url
}
</script>

<template>
  <section class="loader panel">
    <header class="panel-head">
      <h3>模型載入</h3>
      <span class="chip accent">{{ AI_KIND_LABEL[project.aiKind] }}</span>
    </header>
    <div class="panel-body stack">
      <!-- 狀態 -->
      <div class="status" :class="slot.status">
        <template v-if="slot.status === 'ready'">
          <AppIcon name="check" />
          <div class="st-text">
            <b>模型已載入</b>
            <span class="small muted">{{ slot.modelName }} · {{ slot.labels.length }} 個類別<template v-if="slot.loadMs"> · 載入 {{ slot.loadMs }} ms</template></span>
            <span class="small muted src">{{ sourceText }}</span>
          </div>
          <button class="btn sm" type="button" @click="unloadModel(project.id)">卸載</button>
        </template>
        <template v-else-if="slot.status === 'loading'">
          <span class="spinner" aria-hidden="true" />
          <div class="st-text"><b>模型載入中…</b><span v-if="project.aiKind === 'pose'" class="small muted">Pose 會另外下載 PoseNet 骨架模型（約 5 MB），第一次需要一點時間。</span></div>
        </template>
        <template v-else>
          <AppIcon name="cpu" />
          <div class="st-text">
            <b>尚未載入模型</b>
            <span class="small muted">選擇學生從 Teachable Machine 匯出的 TensorFlow.js 模型。模型只在這台電腦的瀏覽器中使用，不會上傳。</span>
          </div>
        </template>
      </div>

      <p v-if="slot.error" class="notice err small" role="alert"><AppIcon name="alert" :size="16" />{{ slot.error }}</p>

      <div v-if="slot.labels.length" class="labels">
        <span class="small muted">模型類別（依 metadata，未修改）：</span>
        <span v-for="l in slot.labels" :key="l" class="chip">{{ l }}</span>
      </div>

      <!-- 內建預訓練辨識器 -->
      <div v-if="builtin" class="builtin" :class="{ active: builtinActive }" data-testid="builtin-recognizer">
        <div class="b-text">
          <b>{{ builtin.title }}</b>
          <span class="small muted">{{ builtin.description }}</span>
        </div>
        <button
          v-if="!builtinActive"
          class="btn primary sm"
          type="button"
          data-testid="load-builtin"
          :disabled="slot.status === 'loading'"
          @click="useBuiltin"
        >
          <AppIcon name="cpu" :size="14" />使用內建辨識
        </button>
        <span v-else class="chip ok">使用中</span>
      </div>

      <!-- 網站公開模型 -->
      <div v-if="published && slot.source?.type !== 'published'" class="row wrap published">
        <span class="small muted">網站已提供這個專題的公開模型（{{ published.labels.length }} 個類別）。</span>
        <button class="btn sm" type="button" data-testid="load-published" :disabled="slot.status === 'loading'" @click="loadPublishedModel(project.id)">
          <AppIcon name="cpu" :size="14" />載入公開模型
        </button>
      </div>

      <!-- 本機檔案 -->
      <div
        class="drop"
        :class="{ dragging }"
        @dragover.prevent="dragging = true"
        @dragleave="dragging = false"
        @drop.prevent="onDrop"
      >
        <AppIcon name="upload" :size="22" />
        <div>
          <b>選擇或拖曳模型 ZIP</b>
          <p class="small muted">也可以同時選取 <code>model.json</code>、<code>metadata.json</code>、<code>weights.bin</code> 三個檔案。</p>
        </div>
        <button class="btn primary sm" type="button" :disabled="slot.status === 'loading'" @click="fileInput?.click()">選擇檔案</button>
        <input
          ref="fileInput"
          type="file"
          class="sr-only"
          multiple
          accept=".zip,.json,.bin,.tm"
          data-testid="model-file-input"
          @change="onFiles(($event.target as HTMLInputElement).files)"
        />
      </div>

      <!-- 網址 -->
      <form class="url-row" @submit.prevent="loadUrl">
        <label class="field-label" for="model-url">或輸入模型網址（例如 Teachable Machine 分享連結）</label>
        <div class="row">
          <input
            id="model-url"
            v-model="urlInput"
            class="input mono"
            placeholder="https://teachablemachine.withgoogle.com/models/xxxxxxx/"
            spellcheck="false"
          />
          <button class="btn sm" type="submit" :disabled="!urlInput.trim() || slot.status === 'loading'"><AppIcon name="link" :size="14" />載入</button>
        </div>
      </form>

      <!-- 開發模式：local-models -->
      <div v-if="isDev" class="local">
        <span class="field-label">開發伺服器偵測到的 <code>local-models/</code>（只在 npm run dev 提供，不會部署）</span>
        <div v-if="relevantLocal.length" class="row wrap">
          <button
            v-for="m in relevantLocal"
            :key="m.path"
            class="btn sm"
            type="button"
            :disabled="slot.status === 'loading'"
            @click="loadModelFromLocalDev(project.id, m.path)"
          >
            <AppIcon name="file" :size="14" />{{ m.path }}<span class="muted small">（{{ m.labels.length }} 類）</span>
          </button>
        </div>
        <p v-else class="small muted">
          沒有找到 {{ project.aiKind }} 類型的模型。可把解壓後的模型放到 <code>local-models/{{ project.id }}/</code>。
        </p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.status {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 12px 14px;
  border-radius: var(--radius);
  background: var(--surface-2);
}

.status.ready {
  background: var(--ok-soft);
  color: var(--ok);
}

.status.ready .st-text b {
  color: var(--text);
}

.st-text {
  display: grid;
  flex: 1;
  min-width: 0;
}

.src {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.labels {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}

.builtin {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 12px 14px;
  border: 1.5px solid var(--accent-soft);
  border-radius: var(--radius);
  background: var(--surface-2);
}

.builtin.active {
  border-color: var(--ok);
}

.b-text {
  display: grid;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.drop {
  display: flex;
  gap: 14px;
  align-items: center;
  padding: 14px 16px;
  border: 1.5px dashed var(--border);
  border-radius: var(--radius);
  color: var(--text-2);
}

.drop > div {
  flex: 1;
}

.drop.dragging {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.url-row {
  display: grid;
  gap: 6px;
}

.url-row .input {
  flex: 1;
}

.local {
  display: grid;
  gap: 6px;
  padding-top: 4px;
  border-top: 1px dashed var(--border);
}

.spinner {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 2.5px solid var(--accent-soft);
  border-top-color: var(--accent);
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
