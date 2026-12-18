/**
 * 車牌文字的比對規則（純函式，可自動化測試）。
 *
 * OCR 常把外形相似的字元認錯（O/0、I/1、S/5、B/8…），
 * 所以比對前先把「登記車牌」與「讀到的文字」都轉成同一種標準形式。
 */

/** OCR 讀到文字、但不在登記清單中的車牌 */
export const PLATE_UNKNOWN = '未登記車牌'
/** 畫面中沒有讀到車牌 */
export const PLATE_NONE = '無車牌'

/** 只保留英文字母與數字並轉成大寫，例如「abc-1234」→「ABC1234」 */
export function normalizePlate(text: string): string {
  return text
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
}

const CONFUSABLE: Record<string, string> = { O: '0', Q: '0', D: '0', I: '1', L: '1', Z: '2', S: '5', G: '6', B: '8' }

/** 把容易認錯的字元合併成同一個代表字元（只用於比對，不會改變顯示的車牌） */
export function canonicalPlate(text: string): string {
  return normalizePlate(text)
    .split('')
    .map((c) => CONFUSABLE[c] ?? c)
    .join('')
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = cur
  }
  return prev[b.length]!
}

/** 讀到的文字中，與車牌最接近的片段的編輯距離（允許前後有多餘文字，例如「TAIWAN」） */
function bestWindowDistance(read: string, plate: string): number {
  if (read.includes(plate)) return 0
  let best = levenshtein(read, plate)
  for (let len = Math.max(1, plate.length - 1); len <= plate.length + 1; len++) {
    for (let i = 0; i + len <= read.length; i++) best = Math.min(best, levenshtein(read.slice(i, i + len), plate))
  }
  return best
}

export interface PlateMatch {
  plate: string
  /** 0：完全相同（容許相似字元）；1：差一個字元 */
  distance: number
}

/**
 * 找出讀到的文字對應哪一個登記車牌。
 * 車牌至少 5 個字元時容許錯 1 個字元；太短的車牌必須完全相同，避免誤判。
 */
export function matchPlate(readText: string, registered: string[]): PlateMatch | null {
  const read = canonicalPlate(readText)
  if (read.length < 3) return null
  let best: PlateMatch | null = null
  for (const plate of registered) {
    const target = canonicalPlate(plate)
    if (target.length < 3) continue
    const d = bestWindowDistance(read, target)
    const allowed = target.length >= 5 ? 1 : 0
    if (d <= allowed && (!best || d < best.distance)) best = { plate, distance: d }
  }
  return best
}

/** 讀到的文字是否像一張車牌（4~10 個英數字，且至少有一個數字） */
export function looksLikePlate(readText: string): boolean {
  const n = normalizePlate(readText)
  return n.length >= 4 && n.length <= 10 && /\d/.test(n)
}

/**
 * 把一次 OCR 結果轉成各類別的信心分數。
 * 類別順序：登記車牌…、未登記車牌、無車牌。
 * confidence 為 Tesseract 回報的 0~100 信心（清楚的車牌通常 75 以上），換算為 0~1：20 以下為 0、80 以上為 1；
 * 差一個字元的比對會打 85 折。
 */
export function plateScores(readText: string, confidence: number, registered: string[]): { className: string; probability: number }[] {
  const conf = Math.min(1, Math.max(0, (confidence - 20) / 60))
  const labels = [...registered, PLATE_UNKNOWN, PLATE_NONE]
  const scores = Object.fromEntries(labels.map((l) => [l, 0])) as Record<string, number>
  const match = matchPlate(readText, registered)
  if (match) {
    const p = match.distance === 0 ? conf : conf * 0.85
    scores[match.plate] = p
    scores[PLATE_NONE] = 1 - p
  } else if (looksLikePlate(readText)) {
    scores[PLATE_UNKNOWN] = conf
    scores[PLATE_NONE] = 1 - conf
  } else {
    scores[PLATE_NONE] = 1
  }
  return labels.map((className) => ({ className, probability: scores[className]! }))
}

/** 整理老師輸入的車牌清單：去空白、轉大寫、去重複（保留原本的連字號格式） */
export function cleanPlateList(list: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of list) {
    const display = raw.normalize('NFKC').toUpperCase().replace(/\s+/g, '').replace(/[^A-Z0-9-]/g, '')
    const key = canonicalPlate(display)
    if (key.length < 3 || seen.has(key)) continue
    seen.add(key)
    out.push(display)
  }
  return out
}
