<script setup lang="ts">
import { computed } from 'vue'
import { useSerial } from '@/composables/useSerial'
import { hex4 } from '@/utils/format'
import { MICROBIT_USB_VENDOR_ID } from '@/services/serialService'
import AppIcon from './AppIcon.vue'

/**
 * micro:bit 連線狀態。只顯示瀏覽器實際提供的資訊（USB VID/PID），
 * 不會假造 COM Port 名稱；虛擬裝置會明確標示「模擬」。
 */
withDefaults(defineProps<{ compact?: boolean }>(), { compact: false })
const emit = defineEmits<{ click: [] }>()
const { state } = useSerial()

const view = computed(() => {
  if (state.status === 'unsupported') return { tone: 'err', text: '不支援 Web Serial' }
  if (state.status === 'connected') {
    const isMicrobit = state.portInfo?.usbVendorId === MICROBIT_USB_VENDOR_ID
    return { tone: 'ok', text: isMicrobit ? 'micro:bit 已連線' : 'Serial 已連線' }
  }
  if (state.virtualDevice) return { tone: 'sim', text: '虛擬 micro:bit（模擬）' }
  if (state.status === 'connecting') return { tone: 'warn', text: '連線中…' }
  if (state.status === 'error') return { tone: 'err', text: 'Serial 錯誤' }
  return { tone: '', text: 'micro:bit 未連線' }
})

const title = computed(() => {
  if (state.status === 'connected' && state.portInfo) {
    return `USB VID ${hex4(state.portInfo.usbVendorId)} / PID ${hex4(state.portInfo.usbProductId)}，${state.baudRate} baud`
  }
  return state.error ?? view.value.text
})
</script>

<template>
  <button class="chip status-chip" :class="view.tone" :title="title" type="button" @click="emit('click')">
    <AppIcon name="usb" :size="14" />
    <span>{{ view.text }}</span>
    <span v-if="!compact && state.status === 'connected'" class="mono small muted-in">{{ state.baudRate }}</span>
  </button>
</template>

<style scoped>
.status-chip {
  cursor: pointer;
  font: inherit;
  font-size: 0.8rem;
  font-weight: 600;
}

.muted-in {
  opacity: 0.75;
}
</style>
