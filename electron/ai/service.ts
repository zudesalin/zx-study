import { getDb } from '../db/connection'
import { ValidationError } from '../errors'
import {
  findDuplicateQuestion,
  fingerprintOf,
  getQuestion,
  listQuestionIds
} from '../db/repositories/question.repo'
import { resolveQuestionType } from '../db/import'
import {
  normalizeQuestionOptions,
  validateQuestionContent
} from '../../shared/question-validate'
import { QUESTION_TYPE_LABELS } from '../../shared/constants'
import {
  AI_DIFFICULTY_LABELS,
  AI_MODIFY_QUICK_OPTIONS,
  type AiGenerateInput,
  type AiGenerateItemResult,
  type AiGenerateResponse,
  type AiModifyInput,
  type AiModifyItemResult,
  type AiModifyResponse,
  type AiTestResult
} from '../../shared/ai'
import type { NewQuestion, Question, QuestionAnswer, QuestionType } from '../../shared/types'
import { resolveAiProfileForRequest, resolveDraftProfile } from './config'
import { chatCompletion, requestAiJson } from './client'

const SYSTEM_QUESTION_FORMAT = `你是一名严谨的小学教研员与出题专家，熟悉小学 1-6 年级语文、数学、英语课程标准。
必须遵守：
1. 只输出严格合法的 JSON，不要输出 Markdown 代码块、解释或多余文字。
2. 每道题必须包含 type、difficulty（1=简单、2=中等、3=较难）、stem、options、answer、solution（解析必填且要具体说明思路/步骤/易错点）。
3. 答案必须与题型格式完全匹配，不能为空：
   - single 单选：options 为选项字符串数组（至少 2 个，通常 4 个），answer 为正确选项从 0 开始的数字索引。
   - multiple 多选：options 为选项字符串数组，answer 为正确选项索引数字数组（如 [0,2]）。
   - judge 判断：options 固定 ["正确","错误"]，answer 为 0（正确）或 1（错误）。
   - fill 填空：answer 为字符串数组，每个空一个答案，同一空多种写法用 | 分隔。
   - cloze 完形填空：stem 中用 ___{1}、___{2} 表示第 1、2 个空，answer 为按空顺序的字符串数组。
   - matching 连线：options 为 {"left":[...],"right":[...]}，answer 为 {"0":"第1个左项对应的右项文本","1":"..."}。
   - sorting 排序：options 为打乱顺序的选项字符串数组，answer 为按正确顺序排列的选项文本数组，且与 options 为同一组文本。
   - calculation 计算：answer 为数字或最简结果字符串。
   - pinyin_word 看拼音写词语：options 为 {"words":[{"pinyin":["chun","tian"],"chars":["春","天"]}]}，answer 为对应词语字符串数组（与 words 一一对应）。
   - short_answer 简答：answer 为 {"reference":"参考答案","keywords":["关键词1","关键词2"]}。
4. 题干、选项、解析中的数学公式用 $...$ 包裹（不要用 Markdown 图片或 HTML）；语言符合小学生认知，不得出现不适龄内容。
5. 不得照抄原题或已有题目，数字、情境、设问方式要有变化。`

const DIFFICULTY_GUIDE: Record<string, string> = {
  basic: '基础巩固：考查单一基础知识点，表述直接、步骤少（difficulty 1）。',
  improve: '提高：在基础题上增加 1-2 步推理或干扰项，需要理解后才能作答（difficulty 2）。',
  excellent: '培优：综合 2 个以上知识点或生活情境，需要多步推理与灵活运用（difficulty 3）。',
  competition: '竞赛思维：在小学课标范围内设置逆向思考、分类讨论或巧算拓展，不超纲但有挑战性（difficulty 3）。'
}

const GRADE_NAMES = ['一年级', '二年级', '三年级', '四年级', '五年级', '六年级']

function safeLog(message: string): void {
  console.log(`[ai] ${new Date().toISOString()} ${message}`)
}

