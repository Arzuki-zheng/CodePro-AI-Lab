#!/usr/bin/env node
/**
 * 檢查 dist/（要部署到 GitHub Pages 的內容）沒有包含私人資料：
 *   - 學生模型：model.json / metadata.json / *.bin / *.tm / *.zip
 *   - 照片、錄音、影片
 *   - local-models/、local-presentations/ 的任何內容
 * PDF 只允許出現在 presentations/（老師已確認可公開並用 git add -f 加入），並會列出提醒。
 * 發現問題時以非 0 結束，讓 GitHub Actions 部署失敗。
 */
import fs from 'node:fs'
import path from 'node:path'

const dist = path.resolve(process.argv[2] ?? 'dist')
if (!fs.existsSync(dist)) {
  console.error(`找不到 ${dist}，請先執行 vite build。`)
  process.exit(1)
}

const FORBIDDEN_NAMES = new Set(['model.json', 'metadata.json', 'weights.bin'])
const FORBIDDEN_EXT = new Set(['.bin', '.tm', '.zip', '.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.wav', '.mp3', '.m4a', '.ogg', '.webm', '.mp4', '.mov'])
const problems = []
const pdfs = []
const published = []

/**
 * 老師用 scripts/publish-models.mjs 明確發佈的模型：只允許
 *   published-models/index.json
 *   published-models/<專題 id>/model.json、metadata.json、*.bin
 * 其他任何檔案（.tm、照片、錄音、子資料夾）仍然禁止。
 */
const PROJECT_IDS = new Set(['maze', 'parking', 'lighting', 'coin', 'dance'])
function isPublishedModelFile(rel) {
  if (rel === 'published-models/index.json') return true
  const m = /^published-models\/([^/]+)\/([^/]+)$/.exec(rel)
  if (!m || !PROJECT_IDS.has(m[1])) return false
  return m[2] === 'model.json' || m[2] === 'metadata.json' || /^[\w.-]+\.bin$/.test(m[2])
}

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    const rel = path.relative(dist, full).split(path.sep).join('/')
    if (entry.isDirectory()) {
      if (/^(local-models|local-presentations|private|student-data)$/i.test(entry.name)) problems.push(`${rel}/（私人資料夾）`)
      walk(full)
      continue
    }
    const name = entry.name.toLowerCase()
    const ext = path.extname(name)
    if (isPublishedModelFile(rel)) {
      if (name !== 'index.json') published.push(rel)
      continue
    }
    if (rel.startsWith('published-models/')) problems.push(`${rel}（published-models/ 只能放 model.json、metadata.json 與 .bin 權重）`)
    else if (FORBIDDEN_NAMES.has(name)) problems.push(`${rel}（模型檔案）`)
    else if (FORBIDDEN_EXT.has(ext)) problems.push(`${rel}（${ext} 不應公開部署）`)
    else if (ext === '.pdf') {
      if (!rel.startsWith('presentations/')) problems.push(`${rel}（PDF 只能放在 presentations/）`)
      else pdfs.push(rel)
    }
  }
}

walk(dist)

if (pdfs.length) {
  console.log('ℹ 以下簡報將被公開部署，請確認已取得學生與家長同意：')
  for (const p of pdfs) console.log(`   - ${p}`)
}

if (published.length) {
  console.log('ℹ 以下模型由 scripts/publish-models.mjs 公開發佈，任何人都能下載：')
  for (const p of published) console.log(`   - ${p}`)
}

if (problems.length) {
  console.error('✗ dist/ 含有不應公開的檔案：')
  for (const p of problems) console.error(`   - ${p}`)
  process.exit(1)
}

console.log(published.length ? `✓ dist/ 檢查通過：除了上列公開模型外，沒有其他模型、.tm、照片或錄音（${dist}）` : `✓ dist/ 檢查通過：沒有學生模型、.tm、照片或錄音（${dist}）`)
