import Papa from 'papaparse'
import { inflateRawSync } from 'node:zlib'
import { getDb } from './connection'
import { ValidationError } from '../errors'
import { createQuestion, findDuplicateQuestion, fingerprintOf } from './repositories/question.repo'
import {
  normalizeQuestionOptions,
  validateQuestionContent
} from '../../shared/question-validate'
import type {
  ImportPreview,
  ImportResult,
  NewQuestion,
  QuestionAnswer,
  QuestionType
} from '../../shared/types'

const HEADER_ALIASES: Record<string, string> = {
  学科: 'subject',
  科目: 'subject',
  subject: 'subject',
  年级: 'grade',
  grade: 'grade',
  题型: 'type',
  类型: 'type',
  type: 'type',
  题干: 'stem',
  题目: 'stem',
  stem: 'stem',
  选项: 'options',
  options: 'options',
  答案: 'answer',
  正确答案: 'answer',
  参考答案: 'answer',
  answer: 'answer',
  解析: 'solution',
  解答: 'solution',
  分析: 'solution',
  参考解析: 'solution',
  答案解析: 'solution',
  solution: 'solution',
  难度: 'difficulty',
  difficulty: 'difficulty',
  来源: 'source',
  source: 'source',
  分值: 'score',
  score: 'score',
  关键词: 'keywords',
  keywords: 'keywords',
  选项a: 'optionA',
  选项b: 'optionB',
  选项c: 'optionC',
  选项d: 'optionD',
  选项e: 'optionE',
  选项f: 'optionF',
  选项g: 'optionG',
  选项h: 'optionH',
  optiona: 'optionA',
  optionb: 'optionB',
  optionc: 'optionC',
  optiond: 'optionD',
  optione: 'optionE',
  optionf: 'optionF',
  optiong: 'optionG',
  optionh: 'optionH',
  option_a: 'optionA',
  option_b: 'optionB',
  option_c: 'optionC',
  option_d: 'optionD',
  option_e: 'optionE',
  option_f: 'optionF',
  option_g: 'optionG',
  option_h: 'optionH',
  左项: 'left',
  右项: 'right'
}

const TYPE_ALIASES: Record<string, QuestionType> = {
  single: 'single',
  multiple: 'multiple',
  judge: 'judge',
  fill: 'fill',
  short_answer: 'short_answer',
  'short-answer': 'short_answer',
  shortanswer: 'short_answer',
  cloze: 'cloze',
  matching: 'matching',
  match: 'matching',
  sorting: 'sorting',
  sort: 'sorting',
  calculation: 'calculation',
  calc: 'calculation',
  pinyin_word: 'pinyin_word',
  pinyinword: 'pinyin_word',
  单选: 'single',
  单选题: 'single',
  单项: 'single',
  单项选择: 'single',
  单项选择题: 'single',
  选择: 'single',
  选择题: 'single',
  单项选择题目: 'single',
  singlechoice: 'single',
  多选: 'multiple',
  多选题: 'multiple',
  多项选择: 'multiple',
  多项选择题: 'multiple',
  不定项: 'multiple',
  不定项选择: 'multiple',
  不定项选择题: 'multiple',
  multiplechoice: 'multiple',
  判断: 'judge',
  判断题: 'judge',
  是非题: 'judge',
  truefalse: 'judge',
  填空: 'fill',
  填空题: 'fill',
  blank: 'fill',
  简答: 'short_answer',
  简答题: 'short_answer',
  解答: 'short_answer',
  解答题: 'short_answer',
  应用: 'short_answer',
  应用题: 'short_answer',
  数学应用题: 'short_answer',
  列式计算: 'short_answer',
  解决问题: 'short_answer',
  操作: 'short_answer',
  操作题: 'short_answer',
  综合: 'short_answer',
  综合题: 'short_answer',
  主观题: 'short_answer',
  材料题: 'short_answer',
  问答: 'short_answer',
  问答题: 'short_answer',
  完形填空: 'cloze',
  完型填空: 'cloze',
  完形: 'cloze',
  完型: 'cloze',
  连线: 'matching',
  连线题: 'matching',
  匹配: 'matching',
  匹配题: 'matching',
  配对: 'matching',
  配对题: 'matching',
  排序: 'sorting',
  排序题: 'sorting',
  计算: 'calculation',
  计算题: 'calculation',
  看拼音写词语: 'pinyin_word',
  看拼音: 'pinyin_word',
  看拼音写词: 'pinyin_word',
  拼音写词语: 'pinyin_word'
}

