/**
 * 批量导入示例与模板（粘贴文本 / CSV / JSON / Word），
 * 完整覆盖系统现有 10 种题型（每种至少 1 条带答案与解析），
 * 另含数学应用题（简答，带参考答案/判分关键词/解析）与英语示例。
 * CSV / JSON / Word / 文本四种格式都由同一份数据生成，避免示例与解析器脱节。
 */

import { ALL_TYPES, QUESTION_TYPE_LABELS } from './constants'
import type { QuestionType } from './types'

export interface ImportJsonSampleItem {
  subject: string
  grade: number | string
  type: string
  stem: string
  options?: unknown
  answer: unknown
  solution: string
  difficulty?: number
  keywords?: string[]
}

export const IMPORT_JSON_SAMPLE: ImportJsonSampleItem[] = [
  {
    subject: '数学',
    grade: 2,
    type: '单选',
    stem: '下面哪个数最大？',
    options: ['12', '15', '9', '20'],
    answer: 'D',
    solution: '20 大于 15、12、9。',
    difficulty: 1
  },
  {
    subject: '数学',
    grade: 2,
    type: '多选',
    stem: '下面哪些数是偶数？',
    options: ['2', '3', '4', '5'],
    answer: 'A,C',
    solution: '能被 2 整除的数是偶数，所以 2 和 4 是偶数。',
    difficulty: 2
  },
  {
    subject: '数学',
    grade: 3,
    type: '判断',
    stem: '判断：一年有 12 个月。',
    answer: '正确',
    solution: '平年和闰年都是 12 个月。',
    difficulty: 1
  },
  {
    subject: '数学',
    grade: 1,
    type: '填空',
    stem: '3 + 5 = ___',
    answer: '8',
    solution: '3 加 5 等于 8。',
    difficulty: 1
  },
  {
    subject: '语文',
    grade: 1,
    type: '完形填空',
    stem: '春天___{1}了，小草___{2}了。',
    answer: ['来', '绿'],
    solution: '春天来了，小草绿了；按空位顺序依次填写。',
    difficulty: 1
  },
  {
    subject: '语文',
    grade: 1,
    type: '连线',
    stem: '把左边的物品和右边的颜色连起来。',
    options: { left: ['苹果', '香蕉'], right: ['红色', '黄色'] },
    answer: { '0': '红色', '1': '黄色' },
    solution: '苹果是红色的，香蕉是黄色的。',
    difficulty: 1
  },
  {
    subject: '数学',
    grade: 1,
    type: '排序',
    stem: '把下面的数按从小到大排序。',
    options: ['3', '1', '2'],
    answer: ['1', '2', '3'],
    solution: '1 < 2 < 3，所以正确顺序是 1、2、3。',
    difficulty: 1
  },
  {
    subject: '数学',
    grade: 3,
    type: '计算',
    stem: '计算：245 × 54 = ?',
    answer: 13230,
    solution: '245 × 54 = 13230，先算 245 × 50 = 12250，再算 245 × 4 = 980，最后 12250 + 980 = 13230。',
    difficulty: 1
  },
  {
    subject: '语文',
    grade: 1,
    type: '看拼音写词语',
    stem: '看拼音写词语。',
    options: { words: [{ pinyin: ['chūn', 'tiān'], chars: ['春', '天'] }] },
    answer: '春天',
    solution: '读准声调，写出词语“春天”。',
    difficulty: 1
  },
  {
    subject: '语文',
    grade: 3,
    type: '简答',
    stem: '解答题：读了《春天》这篇短文，你最喜欢哪一句？说说你的理由。',
    answer: {
      reference: '我最喜欢“小草偷偷地从土里钻出来”，因为它写出了小草生长的样子。',
      keywords: ['小草', '春天', '理由']
    },
    solution: '答案不唯一，写出喜欢的句子并说明理由即可。',
    difficulty: 2
  },
  {
    subject: '数学',
    grade: 2,
    type: '应用题',
    stem: '小明有 20 个鸡蛋，吃掉 8 个，又买了 5 个，现在有多少个鸡蛋？请列式计算并写出答语。',
    answer: {
      reference: '20 - 8 + 5 = 17（个），答：现在有 17 个鸡蛋。',
      keywords: ['17', '答']
    },
    solution: '先算吃掉后剩下：20 - 8 = 12（个），再算又买后：12 + 5 = 17（个）；答：现在有 17 个鸡蛋。',
    difficulty: 1
  },
  {
    subject: '英语',
    grade: 3,
    type: '单选',
    stem: 'Which word means “苹果”?',
    options: ['apple', 'banana', 'orange', 'pear'],
    answer: 'A',
    solution: 'apple 意为“苹果”，banana 香蕉，orange 橙子，pear 梨。',
    difficulty: 1
  }
]

