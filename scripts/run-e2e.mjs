// 執行 Playwright E2E 測試。
// Windows 使用者名稱含中文時，Playwright 預設的轉譯快取（位於 %TEMP%）可能損毀，
// 導致 node 以 0xC0000409 直接結束且沒有任何輸出；因此改把快取放在專案內的 ASCII 路徑。
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const env = { ...process.env }
env.PWTEST_CACHE_DIR ??= path.join(root, 'node_modules', '.cache', 'pw-transform')

const cli = path.join(root, 'node_modules', '@playwright', 'test', 'cli.js')
const child = spawn(process.execPath, [cli, 'test', ...process.argv.slice(2)], { cwd: root, env, stdio: 'inherit' })
child.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 1)))