function errorText(error: unknown): string {
  if (error instanceof ValidationError) return error.message
  if (error instanceof Error && error.message) return error.message
  return 'AI 处理失败，请稍后重试'
}

function resolveSubjectName(subjectId: number): string {
  const row = getDb().prepare('SELECT name FROM bank.subject WHERE id = ?').get(subjectId) as
    | { name: string }
    | undefined
  if (!row) throw new ValidationError('学科不存在')
  return row.name
}

function coerceJsonLike(value: unknown): unknown {
  if (typeof value !== 'string') return value
  const text = value.trim()
  if ((text.startsWith('{') && text.endsWith('}')) || (text.startsWith('[') && text.endsWith(']'))) {
    try {
      return JSON.parse(text)
    } catch {
      return value
    }
  }
  return value
}

function coerceLetterIndex(value: unknown): number | string | null {
  if (typeof value === 'number') return value
  if (typeof value !== 'string') return null
  const text = value.trim()
  if (/^-?\d+$/.test(text)) return Number(text)
  if (/^[A-Ha-h]$/.test(text)) return text.toUpperCase().charCodeAt(0) - 65
  return null
}

function normalizeAiAnswer(type: QuestionType, rawAnswer: unknown, options: unknown): QuestionAnswer {
  const answer = coerceJsonLike(rawAnswer)
  if (type === 'single') {
    const mapped = coerceLetterIndex(answer)
    return mapped ?? (answer as QuestionAnswer)
  }
  if (type === 'judge') {
    if (typeof answer === 'number') return answer
    if (typeof answer === 'string') {
      const text = answer.trim()
      if (/^(对|正确|√|✓|是|true|t|a)$/i.test(text)) return 0
      if (/^(错|错误|×|✗|x|否|false|f|b)$/i.test(text)) return 1
      const mapped = coerceLetterIndex(text)
      if (mapped !== null) return mapped
    }
    return answer as QuestionAnswer
  }
  if (type === 'multiple') {
    if (Array.isArray(answer)) {
      return answer.map((item) => {
        const mapped = coerceLetterIndex(item)
        return mapped !== null ? mapped : item
      }) as number[]
    }
    if (typeof answer === 'string') {
      const letters = answer.match(/[A-Ha-h]/g) ?? []
      if (letters.length > 0) return letters.map((item) => item.toUpperCase().charCodeAt(0) - 65)
      const parts = answer.split(/\s*[|｜,，、;；]\s*/).filter(Boolean)
      return parts.map((item) => {
        const mapped = coerceLetterIndex(item)
        return mapped !== null ? mapped : item
      }) as number[]
    }
    return answer as QuestionAnswer
  }
  if (type === 'fill' || type === 'cloze' || type === 'pinyin_word' || type === 'sorting') {
    if (Array.isArray(answer)) {
      if (type === 'sorting' && Array.isArray(options)) {
        // 排序题若 AI 返回字母顺序，映射为对应选项文本
        const sourceOptions = options.map((item) => String(item))
        if (answer.every((item) => typeof item === 'string' && /^[A-Ha-h]$/.test(item))) {
          return answer.map((item) => {
            const index = String(item).toUpperCase().charCodeAt(0) - 65
            return sourceOptions[index] ?? String(item)
          })
        }
      }
      return answer.map((item) => String(item)) as string[]
    }
    if (typeof answer === 'string') {
      return answer
        .split(/\s*[|｜]\s*/)
        .map((item) => item.trim())
        .filter(Boolean) as string[]
    }
    return answer as QuestionAnswer
  }
  if (type === 'short_answer') {
    if (typeof answer === 'string') {
      const reference = answer.trim()
      return reference ? { reference, keywords: [] } : (answer as QuestionAnswer)
    }
    return answer as QuestionAnswer
  }
  if (type === 'matching') {
    return answer as QuestionAnswer
  }
  if (type === 'calculation') {
    if (typeof answer === 'string' && /^-?\d+(\.\d+)?$/.test(answer.trim())) return Number(answer.trim())
    return answer as QuestionAnswer
  }
  return answer as QuestionAnswer
}

