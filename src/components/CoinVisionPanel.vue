<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  calibrateCoin,
  captureCoinBackground,
  clearCoinBackground,
  coinVisionState,
  resetCoinCalibration,
} from '@/ai/builtin/coinVision'
import { COIN_CLASS, COIN_DIAMETER_MM, COIN_VALUES, diameterMm, isCalibrated, type CoinValue } from '@/ai/builtin/coinMeasure'
import ThresholdControl from './ThresholdControl.vue'

defineProps<{ compact?: boolean }>()

const message = ref('')
const cal = computed(() => coinVisionState.calibration)
const last = computed(() => coinVisionState.last)
const mm = computed(() => (last.value ? diameterMm(last.value, cal.value) : null))
const calibrated = computed(() => isCalibrated(cal.value))

const sensitivity = computed({
  get: () => cal.value.threshold,
  set: (v: number) => {
    coinVisionState.calibration = { ...cal.value, threshold: v }
  },
})

function calibrate(v: CoinValue) {
  message.value = calibrateCoin(v)
    ? `已用 ${COIN_CLASS[v]} 校正。可以再放其他面額各校正一次，顏色判斷會更準。`
    : '畫面中沒有找到硬幣，請先把一枚硬幣放在鏡頭正下方。'
}

function captureBg() {
  captureCoinBackground()
  message.value = '已擷取下一個畫面當作空白背景（請確認鏡頭下沒有硬幣）。'
}

function reset() {
  resetCoinCalibration()
  message.value = '已清除校正資料。'
}
</script>

<template>
  <section class="panel coinv" data-testid="coin-vision-panel">
    <header class="panel-head">
      <h3>硬幣尺寸＋顏色校正</h3>
      <span class="chip" :class="calibrated ? 'ok' : 'warn'">{{ calibrated ? '已校正' : '尚未校正' }}</span>
    </header>
    <div class="panel-body stack">
      <div class="measure" aria-live="polite">
        <template v-if="last?.found">
          <span class="small muted">偵測到硬幣</span>
          <b class="tabular">{{ mm ? `${mm.toFixed(1)} mm` : `${last.diameter.toFixed(0)} px（尚未校正）` }}</b>
          <span class="small muted tabular">色相 {{ Math.round(last.hue) }}° · 飽和度 {{ Math.round(last.sat * 100) }}%</span>
        </template>
        <template v-else>
          <span class="small muted">偵測狀態</span>
          <b>{{ last?.reason ?? '等待攝影機畫面…' }}</b>
        </template>
      </div>

      <div class="field">
        <span class="field-label">1. 擷取空白背景（建議）</span>
        <div class="row wrap">
          <button class="btn sm" type="button" data-testid="coin-capture-bg" @click="captureBg">擷取背景</button>
          <button v-if="coinVisionState.backgroundCaptured" class="btn sm ghost" type="button" @click="clearCoinBackground">改用自動背景</button>
          <span class="small muted">{{ coinVisionState.backgroundCaptured ? '使用擷取的背景' : '目前以畫面邊緣顏色當背景' }}</span>
        </div>
      </div>

      <div class="field">
        <span class="field-label">2. 放一枚已知面額的硬幣，按對應按鈕校正</span>
        <div class="cal-grid">
          <button
            v-for="v in COIN_VALUES"
            :key="v"
            class="btn sm"
            :class="{ done: !!cal.samples[v] }"
            type="button"
            :data-testid="`coin-cal-${v}`"
            @click="calibrate(v)"
          >
            {{ COIN_CLASS[v] }}<span class="small muted">（{{ COIN_DIAMETER_MM[v] }} mm）</span>
          </button>
        </div>
      </div>

      <p v-if="message" class="small" role="status">{{ message }}</p>

      <ThresholdControl v-model="sensitivity" label="前景判斷門檻（越小越靈敏）" :min="20" :max="160" :step="5" unit="none" />

      <div class="row wrap">
        <span class="small muted">比例：{{ cal.pxPerMm ? `${cal.pxPerMm.toFixed(2)} px/mm` : '—' }}</span>
        <span class="spacer" />
        <button class="btn sm ghost" type="button" :disabled="!calibrated" @click="reset">清除校正</button>
      </div>

      <ul v-if="!compact" class="tips small muted">
        <li>攝影機固定在同一個高度、正對桌面往下拍；改變高度後需要重新校正。</li>
        <li>使用單色、不反光的背景（例如黑色或深色紙），一次只放一枚硬幣在畫面中央。</li>
        <li>只校正一種面額也能用尺寸判斷；四種面額都校正後，會加入顏色（50 元為金色）一起判斷。</li>
        <li>校正資料只存在這台電腦的瀏覽器。</li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.measure {
  display: grid;
  gap: 2px;
  padding: 10px 12px;
  border-radius: var(--radius);
  background: var(--surface-2);
}

.cal-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(118px, 1fr));
  gap: 6px;
}

.cal-grid .btn.done {
  border-color: var(--ok);
  background: var(--ok-soft);
}

.tips {
  margin: 0;
  padding-left: 1.2em;
  display: grid;
  gap: 2px;
}
</style>
