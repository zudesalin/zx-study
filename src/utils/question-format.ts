import type { QuestionAnswer, QuestionType } from '@shared/types'

export interface QuestionPreviewLike {
  type: QuestionType
  options?: unknown
  answer?: QuestionAnswer | null
}

function optionKey(index: number): string {
  return String.fromCharCode(65 + index)
}

export function optionLines(type: QuestionType, options: unknown): string[] {
  if (type === 'single' || type === 'multiple' || type === 'judge' || type === 'sorting') {
    if (Array.isArray(options)) {
      return options.map((item, index) => `${optionKey(index)}. ${String(item)}`)
    }
    if (type === 'judge') return ['A. 正确', 'B. 错误']
    return []
  }
  if (type === 'pinyin_word' && options && typeof options === 'object') {
    const words = (options as { words?: unknown }).words
    if (Array.isArray(words)) {
      return words.map((item, index) => {
        if (!item || typeof item !== 'object') return ''
        const record = item as { pinyin?: unknown; chars?: unknown }
        const pinyin = Array.isArray(record.pinyin) ? record.pinyin.map(String).join(' ') : ''
        const chars = Array.isArray(record.chars) ? record.chars.map(String).join('') : ''
        return `第 ${index + 1} 词：${pinyin} → ${chars}`
      }).filter(Boolean)
    }
  }
  if (type === 'matching' && options && typeof options === 'object') {
    const record = options as { left?: unknown; right?: unknown }
    const left = Array.isArray(record.left) ? record.left.map(String) : []
    const right = Array.isArray(record.right) ? record.right.map(String) : []
    const lines: string[] = []
    if (left.length > 0) lines.push(`左项：${left.join(' / ')}`)
    if (right.length > 0) lines.push(`右项：${right.join(' / ')}`)
    return lines
  }
  return []
}

export function answerPreviewText(question: QuestionPreviewLike): string {
  const answer = question.answer
  if (answer === undefined || answer === null || answer === '') return '（空）'
  const options = question.options
  const optionAt = (index: number): string =>
    Array.isArray(options) && options[index] !== undefined ? String(options[index]) : ''
  switch (question.type) {
    case 'single':
    case 'judge': {
      const index = Number(answer)
      if (question.type === 'judge') {
        return optionAt(index) || (index === 0 ? '正确' : '错误')
      }
      const text = optionAt(index)
      return text ? `${optionKey(index)}. ${text}` : String(answer)
    }
    case 'multiple': {
      if (!Array.isArray(answer)) return String(answer)
      return (answer as unknown[])
        .map((item) => {
          const index = Number(item)
          const text = optionAt(index)
          return text ? `${optionKey(index)}. ${text}` : String(item)
        })
        .join('；')
    }
    case 'fill': {
      if (!Array.isArray(answer)) return String(answer)
      const list = answer.map(String)
      return list.length > 1 ? list.map((item, index) => `第${index + 1}空：${item}`).join('；') : list[0] ?? ''
    }
    case 'cloze': {
      if (!Array.isArray(answer)) return String(answer)
      return answer.map((item, index) => `第${index + 1}空：${String(item)}`).join('；')
    }
    case 'matching': {
      if (answer && typeof answer === 'object' && !Array.isArray(answer)) {
        const entries = Object.entries(answer as Record<string, unknown>)
        return entries.map(([key, value]) => `${key} → ${String(value)}`).join('；')
      }
      return String(answer)
    }
    case 'sorting':
      return Array.isArray(answer) ? answer.map(String).join(' → ') : String(answer)
    case 'short_answer': {
      if (answer && typeof answer === 'object' && !Array.isArray(answer)) {
        const record = answer as { reference?: unknown; keywords?: unknown }
        const reference = String(record.reference ?? '')
        const keywords = Array.isArray(record.keywords) ? record.keywords.map(String) : []
        return keywords.length > 0 ? `${reference}（关键词：${keywords.join('、')}）` : reference
      }
      return String(answer)
    }
    case 'pinyin_word':
      return Array.isArray(answer) ? answer.map(String).join('；') : String(answer)
    case 'calculation':
      return String(answer)
    default:
      return typeof answer === 'object' ? JSON.stringify(answer) : String(answer)
  }
}
