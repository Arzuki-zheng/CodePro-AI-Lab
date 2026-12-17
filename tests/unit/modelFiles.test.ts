// @vitest-environment node
import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import { collectModelFiles, detectKind, normalizeModelBaseUrl } from '@/ai/modelFiles'

const modelJson = (paths = ['weights.bin']) =>
  JSON.stringify({ modelTopology: { class_name: 'Sequential' }, weightsManifest: [{ paths, weights: [] }] })

async function zipOf(files: Record<string, string>, name = 'model.zip') {
  const zip = new JSZip()
  for (const [k, v] of Object.entries(files)) zip.file(k, v)
  return new File([await zip.generateAsync({ type: 'arraybuffer' })], name)
}

describe('模型檔案解析', () => {
  it('ZIP（含資料夾）可以找到 model.json、metadata.json 與權重，並判斷為 Image', async () => {
    const zip = await zipOf({
      'my_model/model.json': modelJson(),
      'my_model/metadata.json': JSON.stringify({ packageName: '@teachablemachine/image', labels: ['A', 'B'] }),
      'my_model/weights.bin': 'xx',
    })
    const set = await collectModelFiles([zip])
    expect(set.kind).toBe('image')
    expect(set.labels).toEqual(['A', 'B'])
    expect(set.weights.map((w) => w.name)).toEqual(['weights.bin'])
  })

  it('Audio 以 wordLabels 判斷，Pose 以 packageName 判斷', () => {
    expect(detectKind({ wordLabels: ['Background Noise', 'Lumos'], tfjsSpeechCommandsVersion: '0.4.0' })).toBe('audio')
    expect(detectKind({ packageName: '@teachablemachine/pose', labels: [] })).toBe('pose')
    expect(detectKind({ foo: 1 })).toBe('unknown')
  })

  it('可以直接選三個檔案', async () => {
    const set = await collectModelFiles([
      new File([modelJson()], 'model.json'),
      new File([JSON.stringify({ wordLabels: ['x'] })], 'metadata.json'),
      new File(['w'], 'weights.bin'),
    ])
    expect(set.kind).toBe('audio')
  })

  it('缺少檔案、權重名稱不符、.tm 專案檔都會給出清楚的錯誤', async () => {
    await expect(collectModelFiles([new File([modelJson()], 'model.json')])).rejects.toThrow(/metadata\.json/)
    await expect(
      collectModelFiles([new File([modelJson(['group1-shard1of1.bin'])], 'model.json'), new File(['{}'], 'metadata.json'), new File(['w'], 'weights.bin')]),
    ).rejects.toThrow(/group1-shard1of1\.bin/)
    await expect(collectModelFiles([new File(['x'], 'project.tm')])).rejects.toThrow(/專案檔/)
    await expect(collectModelFiles([new File(['not a zip'], 'broken.zip')])).rejects.toThrow(/解壓縮/)
    await expect(collectModelFiles([])).rejects.toThrow()
  })

  it('整理模型網址', () => {
    expect(normalizeModelBaseUrl('https://teachablemachine.withgoogle.com/models/abc/')).toBe('https://teachablemachine.withgoogle.com/models/abc/')
    expect(normalizeModelBaseUrl('https://x.test/m/model.json')).toBe('https://x.test/m/')
    expect(normalizeModelBaseUrl('https://x.test/m?x=1')).toBe('https://x.test/m/')
  })
})
