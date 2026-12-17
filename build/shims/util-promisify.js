// 瀏覽器用的最小 util shim。
// @tensorflow-models/speech-commands 0.4.1 的 ESM 版本為了 Node.js 讀檔而 import { promisify } from 'util'，
// 該路徑在瀏覽器中不會被執行；這裡只提供同名函式讓打包成功。
export function promisify(fn) {
  return (...args) =>
    new Promise((resolve, reject) => {
      fn(...args, (err, value) => (err ? reject(err) : resolve(value)))
    })
}
export default { promisify }
