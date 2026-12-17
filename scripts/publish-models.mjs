#!/usr/bin/env node
/**
 * 把 local-models/<專題 id>/ 的模型「公開發佈」到 public/published-models/<專題 id>/，
 * 部署後網站會在「模型測試」與「實際 DEMO」分頁自動載入。
 *
 * ⚠️ 公開發佈代表任何人都能從網站下載這個模型。只發佈已取得同意、可以公開的模型。
 *    只會複製 model.json、metadata.json 與 model.json 列出的權重檔；
 *    不會複製 .tm 專案檔、照片或錄音。
 *
 * 用法：
 *   node scripts/publish-models.mjs maze parking      發佈指定專題
 *   node scripts/publish-models.mjs --all             發佈 local-models/ 中所有專題
 *   node scripts/publish-models.mjs --remove coin     取消發佈
 *   node scripts/publish-models.mjs --list            列出目前已發佈的模型
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const srcRoot = path.join(root, 'local-models')
const outRoot = path.join(root, 'public', 'published-models')
const indexFile = path.join(outRoot, 'index.json')

/** 專題 id → 需要的模型類型（與 src/config/projects.ts 一致） */
const PROJECT_KIND = { maze: 'audio', parking: 'image', lighting: 'image', coin: 'image', dance: 'pose' }

function detectKind(meta) {
  const pkg = String(meta.packageName ?? '')
  if (pkg.includes('pose')) return 'pose'
  if (pkg.includes('image')) return 'image'
  if (Array.isArray(meta.wordLabels) || 'tfjsSpeechCommandsVersion' in meta) return 'audio'
  return 'unknown'
}

function readIndex() {
  if (!fs.existsSync(indexFile)) return { models: {} }
  return JSON.parse(fs.readFileSync(indexFile, 'utf8'))
}

function writeIndex(index) {
  fs.mkdirSync(outRoot, { recursive: true })
  const sorted = Object.fromEntries(Object.keys(PROJECT_KIND).filter((id) => index.models[id]).map((id) => [id, index.models[id]]))
  fs.writeFileSync(indexFile, JSON.stringify({ models: sorted }, null, 2) + '\n')
}

function fail(msg) {
  console.error(`✗ ${msg}`)
  process.exit(1)
}

function publish(id, index) {
  if (!(id in PROJECT_KIND)) fail(`未知的專題 id：${id}（可用：${Object.keys(PROJECT_KIND).join(', ')}）`)
  const dir = path.join(srcRoot, id)
  const modelPath = path.join(dir, 'model.json')
  const metaPath = path.join(dir, 'metadata.json')
  if (!fs.existsSync(modelPath) || !fs.existsSync(metaPath)) fail(`local-models/${id}/ 缺少 model.json 或 metadata.json`)

  const model = JSON.parse(fs.readFileSync(modelPath, 'utf8'))
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'))
  const kind = detectKind(meta)
  if (kind !== PROJECT_KIND[id]) fail(`${id} 需要 ${PROJECT_KIND[id]} 模型，但 local-models/${id}/ 是 ${kind} 模型`)

  const weightFiles = [...new Set((model.weightsManifest ?? []).flatMap((g) => g.paths ?? []))]
  if (weightFiles.length === 0) fail(`${id} 的 model.json 沒有列出權重檔`)
  for (const w of weightFiles) {
    if (w !== path.basename(w) || !w.endsWith('.bin')) fail(`${id} 的權重檔名稱不合法：${w}`)
    if (!fs.existsSync(path.join(dir, w))) fail(`local-models/${id}/ 缺少權重檔 ${w}`)
  }

  const out = path.join(outRoot, id)
  fs.rmSync(out, { recursive: true, force: true })
  fs.mkdirSync(out, { recursive: true })
  for (const f of ['model.json', 'metadata.json', ...weightFiles]) fs.copyFileSync(path.join(dir, f), path.join(out, f))

  const labels = (meta.labels ?? meta.wordLabels ?? []).map(String)
  index.models[id] = {
    kind,
    labels,
    modelName: String(meta.modelName ?? id),
    publishedAt: new Date().toISOString(),
  }
  const size = ['model.json', 'metadata.json', ...weightFiles].reduce((s, f) => s + fs.statSync(path.join(out, f)).size, 0)
  console.log(`✓ 已發佈 ${id}（${kind}，${labels.length} 類，${(size / 1024 / 1024).toFixed(1)} MB）：${labels.join('、')}`)
}

const args = process.argv.slice(2)
const index = readIndex()

if (args.length === 0 || args.includes('--help')) {
  console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0])
  process.exit(0)
}

if (args[0] === '--list') {
  const ids = Object.keys(index.models)
  console.log(ids.length ? ids.map((id) => `${id}: ${index.models[id].labels.join('、')}`).join('\n') : '目前沒有發佈任何模型。')
  process.exit(0)
}

if (args[0] === '--remove') {
  for (const id of args.slice(1)) {
    fs.rmSync(path.join(outRoot, id), { recursive: true, force: true })
    delete index.models[id]
    console.log(`✓ 已取消發佈 ${id}`)
  }
  writeIndex(index)
  process.exit(0)
}

const ids = args[0] === '--all'
  ? Object.keys(PROJECT_KIND).filter((id) => fs.existsSync(path.join(srcRoot, id, 'model.json')))
  : args
for (const id of ids) publish(id, index)
writeIndex(index)
console.log('\n⚠️ 這些模型會隨網站公開部署，任何人都能下載。')
