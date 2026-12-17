/**
 * 開發專用（`npm run dev`）的本機資料提供者。
 *
 * - local-models/<專題 id>/model.json、metadata.json、weights.bin
 *   → http://localhost:5173/__local/models/<專題 id>/model.json
 * - local-presentations/<專題 id>.pdf
 *   → http://localhost:5173/__local/presentations/<專題 id>.pdf
 * - /__local/models/index.json 列出偵測到的模型資料夾。
 *
 * 這個外掛只在 dev server（apply: 'serve'）啟用，正式建置（vite build）
 * 不會包含任何 local-models / local-presentations 內容。
 */
import fs from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'

const MIME: Record<string, string> = {
  '.json': 'application/json; charset=utf-8',
  '.bin': 'application/octet-stream',
  '.pdf': 'application/pdf',
}

interface LocalModelEntry {
  folder: string
  path: string
  kind: 'image' | 'pose' | 'audio' | 'unknown'
  labels: string[]
  files: string[]
}

function detectKind(metadata: Record<string, unknown>): LocalModelEntry['kind'] {
  const pkg = String(metadata.packageName ?? '')
  if (pkg.includes('pose')) return 'pose'
  if (pkg.includes('image')) return 'image'
  if (Array.isArray(metadata.wordLabels) || 'tfjsSpeechCommandsVersion' in metadata) return 'audio'
  return 'unknown'
}

function scanModels(root: string): LocalModelEntry[] {
  const out: LocalModelEntry[] = []
  if (!fs.existsSync(root)) return out
  const walk = (dir: string, depth: number) => {
    if (depth > 3) return
    const entries = fs.readdirSync(dir, { withFileTypes: true })
    const names = entries.filter((e) => e.isFile()).map((e) => e.name)
    if (names.includes('model.json') && names.includes('metadata.json')) {
      let metadata: Record<string, unknown> = {}
      try {
        metadata = JSON.parse(fs.readFileSync(path.join(dir, 'metadata.json'), 'utf-8'))
      } catch {
        /* metadata 損毀時仍列出，交給前端顯示錯誤 */
      }
      const labels = (metadata.labels ?? metadata.wordLabels ?? []) as string[]
      const rel = path.relative(root, dir).split(path.sep).join('/')
      out.push({
        folder: rel.split('/')[0] ?? rel,
        path: rel,
        kind: detectKind(metadata),
        labels: Array.isArray(labels) ? labels.map(String) : [],
        files: names,
      })
    }
    for (const e of entries) {
      if (e.isDirectory() && !e.name.startsWith('.')) walk(path.join(dir, e.name), depth + 1)
    }
  }
  walk(root, 0)
  return out
}

function safeResolve(root: string, rel: string): string | null {
  const decoded = decodeURIComponent(rel)
  const target = path.resolve(root, decoded)
  if (!target.startsWith(path.resolve(root) + path.sep)) return null
  return target
}

export function localAssetsPlugin(): Plugin {
  return {
    name: 'codepro-local-assets',
    apply: 'serve',
    configureServer(server) {
      const projectRoot = server.config.root
      const modelsRoot = path.join(projectRoot, 'local-models')
      const slidesRoot = path.join(projectRoot, 'local-presentations')

      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? '').split('?')[0] ?? ''
        if (!url.startsWith('/__local/')) return next()

        if (url === '/__local/models/index.json') {
          res.setHeader('Content-Type', MIME['.json']!)
          res.setHeader('Cache-Control', 'no-store')
          res.end(JSON.stringify({ models: scanModels(modelsRoot) }))
          return
        }

        let root: string | null = null
        let rel = ''
        if (url.startsWith('/__local/models/')) {
          root = modelsRoot
          rel = url.slice('/__local/models/'.length)
        } else if (url.startsWith('/__local/presentations/')) {
          root = slidesRoot
          rel = url.slice('/__local/presentations/'.length)
        }
        const file = root ? safeResolve(root, rel) : null
        if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
          res.statusCode = 404
          res.end('Not found')
          return
        }
        res.setHeader('Content-Type', MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream')
        res.setHeader('Cache-Control', 'no-store')
        fs.createReadStream(file).pipe(res)
      })
    },
  }
}
