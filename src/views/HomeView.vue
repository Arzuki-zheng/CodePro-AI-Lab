<script setup lang="ts">
import { PROJECTS } from '@/config/projects'
import { AI_KIND_LABEL } from '@/types/ai'
import AppIcon from '@/components/AppIcon.vue'

const serialSupported = typeof navigator !== 'undefined' && 'serial' in navigator
const secure = typeof window !== 'undefined' && window.isSecureContext
</script>

<template>
  <div class="home">
    <section class="hero">
      <div class="container hero-inner">
        <p class="kicker">AI × micro:bit 專題成果展示平台</p>
        <h1>CodePro <span>AI Lab</span></h1>
        <p class="lead">
          五個由國小學生設計的 AI 專題。AI 在這台電腦的瀏覽器中即時推論，
          透過 USB Serial 與學生自己撰寫程式的 micro:bit 和電子元件互動。
        </p>
        <div class="row wrap env">
          <span class="chip" :class="secure ? 'ok' : 'err'"><span class="dot" />{{ secure ? '安全連線（可使用攝影機／麥克風）' : '非安全連線：請改用 https:// 或 localhost' }}</span>
          <span class="chip" :class="serialSupported ? 'ok' : 'warn'"><span class="dot" />{{ serialSupported ? '支援 Web Serial' : '此瀏覽器不支援 Web Serial（請用桌面版 Chrome / Edge）' }}</span>
        </div>
      </div>
    </section>

    <section class="container">
      <div class="cards">
        <RouterLink
          v-for="p in PROJECTS"
          :key="p.id"
          class="card"
          :to="{ name: 'intro', params: { projectId: p.id } }"
          :style="{ '--c': p.accent }"
          :data-testid="`home-card-${p.id}`"
        >
          <div class="card-top">
            <span class="card-icon"><AppIcon :name="p.icon" :size="26" /></span>
            <span class="card-no">{{ p.no }}</span>
          </div>
          <h2>{{ p.title }}</h2>
          <p class="card-sum">{{ p.summary }}</p>
          <div class="card-foot">
            <span class="card-ai"><AppIcon name="cpu" :size="14" />{{ AI_KIND_LABEL[p.aiKind] }}</span>
            <span class="card-go">進入專題 <AppIcon name="arrow" :size="14" /></span>
          </div>
        </RouterLink>
      </div>

      <div class="how">
        <div v-for="(s, i) in [
          ['book', '專題介紹', '動機、目標、AI 原理、架構圖與分工'],
          ['flask', '模型測試', '載入學生模型，查看每個類別的即時信心分數'],
          ['play', '實際 DEMO', 'AI 結果與 micro:bit 硬體同步運作'],
          ['slides', 'PPT 展示', '以 PDF 播放學生簡報，支援全螢幕'],
        ]" :key="i" class="how-item">
          <AppIcon :name="s[0]!" :size="18" />
          <div>
            <b>{{ s[1] }}</b>
            <p class="small muted">{{ s[2] }}</p>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.hero {
  border-bottom: 1px solid var(--border);
  background:
    linear-gradient(var(--grid-line) 1px, transparent 1px) 0 0 / 32px 32px,
    linear-gradient(90deg, var(--grid-line) 1px, transparent 1px) 0 0 / 32px 32px,
    var(--surface);
}

.hero-inner {
  padding-top: 48px;
  padding-bottom: 40px;
  display: grid;
  gap: 12px;
}

.kicker {
  font-weight: 700;
  letter-spacing: 0.12em;
  font-size: 0.8rem;
  color: var(--text-3);
}

.hero h1 {
  font-size: clamp(2rem, 4vw, 3rem);
  letter-spacing: 0.01em;
}

.hero h1 span {
  color: #3a7bff;
}

.lead {
  max-width: 760px;
  color: var(--text-2);
  font-size: 1.05rem;
}

.env {
  margin-top: 6px;
}

.cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 16px;
  margin-top: 28px;
}

.card {
  display: grid;
  grid-template-rows: auto auto 1fr auto;
  gap: 10px;
  padding: 18px;
  border-radius: var(--radius-l);
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  text-decoration: none !important;
  box-shadow: var(--shadow);
  border-top: 4px solid var(--c);
  transition:
    transform 0.15s,
    box-shadow 0.15s;
}

.card:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-l);
}

.card-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.card-icon {
  width: 46px;
  height: 46px;
  display: grid;
  place-items: center;
  border-radius: 12px;
  color: var(--c);
  background: color-mix(in srgb, var(--c) 13%, transparent);
}

.card-no {
  font-family: var(--mono);
  font-weight: 700;
  color: var(--text-3);
}

.card h2 {
  font-size: 1.08rem;
}

.card-sum {
  color: var(--text-2);
  font-size: 0.9rem;
}

.card-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--border);
  font-size: 0.8rem;
}

.card-ai {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--text-3);
  font-weight: 600;
}

.card-go {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--c);
  font-weight: 700;
  white-space: nowrap;
}

.how {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
  margin: 28px 0 12px;
}

.how-item {
  display: flex;
  gap: 10px;
  padding: 12px 14px;
  border-radius: var(--radius);
  background: var(--surface-2);
  color: var(--text-2);
}

.how-item b {
  color: var(--text);
}
</style>
