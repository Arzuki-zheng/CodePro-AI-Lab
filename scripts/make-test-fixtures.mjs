#!/usr/bin/env node
/**
 * 產生「合成測試模型」（不是學生模型），用於自動化測試模型載入與推論流程。
 *
 * 輸出到 tests/fixtures/generated/（已加入 .gitignore）：
 *   image.zip  —— 與 Teachable Machine Image 匯出格式相同（224×224×3 輸入）
 *   audio.zip  —— 與 Teachable Machine Audio 匯出格式相同（43×232×1 頻譜輸入）
 *   pose.zip   —— 與 Teachable Machine Pose 匯出格式相同（14739 維 PoseNet 特徵輸入）
 *   sample.pdf —— 兩頁的測試 PDF
 *
 * 模型權重是隨機的，只用來驗證「檔案格式、載入 API、推論迴圈」能正常運作，
 * 預測結果沒有任何意義。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as tf from '@tensorflow/tfjs'
import JSZip from 'jszip'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outDir = path.join(root, 'tests', 'fixtures', 'generated')
fs.mkdirSync(outDir, { recursive: true })

const FIXTURE_NOTE = 'TEST-FIXTURE：合成測試模型（隨機權重），不是學生模型'

async function artifactsOf(model) {
  let saved
  await model.save(
    tf.io.withSaveHandler(async (artifacts) => {
      saved = artifacts
      return { modelArtifactsInfo: { dateSaved: new Date(), modelTopologyType: 'JSON' } }
    }),
  )
  return saved
}

async function writeZip(name, model, metadata, weightsName = 'weights.bin') {
  const a = await artifactsOf(model)
  const modelJson = {
    modelTopology: a.modelTopology,
    format: 'layers-model',
    generatedBy: `TensorFlow.js tfjs-layers v${tf.version_layers}`,
    convertedBy: null,
    weightsManifest: [{ paths: [weightsName], weights: a.weightSpecs }],
  }
  const zip = new JSZip()
  zip.file('model.json', JSON.stringify(modelJson))
  zip.file('metadata.json', JSON.stringify(metadata, null, 2))
  zip.file(weightsName, Buffer.from(a.weightData))
  const buf = await zip.generateAsync({ type: 'nodebuffer' })
  fs.writeFileSync(path.join(outDir, name), buf)
  console.log(`✓ ${name}（${(buf.length / 1024).toFixed(1)} KB）`)
}

tf.setBackend('cpu')
await tf.ready()

// ── Image：與 TM Image 相同的輸入尺寸 ──
{
  const labels = ['Fixture-A', 'Fixture-B', 'Fixture-C']
  const model = tf.sequential({
    layers: [
      tf.layers.averagePooling2d({ inputShape: [224, 224, 3], poolSize: 28, strides: 28 }),
      tf.layers.flatten(),
      tf.layers.dense({ units: labels.length, activation: 'softmax', kernelInitializer: 'randomNormal' }),
    ],
  })
  await writeZip('image.zip', model, {
    tfjsVersion: '1.3.1',
    tmVersion: '2.4.10',
    packageVersion: '0.8.5',
    packageName: '@teachablemachine/image',
    timeStamp: new Date().toISOString(),
    userMetadata: { note: FIXTURE_NOTE },
    modelName: 'TEST-FIXTURE-image',
    labels,
    imageSize: 224,
  })
}

// ── Audio：BROWSER_FFT 輸入為 43 個時間框 × 232 個頻率 ──
{
  const labels = ['Background Noise', 'Lumos', 'Revelio']
  const model = tf.sequential({
    layers: [
      tf.layers.averagePooling2d({ inputShape: [43, 232, 1], poolSize: [43, 8], strides: [43, 8] }),
      tf.layers.flatten(),
      tf.layers.dense({ units: labels.length, activation: 'softmax', kernelInitializer: 'randomNormal' }),
    ],
  })
  await writeZip('audio.zip', model, {
    tfjsSpeechCommandsVersion: '0.4.0',
    modelName: 'TEST-FIXTURE-audio',
    timeStamp: new Date().toISOString(),
    wordLabels: labels,
    note: FIXTURE_NOTE,
  })
}

// ── Pose：TM Pose 的分類器輸入是 PoseNet 輸出攤平後的 14739 維向量 ──
{
  const labels = ['舉手', '平舉', '抱頭', '一般站姿']
  const model = tf.sequential({
    layers: [tf.layers.dense({ inputShape: [14739], units: labels.length, activation: 'softmax', kernelInitializer: 'randomNormal' })],
  })
  await writeZip('pose.zip', model, {
    tfjsVersion: '1.3.1',
    tmVersion: '0.8.6',
    packageVersion: '0.8.6',
    packageName: '@teachablemachine/pose',
    timeStamp: new Date().toISOString(),
    userMetadata: { note: FIXTURE_NOTE },
    modelName: 'TEST-FIXTURE-pose',
    labels,
    modelSettings: { posenet: { architecture: 'MobileNetV1', outputStride: 16, inputResolution: 257, multiplier: 0.75 } },
  })
}

// ── 兩頁的測試 PDF（手寫最小 PDF 結構）──
{
  const objects = []
  const add = (s) => objects.push(s)
  add('<< /Type /Catalog /Pages 2 0 R >>')
  add('<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>')
  const page = (contentId) => `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 640 360] /Resources << /Font << /F1 7 0 R >> >> /Contents ${contentId} 0 R >>`
  const stream = (text) => {
    const body = `BT /F1 36 Tf 60 180 Td (${text}) Tj ET`
    return `<< /Length ${body.length} >>\nstream\n${body}\nendstream`
  }
  add(page(4))
  add(stream('Fixture Slide 1'))
  add(page(6))
  add(stream('Fixture Slide 2'))
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  let pdf = '%PDF-1.4\n'
  const offsets = []
  objects.forEach((o, i) => {
    offsets.push(pdf.length)
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = pdf.length
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const off of offsets) pdf += `${String(off).padStart(10, '0')} 00000 n \n`
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  fs.writeFileSync(path.join(outDir, 'sample.pdf'), pdf, 'latin1')
  console.log('✓ sample.pdf')
}

console.log(`\n輸出位置：${outDir}`)