const SUBJECT_ALIASES: Record<string, string> = {
  chinese: '语文',
  语文: '语文',
  math: '数学',
  maths: '数学',
  数学: '数学',
  english: '英语',
  英语: '英语'
}

const GRADE_CN: Record<string, number> = {
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6
}

const DIFFICULTY_ALIASES: Record<string, number> = {
  1: 1,
  2: 2,
  3: 3,
  简单: 1,
  容易: 1,
  基础: 1,
  中等: 2,
  一般: 2,
  普通: 2,
  困难: 3,
  较难: 3,
  难: 3,
  挑战: 3
}

export function normalizeTypeKey(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
}

function normalizeRow(raw: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  const optionCells: Record<string, string> = {}
  for (const [key, value] of Object.entries(raw)) {
    const normalizedKey = key.trim()
    const mapped = HEADER_ALIASES[normalizedKey] ?? HEADER_ALIASES[normalizedKey.toLowerCase()] ?? normalizedKey
    if (/^option[A-H]$/.test(mapped)) {
      optionCells[mapped] = value === undefined || value === null ? '' : String(value).trim()
    } else {
      result[mapped] = value
    }
  }
  const optionEntries = Object.entries(optionCells)
    .filter(([, value]) => value.length > 0)
    .sort(([a], [b]) => a.localeCompare(b))
  if (optionEntries.length > 0 && (result.options === undefined || String(result.options ?? '').trim() === '')) {
    result.options = optionEntries.map(([, value]) => value).join('|')
  }
  return result
}

function splitList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter((item) => item.length > 0)
  if (typeof value !== 'string') return []
  const text = value.trim()
  if (!text) return []
  return text
    .split(/\s*[|｜,，;；、]\s*/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function splitKeywords(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean)
  if (typeof value !== 'string') return []
  return value
    .split(/[\n|｜,，;；、]+/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function splitPipeList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => String(item))
  if (typeof value !== 'string') return []
  return value
    .split(/\s*[|｜]\s*/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function parseJsonArrayString(value: string): unknown[] | null {
  const text = value.trim()
  if (!text.startsWith('[')) return null
  try {
    const parsed = JSON.parse(text)
    return Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

function parseOptions(value: unknown): unknown {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string') return value
  const text = value.trim()
  if (!text) return null
  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      return JSON.parse(text)
    } catch {
      throw new Error('选项 JSON 格式不正确，请检查引号、括号与逗号')
    }
  }
  return splitPipeList(text)
}

function mapChoiceIndex(token: string, options: unknown): number | null {
  const text = token.trim()
  if (!text) return null
  if (/^[A-Ha-h]$/.test(text)) return text.toUpperCase().charCodeAt(0) - 65
  if (Array.isArray(options)) {
    const index = options.findIndex((item) => String(item).trim() === text)
    if (index >= 0) return index
  }
  if (/^\d+$/.test(text)) return Number(text)
  return null
}

function parseSingleOrJudgeAnswer(
  type: 'single' | 'judge',
  raw: unknown,
  options: unknown
): number {
  if (typeof raw === 'number') {
    if (!Number.isInteger(raw)) throw new Error('答案格式不正确')
    return raw
  }
  const text = String(raw).trim()
  if (!text) throw new Error('答案为空')
  if (type === 'judge') {
    if (/^(对|正确|√|✓|是|true|t|a|0)$/i.test(text)) return 0
    if (/^(错|错误|×|✗|x|否|false|f|b|1)$/i.test(text)) return 1
    throw new Error(`判断答案无法识别：${text}（请填写 正确/错误 或 对/错）`)
  }
  const normalized = text.replace(/^([A-Ha-h])[.、．:：)）]\s*.*$/, '$1')
  const mapped = mapChoiceIndex(normalized, options)
  if (mapped === null) {
    throw new Error(`单选答案无法识别：${text}（请填写选项字母如 A，或序号 0）`)
  }
  return mapped
}

function parseMultipleAnswer(raw: unknown, options: unknown): number[] {
  const result: number[] = []
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'number') {
        result.push(item)
        continue
      }
      const mapped = mapChoiceIndex(String(item), options)
      if (mapped === null) throw new Error(`多选答案包含无法识别的项：${String(item)}`)
      result.push(mapped)
    }
  } else {
    const text = String(raw).trim()
    if (!text) throw new Error('答案为空')
    const arrayValue = parseJsonArrayString(text)
    if (arrayValue) return parseMultipleAnswer(arrayValue, options)
    if (/^([A-Ha-h][\s,，、|｜;；]*)+$/.test(text)) {
      const letters = text.match(/[A-Ha-h]/g) ?? []
      if (letters.length > 0) {
        return letters.map((letter) => letter.toUpperCase().charCodeAt(0) - 65)
      }
    }
    for (const part of splitList(text)) {
      const mapped = mapChoiceIndex(part, options)
      if (mapped === null) {
        throw new Error(`多选答案包含无法识别的项：${part}（请填写选项字母如 A,C）`)
      }
      result.push(mapped)
    }
  }
  if (result.length === 0) throw new Error('多选答案为空（请填写选项字母如 A,C）')
  return result
}

