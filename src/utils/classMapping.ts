import type { ClassRole } from '@/types/project'

/** 角色 key → 對應的模型類別名稱（可多個） */
export type ClassMapping = Record<string, string[]>

const norm = (s: string) => s.normalize('NFKC').replace(/\s+/g, '').toLowerCase()

/**
 * 依照角色的 expected 名稱，自動把模型的實際類別配對到角色。
 * 不修改學生的類別名稱；配對不到的角色留空，由老師在網站上手動指定。
 */
export function autoMapClasses(roles: ClassRole[], labels: string[]): ClassMapping {
  const mapping: ClassMapping = {}
  const used = new Set<string>()
  for (const role of roles) {
    const expected = role.expected.map(norm)
    const matches = labels.filter((l) => !used.has(l) && expected.includes(norm(l)))
    const chosen = role.multiple ? matches : matches.slice(0, 1)
    chosen.forEach((c) => used.add(c))
    mapping[role.key] = chosen
  }
  return mapping
}

/** 只保留目前模型中真的存在的類別，避免換模型後殘留舊名稱 */
export function sanitizeMapping(roles: ClassRole[], mapping: ClassMapping | undefined, labels: string[]): ClassMapping {
  const result: ClassMapping = {}
  for (const role of roles) {
    const list = (mapping?.[role.key] ?? []).filter((c) => labels.includes(c))
    result[role.key] = role.multiple ? list : list.slice(0, 1)
  }
  return result
}

/** 由類別名稱反查角色 key；沒有對應時回傳 null */
export function roleOf(mapping: ClassMapping, className: string | null | undefined): string | null {
  if (!className) return null
  for (const [key, classes] of Object.entries(mapping)) {
    if (classes.includes(className)) return key
  }
  return null
}

/** 找出尚未對應的必要角色 */
export function missingRoles(roles: ClassRole[], mapping: ClassMapping): ClassRole[] {
  return roles.filter((r) => !r.optional && (mapping[r.key]?.length ?? 0) === 0)
}