interface NormalizeDefaults {
  subjectId: number
  grade: number
  type: QuestionType
  source: string
  difficulty: number
  score: number
  forceType?: boolean
  requireKeywords?: boolean
}

function normalizeGeneratedQuestion(raw: unknown, defaults: NormalizeDefaults): NewQuestion {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('AI 返回的题目格式不正确')
  }
  const record = raw as Record<string, unknown>
  let type = defaults.type
  if (!defaults.forceType && typeof record.type === 'string' && record.type.trim()) {
    try {
      type = resolveQuestionType(record.type)
    } catch {
      throw new Error(`AI 返回的题型不合法：${record.type}`)
    }
  }
  const stem = typeof record.stem === 'string' ? record.stem.trim() : ''
  if (!stem) throw new Error('AI 返回的题目缺少题干')
  const optionsRaw = coerceJsonLike(record.options)
  const answerRaw = coerceJsonLike(record.answer)
  if (answerRaw === undefined || answerRaw === null || answerRaw === '') {
    throw new Error('AI 返回的题目缺少答案')
  }
  const answer = normalizeAiAnswer(type, answerRaw, optionsRaw)
  const options = normalizeQuestionOptions(type, optionsRaw, answer)
  const contentError = validateQuestionContent({ type, stem, options, answer })
  if (contentError) throw new Error(`AI 返回内容校验失败：${contentError}`)
  if (defaults.requireKeywords && type === 'short_answer') {
    const payload = answer as { keywords?: unknown }
    const keywords = Array.isArray(payload?.keywords)
      ? payload.keywords.filter((item) => typeof item === 'string' && item.trim().length > 0)
      : []
    if (keywords.length === 0) throw new Error('AI 返回的数学应用题缺少关键词答案（keywords）')
  }
  const solution = typeof record.solution === 'string' ? record.solution.trim() : ''
  if (!solution) throw new Error('AI 返回的题目缺少解析（解析必填）')
  const difficultyRaw = Number(record.difficulty)
  const difficulty =
    Number.isFinite(difficultyRaw) && difficultyRaw >= 1 && difficultyRaw <= 3
      ? Math.round(difficultyRaw)
      : defaults.difficulty
  const scoreRaw = Number(record.score)
  const score = Number.isFinite(scoreRaw) && scoreRaw > 0 ? scoreRaw : defaults.score
  return {
    subjectId: defaults.subjectId,
    grade: defaults.grade,
    type,
    difficulty,
    stem,
    options: options === undefined ? null : options,
    answer,
    solution,
    score,
    source: defaults.source
  }
}

function extractItems(data: unknown): unknown[] {
  if (Array.isArray(data)) return data
  if (data && typeof data === 'object') {
    const record = data as Record<string, unknown>
    if (Array.isArray(record.items)) return record.items
    if (Array.isArray(record.questions)) return record.questions
  }
  throw new ValidationError('AI 返回格式不正确：缺少 items 题目数组，请重试')
}

function typeFormatGuide(type: QuestionType): string {
  const label = QUESTION_TYPE_LABELS[type] ?? type
  const guides: Record<QuestionType, string> = {
    single: 'options 为选项数组（建议 4 个），answer 为正确选项的 0 起始数字索引',
    multiple: 'options 为选项数组，answer 为正确选项索引数字数组（如 [0,2]）',
    judge: 'options 固定 ["正确","错误"]，answer 为 0（正确）或 1（错误）',
    fill: 'answer 为字符串数组，每个空一个答案',
    cloze: '题干用 ___{1}、___{2} 标空，answer 为按空顺序的字符串数组',
    matching: 'options 为 {"left":[...],"right":[...]}，answer 为 {"0":"右项文本",...}',
    sorting: 'options 为打乱顺序的选项数组，answer 为正确顺序的选项文本数组',
    calculation: 'answer 为数字或最简结果字符串',
    pinyin_word: 'options 为 {"words":[{"pinyin":[...],"chars":[...]}]}，answer 为对应词语字符串数组',
    short_answer: 'answer 为 {"reference":"参考答案","keywords":["关键词1","关键词2"]}（keywords 至少 1 个，用于判分）'
  }
  return `${label}（${type}）：${guides[type]}`
}

