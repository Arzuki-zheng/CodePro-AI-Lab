<script setup lang="ts">
import { computed, onMounted } from 'vue'
import type { CameraController } from '@/composables/useCamera'
import type { PredictionFrame } from '@/types/ai'
import PoseOverlay from './PoseOverlay.vue'
import AppIcon from './AppIcon.vue'

/**
 * 攝影機畫面。顯示為正方形並置中裁切 —— 和 Teachable Machine 送進模型的範圍相同，
 * 觀眾看到的就是 AI 實際看到的畫面。
 */
const props = withDefaults(
  defineProps<{ camera: CameraController; mirror?: boolean; frame?: PredictionFrame | null; showPose?: boolean; label?: string }>(),
  { mirror: true, frame: null, showPose: false, label: 'AI 輸入：攝影機' },
)

const setVideo = (el: unknown) => {
  props.camera.videoEl.value = (el as HTMLVideoElement | null) ?? null
}

const keypoints = computed(() => (props.showPose ? (props.frame?.keypoints ?? []) : []))

/** 內建辨識器的標示；座標以未鏡像畫面為準，鏡像顯示時翻轉 x */
const overlay = computed(() => {
  const o = props.frame?.overlay
  if (!o) return null
  const fx = (x: number, w = 0) => (props.mirror ? 1 - x - w : x)
  return {
    boxes: (o.boxes ?? []).map((b) => ({ ...b, x: fx(b.x, b.w) })),
    circles: (o.circles ?? []).map((c) => ({ ...c, cx: fx(c.cx) })),
  }
})

onMounted(() => void props.camera.refreshDevices())
</script>

<template>
  <div class="cam">
    <div class="cam-stage">
      <video :ref="setVideo" class="cam-video" :class="{ mirror }" muted playsinline autoplay />
      <PoseOverlay
        v-if="showPose && camera.active.value"
        :keypoints="keypoints"
        :width="frame?.sourceSize?.width ?? 257"
        :height="frame?.sourceSize?.height ?? 257"
      />
      <div v-if="overlay && camera.active.value" class="cam-overlay" data-testid="cam-overlay">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <rect
            v-for="(b, i) in overlay.boxes"
            :key="`b${i}`"
            :x="b.x * 100"
            :y="b.y * 100"
            :width="b.w * 100"
            :height="b.h * 100"
            rx="2"
            :class="['ov', b.tone ?? 'guide']"
            vector-effect="non-scaling-stroke"
          />
          <ellipse
            v-for="(c, i) in overlay.circles"
            :key="`c${i}`"
            :cx="c.cx * 100"
            :cy="c.cy * 100"
            :rx="c.r * 100"
            :ry="c.r * 100"
            :class="['ov', c.tone ?? 'guide']"
            vector-effect="non-scaling-stroke"
          />
        </svg>
        <span
          v-for="(b, i) in overlay.boxes"
          :key="`bl${i}`"
          class="ov-label"
          :class="b.tone ?? 'guide'"
          :style="{ left: `${b.x * 100}%`, top: `${(b.y + b.h) * 100}%` }"
        >{{ b.label }}</span>
        <span
          v-for="(c, i) in overlay.circles"
          :key="`cl${i}`"
          class="ov-label"
          :class="c.tone ?? 'guide'"
          :style="{ left: `${Math.max(0, c.cx - c.r) * 100}%`, top: `${Math.min(0.92, c.cy + c.r) * 100}%` }"
        >{{ c.label }}</span>
      </div>
      <div v-if="!camera.active.value" class="cam-placeholder">
        <AppIcon name="camera" :size="30" :stroke="1.5" />
        <span v-if="camera.starting.value">正在開啟攝影機…</span>
        <span v-else-if="camera.error.value" class="err">{{ camera.error.value }}</span>
        <span v-else>攝影機尚未啟動</span>
      </div>
      <span class="cam-tag">{{ label }}</span>
    </div>
  </div>
</template>

<style scoped>
.cam-stage {
  position: relative;
  aspect-ratio: 1 / 1;
  width: 100%;
  border-radius: var(--radius);
  overflow: hidden;
  background: #05070d;
}

.cam-video {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.cam-video.mirror {
  transform: scaleX(-1);
}

.cam-placeholder {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 10px;
  color: #8d97b0;
  text-align: center;
  padding: 20px;
  font-size: 0.92rem;
}

.cam-placeholder .err {
  color: #ff9c9c;
}

.cam-tag {
  position: absolute;
  left: 10px;
  top: 10px;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  padding: 3px 8px;
  border-radius: 6px;
  color: #fff;
  background: rgb(0 0 0 / 55%);
}

.cam-overlay {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.cam-overlay svg {
  width: 100%;
  height: 100%;
  display: block;
}

.ov {
  fill: none;
  stroke-width: 3;
}

.ov.guide {
  stroke: rgb(255 255 255 / 85%);
  stroke-dasharray: 8 6;
}

.ov.ok {
  stroke: #22c55e;
}

.ov.warn {
  stroke: #f59e0b;
}

.ov-label {
  position: absolute;
  margin-top: 4px;
  max-width: 100%;
  font-size: 0.75rem;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 6px;
  color: #fff;
  background: rgb(0 0 0 / 62%);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ov-label.ok {
  background: #15803d;
}

.ov-label.warn {
  background: #b45309;
}
</style>