/** 示例中的中文题型 -> 系统题型枚举 */
export const IMPORT_SAMPLE_TYPE_KEYS: Record<string, QuestionType> = {
  单选: 'single',
  多选: 'multiple',
  判断: 'judge',
  填空: 'fill',
  完形填空: 'cloze',
  连线: 'matching',
  排序: 'sorting',
  计算: 'calculation',
  看拼音写词语: 'pinyin_word',
  简答: 'short_answer',
  解答题: 'short_answer',
  应用题: 'short_answer',
  数学应用题: 'short_answer'
}

export interface ImportSampleFilter {
  subject?: string
  /** 系统题型 key（如 short_answer）或示例中的中文题型名（如 应用题） */
  type?: string
}

export function importSampleTypeKey(item: ImportJsonSampleItem): QuestionType {
  return IMPORT_SAMPLE_TYPE_KEYS[item.type] ?? 'single'
}

function normalizeFilterType(type?: string): string {
  const raw = String(type ?? '').trim()
  if (!raw) return ''
  return IMPORT_SAMPLE_TYPE_KEYS[raw] ?? raw.toLowerCase()
}

export function filterImportSamples(filter: ImportSampleFilter = {}): ImportJsonSampleItem[] {
  const subject = String(filter.subject ?? '').trim()
  const typeKey = normalizeFilterType(filter.type)
  return IMPORT_JSON_SAMPLE.filter(
    (item) =>
      (!subject || item.subject === subject) &&
      (!typeKey || importSampleTypeKey(item) === typeKey)
  )
}

export const IMPORT_SAMPLE_COUNT = IMPORT_JSON_SAMPLE.length

export interface ImportSampleTypeCoverage {
  type: QuestionType
  label: string
  count: number
  subjects: string[]
}

/** 按系统 10 种题型统计示例覆盖情况，便于 UI 与测试核对 */
export const IMPORT_SAMPLE_TYPE_COVERAGE: ImportSampleTypeCoverage[] = ALL_TYPES.map((type) => {
  const items = IMPORT_JSON_SAMPLE.filter((item) => importSampleTypeKey(item) === type)
  return {
    type,
    label: QUESTION_TYPE_LABELS[type],
    count: items.length,
    subjects: Array.from(new Set(items.map((item) => item.subject)))
  }
})

function gradeText(grade: number | string): string {
  const numeric = Number(grade)
  const cn = ['', '一', '二', '三', '四', '五', '六']
  if (Number.isInteger(numeric) && numeric >= 1 && numeric <= 6) return `${cn[numeric]}年级`
  return String(grade)
}

function difficultyText(difficulty?: number): string {
  if (difficulty === 1) return '简单'
  if (difficulty === 3) return '困难'
  return '中等'
}

function optionLetter(index: number): string {
  return String.fromCharCode(65 + index)
}

function choiceAnswerText(answer: unknown): string {
  if (Array.isArray(answer)) {
    return answer
      .map((value) => (typeof value === 'number' ? optionLetter(value) : String(value)))
      .join(',')
  }
  return typeof answer === 'number' ? optionLetter(answer) : String(answer)
}