function parseSortingAnswer(raw: unknown, options: unknown): string[] {
  const optionList = Array.isArray(options) ? options.map((item) => String(item).trim()) : []
  let tokens: string[]
  if (Array.isArray(raw)) {
    tokens = raw.map((item) => String(item).trim()).filter(Boolean)
  } else {
    const text = String(raw).trim()
    if (!text) throw new Error('答案为空')
    const arrayValue = parseJsonArrayString(text)
    if (arrayValue) {
      tokens = arrayValue.map((item) => String(item).trim()).filter(Boolean)
    } else {
      const normalized = text.replace(/\s*(?:→|->|=>|＞|>)\s*/g, '|')
      tokens = splitList(normalized)
      if (tokens.length === 1 && /^[A-Ha-h]+$/.test(tokens[0]) && tokens[0].length > 1) {
        tokens = tokens[0].split('')
      }
      if (tokens.length === 1 && /\s/.test(text)) {
        const spaced = text.split(/\s+/).filter(Boolean)
        if (
          spaced.length > 1 &&
          spaced.every(
            (item) => optionList.includes(item) || /^[A-Ha-h]$/.test(item) || /^\d+$/.test(item)
          )
        ) {
          tokens = spaced
        }
      }
    }
  }
  if (tokens.length === 0) throw new Error('排序答案为空')
  if (optionList.length > 0 && tokens.every((item) => /^[A-Ha-h]$/.test(item))) {
    const mapped = tokens.map((letter) => {
      const index = letter.toUpperCase().charCodeAt(0) - 65
      return index >= 0 && index < optionList.length ? optionList[index] : letter
    })
    if (mapped.every((item) => optionList.includes(item))) return mapped
  }
  return tokens
}

function resolveMatchingKey(token: string, left: string[]): string | null {
  const text = token.trim()
  if (!text) return null
  const exact = left.findIndex((item) => item.trim() === text)
  if (exact >= 0) return String(exact)
  if (/^[A-Ha-h]$/.test(text)) {
    const index = text.toUpperCase().charCodeAt(0) - 65
    if (index >= 0 && (left.length === 0 || index < left.length)) return String(index)
  }
  if (/^\d+$/.test(text)) return String(Number(text))
  return null
}

function resolveMatchingValue(token: string, right: string[]): string {
  const text = token.trim()
  if (right.length > 0 && !right.includes(text)) {
    if (/^[A-Ha-h]$/.test(text)) {
      const index = text.toUpperCase().charCodeAt(0) - 65
      if (index >= 0 && index < right.length) return right[index]
    }
    if (/^\d+$/.test(text)) {
      const index = Number(text)
      if (index >= 0 && index < right.length) return right[index]
    }
    throw new Error(`连线题答案无法匹配右项：${text}（可选：${right.join('、')}）`)
  }
  return text
}

