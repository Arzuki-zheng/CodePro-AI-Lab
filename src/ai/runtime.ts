/**
 * TensorFlow.js 執行環境（延遲載入）。
 *
 * 版本固定：@tensorflow/tfjs 1.3.1 —— 這是 @teachablemachine/image 0.8.5、
 * @teachablemachine/pose 0.8.6 指定的 peer 版本，speech-commands 0.4.1 與
 * posenet 2.2.1 也相容，全站只會有一份 tfjs，避免版本衝突。
 */
type TF = typeof import('@tensorflow/tfjs')

let tfPromise: Promise<TF> | null = null

export function loadTf(): Promise<TF> {
  if (!tfPromise) {
    tfPromise = import('@tensorflow/tfjs').then(async (tf) => {
      await tf.ready()
      return tf
    })
    tfPromise.catch(() => {
      tfPromise = null
    })
  }
  return tfPromise
}

export async function backendName(): Promise<string> {
  const tf = await loadTf()
  return tf.getBackend() ?? 'unknown'
}

export const TFJS_VERSION = '1.3.1'