function matchingAnswerText(item: ImportJsonSampleItem): string {
  const answer = item.answer
  if (answer && typeof answer === 'object' && !Array.isArray(answer)) {
    const options = item.options as { left?: unknown } | undefined
    const left = Array.isArray(options?.left) ? options!.left.map((value) => String(value)) : []
    return Object.entries(answer as Record<string, unknown>)
      .map(([key, value]) => `${left[Number(key)] ?? key}:${String(value)}`)
      .join('|')
  }
  return String(answer)
}

function shortAnswerReference(item: ImportJsonSampleItem): string {
  const answer = item.answer
  if (answer && typeof answer === 'object' && !Array.isArray(answer)) {
    return String((answer as { reference?: unknown }).reference ?? '')
  }
  return String(answer)
}

function keywordsCell(item: ImportJsonSampleItem): string {
  const answer = item.answer
  if (answer && typeof answer === 'object' && !Array.isArray(answer)) {
    const keywords = (answer as { keywords?: unknown }).keywords
    if (Array.isArray(keywords)) return keywords.map((value) => String(value)).join(',')
  }
  return ''
}

function optionsCell(item: ImportJsonSampleItem): string {
  const options = item.options
  if (options === undefined || options === null) return ''
  if (Array.isArray(options)) return options.map((value) => String(value)).join('|')
  if (typeof options === 'object') return JSON.stringify(options)
  return String(options)
}

function answerCell(item: ImportJsonSampleItem): string {
  const typeKey = importSampleTypeKey(item)
  if (typeKey === 'single' || typeKey === 'multiple' || typeKey === 'judge') {
    return typeKey === 'judge' && typeof item.answer === 'number'
      ? item.answer === 0
        ? '正确'
        : '错误'
      : choiceAnswerText(item.answer)
  }
  if (typeKey === 'fill' || typeKey === 'cloze' || typeKey === 'pinyin_word') {
    return Array.isArray(item.answer)
      ? item.answer.map((value) => String(value)).join('|')
      : String(item.answer)
  }
  if (typeKey === 'matching') return matchingAnswerText(item)
  if (typeKey === 'sorting') {
    return Array.isArray(item.answer)
      ? item.answer.map((value) => String(value)).join(',')
      : String(item.answer)
  }
  if (typeKey === 'short_answer') return shortAnswerReference(item)
  return String(item.answer)
}

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

const CSV_HEADER = [
  'subject',
  'grade',
  'type',
  'stem',
  'options',
  'answer',
  'solution',
  'difficulty',
  'keywords'
]

export function buildImportCsvSample(items: ImportJsonSampleItem[] = IMPORT_JSON_SAMPLE): string {
  const rows = items.map((item) => [
    item.subject,
    String(item.grade),
    item.type,
    item.stem,
    optionsCell(item),
    answerCell(item),
    item.solution,
    String(item.difficulty ?? 2),
    keywordsCell(item)
  ])
  return [CSV_HEADER, ...rows].map((row) => row.map(csvCell).join(',')).join('\n')
}

/** 把示例数据拼成与解析器约定一致的粘贴文本（每题一段，含题型/答案/解析/关键词） */
export function buildImportTextSample(items: ImportJsonSampleItem[] = IMPORT_JSON_SAMPLE): string {
  return items
    .map((item, index) => {
      const typeKey = importSampleTypeKey(item)
      const lines: string[] = [`${index + 1}. ${item.stem}`]
      if (typeKey === 'single' || typeKey === 'multiple' || typeKey === 'sorting') {
        const options = Array.isArray(item.options) ? item.options : []
        options.forEach((option, optionIndex) => {
          lines.push(`${optionLetter(optionIndex)}. ${String(option)}`)
        })
      } else if (item.options !== undefined && item.options !== null) {
        lines.push(`选项：${JSON.stringify(item.options)}`)
      }

      if (typeKey === 'sorting') {
        const options = Array.isArray(item.options) ? item.options.map((value) => String(value)) : []
        const answer = Array.isArray(item.answer) ? item.answer.map((value) => String(value)) : []
        const letters = answer
          .map((value) => {
            const optionIndex = options.indexOf(value)
            return optionIndex >= 0 ? optionLetter(optionIndex) : value
          })
          .join(',')
        lines.push(`答案：${letters}`)
      } else if (typeKey === 'short_answer') {
        lines.push(`答案：${shortAnswerReference(item)}`)
        const keywords = keywordsCell(item)
        if (keywords) lines.push(`关键词：${keywords}`)
      } else {
        lines.push(`答案：${answerCell(item)}`)
      }

      lines.push(`解析：${item.solution}`)
      lines.push(`年级：${gradeText(item.grade)}`)
      lines.push(`学科：${item.subject}`)
      lines.push(`题型：${item.type}`)
      lines.push(`难度：${difficultyText(item.difficulty)}`)
      return lines.join('\n')
    })
    .join('\n\n')
}

