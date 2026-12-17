<script setup lang="ts">
import { appState } from '@/stores/app'
import ProjectSwitcher from './ProjectSwitcher.vue'
import ConnectionStatus from './ConnectionStatus.vue'
import AppIcon from './AppIcon.vue'

function toggleTheme() {
  appState.theme = appState.theme === 'dark' ? 'light' : 'dark'
}
function toggleTerminal() {
  appState.terminalOpen = !appState.terminalOpen
}
</script>

<template>
  <header class="app-header">
    <RouterLink to="/" class="brand" title="回到首頁">
      <span class="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 64 64" width="28" height="28"><rect width="64" height="64" rx="14" fill="#151a2d" /><path d="M18 22h28v20H18z" fill="none" stroke="#5ad1ff" stroke-width="4" stroke-linejoin="round" /><circle cx="27" cy="32" r="3.5" fill="#5ad1ff" /><circle cx="37" cy="32" r="3.5" fill="#5ad1ff" /><path d="M32 14v8M24 42v8M40 42v8" stroke="#8b7bff" stroke-width="4" stroke-linecap="round" /></svg>
      </span>
      <span class="brand-text">CodePro <b>AI Lab</b></span>
    </RouterLink>

    <ProjectSwitcher class="hdr-switcher" />

    <div class="hdr-actions">
      <div class="mode-toggle" role="group" aria-label="顯示模式">
        <button type="button" :class="{ on: appState.displayMode === 'dev' }" @click="appState.displayMode = 'dev'">開發模式</button>
        <button type="button" :class="{ on: appState.displayMode === 'show' }" @click="appState.displayMode = 'show'">成果展示</button>
      </div>
      <ConnectionStatus compact @click="toggleTerminal" />
      <button class="btn ghost icon-only" type="button" :title="appState.terminalOpen ? '收合 Serial Terminal' : '開啟 Serial Terminal'" @click="toggleTerminal">
        <AppIcon name="terminal" />
      </button>
      <button class="btn ghost icon-only" type="button" :title="appState.theme === 'dark' ? '切換為淺色模式' : '切換為深色模式'" @click="toggleTheme">
        <AppIcon :name="appState.theme === 'dark' ? 'sun' : 'moon'" />
      </button>
    </div>
  </header>
</template>

<style scoped>
.app-header {
  position: sticky;
  top: 0;
  z-index: 50;
  height: var(--header-h);
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 0 20px;
  background: color-mix(in srgb, var(--surface) 88%, transparent);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid var(--border);
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--text);
  text-decoration: none !important;
  white-space: nowrap;
}

.brand-mark {
  display: grid;
}

.brand-text {
  font-size: 1.02rem;
  letter-spacing: 0.01em;
}

.brand-text b {
  color: var(--accent);
}

.hdr-switcher {
  flex: 1;
  min-width: 0;
}

.hdr-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.mode-toggle {
  display: inline-flex;
  padding: 3px;
  border-radius: 8px;
  background: var(--surface-2);
  border: 1px solid var(--border);
}

.mode-toggle button {
  border: 0;
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: 0.8rem;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 6px;
  cursor: pointer;
  white-space: nowrap;
}

.mode-toggle button.on {
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow);
}

@media (max-width: 980px) {
  .brand-text {
    display: none;
  }
}
</style>
