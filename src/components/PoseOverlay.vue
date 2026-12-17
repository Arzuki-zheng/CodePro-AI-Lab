<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import type { PoseKeypoint } from '@/types/ai'

/** 在攝影機畫面上畫出人體骨架與關鍵點 */
const props = withDefaults(
  defineProps<{ keypoints?: PoseKeypoint[]; width?: number; height?: number; minScore?: number; color?: string }>(),
  { keypoints: () => [], width: 257, height: 257, minScore: 0.4, color: '#38e1ff' },
)

const canvas = ref<HTMLCanvasElement | null>(null)

const EDGES: [string, string][] = [
  ['leftShoulder', 'rightShoulder'],
  ['leftShoulder', 'leftElbow'],
  ['leftElbow', 'leftWrist'],
  ['rightShoulder', 'rightElbow'],
  ['rightElbow', 'rightWrist'],
  ['leftShoulder', 'leftHip'],
  ['rightShoulder', 'rightHip'],
  ['leftHip', 'rightHip'],
  ['leftHip', 'leftKnee'],
  ['leftKnee', 'leftAnkle'],
  ['rightHip', 'rightKnee'],
  ['rightKnee', 'rightAnkle'],
  ['nose', 'leftEye'],
  ['nose', 'rightEye'],
  ['leftEye', 'leftEar'],
  ['rightEye', 'rightEar'],
]

function draw() {
  const c = canvas.value
  if (!c) return
  const scale = 2
  c.width = props.width * scale
  c.height = props.height * scale
  const ctx = c.getContext('2d')
  if (!ctx) return
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  ctx.clearRect(0, 0, props.width, props.height)
  const map = new Map(props.keypoints.map((k) => [k.part, k]))
  ctx.lineWidth = 3
  ctx.lineCap = 'round'
  ctx.strokeStyle = props.color
  for (const [a, b] of EDGES) {
    const ka = map.get(a)
    const kb = map.get(b)
    if (!ka || !kb || ka.score < props.minScore || kb.score < props.minScore) continue
    ctx.beginPath()
    ctx.moveTo(ka.position.x, ka.position.y)
    ctx.lineTo(kb.position.x, kb.position.y)
    ctx.stroke()
  }
  for (const k of props.keypoints) {
    if (k.score < props.minScore) continue
    ctx.beginPath()
    ctx.arc(k.position.x, k.position.y, 3.5, 0, Math.PI * 2)
    ctx.fillStyle = '#ffffff'
    ctx.fill()
    ctx.lineWidth = 2
    ctx.strokeStyle = props.color
    ctx.stroke()
  }
}

watch(() => [props.keypoints, props.width, props.height], draw)
onMounted(draw)
</script>

<template>
  <canvas ref="canvas" class="pose-overlay" aria-label="人體骨架與關鍵點" />
</template>

<style scoped>
.pose-overlay {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
</style>
