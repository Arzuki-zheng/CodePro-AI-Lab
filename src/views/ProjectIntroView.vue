<script setup lang="ts">
import type { ProjectConfig } from '@/types/project'
import { AI_KIND_LABEL } from '@/types/ai'
import ArchitectureDiagram from '@/components/ArchitectureDiagram.vue'
import AppIcon from '@/components/AppIcon.vue'

defineProps<{ project: ProjectConfig }>()
</script>

<template>
  <article class="intro">
    <section class="intro-lead panel">
      <div class="panel-body">
        <p class="section-title">專題動機</p>
        <p class="lead">{{ project.intro.motivation }}</p>
        <div class="row wrap tags">
          <span class="chip accent"><AppIcon name="cpu" :size="14" />{{ AI_KIND_LABEL[project.aiKind] }}</span>
          <span class="chip"><AppIcon name="usb" :size="14" />USB Serial · 115200 baud · 以 \n 結尾</span>
        </div>
      </div>
    </section>

    <div class="grid2">
      <section class="panel">
        <header class="panel-head"><h3>專題目標</h3></header>
        <ul class="panel-body list check-list">
          <li v-for="g in project.intro.goals" :key="g"><AppIcon name="check" :size="16" />{{ g }}</li>
        </ul>
      </section>
      <section class="panel">
        <header class="panel-head"><h3>AI 技術原理</h3></header>
        <ol class="panel-body list num-list">
          <li v-for="t in project.intro.aiPrinciple" :key="t">{{ t }}</li>
        </ol>
      </section>
    </div>

    <section class="panel">
      <header class="panel-head"><h3>系統架構圖</h3></header>
      <div class="panel-body"><ArchitectureDiagram :nodes="project.intro.architecture" /></div>
    </section>

    <div class="grid2">
      <section class="panel">
        <header class="panel-head"><h3>使用電子元件</h3></header>
        <div class="panel-body">
          <table class="table">
            <thead><tr><th>元件</th><th>用途</th></tr></thead>
            <tbody>
              <tr v-for="c in project.intro.components" :key="c.name"><td><b>{{ c.name }}</b></td><td>{{ c.purpose }}</td></tr>
            </tbody>
          </table>
        </div>
      </section>
      <section class="panel">
        <header class="panel-head"><h3>實際運作流程</h3></header>
        <ol class="panel-body steps">
          <li v-for="(f, i) in project.intro.flow" :key="f"><span class="step-no">{{ i + 1 }}</span><span>{{ f }}</span></li>
        </ol>
      </section>
    </div>

    <section class="panel">
      <header class="panel-head"><h3>AI 與 micro:bit 的功能分工</h3></header>
      <div class="panel-body division">
        <div>
          <p class="div-title web"><AppIcon name="monitor" :size="16" />網站（AI 推論與應用邏輯）</p>
          <ul class="list"><li v-for="t in project.intro.division.web" :key="t">{{ t }}</li></ul>
        </div>
        <div>
          <p class="div-title mb"><AppIcon name="microbit" :size="16" />micro:bit（學生撰寫程式與接線）</p>
          <ul class="list"><li v-for="t in project.intro.division.microbit" :key="t">{{ t }}</li></ul>
        </div>
      </div>
    </section>

    <section class="panel">
      <header class="panel-head"><h3>Serial 通訊協定</h3><span class="small muted">完整說明：{{ project.studentGuide }}</span></header>
      <div class="panel-body grid2 proto">
        <div>
          <p class="section-title">micro:bit → 網站</p>
          <table class="table">
            <tbody><tr v-for="c in project.serial.fromMicrobit" :key="c.command"><td><code>{{ c.command }}</code></td><td>{{ c.description }}</td></tr></tbody>
          </table>
        </div>
        <div>
          <p class="section-title">網站 → micro:bit</p>
          <table class="table">
            <tbody><tr v-for="c in project.serial.toMicrobit" :key="c.command"><td><code>{{ c.command }}</code></td><td>{{ c.description }}</td></tr></tbody>
          </table>
        </div>
      </div>
    </section>

    <section v-if="project.intro.notes?.length" class="notes">
      <p v-for="n in project.intro.notes" :key="n" class="notice warn"><AppIcon name="info" :size="16" />{{ n }}</p>
    </section>
  </article>
</template>

<style scoped>
.intro {
  display: grid;
  gap: 16px;
}

.lead {
  font-size: 1.1rem;
  margin-top: 6px;
  max-width: 980px;
}

.tags {
  margin-top: 12px;
}

.grid2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

@media (max-width: 960px) {
  .grid2 {
    grid-template-columns: 1fr;
  }
}

.list {
  margin: 0;
  display: grid;
  gap: 8px;
}

.check-list {
  list-style: none;
}

.check-list li {
  display: flex;
  gap: 8px;
  align-items: flex-start;
}

.check-list :deep(svg) {
  color: var(--accent);
  margin-top: 4px;
}

.num-list {
  padding-left: 36px;
}

.steps {
  list-style: none;
  margin: 0;
  display: grid;
  gap: 10px;
}

.steps li {
  display: flex;
  gap: 10px;
  align-items: flex-start;
}

.step-no {
  flex: none;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--accent-contrast);
  background: var(--accent);
  margin-top: 1px;
}

.division {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 24px;
}

.division ul {
  padding-left: 20px;
}

.div-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 700;
  margin-bottom: 8px;
}

.div-title.web {
  color: var(--accent);
}

.div-title.mb {
  color: #16a34a;
}

.proto {
  gap: 24px;
}

.notes {
  display: grid;
  gap: 8px;
}
</style>