async function modifyBatch(
  profile: ReturnType<typeof resolveAiProfileForRequest>,
  group: Question[],
  instruction: string
): Promise<AiModifyItemResult[]> {
  const types = Array.from(new Set(group.map((item) => item.type)))
  const guideText = types.map((type) => `- ${typeFormatGuide(type)}`).join('\n')
  const system = `${SYSTEM_QUESTION_FORMAT}\n\n输出 JSON 格式必须为：{"items":[{"id":原题id,"type":"题型","difficulty":1,"stem":"题干","options":...,"answer":...,"solution":"解析"}]}，items 数量与顺序需与输入一致，每道题必须带原 id。`
  const user = `请按下面的要求修改这 ${group.length} 道题目。
修改要求：
${instruction}

本次涉及题型的答案格式：
${guideText}

注意：保持学科与年级不变；每道题的答案必须正确且完整；解析必须改写或补充完整；不要遗漏任何一题。
原题列表（JSON）：
${JSON.stringify(
  group.map((item) => ({
    id: item.id,
    type: item.type,
    difficulty: item.difficulty,
    stem: item.stem,
    options: item.options,
    answer: item.answer,
    solution: item.solution
  }))
)}`
  const data = await requestAiJson(profile, [
    { role: 'system', content: system },
    { role: 'user', content: user }
  ])
  const items = extractItems(data)
  const byId = new Map<string, Record<string, unknown>>()
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue
    const record = raw as Record<string, unknown>
    const rawId = record.id
    if (rawId === undefined || rawId === null) continue
    byId.set(String(rawId), record)
  }
  return group.map((original) => {
    const record = byId.get(String(original.id))
    if (!record) {
      return { id: original.id, ok: false, error: 'AI 未返回该题的修改结果，请重试', original }
    }
    try {
      const modified = normalizeGeneratedQuestion(record, {
        subjectId: original.subjectId,
        grade: original.grade,
        type: original.type,
        source: 'AI 修改',
        difficulty: original.difficulty,
        score: original.score
      })
      return { id: original.id, ok: true, modified, original }
    } catch (error) {
      return { id: original.id, ok: false, error: errorText(error), original }
    }
  })
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let cursor = 0
  const run = async (): Promise<void> => {
    while (cursor < items.length) {
      const index = cursor
      cursor += 1
      results[index] = await worker(items[index], index)
    }
  }
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, () => run())
  await Promise.all(workers)
  return results
}