function parseMatchingAnswer(raw: unknown, options: unknown): QuestionAnswer {
  const optionRecord =
    options && typeof options === 'object' && !Array.isArray(options)
      ? (options as { left?: unknown; right?: unknown })
      : null
  const left = Array.isArray(optionRecord?.left)
    ? (optionRecord!.left as unknown[]).map((item) => String(item).trim())
    : []
  const right = Array.isArray(optionRecord?.right)
    ? (optionRecord!.right as unknown[]).map((item) => String(item).trim())
    : []
  let source: unknown = raw
  if (typeof raw === 'string') {
    const text = raw.trim()
    if (!text) throw new Error('答案为空')
    if (text.startsWith('{')) {
      try {
        source = JSON.parse(text)
      } catch {
        throw new Error('连线题答案 JSON 格式不正确')
      }
    } else {
      const pairs = splitPipeList(text)
      if (pairs.length > 0 && pairs.some((pair) => /[:：=→]|->/.test(pair))) {
        const result: Record<string, string> = {}
        for (const pair of pairs) {
          const parts = pair.split(/\s*(?:[:：=→]|->)\s*/)
          if (parts.length < 2) {
            throw new Error(`连线题答案格式不正确：${pair}（请写成 左项:右项，多组用 | 分隔）`)
          }
          const key = resolveMatchingKey(parts[0], left)
          if (key === null) throw new Error(`连线题答案无法匹配左项：${parts[0].trim()}`)
          result[key] = resolveMatchingValue(parts.slice(1).join(':'), right)
        }
        return result
      }
      if (left.length > 0 && pairs.length === left.length) {
        const result: Record<string, string> = {}
        pairs.forEach((value, index) => {
          result[String(index)] = resolveMatchingValue(value, right)
        })
        return result
      }
      source = text
    }
  }
  if (source && typeof source === 'object' && !Array.isArray(source)) {
    const result: Record<string, string> = {}
    for (const [keyRaw, valueRaw] of Object.entries(source as Record<string, unknown>)) {
      const key = resolveMatchingKey(keyRaw, left)
      if (key === null) throw new Error(`连线题答案无法匹配左项：${keyRaw}`)
      result[key] = resolveMatchingValue(String(valueRaw), right)
    }
    return result
  }
  if (Array.isArray(source)) {
    const result: Record<string, string> = {}
    source.forEach((value, index) => {
      result[String(index)] = resolveMatchingValue(String(value), right)
    })
    return result
  }
  throw new Error('连线题答案格式不正确（请写成 左项:右项|左项:右项 或 JSON 对象）')
}

function parseAnswer(
  type: QuestionType,
  value: unknown,
  options: unknown,
  keywordsValue?: unknown
): QuestionAnswer {
  const raw = typeof value === 'string' ? value.trim() : value
  if (raw === undefined || raw === null || raw === '') throw new Error('答案为空')

  if (type === 'single' || type === 'judge') {
    return parseSingleOrJudgeAnswer(type, raw, options)
  }
  if (type === 'multiple') {
    return parseMultipleAnswer(raw, options)
  }
  if (type === 'fill' || type === 'cloze' || type === 'pinyin_word') {
    if (typeof raw === 'string') {
      const arrayValue = parseJsonArrayString(raw)
      if (arrayValue) return arrayValue.map((item) => String(item))
    }
    return splitList(raw)
  }
  if (type === 'sorting') {
    return parseSortingAnswer(raw, options)
  }
  if (type === 'calculation') {
    const text = String(raw).trim()
    return /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : text
  }
  if (type === 'matching') {
    return parseMatchingAnswer(raw, options)
  }
  if (type === 'short_answer') {
    let payload: { reference?: unknown; keywords?: unknown } | null = null
    if (typeof raw === 'object' && !Array.isArray(raw)) {
      payload = raw as { reference?: unknown; keywords?: unknown }
    } else if (typeof raw === 'string' && raw.trim().startsWith('{')) {
      try {
        const parsed: unknown = JSON.parse(raw)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          payload = parsed as { reference?: unknown; keywords?: unknown }
        }
      } catch {
        throw new Error('简答题答案 JSON 格式不正确')
      }
    }
    const extraKeywords = splitKeywords(keywordsValue)
    if (payload) {
      const reference = String(payload.reference ?? '').trim()
      if (!reference) throw new Error('答案为空')
      const payloadKeywords = splitKeywords(payload.keywords)
      return {
        reference,
        keywords: Array.from(new Set([...payloadKeywords, ...extraKeywords]))
      }
    }
    const reference = String(raw).trim()
    if (!reference) throw new Error('答案为空')
    return { reference, keywords: extraKeywords }
  }
  if (raw && typeof raw === 'object') return raw as QuestionAnswer
  return { reference: String(raw), keywords: [] }
}

export function parseGradeValue(value: unknown): number {
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
    throw new Error('缺少年级（grade），请填写 1-6 年级或 一年级…六年级')
  }
  if (typeof value === 'number') {
    if (Number.isInteger(value) && value >= 1 && value <= 6) return value
    throw new Error('年级不合法（应为 1-6 年级）')
  }
  const text = String(value).trim()
  if (/^[1-6]$/.test(text)) return Number(text)
  const cnMatch = /^([一二三四五六])(?:年级)?$/.exec(text)
  if (cnMatch) return GRADE_CN[cnMatch[1]]
  const digitMatch = /^([1-6])年级$/.exec(text)
  if (digitMatch) return Number(digitMatch[1])
  throw new Error('年级不合法（应为 1-6 年级，例如：三年级 或 3）')
}