export const IMPORT_TEXT_SAMPLE = buildImportTextSample()
export const IMPORT_CSV_TEMPLATE = buildImportCsvSample()

export const IMPORT_CSV_FILENAME = '题库导入模板.csv'
export const IMPORT_JSON_FILENAME = '题目导入示例.json'
export const IMPORT_DOCX_FILENAME = '题库导入示例.docx'

export const IMPORT_FIELD_DOCS: string[] = [
  'subject：学科（必填，语文 / 数学 / 英语）',
  'grade：年级（必填，1-6 或 一年级…六年级）',
  'type：题型（必填，支持英文枚举与中文别名，别名见下方题型说明）',
  'stem：题干（必填，支持 $公式$）',
  'options：选项；选择题用 | 分隔或 JSON 数组，也可用「选项A」到「选项H」独立列；连线 / 看拼音写词语填 JSON',
  'answer：答案（必填，各题型写法见下方说明）',
  'solution：解析（必填，缺少答案或解析的条目不会入库）',
  'keywords：简答题/数学应用题判分关键词（可选，逗号或 | 分隔；命中 60% 及以上判对，不填则待人工判分）',
  'difficulty：难度 1-3 或 简单 / 中等 / 困难（可选，默认 2）',
  'source：来源（可选，默认 批量导入）；score：分值（可选，默认 2）'
]

export const IMPORT_TYPE_DOCS: string[] = [
  '单选（single）：options 填选项（12|15|9|20 或 JSON 数组）；answer 填字母 D 或序号 3（从 0 开始）。',
  '多选（multiple）：options 同上；answer 填 A,C，也支持 JSON 数组 [0,2]。',
  '判断（judge）：answer 填 正确 / 错误（也支持 对 / 错、√ / ×、true / false）。',
  '填空（fill）：题干空位写 ___；多个空按顺序用 | 分隔，如 8|八。',
  '完形填空（cloze）：题干用 ___{1}、___{2} 标出空位；answer 按空顺序用 | 分隔，如 来|绿。',
  '连线（matching）：options 填 JSON {"left":["苹果","香蕉"],"right":["红色","黄色"]}（文本里也可写 左项：苹果|香蕉 与 右项：红色|黄色）；answer 填 苹果:红色|香蕉:黄色，或 JSON {"0":"红色","1":"黄色"}（键为左项序号，从 0 开始）。',
  '排序（sorting）：options 填 JSON 数组、3|1|2 或选项 A/B/C 行；answer 按最终顺序写 1,2,3，或写选项字母 B,C,A。',
  '计算（calculation）：answer 填数值（如 13230）或分数 / 百分数（如 3/4、50%）；解析里写计算步骤，如 245 × 54 = 13230。',
  '看拼音写词语（pinyin_word）：options 填 JSON {"words":[{"pinyin":["chūn","tiān"],"chars":["春","天"]}]}；answer 按词语顺序用 | 分隔，如 春天 或 春天|夏天。',
  '简答（short_answer，别名 解答题 / 应用题 / 数学应用题 / 操作题 / 综合题，数学应用题同样用此题型）：answer 填参考答案（数学应用题可写列式与答语），keywords（或 CSV 的 keywords 列、文本的 关键词：）填判分关键词，逗号分隔；数学应用题建议填结果数值与「答」等关键词用于自动判分，不填关键词则按待人工判定处理。'
]

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function utf8(value: string): Uint8Array {
  return new TextEncoder().encode(value)
}

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < data.length; i += 1) {
    crc ^= data[i]
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let total = 0
  for (const part of parts) total += part.length
  const result = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    result.set(part, offset)
    offset += part.length
  }
  return result
}