export async function modifyQuestionsWithAi(input: AiModifyInput): Promise<AiModifyResponse> {
  const profile = resolveAiProfileForRequest(input.profileId)
  const quick = input.quickOption
    ? AI_MODIFY_QUICK_OPTIONS.find((item) => item.value === input.quickOption)
    : undefined
  if (input.quickOption && !quick) throw new ValidationError('未知的快捷修改选项')
  const instructionParts: string[] = []
  if (quick) instructionParts.push(quick.instruction)
  const custom = String(input.instruction ?? '').trim()
  if (custom && custom !== quick?.label) instructionParts.push(custom)
  const instruction = instructionParts.join('\n补充要求：')
  if (!instruction) throw new ValidationError('请输入修改要求或选择快捷选项')

  let ids: number[] = []
  if (input.ids && input.ids.length > 0) {
    ids = Array.from(new Set(input.ids))
  } else if (input.filter) {
    const limit = Math.min(100, Math.max(1, Math.trunc(input.maxQuestions ?? 50)))
    const result = listQuestionIds(input.filter, limit)
    ids = result.ids
    if (result.total > ids.length) {
      safeLog(`筛选共 ${result.total} 题，本次取前 ${ids.length} 题（最多 100 题）`)
    }
  }
  if (ids.length === 0) throw new ValidationError('没有找到可修改的题目，请调整筛选条件')
  if (ids.length > 100) {
    throw new ValidationError('一次最多批量修改 100 题，请减少选择或按筛选分批修改')
  }
  const originals = ids
    .map((id) => getQuestion(id))
    .filter((item): item is Question => Boolean(item))
  if (originals.length === 0) throw new ValidationError('所选题目不存在或已删除')

  const batchSize = Math.min(10, Math.max(1, Math.trunc(input.batchSize ?? 5)))
  const batches: Question[][] = []
  for (let index = 0; index < originals.length; index += batchSize) {
    batches.push(originals.slice(index, index + batchSize))
  }
  safeLog(
    `批量修改开始 questions=${originals.length} batches=${batches.length} batchSize=${batchSize} model=${profile.model}`
  )
  const batchResults = await mapWithConcurrency(batches, profile.maxConcurrency, async (group) => {
    try {
      return await modifyBatch(profile, group, instruction)
    } catch (error) {
      const message = errorText(error)
      safeLog(`批次失败 count=${group.length} error=${message}`)
      return group.map((item) => ({ id: item.id, ok: false, error: message, original: item }))
    }
  })
  const order = new Map(originals.map((item, index) => [item.id, index]))
  const flat = batchResults.flat().sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
  const okCount = flat.filter((item) => item.ok).length
  safeLog(`批量修改完成 total=${flat.length} ok=${okCount} failed=${flat.length - okCount}`)
  return { results: flat, batchCount: batches.length }
}