function parseDifficulty(value: unknown): number {
  if (value === undefined || value === null || String(value).trim() === '') return 2
  const text = String(value).trim()
  return DIFFICULTY_ALIASES[text] ?? 2
}

function parseScore(value: unknown): number {
  const numeric = Number(value)
  return Number.isFinite(numeric) && numeric > 0 ? numeric : 2
}

function resolveSubjectId(
  value: unknown,
  subjectByName: Map<string, number>,
  subjectById: Map<number, number>
): number {
  const raw = value === undefined || value === null ? '' : String(value).trim()
  if (!raw) throw new Error('缺少学科（subject），请填写：语文 / 数学 / 英语')
  const byAlias = SUBJECT_ALIASES[raw.toLowerCase()] ?? SUBJECT_ALIASES[raw] ?? raw
  const byName = subjectByName.get(byAlias)
  if (byName) return byName
  if (/^\d+$/.test(raw)) {
    const byId = subjectById.get(Number(raw))
    if (byId) return byId
  }
  throw new Error(`未知学科：${raw}（仅支持 语文、数学、英语）`)
}

export function resolveQuestionType(value: unknown): QuestionType {
  const raw = String(value ?? '').trim()
  if (!raw) {
    throw new Error(
      '缺少题型（type），请填写：单选/多选/判断/填空/完形填空/连线/排序/计算/看拼音写词语/简答（解答题/应用题/操作题）'
    )
  }
  const key = normalizeTypeKey(raw)
  const type = TYPE_ALIASES[key]
  if (!type) {
    throw new Error(
      `未知题型：${raw}（支持 单选/多选/判断/填空/完形填空/连线/排序/计算/看拼音写词语/简答，简答也可写 解答题/应用题/数学应用题/操作题/综合题）`
    )
  }
  return type
}

interface PreparedRow {
  input: NewQuestion
  fingerprint: string
  missingSolution: boolean
}

function prepareImportRow(
  raw: Record<string, unknown>,
  subjectByName: Map<string, number>,
  subjectById: Map<number, number>
): PreparedRow {
  const row = normalizeRow(raw)
  const subjectId = resolveSubjectId(row.subject, subjectByName, subjectById)
  const type = resolveQuestionType(row.type)
  const grade = parseGradeValue(row.grade)
  const stem = String(row.stem ?? '').trim()
  if (!stem) throw new Error('题干为空')

  const parsedOptions = parseOptions(row.options)
  const answer = parseAnswer(type, row.answer, parsedOptions, row.keywords)
  const options = normalizeQuestionOptions(type, parsedOptions, answer)
  const contentError = validateQuestionContent({ type, stem, options, answer })
  if (contentError) throw new Error(contentError)

  const solutionText =
    row.solution === undefined || row.solution === null ? '' : String(row.solution).trim()
  const input: NewQuestion = {
    subjectId,
    grade,
    type,
    difficulty: parseDifficulty(row.difficulty),
    stem,
    options: options === undefined ? null : options,
    answer,
    solution: solutionText || null,
    score: parseScore(row.score),
    source: String(row.source ?? '').trim() || '批量导入'
  }
  const fingerprint = fingerprintOf({
    subjectId,
    grade,
    type,
    stem,
    options: options ?? undefined
  })
  return { input, fingerprint, missingSolution: !solutionText }
}

function subjectsMaps(): {
  subjectByName: Map<string, number>
  subjectById: Map<number, number>
} {
  const rows = getDb()
    .prepare("SELECT id, name FROM bank.subject WHERE stage = 'primary'")
    .all() as { id: number; name: string }[]
  const subjectByName = new Map(rows.map((item) => [item.name, item.id]))
  const subjectById = new Map(rows.map((item) => [item.id, item.id]))
  return { subjectByName, subjectById }
}

interface RowAnalysis {
  errors: string[]
  valid: number
  invalid: number
  skipped: number
}

function analyzeRows(rows: Record<string, unknown>[]): RowAnalysis {
  const { subjectByName, subjectById } = subjectsMaps()
  const seen = new Set<string>()
  const errors: string[] = []
  let valid = 0
  let invalid = 0
  let skipped = 0
  rows.forEach((raw, index) => {
    try {
      const prepared = prepareImportRow(raw, subjectByName, subjectById)
      if (seen.has(prepared.fingerprint) || findDuplicateQuestion(prepared.fingerprint)) {
        skipped += 1
        return
      }
      if (prepared.missingSolution) {
        throw new Error('缺少解析（导入题目必须包含解析）')
      }
      seen.add(prepared.fingerprint)
      valid += 1
    } catch (error) {
      invalid += 1
      const message = error instanceof Error ? error.message : '未知错误'
      errors.push(`第 ${index + 1} 条：${message}`)
    }
  })
  return { errors, valid, invalid, skipped }
}

