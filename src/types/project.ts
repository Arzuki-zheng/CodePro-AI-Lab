import type { AIKind } from './ai'

export type ProjectId = 'maze' | 'parking' | 'lighting' | 'coin' | 'dance'

export type ProjectIcon = 'wand' | 'gate' | 'bulb' | 'coin' | 'dance'

/**
 * 類別角色：網站功能需要知道「哪一個模型類別代表什麼意思」。
 * 學生模型的實際類別名稱不會被修改，而是透過 Class Mapping 對應到角色。
 */
export interface ClassRole {
  key: string
  label: string
  /** 預期的類別名稱（用來自動配對，大小寫與空白不敏感） */
  expected: string[]
  description?: string
  /** 允許一個角色對應多個類別（例如多個背景類別） */
  multiple?: boolean
  optional?: boolean
}

export interface SerialCommandDoc {
  command: string
  description: string
  /** 範例，例如 RADAR:5 */
  example?: string
}

export interface ArchitectureNode {
  id: string
  label: string
  detail: string
  kind: 'input' | 'ai' | 'web' | 'serial' | 'microbit' | 'hardware' | 'radio'
}

export interface ProjectIntro {
  motivation: string
  goals: string[]
  aiPrinciple: string[]
  /** 系統架構：依序排列的節點，畫成流程圖 */
  architecture: ArchitectureNode[]
  components: { name: string; purpose: string }[]
  flow: string[]
  division: { web: string[]; microbit: string[] }
  notes?: string[]
}

export interface ProjectConfig {
  id: ProjectId
  no: string
  title: string
  shortTitle: string
  summary: string
  aiKind: AIKind
  icon: ProjectIcon
  /** 主題色（CSS 色彩），各專題的視覺識別 */
  accent: string
  accentContrast: string
  roles: ClassRole[]
  intro: ProjectIntro
  serial: {
    toMicrobit: SerialCommandDoc[]
    fromMicrobit: SerialCommandDoc[]
    /** Serial Terminal 的快捷測試按鈕 */
    quickCommands: string[]
  }
  /** 預設的模型網址（可留空；老師可在網站上另外設定並存在本機瀏覽器） */
  defaultModelUrl?: string
  /** 這個專題可用的內建辨識器（不需訓練） */
  builtinRecognizer?: { id: import('./ai').BuiltinRecognizerId; title: string; description: string }
  /** 公開簡報檔名，位於 public/presentations/ */
  presentationFile: string
  studentGuide: string
}