function buildZip(entries: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const localParts: Uint8Array[] = []
  const centralParts: Uint8Array[] = []
  let offset = 0
  // 固定为 2025-01-01，保证同一输入生成完全一致的字节
  const dosDate = ((2025 - 1980) << 9) | (1 << 5) | 1

  for (const entry of entries) {
    const nameBytes = utf8(entry.name)
    const crc = crc32(entry.data)
    const local = new Uint8Array(30 + nameBytes.length)
    const localView = new DataView(local.buffer)
    localView.setUint32(0, 0x04034b50, true)
    localView.setUint16(4, 20, true)
    localView.setUint16(6, 0x0800, true)
    localView.setUint16(8, 0, true)
    localView.setUint16(10, 0, true)
    localView.setUint16(12, dosDate, true)
    localView.setUint32(14, crc, true)
    localView.setUint32(18, entry.data.length, true)
    localView.setUint32(22, entry.data.length, true)
    localView.setUint16(26, nameBytes.length, true)
    localView.setUint16(28, 0, true)
    local.set(nameBytes, 30)
    localParts.push(local, entry.data)

    const central = new Uint8Array(46 + nameBytes.length)
    const centralView = new DataView(central.buffer)
    centralView.setUint32(0, 0x02014b50, true)
    centralView.setUint16(4, 20, true)
    centralView.setUint16(6, 20, true)
    centralView.setUint16(8, 0x0800, true)
    centralView.setUint16(10, 0, true)
    centralView.setUint16(12, 0, true)
    centralView.setUint16(14, dosDate, true)
    centralView.setUint32(16, crc, true)
    centralView.setUint32(20, entry.data.length, true)
    centralView.setUint32(24, entry.data.length, true)
    centralView.setUint16(28, nameBytes.length, true)
    centralView.setUint16(30, 0, true)
    centralView.setUint16(32, 0, true)
    centralView.setUint16(34, 0, true)
    centralView.setUint16(36, 0, true)
    centralView.setUint32(38, 0, true)
    centralView.setUint32(42, offset, true)
    central.set(nameBytes, 46)
    centralParts.push(central)

    offset += local.length + entry.data.length
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0)
  const eocd = new Uint8Array(22)
  const eocdView = new DataView(eocd.buffer)
  eocdView.setUint32(0, 0x06054b50, true)
  eocdView.setUint16(4, 0, true)
  eocdView.setUint16(6, 0, true)
  eocdView.setUint16(8, entries.length, true)
  eocdView.setUint16(10, entries.length, true)
  eocdView.setUint32(12, centralSize, true)
  eocdView.setUint32(16, offset, true)
  eocdView.setUint16(20, 0, true)

  return concatBytes([...localParts, ...centralParts, eocd])
}

/** 生成只包含 word/document.xml 的最小可读取 .docx，每行文本一个段落。 */
export function buildImportDocxBytes(text: string = IMPORT_TEXT_SAMPLE): Uint8Array {
  const paragraphs = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(
      (line) =>
        `<w:p><w:r><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r></w:p>`
    )
    .join('')
  const documentXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    `<w:body>${paragraphs}</w:body></w:document>`
  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '</Types>'
  const rels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>'
  return buildZip([
    { name: '[Content_Types].xml', data: utf8(contentTypes) },
    { name: '_rels/.rels', data: utf8(rels) },
    { name: 'word/document.xml', data: utf8(documentXml) }
  ])
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}