// ───────────────────────── 文本 / DOCX 解析 ─────────────────────────

function stripXmlTags(xml: string): string {
  let processed = xml
    .replace(/<w:tab\b[^>]*\/>/g, '\t')
    .replace(/<w:br\b[^>]*\/>/g, '\n')
    .replace(/<\/w:p\s*>/g, '\n')
    .replace(/<\/w:tc\s*>/g, '\t')
    .replace(/<\/w:tr\s*>/g, '\n')
  processed = processed.replace(/<[^>]+>/g, '')
  return processed
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
}

/** 从 .docx（ZIP + word/document.xml）提取纯文本，不依赖第三方解压库。 */
export function extractDocxText(buffer: Buffer): string {
  if (!buffer || buffer.length < 30) throw new ValidationError('Word 文档内容为空或格式不正确')
  let eocd = -1
  const minPos = Math.max(0, buffer.length - 65557)
  for (let i = buffer.length - 22; i >= minPos; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new ValidationError('无法解析 Word 文档，请确认上传的是 .docx 文件（非旧版 .doc）')
  const entryCount = buffer.readUInt16LE(eocd + 10)
  const centralOffset = buffer.readUInt32LE(eocd + 16)
  if (entryCount === 0 || centralOffset <= 0 || centralOffset >= buffer.length) {
    throw new ValidationError('Word 文档内容为空或已损坏')
  }
  let offset = centralOffset
  for (let index = 0; index < entryCount; index += 1) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) break
    const method = buffer.readUInt16LE(offset + 10)
    const compressedSize = buffer.readUInt32LE(offset + 20)
    const nameLength = buffer.readUInt16LE(offset + 28)
    const extraLength = buffer.readUInt16LE(offset + 30)
    const commentLength = buffer.readUInt16LE(offset + 32)
    const localOffset = buffer.readUInt32LE(offset + 42)
    const name = buffer.subarray(offset + 46, offset + 46 + nameLength).toString('utf8')
    if (name === 'word/document.xml') {
      if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== 0x04034b50) {
        throw new ValidationError('Word 文档结构已损坏')
      }
      const localNameLength = buffer.readUInt16LE(localOffset + 26)
      const localExtraLength = buffer.readUInt16LE(localOffset + 28)
      const dataStart = localOffset + 30 + localNameLength + localExtraLength
      const compressed = buffer.subarray(dataStart, dataStart + compressedSize)
      let xmlBuffer: Buffer
      if (method === 0) {
        xmlBuffer = compressed
      } else if (method === 8) {
        try {
          xmlBuffer = inflateRawSync(compressed)
        } catch {
          throw new ValidationError('Word 文档解压失败，请确认文件未损坏')
        }
      } else {
        throw new ValidationError('Word 文档使用了不支持的压缩方式')
      }
      const text = stripXmlTags(xmlBuffer.toString('utf8'))
        .replace(/\r\n?/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
      if (!text) throw new ValidationError('未能从 Word 文档中读取到文字内容')
      return text
    }
    offset += 46 + nameLength + extraLength + commentLength
  }
  throw new ValidationError('Word 文档缺少正文内容（word/document.xml），请确认为 .docx 文件')
}

function findTextBlocks(text: string): string[] {
  const normalized = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n')
  const lines = normalized.split('\n')
  const startPattern = /^\s*(?:第\s*)?\d{1,3}\s*[.、．)）:：](?!\d)\s*/
  const numberedIndices: number[] = []
  lines.forEach((line, index) => {
    if (startPattern.test(line)) numberedIndices.push(index)
  })
  if (numberedIndices.length > 0) {
    const blocks: string[] = []
    for (let i = 0; i < numberedIndices.length; i += 1) {
      const start = numberedIndices[i]
      const end = i + 1 < numberedIndices.length ? numberedIndices[i + 1] : lines.length
      const block = lines
        .slice(start, end)
        .join('\n')
        .replace(startPattern, '')
        .trim()
      if (block) blocks.push(block)
    }
    return blocks
  }
  return normalized
    .split(/\n\s*\n+/)
    .map((block) => block.trim())
    .filter(Boolean)
}

