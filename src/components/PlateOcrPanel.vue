<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ProjectConfig } from '@/types/project'
import { refreshBuiltinLabels } from '@/stores/models'
import { useDemoSetting, useProjectSettings } from '@/stores/projectSettings'
import { plateOcrState } from '@/ai/builtin/plateOcr'
import { cleanPlateList } from '@/ai/builtin/plateText'
import AppIcon from './AppIcon.vue'

const props = defineProps<{ project: ProjectConfig; compact?: boolean }>()

const settings = useProjectSettings(props.project.id)
const plates = useDemoSetting<string[]>(settings, 'ocrPlates', [])
const allowed = useDemoSetting<string[]>(settings, 'allowed', [])
const input = ref('')
const hint = ref('')

function setPlates(next: string[]) {
  plates.value = cleanPlateList(next)
  refreshBuiltinLabels(props.project.id)
}

function add() {
  const items = input.value.split(/[,，、\s]+/).filter(Boolean)
  const before = new Set(plates.value)
  const next = cleanPlateList([...plates.value, ...items])
  const added = next.filter((p) => !before.has(p))
  if (!added.length) {
    hint.value = items.length ? '車牌號碼至少要 3 個英數字，且不可重複。' : ''
    return
  }
  setPlates(next)
  // 新登記的車牌預設允許通行，可在「實際 DEMO」的設定中取消
  allowed.value = [...new Set([...allowed.value, ...added])]
  input.value = ''
  hint.value = ''
}

function remove(p: string) {
  setPlates(plates.value.filter((x) => x !== p))
  allowed.value = allowed.value.filter((x) => x !== p)
}

function toggleAllowed(p: string) {
  allowed.value = allowed.value.includes(p) ? allowed.value.filter((x) => x !== p) : [...allowed.value, p]
}

const fresh = computed(() => plateOcrState.lastAt > 0)
</script>

<template>
  <section class="panel ocr" data-testid="plate-ocr-panel">
    <header class="panel-head">
      <h3>車牌 OCR 設定</h3>
      <span class="chip accent">內建預訓練</span>
    </header>
    <div class="panel-body stack">
      <form class="row" @submit.prevent="add">
        <input
          v-model="input"
          class="input mono"
          placeholder="輸入車牌號碼，例如 ABC-1234（可一次輸入多個，用逗號分隔）"
          spellcheck="false"
          autocomplete="off"
          aria-label="新增登記車牌"
          data-testid="ocr-plate-input"
        />
        <button class="btn primary sm" type="submit" :disabled="!input.trim()">新增</button>
      </form>
      <p v-if="hint" class="small" style="color: var(--warn)">{{ hint }}</p>

      <div v-if="plates.length" class="plates">
        <div v-for="p in plates" :key="p" class="plate-row">
          <span class="plate mono">{{ p }}</span>
          <label class="check small"><input type="checkbox" :checked="allowed.includes(p)" @change="toggleAllowed(p)" />允許通行</label>
          <button class="btn sm ghost" type="button" :aria-label="`刪除 ${p}`" @click="remove(p)"><AppIcon name="x" :size="14" /></button>
        </div>
      </div>
      <p v-else class="small muted">尚未登記車牌。沒有登記的車牌會被辨識為「未登記車牌」並拒絕通行。</p>

      <div class="read" :class="{ match: !!plateOcrState.lastMatch }" aria-live="polite">
        <span class="small muted">最近讀到的文字</span>
        <b class="mono">{{ fresh && plateOcrState.lastText ? plateOcrState.lastText : '—' }}</b>
        <span v-if="fresh" class="small muted">
          OCR 信心 {{ Math.round(plateOcrState.lastConfidence) }} / 100
          <template v-if="plateOcrState.lastMatch"> · 對應登記車牌 <b>{{ plateOcrState.lastMatch }}</b></template>
        </span>
      </div>

      <ul v-if="!compact" class="tips small muted">
        <li>把車牌卡片放進畫面中央的白色虛線框，字要清楚、不要反光。</li>
        <li>OCR 會讀出英文字母與數字，容許 1 個字元的誤差（車牌 5 碼以上）。</li>
        <li>第一次使用需要網路，從 jsDelivr 下載 Tesseract.js 引擎與英文模型；影像只在這台電腦處理，不會上傳。</li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.plates {
  display: grid;
  gap: 6px;
}

.plate-row {
  display: flex;
  gap: 10px;
  align-items: center;
}

.plate {
  flex: 1;
  min-width: 0;
  padding: 4px 10px;
  border: 2px solid var(--text);
  border-radius: 6px;
  background: #fff;
  color: #111;
  font-weight: 700;
  letter-spacing: 0.08em;
  overflow: hidden;
  text-overflow: ellipsis;
}

.read {
  display: grid;
  gap: 2px;
  padding: 10px 12px;
  border-radius: var(--radius);
  background: var(--surface-2);
  overflow-wrap: anywhere;
}

.read.match {
  background: var(--ok-soft);
}

.row .input {
  flex: 1;
  min-width: 0;
}

.tips {
  margin: 0;
  padding-left: 1.2em;
  display: grid;
  gap: 2px;
}
</style>
