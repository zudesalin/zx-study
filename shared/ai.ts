import type { NewQuestion, Question, QuestionType } from './types'

export interface AiProfilePublic {
  id: string
  name: string
  baseUrl: string
  model: string
  apiKeyMasked: string
  hasApiKey: boolean
  temperature: number
  maxConcurrency: number
  timeoutMs: number
  isActive: boolean
  updatedAt: string
}

export interface AiProfileInput {
  id?: string
  name: string
  baseUrl: string
  /** 新建必填；编辑时留空表示保留已保存的 Key */
  apiKey?: string
  model: string
  temperature?: number
  maxConcurrency?: number
  timeoutMs?: number
}

export interface AiProfileDraft {
  id?: string
  baseUrl?: string
  apiKey?: string
  model?: string
  temperature?: number
  maxConcurrency?: number
  timeoutMs?: number
}

export interface AiConfigResponse {
  profiles: AiProfilePublic[]
  activeId: string | null
}

export interface AiTestResult {
  ok: boolean
  message: string
  model?: string
  latencyMs?: number
}

export interface AiModifyItemResult {
  id: number
  ok: boolean
  error?: string
  original?: Question
  modified?: NewQuestion
}

export interface AiModifyResponse {
  results: AiModifyItemResult[]
  batchCount: number
}

export interface AiGenerateItemResult {
  ok: boolean
  error?: string
  item?: NewQuestion
}

export interface AiGenerateResponse {
  items: AiGenerateItemResult[]
  promptHint?: string
}

export type AiQuestionTypeOption = QuestionType | 'mixed'

export interface AiGenerateInput {
  subjectId: number
  grade: number
  term?: 'first' | 'second' | 'all'
  type: QuestionType
  count: number
  difficultyLevel?: 'basic' | 'improve' | 'excellent' | 'competition'
  topic?: string
  referenceIds?: number[]
  source?: string
  profileId?: string
}

export interface AiModifyInput {
  ids?: number[]
  filter?: {
    subjectId?: number
    grade?: number
    types?: QuestionType[]
    origin?: 'bank' | 'user' | 'override'
    keyword?: string
  }
  instruction?: string
  quickOption?: string
  batchSize?: number
  profileId?: string
  maxQuestions?: number
}

export interface AiModifyQuickOption {
  value: string
  label: string
  instruction: string
}

export const AI_MODIFY_QUICK_OPTIONS: AiModifyQuickOption[] = [
  {
    value: 'harder',
    label: '提高难度',
    instruction: '在保持相同知识点与题型的前提下提高难度：增加干扰项、增加推理或计算步骤，避免超纲，不得直接照抄原题。'
  },
  {
    value: 'easier',
    label: '降低难度',
    instruction: '在保持相同知识点与题型的前提下适当降低难度：简化题干表述与数字，突出基础概念，适合低年级学生。'
  },
  {
    value: 'comprehensive_harder',
    label: '换成更难的综合题',
    instruction: '将题目改写为更难的综合性题目（可结合多个知识点或生活情境），但年级与学科不能超纲；若更适合简答题或选择题请合理调整题型并保证答案与解析完整。'
  },
  {
    value: 'solution',
    label: '补充并改写解析',
    instruction: '尽量保持原题干、选项、答案与题型不变，重点补充并改写解析：步骤清晰、指出关键思路与易错点。'
  },
  {
    value: 'format',
    label: '统一格式',
    instruction: '统一题干与选项表述格式，规范标点、空格与数学/公式写法（公式用 $...$），保持原题型、答案与知识点不变，并整理解析。'
  }
]

export const AI_DIFFICULTY_LABELS: Record<string, string> = {
  basic: '基础巩固',
  improve: '提高',
  excellent: '培优',
  competition: '竞赛思维'
}
