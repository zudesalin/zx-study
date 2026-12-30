import type { QuestionType } from './types'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.every((item) => isNonEmptyString(item))
}

function isIndex(value: unknown, length: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < length
}

/** 判断题、排序题缺省选项补齐；其余题型保持原值 */
export function normalizeQuestionOptions(
  type: QuestionType,
  options: unknown,
  answer: unknown
): unknown {
  const missing =
    options === undefined ||
    options === null ||
    (typeof options === 'string' && options.trim().length === 0)
  if (type === 'judge' && missing) return ['正确', '错误']
  if (type === 'sorting' && missing && Array.isArray(answer) && answer.length > 1) {
    const list = answer.map((item) => String(item))
    return [...list.slice(1), list[0]]
  }
  return options === undefined ? null : options
}

export interface QuestionContentInput {
  type: QuestionType
  stem: string
  options?: unknown
  answer?: unknown
}

/**
 * 各题型内容校验，前端表单与主进程共用。
 * 返回中文错误提示；通过时返回 null。
 */
export function validateQuestionContent(input: QuestionContentInput): string | null {
  const type = input.type
  const options = normalizeQuestionOptions(type, input.options, input.answer)
  const answer = input.answer
  const stem = typeof input.stem === 'string' ? input.stem : ''

  if (answer === undefined || answer === null || answer === '') return '请填写答案'

  if (type === 'single' || type === 'multiple') {
    if (!Array.isArray(options) || options.length < 2) return '选择题至少需要两个选项'
    if (!options.every((item) => isNonEmptyString(item))) return '选项内容不能为空'
  }

  switch (type) {
    case 'single': {
      const list = options as unknown[]
      if (!isIndex(answer, list.length)) return '请选择正确的单选答案'
      return null
    }
    case 'multiple': {
      if (!Array.isArray(answer) || answer.length === 0) return '请至少选择一个正确答案'
      const list = options as unknown[]
      if (!answer.every((item) => isIndex(item, list.length))) return '多选题答案必须落在选项范围内'
      if (new Set(answer).size !== answer.length) return '多选题答案存在重复选项'
      return null
    }
    case 'judge':
      if (!Array.isArray(options) || options.length !== 2) return '判断题需要两个选项（正确/错误）'
      if (!isIndex(answer, 2)) return '请选择判断答案'
      return null
    case 'fill':
      if (!isStringArray(answer)) return '填空题至少填写一个答案'
      return null
    case 'cloze': {
      if (!isStringArray(answer)) return '完形填空至少填写一个答案'
      const pattern = /___\{(\d+)\}/g
      let maxBlank = 0
      let placeholders = 0
      for (let match = pattern.exec(stem); match !== null; match = pattern.exec(stem)) {
        placeholders += 1
        const index = Number(match[1])
        if (Number.isInteger(index) && index > maxBlank) maxBlank = index
      }
      if (placeholders > 0 && (answer as unknown[]).length !== maxBlank) {
        return `题干有 ${maxBlank} 个空，请填写 ${maxBlank} 个答案`
      }
      return null
    }
    case 'matching': {
      if (!isRecord(options)) return '连线题需要填写左项和右项'
      const left = options.left
      const right = options.right
      if (!isStringArray(left) || left.length < 2) return '连线题至少需要两个左项'
      if (!isStringArray(right) || right.length < 2) return '连线题至少需要两个右项'
      if (!isRecord(answer)) return '请为连线题设置正确答案'
      const rightSet = new Set((right as string[]).map((item) => item.trim()))
      for (let index = 0; index < (left as unknown[]).length; index += 1) {
        const matched = answer[String(index)]
        if (!isNonEmptyString(matched)) return `请为第 ${index + 1} 个左项选择对应右项`
        if (!rightSet.has(matched.trim())) return `第 ${index + 1} 个左项的答案不在右项中`
      }
      return null
    }
    case 'sorting': {
      if (!isStringArray(options) || (options as unknown[]).length < 2) return '排序题至少需要两个选项'
      if (!isStringArray(answer) || (answer as unknown[]).length < 2) return '排序题至少需要两个答案项'
      const optionSet = (options as string[]).map((item) => item.trim()).sort()
      const answerSet = (answer as string[]).map((item) => item.trim()).sort()
      if (
        optionSet.length !== answerSet.length ||
        optionSet.some((item, index) => item !== answerSet[index])
      ) {
        return '排序题的选项与答案项必须一致'
      }
      return null
    }
    case 'calculation':
      if (typeof answer === 'number') return Number.isFinite(answer) ? null : '计算题答案不合法'
      if (isNonEmptyString(answer)) return null
      return '请填写计算题答案'
    case 'short_answer': {
      if (!isRecord(answer)) return '请填写参考答案'
      if (!isNonEmptyString(answer.reference)) return '请填写参考答案'
      const keywords = answer.keywords
      if (
        keywords !== undefined &&
        (!Array.isArray(keywords) || !keywords.every((item) => typeof item === 'string'))
      ) {
        return '关键词格式不合法'
      }
      return null
    }
    case 'pinyin_word': {
      if (!isRecord(options)) return '看拼音写词语需要至少一个词语'
      const words = options.words
      if (!Array.isArray(words) || words.length === 0) return '看拼音写词语需要至少一个词语'
      for (const item of words) {
        if (!isRecord(item)) return '词语选项格式不合法'
        const chars = item.chars
        const pinyin = item.pinyin
        if (!isStringArray(chars)) return '词语不能为空'
        if (!Array.isArray(pinyin) || pinyin.length !== (chars as unknown[]).length) {
          return '拼音数量要与字数一致'
        }
        if (!pinyin.every((item) => isNonEmptyString(item))) return '拼音不能为空'
      }
      if (!isStringArray(answer)) return '请填写看拼音写词语的答案'
      if ((answer as unknown[]).length !== words.length) return '答案数量要与词语数量一致'
      return null
    }
    default:
      return '不支持的题型'
  }
}
