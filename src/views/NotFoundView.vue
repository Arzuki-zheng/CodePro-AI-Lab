<script setup lang="ts">
import EmptyState from '@/components/EmptyState.vue'
</script>

<template>
  <div class="container">
    <EmptyState icon="alert" title="找不到這個頁面" text="網址可能打錯了，請從首頁選擇專題。">
      <RouterLink class="btn primary" to="/">回到首頁</RouterLink>
    </EmptyState>
  </div>
</template>