const META_LABEL_MAP: Record<string, string> = {
  题目: 'stem',
  题干: 'stem',
  stem: 'stem',
  答案: 'answer',
  正确答案: 'answer',
  参考答案: 'answer',
  answer: 'answer',
  解析: 'solution',
  解答: 'solution',
  分析: 'solution',
  参考解析: 'solution',
  答案解析: 'solution',
  solution: 'solution',
  年级: 'grade',
  grade: 'grade',
  学科: 'subject',
  科目: 'subject',
  subject: 'subject',
  题型: 'type',
  类型: 'type',
  type: 'type',
  难度: 'difficulty',
  difficulty: 'difficulty',
  来源: 'source',
  source: 'source',
  分值: 'score',
  score: 'score',
  关键词: 'keywords',
  keywords: 'keywords',
  选项: 'options',
  options: 'options',
  左项: 'left',
  右项: 'right'
}

function parseTextQuestions(text: string): Record<string, unknown>[] {
  const blocks = findTextBlocks(text)
  if (blocks.length === 0) throw new ValidationError('文本内容为空')
  const rows: Record<string, unknown>[] = []
  for (const block of blocks) {
    const lines = block.split('\n')
    const stemLines: string[] = []
    const optionMap: Record<string, string> = {}
    let optionsRaw: string | null = null
    const meta: Record<string, string> = {}
    let currentField: string | null = 'stem'
    let currentOption: string | null = null

    const appendValue = (field: string, value: string): void => {
      if (field === 'stem') {
        stemLines.push(value)
        return
      }
      if (field === 'answer' || field === 'solution' || field === 'keywords') {
        meta[field] = meta[field] ? `${meta[field]}\n${value}` : value
        return
      }
      meta[field] = value
    }

    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed) {
        if (currentField === 'stem' && stemLines.length > 0) stemLines.push('')
        else if (currentField === 'solution' || currentField === 'answer') {
          meta[currentField] = meta[currentField] ? `${meta[currentField]}\n` : ''
        }
        continue
      }
      const inFreeText =
        currentField === 'answer' || currentField === 'solution' || currentField === 'keywords'
      if (!inFreeText) {
        const optionMatch = /^([A-Ha-h])\s*[.、．:：)）]\s*(.+)$/.exec(trimmed)
        if (optionMatch) {
          const letter = optionMatch[1].toUpperCase()
          optionMap[letter] = optionMatch[2].trim()
          currentField = 'option'
          currentOption = letter
          continue
        }
      }
      const labelMatch = /^([A-Za-z\u4e00-\u9fa5]+)\s*[:：]\s*(.*)$/.exec(trimmed)
      if (labelMatch) {
        const mapped = META_LABEL_MAP[labelMatch[1].trim().toLowerCase()]
        if (mapped) {
          const value = labelMatch[2].trim()
          if (mapped === 'options') {
            optionsRaw = value || null
            currentField = null
          } else if (mapped === 'stem') {
            if (value) stemLines.push(value)
            currentField = 'stem'
          } else {
            appendValue(mapped, value)
            currentField =
              mapped === 'answer' || mapped === 'solution' || mapped === 'keywords'
                ? mapped
                : null
          }
          continue
        }
      }
      // 普通续行：归入当前段落/选项/答案/解析
      if (currentField === 'option' && currentOption) {
        optionMap[currentOption] = `${optionMap[currentOption]} ${trimmed}`.trim()
      } else if (currentField === 'stem') {
        stemLines.push(trimmed)
      } else if (currentField === 'answer' || currentField === 'solution' || currentField === 'keywords') {
        appendValue(currentField, trimmed)
      } else {
        stemLines.push(trimmed)
        currentField = 'stem'
      }
    }

    let options: unknown = null
    if (optionsRaw !== null) {
      options = optionsRaw
    } else if (meta.left !== undefined || meta.right !== undefined) {
      options = {
        left: splitList(meta.left ?? ''),
        right: splitList(meta.right ?? '')
      }
    } else if (Object.keys(optionMap).length > 0) {
      const letters = Object.keys(optionMap).sort()
      options = letters.map((letter) => optionMap[letter])
    }
    rows.push({
      subject: meta.subject ?? '',
      grade: meta.grade ?? '',
      type: meta.type ?? '',
      stem: stemLines.join('\n').trim(),
      options,
      answer: meta.answer ?? '',
      solution: meta.solution ?? '',
      difficulty: meta.difficulty ?? '',
      source: meta.source ?? '',
      score: meta.score ?? '',
      keywords: meta.keywords ?? ''
    })
  }
  return rows
}

