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
</style>
