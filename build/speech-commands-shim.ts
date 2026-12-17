/**
 * 只針對 @tensorflow-models/speech-commands 把 'util' 換成瀏覽器 shim，
 * 不影響其他套件（tfjs-core 在瀏覽器中本來就把 util 對應為空模組）。
 */
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'

export const UTIL_SHIM = fileURLToPath(new URL('./shims/util-promisify.js', import.meta.url))

const fromSpeech = (importer: string | undefined) => !!importer && importer.replace(/\\/g, '/').includes('@tensorflow-models/speech-commands')

/** Rollup / Vite 外掛（正式建置） */
export function speechCommandsUtilShim(): Plugin {
  return {
    name: 'codepro-speech-commands-util-shim',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source === 'util' && fromSpeech(importer)) return UTIL_SHIM
      return null
    },
  }
}

/** esbuild 外掛（開發時的依賴預先打包） */
export const speechCommandsEsbuildShim = {
  name: 'codepro-speech-commands-util-shim',
  setup(build: { onResolve: (o: { filter: RegExp }, cb: (args: { importer: string }) => { path: string } | undefined) => void }) {
    build.onResolve({ filter: /^util$/ }, (args) => (fromSpeech(args.importer) ? { path: UTIL_SHIM } : undefined))
  },
}