export async function generateQuestionsWithAi(input: AiGenerateInput): Promise<AiGenerateResponse> {
  const profile = resolveAiProfileForRequest(input.profileId)
  const subjectName = resolveSubjectName(input.subjectId)
  const count = Math.min(10, Math.max(1, Math.trunc(input.count)))
  const type = resolveQuestionType(input.type)
  const difficultyLevel = input.difficultyLevel ?? 'improve'
  const difficultyGuide = DIFFICULTY_GUIDE[difficultyLevel] ?? DIFFICULTY_GUIDE.improve
  const defaultDifficulty =
    difficultyLevel === 'basic' ? 1 : difficultyLevel === 'improve' ? 2 : 3
  const termLabel =
    input.term === 'first' ? '上册' : input.term === 'second' ? '下册' : '全册（不限于上下册）'
  const references = (input.referenceIds ?? [])
    .slice(0, 5)
    .map((id) => getQuestion(id))
    .filter((item): item is Question => Boolean(item))

  const isMathShortAnswer = subjectName === '数学' && type === 'short_answer'
  const mathWordProblemRule = isMathShortAnswer
    ? `

数学应用题专项要求（必须严格遵守）：
1. 每道题都必须是带生活情境的应用题（如购物、行程、分配、测量、生产等），不能出纯算式计算或概念简答题；题干情境完整、条件充分、问题明确，数字与难度符合小学年级水平。
2. answer 必须为 {"reference":"完整参考答案（含单位与答题结论）","keywords":["关键词1","关键词2"]}，keywords 至少 1 个，必须是标准答案中必然出现的关键词或计算结果，用于自动判分。
3. solution 必须写出分步列式计算过程（如 15 - 6 = 9）与完整答语，说明每一步求的是什么。`
    : ''
  const system = `${SYSTEM_QUESTION_FORMAT}${mathWordProblemRule}\n\n本次出题题型固定为：${typeFormatGuide(type)}。\n输出 JSON 格式必须为：{"items":[{"type":"${type}","difficulty":1,"stem":"题干","options":...,"answer":...,"solution":"解析","score":2}]}。`
  const lines = [
    `请为小学${subjectName}生成 ${count} 道全新的题目。`,
    `年级：${GRADE_NAMES[input.grade - 1] ?? `${input.grade}年级`}`,
    `册次：${termLabel}`,
    `学科：${subjectName}`,
    `题型：${QUESTION_TYPE_LABELS[type] ?? type}（${type}）`,
    `数量：${count} 道`,
    `难度要求：${AI_DIFFICULTY_LABELS[difficultyLevel] ?? difficultyLevel} —— ${difficultyGuide}`,
    `知识点/主题要求：${input.topic?.trim() || '按对应年级与册次教材同步知识点，可覆盖多个重点知识点'}`
  ]
  if (isMathShortAnswer) {
    lines.push('题型要求：数学应用题（带生活情境的解决问题），题干必须给出完整情境与问题，答案必须包含 keywords 关键词数组，解析必须给出分步算式与答语。')
  }
  if (references.length > 0) {
    lines.push(
      `参考以下已有题目生成更难的同类新题（保持相同学科、年级与题型，知识点相近，但数字/情境/设问方式必须变化，不得照抄原题，难度要高于参考题）：`
    )
    lines.push(
      JSON.stringify(
        references.map((item) => ({
          type: item.type,
          difficulty: item.difficulty,
          stem: item.stem,
          options: item.options,
          answer: item.answer,
          solution: item.solution
        }))
      )
    )
  }
  lines.push(
    `每道题必须给出正确答案与详细解析，题干和解析中的公式用 $...$；严格输出 {"items":[...]}，共 ${count} 道题，不要输出其他文字。`
  )
  safeLog(
    `AI 出题开始 subject=${subjectName} grade=${input.grade} type=${type} count=${count} difficulty=${difficultyLevel} refs=${references.length} model=${profile.model}`
  )
  const data = await requestAiJson(
    profile,
    [
      { role: 'system', content: system },
      { role: 'user', content: lines.join('\n') }
    ],
    { maxTokens: undefined }
  )
  const rawItems = extractItems(data).slice(0, count)
  if (rawItems.length === 0) throw new ValidationError('AI 没有返回任何题目，请重试')
  const seen = new Set<string>()
  const items: AiGenerateItemResult[] = rawItems.map((raw) => {
    try {
      const item = normalizeGeneratedQuestion(raw, {
        subjectId: input.subjectId,
        grade: input.grade,
        type,
        source: input.source?.trim() || 'AI 出题',
        difficulty: defaultDifficulty,
        score: 2,
        forceType: true,
        requireKeywords: isMathShortAnswer
      })
      const fingerprint = fingerprintOf({
        subjectId: item.subjectId,
        grade: item.grade,
        type: item.type,
        stem: item.stem,
        options: item.options ?? undefined
      })
      if (seen.has(fingerprint) || findDuplicateQuestion(fingerprint)) {
        throw new Error('题库中已存在相同题目')
      }
      seen.add(fingerprint)
      return { ok: true, item }
    } catch (error) {
      return { ok: false, error: errorText(error) }
    }
  })
  const okCount = items.filter((item) => item.ok).length
  safeLog(`AI 出题完成 total=${items.length} ok=${okCount} failed=${items.length - okCount}`)
  return { items }
}

export async function testAiConnection(input: {
  profileId?: string
  draft?: Parameters<typeof resolveDraftProfile>[0]['draft']
}): Promise<AiTestResult> {
  const profile = resolveDraftProfile({ profileId: input.profileId, draft: input.draft })
  const startedAt = Date.now()
  try {
    await chatCompletion(
      profile,
      [{ role: 'user', content: '请只回复 OK 两个字母，用于测试 AI 接口连通性。' }],
      { temperature: 0, maxTokens: 16 }
    )
    const latencyMs = Date.now() - startedAt
    safeLog(`连接测试成功 model=${profile.model} latencyMs=${latencyMs}`)
    return {
      ok: true,
      message: `连接成功（${profile.model}，耗时 ${latencyMs} ms）`,
      model: profile.model,
      latencyMs
    }
  } catch (error) {
    const message = errorText(error)
    safeLog(`连接测试失败 model=${profile.model} error=${message}`)
    throw new ValidationError(message)
  }
}