function detectFileFormat(fileName: string, trimmed: string): 'csv' | 'json' | 'text' | 'docx' {
  const name = String(fileName ?? '').toLowerCase()
  if (name.endsWith('.docx')) return 'docx'
  if (name.endsWith('.txt') || name.endsWith('.text') || name.endsWith('.md')) return 'text'
  if (name.endsWith('.json')) return 'json'
  if (name.endsWith('.csv')) return 'csv'
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) return 'json'
  if (trimmed.includes('答案：') || trimmed.includes('答案:') || trimmed.includes('解析：') || trimmed.includes('解析:'))
    return 'text'
  return 'csv'
}

function parseRows(raw: string, fileName: string): {
  rows: Record<string, unknown>[]
  format: 'csv' | 'json' | 'text' | 'docx'
} {
  const trimmed = String(raw ?? '').trim()
  if (!trimmed) throw new ValidationError('内容为空')
  const format = detectFileFormat(fileName, trimmed)

  if (format === 'docx') {
    let buffer: Buffer
    try {
      buffer = Buffer.from(trimmed.replace(/\s+/g, ''), 'base64')
    } catch {
      throw new ValidationError('Word 文件读取失败，请重新选择文件')
    }
    const text = extractDocxText(buffer)
    return { rows: parseTextQuestions(text), format }
  }
  if (format === 'text') {
    return { rows: parseTextQuestions(raw), format }
  }
  if (format === 'json') {
    let parsed: unknown
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      throw new ValidationError('JSON 格式不正确，请检查括号、引号与逗号')
    }
    let list: Record<string, unknown>[]
    if (Array.isArray(parsed)) {
      list = parsed as Record<string, unknown>[]
    } else if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { questions?: unknown }).questions)) {
      list = (parsed as { questions: Record<string, unknown>[] }).questions
    } else if (parsed && typeof parsed === 'object' && 'stem' in (parsed as Record<string, unknown>)) {
      list = [parsed as Record<string, unknown>]
    } else {
      throw new ValidationError('JSON 结构不正确，应为数组、{ questions: [...] } 或单题对象')
    }
    const rows = list
      .filter((item) => item && typeof item === 'object')
      .map(normalizeRow)
    return { rows, format }
  }

  const result = Papa.parse<Record<string, unknown>>(trimmed, {
    header: true,
    skipEmptyLines: true
  })
  if (result.errors.length > 0 && result.data.length === 0) {
    throw new ValidationError(`CSV 解析失败：${result.errors[0].message}`)
  }
  const rows = result.data.map(normalizeRow)
  return { rows, format }
}

export function parseImportSource(raw: string, fileName: string): ImportPreview {
  const { rows, format } = parseRows(raw, fileName)
  if (rows.length === 0) throw new ValidationError('没有解析到有效题目，请检查表头与内容')
  const analysis = analyzeRows(rows)
  return {
    kind: 'questions',
    format,
    total: rows.length,
    valid: analysis.valid,
    invalid: analysis.invalid,
    skipped: analysis.skipped,
    preview: rows.slice(0, 50),
    columns: Object.keys(rows[0]),
    errors: analysis.errors.slice(0, 50)
  }
}

export function commitImportSource(raw: string, fileName: string): ImportResult {
  const { rows } = parseRows(raw, fileName)
  if (rows.length === 0) throw new ValidationError('没有解析到有效题目，请检查表头与内容')
  return commitImport(rows)
}

export function commitImport(rows: Record<string, unknown>[]): ImportResult {
  const { subjectByName, subjectById } = subjectsMaps()
  const seen = new Set<string>()
  let inserted = 0
  let skipped = 0
  const errors: string[] = []

  rows.forEach((raw, index) => {
    try {
      const prepared = prepareImportRow(raw, subjectByName, subjectById)
      if (seen.has(prepared.fingerprint) || findDuplicateQuestion(prepared.fingerprint)) {
        skipped += 1
        return
      }
      if (prepared.missingSolution) {
        throw new Error('缺少解析（导入题目必须包含解析）')
      }
      createQuestion(prepared.input)
      seen.add(prepared.fingerprint)
      inserted += 1
    } catch (error) {
      const message = error instanceof Error ? error.message : '未知错误'
      if (message.includes('UNIQUE') || message.includes('已存在相同题目')) skipped += 1
      else errors.push(`第 ${index + 1} 条：${message}`)
    }
  })

  return { inserted, skipped, errors: errors.slice(0, 50) }
}
