/**
 * 批量导入示例与模板（粘贴文本 / CSV / JSON / Word），
 * 完整覆盖系统现有 10 种题型，且每种都包含答案与解析；另含数学应用题（简答）示例。
 * 渲染层按钮与自动化测试共用同一份数据，避免示例与解析器脱节。
 */

export const IMPORT_TEXT_SAMPLE = `1. 下面哪个数最大？
A. 12
B. 15
C. 9
D. 20
答案：D
解析：20 大于 15、12、9。
年级：二年级
学科：数学
题型：单选
难度：简单

2. 下面哪些数是偶数？
A. 2
B. 3
C. 4
D. 5
答案：A,C
解析：能被 2 整除的数是偶数，所以 2 和 4 是偶数。
年级：二年级
学科：数学
题型：多选
难度：中等

3. 判断：一年有 12 个月。
答案：正确
解析：平年和闰年都是 12 个月。
年级：三年级
学科：数学
题型：判断
难度：简单

4. 3 + 5 = ___
答案：8
解析：3 加 5 等于 8。
年级：一年级
学科：数学
题型：填空
难度：简单

5. 春天___{1}了，小草___{2}了。
答案：来|绿
解析：春天来了，小草绿了；按空位顺序依次填写。
年级：一年级
学科：语文
题型：完形填空
难度：简单

6. 把左边的物品和右边的颜色连起来。
选项：{"left":["苹果","香蕉"],"right":["红色","黄色"]}
答案：苹果:红色|香蕉:黄色
解析：苹果是红色的，香蕉是黄色的。
年级：一年级
学科：语文
题型：连线
难度：简单

7. 把下面的数按从小到大排序。
A. 3
B. 1
C. 2
答案：B,C,A
解析：1 < 2 < 3，所以正确顺序是 1、2、3。
年级：一年级
学科：数学
题型：排序
难度：简单

8. 计算：24 × 6 = ?
答案：144
解析：24 × 6 = 144，先用 20 × 6 = 120，再用 4 × 6 = 24，最后 120 + 24 = 144。
年级：三年级
学科：数学
题型：计算
难度：简单

9. 看拼音写词语。
选项：{"words":[{"pinyin":["chūn","tiān"],"chars":["春","天"]}]}
答案：春天
解析：读准声调，写出词语“春天”。
年级：一年级
学科：语文
题型：看拼音写词语
难度：简单

10. 解答题：读了《春天》这篇短文，你最喜欢哪一句？说说你的理由。
答案：我最喜欢“小草偷偷地从土里钻出来”，因为它写出了小草生长的样子。
关键词：小草,春天,理由
解析：答案不唯一，写出喜欢的句子并说明理由即可。
年级：三年级
学科：语文
题型：解答题
难度：中等

11. 小明有 15 个苹果，送给小红 6 个，还剩多少个苹果？
答案：还剩 9 个苹果。
关键词：9,还剩
解析：15 - 6 = 9（个），所以还剩 9 个苹果。
年级：二年级
学科：数学
题型：应用题
难度：简单`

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
    stem: '计算：24 × 6 = ?',
    answer: 144,
    solution: '24 × 6 = 144，先用 20 × 6 = 120，再用 4 × 6 = 24，最后 120 + 24 = 144。',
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
    stem: '小明有 15 个苹果，送给小红 6 个，还剩多少个苹果？',
    answer: {
      reference: '还剩 9 个苹果。',
      keywords: ['9', '还剩']
    },
    solution: '15 - 6 = 9（个），所以还剩 9 个苹果。',
    difficulty: 1
  }
]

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

const CSV_ROWS: string[][] = [
  [
    '数学',
    '2',
    '单选',
    '下面哪个数最大？',
    '12|15|9|20',
    'D',
    '20 大于 15、12、9。',
    '1',
    ''
  ],
  [
    '数学',
    '2',
    '多选',
    '下面哪些数是偶数？',
    '2|4|5|7',
    'A,C',
    '能被 2 整除的数是偶数，所以 2 和 4 是偶数。',
    '2',
    ''
  ],
  [
    '数学',
    '3',
    '判断',
    '判断：一年有 12 个月。',
    '',
    '正确',
    '平年和闰年都是 12 个月。',
    '1',
    ''
  ],
  ['数学', '1', '填空', '3 + 5 = ___', '', '8', '3 加 5 等于 8。', '1', ''],
  [
    '语文',
    '1',
    '完形填空',
    '春天___{1}了，小草___{2}了。',
    '',
    '来|绿',
    '春天来了，小草绿了；按空位顺序依次填写。',
    '1',
    ''
  ],
  [
    '语文',
    '1',
    '连线',
    '把左边的物品和右边的颜色连起来。',
    JSON.stringify({ left: ['苹果', '香蕉'], right: ['红色', '黄色'] }),
    '苹果:红色|香蕉:黄色',
    '苹果是红色的，香蕉是黄色的。',
    '1',
    ''
  ],
  [
    '数学',
    '1',
    '排序',
    '把下面的数按从小到大排序。',
    '3|1|2',
    '1,2,3',
    '1 < 2 < 3，所以正确顺序是 1、2、3。',
    '1',
    ''
  ],
  [
    '数学',
    '3',
    '计算',
    '计算：24 × 6 = ?',
    '',
    '144',
    '24 × 6 = 144，先用 20 × 6 = 120，再用 4 × 6 = 24，最后 120 + 24 = 144。',
    '1',
    ''
  ],
  [
    '语文',
    '1',
    '看拼音写词语',
    '看拼音写词语。',
    JSON.stringify({ words: [{ pinyin: ['chūn', 'tiān'], chars: ['春', '天'] }] }),
    '春天',
    '读准声调，写出词语“春天”。',
    '1',
    ''
  ],
  [
    '语文',
    '3',
    '简答',
    '解答题：读了《春天》这篇短文，你最喜欢哪一句？说说你的理由。',
    '',
    '我最喜欢“小草偷偷地从土里钻出来”，因为它写出了小草生长的样子。',
    '答案不唯一，写出喜欢的句子并说明理由即可。',
    '2',
    '小草,春天,理由'
  ],
  [
    '数学',
    '2',
    '应用题',
    '小明有 15 个苹果，送给小红 6 个，还剩多少个苹果？',
    '',
    '还剩 9 个苹果。',
    '15 - 6 = 9（个），所以还剩 9 个苹果。',
    '1',
    '9,还剩'
  ]
]

export const IMPORT_CSV_TEMPLATE = [CSV_HEADER, ...CSV_ROWS]
  .map((row) => row.map(csvCell).join(','))
  .join('\n')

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
  '计算（calculation）：answer 填数值（如 144）或分数 / 百分数（如 3/4、50%）；解析里写计算步骤，如 24 × 6 = 144。',
  '看拼音写词语（pinyin_word）：options 填 JSON {"words":[{"pinyin":["chūn","tiān"],"chars":["春","天"]}]}；answer 按词语顺序用 | 分隔，如 春天 或 春天|夏天。',
  '简答（short_answer，别名 解答题 / 应用题 / 操作题 / 综合题，数学应用题同样用此题型）：answer 填参考答案，keywords（或 CSV 的 keywords 列、文本的 关键词：）填判分关键词，逗号分隔；数学应用题建议填关键词或数值用于自动判分，不填关键词则按待人工判定处理。'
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
