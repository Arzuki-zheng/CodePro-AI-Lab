<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'

/** 麥克風音波與音量（以畫面 requestAnimationFrame 繪製，元件卸載即停止） */
const props = withDefaults(defineProps<{ analyser: AnalyserNode | null; level?: number; label?: string; error?: string | null }>(), {
  level: 0,
  label: 'AI 輸入：麥克風',
  error: null,
})

const canvas = ref<HTMLCanvasElement | null>(null)
let raf = 0
let data: Float32Array<ArrayBuffer> | null = null
let freq: Uint8Array<ArrayBuffer> | null = null

function readVar(name: string, fallback: string) {
  const v = getComputedStyle(canvas.value ?? document.documentElement).getPropertyValue(name).trim()
  return v || fallback
}

function draw() {
  raf = requestAnimationFrame(draw)
  const c = canvas.value
  if (!c) return
  const rect = c.getBoundingClientRect()
  const dpr = window.devicePixelRatio || 1
  if (c.width !== Math.round(rect.width * dpr) || c.height !== Math.round(rect.height * dpr)) {
    c.width = Math.round(rect.width * dpr)
    c.height = Math.round(rect.height * dpr)
  }
  const ctx = c.getContext('2d')
  if (!ctx) return
  const w = c.width
  const h = c.height
  ctx.clearRect(0, 0, w, h)
  const accent = readVar('--accent', '#7c5cff')

  // 中線
  ctx.strokeStyle = 'rgb(255 255 255 / 10%)'
  ctx.lineWidth = 1 * dpr
  ctx.beginPath()
  ctx.moveTo(0, h * 0.42)
  ctx.lineTo(w, h * 0.42)
  ctx.stroke()

  const a = props.analyser
  if (!a) return
  if (!data || data.length !== a.fftSize) data = new Float32Array(a.fftSize)
  if (!freq || freq.length !== a.frequencyBinCount) freq = new Uint8Array(a.frequencyBinCount)
  a.getFloatTimeDomainData(data)
  a.getByteFrequencyData(freq)

  // 波形
  ctx.strokeStyle = accent
  ctx.lineWidth = 2.2 * dpr
  ctx.beginPath()
  const waveH = h * 0.84
  for (let i = 0; i < data.length; i++) {
    const x = (i / (data.length - 1)) * w
    const y = waveH / 2 + data[i]! * waveH * 0.45
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.stroke()

  // 頻譜（底部）
  const bars = 64
  const step = Math.floor(freq.length / 2 / bars)
  const bw = w / bars
  ctx.fillStyle = accent
  ctx.globalAlpha = 0.5
  for (let i = 0; i < bars; i++) {
    const v = freq[i * step]! / 255
    const bh = v * h * 0.16
    ctx.fillRect(i * bw + 1, h - bh, bw - 2, bh)
  }
  ctx.globalAlpha = 1
}

onMounted(() => {
  raf = requestAnimationFrame(draw)
})
onBeforeUnmount(() => cancelAnimationFrame(raf))
watch(
  () => props.analyser,
  () => {
    data = null
    freq = null
  },
)
</script>

<template>
  <div class="viz">
    <canvas ref="canvas" class="viz-canvas" aria-label="麥克風音波" />
    <div v-if="!analyser" class="viz-placeholder">
      <AppIcon name="mic" :size="28" :stroke="1.5" />
      <span v-if="error" class="err">{{ error }}</span>
      <span v-else>麥克風尚未啟動</span>
    </div>
    <span class="viz-tag">{{ label }}</span>
    <div class="viz-level" aria-label="音量">
      <div class="viz-level-fill" :style="{ width: `${Math.round(level * 100)}%` }" />
    </div>
  </div>
</template>

<style scoped>
.viz {
  position: relative;
  aspect-ratio: 4 / 3;
  width: 100%;
  border-radius: var(--radius);
  overflow: hidden;
  background: radial-gradient(circle at 50% 40%, #1a1440, #07060f 75%);
}

/* 絕對定位：canvas 的像素尺寸不會撐大所在的欄位 */
.viz-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}

.viz-placeholder {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 8px;
  color: #8d97b0;
  font-size: 0.92rem;
  text-align: center;
  padding: 20px;
}

.viz-placeholder .err {
  color: #ff9c9c;
}

.viz-tag {
  position: absolute;
  left: 10px;
  top: 10px;
  font-size: 0.72rem;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: 6px;
  color: #fff;
  background: rgb(0 0 0 / 55%);
}

.viz-level {
  position: absolute;
  right: 10px;
  top: 12px;
  width: 90px;
  height: 6px;
  border-radius: 4px;
  background: rgb(255 255 255 / 15%);
  overflow: hidden;
}

.viz-level-fill {
  height: 100%;
  background: #5ee7a4;
  transition: width 0.08s linear;
}
</style>
