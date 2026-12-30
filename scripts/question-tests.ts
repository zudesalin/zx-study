/**
 * 题库管理核心测试：内容校验 / 用户题增删改查 / 内置题库只读与覆盖合并 /
 * 练习·错题·统计·考试·组卷选题合并 / 导入 / 升级保留。
 * 运行：npm run test:questions
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { initPlatform } from '../electron/platform'
import { closeDb, getBankPath, getDb, initDb } from '../electron/db/connection'
import {
  countQuestions,
  createQuestion,
  deleteQuestion,
  getQuestion,
  pageQuestions,
  pickRandomQuestions,
  sampleQuestions,
  typeStats,
  updateQuestion
} from '../electron/db/repositories/question.repo'
import {
  normalizeQuestionOptions,
  validateQuestionContent
} from '../shared/question-validate'
import {
  CUSTOM_QUESTION_ID_BASE,
  USER_QUESTION_ID_BASE,
  isCustomQuestionId,
  isUserQuestionId
} from '../shared/constants'
import { commitImportSource } from '../electron/db/import'
import { createPracticeSession, getPracticeSession } from '../electron/db/repositories/practice.repo'
import { pageWrongBook, wrongSummary } from '../electron/db/repositories/wrong.repo'
import { markWrong, upsertAnswer } from '../electron/db/repositories/session.shared'
import { subjectStats } from '../electron/db/repositories/stats.repo'
import { startExam } from '../electron/db/repositories/exam.repo'
import type { NewQuestion, QuestionType } from '../shared/types'

const root = join(__dirname, '..')
const dataDir = mkdtempSync(join(tmpdir(), 'zx-question-test-'))

type TestCase = { name: string; fn: () => void | Promise<void> }
const tests: TestCase[] = []
function test(name: string, fn: () => void | Promise<void>): void {
  tests.push({ name, fn })
}

let seq = 0
function stemOf(prefix: string): string {
  seq += 1
  return `${prefix}__${seq}`
}

function sha256(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

function singleInput(overrides: Partial<NewQuestion> = {}): NewQuestion {
  return {
    subjectId: 1,
    grade: 1,
    type: 'single',
    difficulty: 2,
    stem: stemOf('单选题'),
    options: ['选项 A', '选项 B', '选项 C', '选项 D'],
    answer: 1,
    solution: '这是解析',
    score: 2,
    source: '单元测试',
    ...overrides
  }
}

type Context = {
  userId?: number
  practiceQuestionId?: number
  persistUserQuestionId?: number
  persistUserQuestionStem?: string
  keptOverrideBankId?: number
  hiddenBankId?: number
  bankHashAtStart?: string
}
const ctx: Context = {}

function bankRowToInput(id: number): NewQuestion {
  const row = getDb()
    .prepare(
      'SELECT subject_id, grade, knowledge_id, type, difficulty, stem, options, answer, solution, score, source FROM bank.question WHERE id = ?'
    )
    .get(id) as {
    subject_id: number
    grade: number
    knowledge_id: number | null
    type: QuestionType
    difficulty: number
    stem: string
    options: string | null
    answer: string
    solution: string | null
    score: number
    source: string | null
  }
  return {
    subjectId: row.subject_id,
    grade: row.grade,
    knowledgeId: row.knowledge_id,
    type: row.type,
    difficulty: row.difficulty,
    stem: row.stem,
    options: row.options ? JSON.parse(row.options) : null,
    answer: JSON.parse(row.answer),
    solution: row.solution,
    score: row.score,
    source: row.source ?? '单元测试'
  }
}

// ───────────────────────── 校验器 ─────────────────────────

test('validateQuestionContent：10 种题型的必填答案与格式校验', () => {
  // 所有题型缺答案都返回“请填写答案”
  const types: QuestionType[] = [
    'single',
    'multiple',
    'judge',
    'fill',
    'cloze',
    'matching',
    'sorting',
    'calculation',
    'short_answer',
    'pinyin_word'
  ]
  for (const type of types) {
    assert.equal(validateQuestionContent({ type, stem: '题干', answer: undefined }), '请填写答案')
  }

  // 单选
  assert.equal(validateQuestionContent({ type: 'single', stem: '题干', options: ['A', 'B'], answer: 0 }), null)
  assert.match(
    validateQuestionContent({ type: 'single', stem: '题干', options: ['A'], answer: 0 }) ?? '',
    /至少需要两个选项/
  )
  assert.match(
    validateQuestionContent({ type: 'single', stem: '题干', options: ['A', ''], answer: 0 }) ?? '',
    /选项内容不能为空/
  )
  assert.match(
    validateQuestionContent({ type: 'single', stem: '题干', options: ['A', 'B'], answer: 2 }) ?? '',
    /正确的单选答案/
  )

  // 多选
  assert.equal(
    validateQuestionContent({ type: 'multiple', stem: '题干', options: ['A', 'B', 'C'], answer: [0, 2] }),
    null
  )
  assert.match(
    validateQuestionContent({ type: 'multiple', stem: '题干', options: ['A', 'B'], answer: [] }) ?? '',
    /至少选择一个正确答案/
  )
  assert.match(
    validateQuestionContent({ type: 'multiple', stem: '题干', options: ['A', 'B'], answer: [0, 0] }) ?? '',
    /重复选项/
  )

  // 判断（缺省选项自动补齐）
  assert.equal(validateQuestionContent({ type: 'judge', stem: '题干', answer: 0 }), null)
  assert.match(
    validateQuestionContent({ type: 'judge', stem: '题干', answer: 2 }) ?? '',
    /判断答案/
  )

  // 填空
  assert.equal(validateQuestionContent({ type: 'fill', stem: '题干', answer: ['答案'] }), null)
  assert.match(
    validateQuestionContent({ type: 'fill', stem: '题干', answer: [] }) ?? '',
    /至少填写一个答案/
  )

  // 完形填空
  assert.equal(
    validateQuestionContent({
      type: 'cloze',
      stem: '这是___{1}和___{2}。',
      answer: ['甲', '乙']
    }),
    null
  )
  assert.match(
    validateQuestionContent({
      type: 'cloze',
      stem: '这是___{1}和___{2}。',
      answer: ['甲']
    }) ?? '',
    /2 个空/
  )

  // 连线
  const matchingOptions = { left: ['左1', '左2'], right: ['右1', '右2'] }
  assert.equal(
    validateQuestionContent({
      type: 'matching',
      stem: '连线',
      options: matchingOptions,
      answer: { '0': '右1', '1': '右2' }
    }),
    null
  )
  assert.match(
    validateQuestionContent({
      type: 'matching',
      stem: '连线',
      options: matchingOptions,
      answer: { '0': '右1' }
    }) ?? '',
    /第 2 个左项/
  )
  assert.match(
    validateQuestionContent({
      type: 'matching',
      stem: '连线',
      options: matchingOptions,
      answer: { '0': '右1', '1': '不存在' }
    }) ?? '',
    /不在右项中/
  )

  // 排序
  assert.equal(
    validateQuestionContent({ type: 'sorting', stem: '排序', options: ['B', 'A'], answer: ['A', 'B'] }),
    null
  )
  assert.match(
    validateQuestionContent({ type: 'sorting', stem: '排序', options: ['B', 'A'], answer: ['A'] }) ?? '',
    /至少需要两个答案项/
  )
  assert.match(
    validateQuestionContent({ type: 'sorting', stem: '排序', options: ['B', 'A'], answer: ['A', 'C'] }) ?? '',
    /必须一致/
  )

  // 计算
  assert.equal(validateQuestionContent({ type: 'calculation', stem: '1+1', answer: 2 }), null)
  assert.equal(validateQuestionContent({ type: 'calculation', stem: '1/2', answer: '1/2' }), null)
  assert.match(
    validateQuestionContent({ type: 'calculation', stem: '1+1', answer: '' }) ?? '',
    /请填写答案/
  )
  assert.match(
    validateQuestionContent({ type: 'calculation', stem: '1+1', answer: Number.NaN }) ?? '',
    /不合法/
  )

  // 简答
  assert.equal(
    validateQuestionContent({
      type: 'short_answer',
      stem: '简答',
      answer: { reference: '参考答案', keywords: ['关键'] }
    }),
    null
  )
  assert.match(
    validateQuestionContent({ type: 'short_answer', stem: '简答', answer: { reference: '' } }) ?? '',
    /请填写参考答案/
  )
  assert.match(
    validateQuestionContent({
      type: 'short_answer',
      stem: '简答',
      answer: { reference: '参考', keywords: 'not-array' }
    }) ?? '',
    /关键词格式不合法/
  )

  // 看拼音写词语
  assert.equal(
    validateQuestionContent({
      type: 'pinyin_word',
      stem: '看拼音写词语',
      options: { words: [{ pinyin: ['chūn', 'tiān'], chars: ['春', '天'] }] },
      answer: ['春天']
    }),
    null
  )
  assert.match(
    validateQuestionContent({
      type: 'pinyin_word',
      stem: '看拼音写词语',
      options: { words: [{ pinyin: ['chūn'], chars: ['春', '天'] }] },
      answer: ['春天']
    }) ?? '',
    /拼音数量要与字数一致/
  )
  assert.match(
    validateQuestionContent({
      type: 'pinyin_word',
      stem: '看拼音写词语',
      options: { words: [{ pinyin: ['chūn', 'tiān'], chars: ['春', '天'] }] },
      answer: []
    }) ?? '',
    /请填写看拼音写词语的答案/
  )
})

test('normalizeQuestionOptions：判断/排序缺省选项补齐', () => {
  assert.deepEqual(normalizeQuestionOptions('judge', null, 0), ['正确', '错误'])
  assert.deepEqual(normalizeQuestionOptions('sorting', undefined, ['A', 'B', 'C']), ['B', 'C', 'A'])
  assert.equal(normalizeQuestionOptions('single', undefined, 0), null)
  assert.deepEqual(normalizeQuestionOptions('single', ['A', 'B'], 0), ['A', 'B'])
})

test('ID 段常量：用户题为 [2e9, 3e9)，自定义题保持 [1e9, 2e9)', () => {
  assert.equal(USER_QUESTION_ID_BASE, 2_000_000_000)
  assert.equal(CUSTOM_QUESTION_ID_BASE, 1_000_000_000)
  assert.equal(isUserQuestionId(2_000_000_000), true)
  assert.equal(isUserQuestionId(1_999_999_999), false)
  assert.equal(isCustomQuestionId(1_000_000_000), true)
  assert.equal(isCustomQuestionId(2_000_000_000), false)
})

// ───────────────────────── 创建 / 校验 ─────────────────────────

test('创建 10 种题型用户题均可写回并读回', () => {
  const beforeBankCount = (
    getDb().prepare('SELECT COUNT(*) AS c FROM bank.question').get() as { c: number }
  ).c
  const samples: NewQuestion[] = [
    singleInput({ type: 'single', options: ['A', 'B'], answer: 1 }),
    singleInput({ type: 'multiple', options: ['A', 'B', 'C'], answer: [0, 2] }),
    singleInput({ type: 'judge', options: null, answer: 0 }),
    singleInput({ type: 'fill', options: null, answer: ['春天|春季'] }),
    singleInput({
      type: 'cloze',
      options: null,
      stem: `完形___{1}和___{2}__${++seq}`,
      answer: ['甲', '乙']
    }),
    singleInput({
      type: 'matching',
      options: { left: ['苹果', '香蕉'], right: ['红色', '黄色'] },
      answer: { '0': '红色', '1': '黄色' }
    }),
    singleInput({ type: 'sorting', options: ['B', 'A'], answer: ['A', 'B'] }),
    singleInput({ type: 'calculation', options: null, answer: '3/4' }),
    singleInput({
      type: 'short_answer',
      options: null,
      answer: { reference: '参考答案', keywords: ['关键'] }
    }),
    singleInput({
      type: 'pinyin_word',
      options: { words: [{ pinyin: ['chūn', 'tiān'], chars: ['春', '天'] }] },
      answer: ['春天']
    })
  ]
  for (const input of samples) {
    const created = createQuestion(input)
    assert.ok(created.id >= USER_QUESTION_ID_BASE && created.id < USER_QUESTION_ID_BASE + 1_000_000)
    assert.equal(created.origin, 'user')
    assert.equal(created.source, '单元测试')
    const loaded = getQuestion(created.id)
    assert.ok(loaded)
    assert.equal(loaded!.origin, 'user')
    assert.equal(loaded!.type, input.type)
    assert.equal(loaded!.stem, input.stem)
    assert.deepEqual(loaded!.answer, input.answer)
    if (input.type === 'judge') assert.deepEqual(loaded!.options, ['正确', '错误'])
  }
  const afterBankCount = (
    getDb().prepare('SELECT COUNT(*) AS c FROM bank.question').get() as { c: number }
  ).c
  assert.equal(afterBankCount, beforeBankCount)
})

test('创建题目必须带答案且内容合法，重复题被拒绝', () => {
  const input = singleInput({ stem: stemOf('缺答案') })
  for (const bad of [undefined, null, ''] as unknown[]) {
    assert.throws(
      () => createQuestion({ ...input, answer: bad } as unknown as NewQuestion),
      /请填写答案|请选择正确的单选答案/
    )
  }
  assert.throws(() => createQuestion({ ...input, stem: '   ' }), /题干不能为空/)
  assert.throws(() => createQuestion({ ...input, subjectId: 999 }), /学科不存在/)
  assert.throws(
    () => createQuestion({ ...input, type: 'single', options: ['A', 'B'], answer: 5 }),
    /正确的单选答案/
  )
  assert.throws(
    () => createQuestion({ ...input, type: 'short_answer', options: null, answer: {} }),
    /请填写参考答案/
  )

  const created = createQuestion(input)
  assert.throws(() => createQuestion({ ...input }), /已存在相同题目/)
  assert.ok(created.id > 0)
})

test('检索：年级/学科/题型/来源/关键词筛选与分页', () => {
  const marker = `独特关键词_${Date.now()}_${++seq}`
  const solutionMarker = `独特解析_${Date.now()}_${++seq}`
  const sourceMarker = `独特来源_${Date.now()}_${++seq}`
  const target = createQuestion(
    singleInput({
      subjectId: 2,
      grade: 4,
      type: 'calculation',
      difficulty: 3,
      stem: `${marker} 计算题`,
      options: null,
      answer: 42,
      solution: `解析包含 ${solutionMarker}`,
      source: sourceMarker
    })
  )
  // 另外创建几道同组合题用于分页
  const extras = [
    createQuestion(
      singleInput({
        subjectId: 2,
        grade: 4,
        type: 'calculation',
        difficulty: 3,
        stem: stemOf('分页题'),
        options: null,
        answer: 7
      })
    ),
    createQuestion(
      singleInput({
        subjectId: 2,
        grade: 4,
        type: 'calculation',
        difficulty: 3,
        stem: stemOf('分页题'),
        options: null,
        answer: 8
      })
    )
  ]

  const byStem = pageQuestions({ keyword: marker, page: 1, pageSize: 10 })
  assert.equal(byStem.total, 1)
  assert.equal(byStem.items[0].id, target.id)
  assert.equal(byStem.items[0].origin, 'user')

  assert.equal(pageQuestions({ keyword: solutionMarker }).total, 1)
  assert.equal(pageQuestions({ keyword: sourceMarker }).total, 1)

  const filtered = pageQuestions({
    subjectId: 2,
    grade: 4,
    types: ['calculation'],
    difficulties: [3],
    origin: 'user',
    page: 1,
    pageSize: 10
  })
  const ids = filtered.items.map((item) => item.id)
  assert.ok(ids.includes(target.id))
  assert.ok(ids.includes(extras[0].id))
  assert.equal(filtered.pageSize, 10)
  assert.equal(filtered.page, 1)

  const paged = pageQuestions({
    subjectId: 2,
    grade: 4,
    types: ['calculation'],
    difficulties: [3],
    origin: 'user',
    page: 1,
    pageSize: 2
  })
  assert.equal(paged.items.length, 2)
  assert.equal(paged.total, 3)
  const pagedNext = pageQuestions({
    subjectId: 2,
    grade: 4,
    types: ['calculation'],
    difficulties: [3],
    origin: 'user',
    page: 2,
    pageSize: 2
  })
  assert.equal(pagedNext.items.length, 1)
  assert.equal(pagedNext.total, 3)
  const allPagedIds = [...paged.items, ...pagedNext.items].map((item) => item.id)
  assert.equal(new Set(allPagedIds).size, 3)
  assert.ok(allPagedIds.includes(target.id))
  assert.ok(allPagedIds.includes(extras[0].id))
  assert.ok(allPagedIds.includes(extras[1].id))

  const bankOnly = pageQuestions({
    subjectId: 2,
    grade: 4,
    types: ['calculation'],
    origin: 'bank',
    keyword: marker
  })
  assert.equal(bankOnly.total, 0)

  const stats = typeStats({ subjectId: 2, grade: 4, types: ['calculation'], origin: 'user' })
  const row = stats.find((item) => item.type === 'calculation')
  assert.ok(row && row.count >= 3)
  assert.ok(countQuestions({ subjectId: 2, grade: 4, origin: 'user' }) >= 3)
})

test('编辑与删除用户题：软删除、重复校验、非法 ID 保护', () => {
  const created = createQuestion(singleInput({ stem: stemOf('待编辑') }))
  const updatedStem = stemOf('编辑后')
  const updated = updateQuestion(created.id, singleInput({ stem: updatedStem, answer: 0, difficulty: 1 }))
  assert.equal(updated.id, created.id)
  assert.equal(updated.stem, updatedStem)
  assert.equal(updated.answer, 0)
  assert.equal(updated.difficulty, 1)
  assert.equal(updated.origin, 'user')

  const another = createQuestion(singleInput({ stem: stemOf('查重目标') }))
  assert.throws(
    () => updateQuestion(another.id, singleInput({ stem: updatedStem })),
    /已存在相同题目/
  )
  assert.throws(
    () => updateQuestion(created.id, { ...singleInput(), answer: null } as unknown as NewQuestion),
    /请填写答案|请选择正确的单选答案/
  )
  assert.throws(() => updateQuestion(CUSTOM_QUESTION_ID_BASE + 1, singleInput()), /临时生成的题目不可修改/)
  assert.throws(() => updateQuestion(USER_QUESTION_ID_BASE + 999999, singleInput()), /题目不存在/)
  assert.throws(() => updateQuestion(999999999, singleInput()), /题目不存在/)

  deleteQuestion(created.id)
  assert.equal(getQuestion(created.id), null)
  assert.equal(pageQuestions({ keyword: updatedStem }).total, 0)
  const row = getDb()
    .prepare('SELECT deleted_at FROM user_question WHERE id = ?')
    .get(created.id - USER_QUESTION_ID_BASE) as { deleted_at: string | null }
  assert.ok(row.deleted_at)
  assert.throws(() => deleteQuestion(created.id), /题目不存在或已删除/)
  assert.throws(() => updateQuestion(created.id, singleInput()), /题目不存在或已删除/)
  assert.throws(() => deleteQuestion(CUSTOM_QUESTION_ID_BASE + 1), /临时生成的题目不可删除/)
})

// ───────────────────────── 内置题库只读 / 覆盖 / 隐藏 ─────────────────────────

test('内置题库原题只读：编辑写入用户库副本（override），删除仅隐藏', () => {
  ctx.bankHashAtStart = sha256(getBankPath())
  const db = getDb()
  const bankIds = (
    db.prepare('SELECT id FROM bank.question ORDER BY id ASC LIMIT 3').all() as { id: number }[]
  ).map((row) => row.id)
  assert.ok(bankIds.length >= 3, '内置题库为空')

  // 1) 修改内置题
  const bankId = bankIds[0]
  const originalStem = (db.prepare('SELECT stem FROM bank.question WHERE id = ?').get(bankId) as {
    stem: string
  }).stem
  const modifiedStem = `${originalStem}（家长修改）`
  const baseInput = bankRowToInput(bankId)
  const overridden = updateQuestion(bankId, { ...baseInput, stem: modifiedStem, solution: '家长补充解析', source: '家长修订' })
  assert.equal(overridden.id, bankId)
  assert.equal(overridden.origin, 'override')
  assert.equal(overridden.stem, modifiedStem)
  assert.equal(overridden.solution, '家长补充解析')
  const bankAfter = db.prepare('SELECT stem, solution FROM bank.question WHERE id = ?').get(bankId) as {
    stem: string
    solution: string | null
  }
  assert.equal(bankAfter.stem, originalStem)

  const overrideRows = db
    .prepare('SELECT id, source_bank_id, deleted_at FROM user_question WHERE source_bank_id = ?')
    .all(bankId) as { id: number; source_bank_id: number; deleted_at: string | null }[]
  assert.equal(overrideRows.length, 1)

  // 再次修改沿用同一副本
  const overriddenAgain = updateQuestion(bankId, {
    ...baseInput,
    stem: modifiedStem,
    solution: '第二次解析',
    source: '家长修订'
  })
  assert.equal(overriddenAgain.origin, 'override')
  assert.equal(overriddenAgain.solution, '第二次解析')
  assert.equal(
    (
      db.prepare('SELECT COUNT(*) AS c FROM user_question WHERE source_bank_id = ?').get(bankId) as {
        c: number
      }
    ).c,
    1
  )

  const overridePage = pageQuestions({ keyword: '（家长修改）', origin: 'override' })
  assert.ok(overridePage.items.some((item) => item.id === bankId))
  const bankPageExcluded = pageQuestions({ keyword: '（家长修改）', origin: 'bank' })
  assert.ok(!bankPageExcluded.items.some((item) => item.id === bankId))

  // 保留一条 override 用于升级测试
  ctx.keptOverrideBankId = bankId

  // 2) 删除已修改的内置题：隐藏并清理副本
  deleteQuestion(bankId)
  assert.equal(getQuestion(bankId), null)
  assert.ok(
    db.prepare('SELECT 1 AS hit FROM bank_question_hidden WHERE bank_id = ?').get(bankId),
    '未记录隐藏'
  )
  assert.ok(db.prepare('SELECT 1 AS hit FROM bank.question WHERE id = ?').get(bankId))
  assert.equal(
    (
      db.prepare('SELECT COUNT(*) AS c FROM user_question WHERE source_bank_id = ?').get(bankId) as {
        c: number
      }
    ).c,
    0
  )
  assert.throws(() => updateQuestion(bankId, baseInput), /题目已删除/)
  assert.equal(pageQuestions({ keyword: '（家长修改）', origin: 'override' }).total, 0)

  // 3) 删除未修改的内置题
  const secondBankId = bankIds[1]
  const secondInput = bankRowToInput(secondBankId)
  const secondOverridden = updateQuestion(secondBankId, {
    ...secondInput,
    stem: `${secondInput.stem}（将删除）`
  })
  assert.equal(secondOverridden.origin, 'override')
  deleteQuestion(secondBankId)
  assert.equal(getQuestion(secondBankId), null)
  assert.ok(db.prepare('SELECT 1 AS hit FROM bank_question_hidden WHERE bank_id = ?').get(secondBankId))
  assert.equal(
    (
      db.prepare('SELECT COUNT(*) AS c FROM user_question WHERE source_bank_id = ?').get(secondBankId) as {
        c: number
      }
    ).c,
    0
  )

  // 4) 再选一道保留为 override 的用户题 + 一道隐藏题，供升级测试
  const thirdBankId = bankIds[2]
  const thirdInput = bankRowToInput(thirdBankId)
  updateQuestion(thirdBankId, {
    ...thirdInput,
    stem: `${thirdInput.stem}（升级保留）`,
    solution: '升级后应保留'
  })

  const fourth = db
    .prepare('SELECT id FROM bank.question WHERE id NOT IN (?, ?, ?) ORDER BY id ASC LIMIT 1')
    .get(bankIds[0], bankIds[1], bankIds[2]) as { id: number }
  deleteQuestion(fourth.id)
  assert.equal(getQuestion(fourth.id), null)

  const persisted = createQuestion(singleInput({ stem: stemOf('升级保留用户题') }))
  ctx.persistUserQuestionId = persisted.id
  ctx.persistUserQuestionStem = persisted.stem
  ctx.hiddenBankId = fourth.id
  ctx.keptOverrideBankId = thirdBankId
})

test('内置 bank.db 文件在校验/覆盖/隐藏后字节保持不变', () => {
  assert.ok(ctx.bankHashAtStart)
  assert.equal(sha256(getBankPath()), ctx.bankHashAtStart)
})

// ───────────────────────── 合并读取：练习 / 错题 / 统计 / 考试 / 组卷 ─────────────────────────

test('合并读取：随机抽样/抽题/统计包含用户题', () => {
  const marker = `合并抽题_${Date.now()}_${++seq}`
  const question = createQuestion(
    singleInput({
      subjectId: 2,
      grade: 3,
      type: 'single',
      difficulty: 2,
      stem: `${marker} 合并题`,
      solution: `${marker} 解析`
    })
  )
  ctx.practiceQuestionId = question.id

  const sampled = sampleQuestions({ origin: 'user', keyword: marker }, 10)
  assert.equal(sampled.length, 1)
  assert.equal(sampled[0].id, question.id)

  const picked = pickRandomQuestions({ origin: 'user', keyword: marker }, 5)
  assert.ok(picked.some((item) => item.id === question.id))

  const stats = typeStats({ origin: 'user', keyword: marker })
  assert.equal(stats.find((item) => item.type === 'single')?.count, 1)
})

test('练习（错题专练）、错题本、统计读取合并后的用户题', () => {
  const user = getDb()
    .prepare("INSERT INTO user(name, grade) VALUES ('题库测试学生', 3)")
    .run()
  const userId = Number(user.lastInsertRowid)
  ctx.userId = userId

  const questionId = ctx.practiceQuestionId!
  const question = getQuestion(questionId)!
  assert.equal(question.origin, 'user')

  markWrong(userId, questionId)
  const session = createPracticeSession({
    userId,
    subjectId: question.subjectId,
    grade: question.grade,
    types: [question.type],
    difficulties: [question.difficulty],
    count: 1,
    mode: 'wrong'
  })
  assert.equal(session.paper.questions.length, 1)
  assert.equal(session.paper.questions[0].question.id, questionId)
  assert.equal(session.paper.questions[0].question.stem, question.stem)

  const reloaded = getPracticeSession(userId, session.record.id)
  assert.ok(reloaded)
  assert.equal(reloaded!.paper.questions[0].question.id, questionId)

  const wrongPage = pageWrongBook({
    userId,
    subjectId: question.subjectId,
    grade: question.grade,
    page: 1,
    pageSize: 10
  })
  assert.equal(wrongPage.total, 1)
  assert.equal(wrongPage.items[0].question.id, questionId)
  assert.equal(wrongPage.items[0].question.origin, 'user')
  assert.equal(wrongPage.items[0].question.stem, question.stem)

  const summary = wrongSummary(userId)
  const subjectRow = summary.bySubject.find((item) => item.subjectId === question.subjectId)
  assert.ok(subjectRow && subjectRow.count >= 1)

  upsertAnswer({
    userId,
    recordId: session.record.id,
    recordType: 'practice',
    questionId,
    userAnswer: 'WRONG',
    isCorrect: false,
    score: 0
  })
  const stats = subjectStats(userId)
  const statRow = stats.find((item) => item.subjectId === question.subjectId)
  assert.ok(statRow)
  assert.ok(statRow!.answered >= 1)
  assert.equal(statRow!.correct, 0)
  assert.equal(statRow!.accuracy, 0)
})

test('考试自动组卷快照读取合并后的用户题', () => {
  const db = getDb()
  // 隐藏英语 1 年级全部内置题，仅保留新建用户题，验证 auto 规则抽到用户题
  db.prepare(
    'INSERT OR IGNORE INTO bank_question_hidden(bank_id) SELECT id FROM bank.question WHERE subject_id = 3 AND grade = 1'
  ).run()
  const question = createQuestion(
    singleInput({
      subjectId: 3,
      grade: 1,
      type: 'single',
      difficulty: 1,
      stem: stemOf('考试合并题'),
      options: ['apple', 'banana'],
      answer: 0
    })
  )
  const userId = Number(
    db.prepare("INSERT INTO user(name, grade) VALUES ('考试测试学生', 1)").run().lastInsertRowid
  )
  const paperId = (
    db
      .prepare(
        "SELECT id FROM bank.paper WHERE type = 'exam' AND rule LIKE '%\"subjectId\":3%' AND rule LIKE '%\"grade\":1%' LIMIT 1"
      )
      .get() as { id: number } | undefined
  )?.id
  assert.ok(paperId, '未找到英语 1 年级考试模板')
  const session = startExam(userId, paperId!)
  assert.equal(session.paper.questions.length, 1)
  assert.equal(session.paper.questions[0].question.id, question.id)
  assert.equal(session.paper.questions[0].question.origin, 'user')
  assert.equal(session.paper.questions[0].question.stem, question.stem)
})

// ───────────────────────── 导入 ─────────────────────────

test('批量导入答案解析写入用户题，缺答案报错，重复跳过', () => {
  const stem1 = stemOf('导入单选')
  const stem2 = stemOf('导入看拼音')
  const csv = [
    '学科,年级,题型,题干,选项,答案,解析,难度',
    `语文,2,单选,${stem1},甲|乙|丙,B,导入解析,2`,
    `语文,2,看拼音写词语,${stem2},,春天,,2`,
    '语文,2,单选,缺答案题,甲|乙,,,2',
    `语文,2,单选,${stem1},甲|乙|丙,B,,2`
  ].join('\n')
  const preview = commitImportSource(csv, 'test.csv')
  // 第二行看拼音写词语缺 options，会作为错误返回；第三行缺答案同样报错
  assert.equal(preview.inserted, 1)
  assert.equal(preview.skipped, 1)
  assert.ok(preview.errors.some((item) => item.includes('答案为空') || item.includes('答案')))
  assert.ok(preview.errors.some((item) => item.includes('看拼音写词语')))

  const imported = pageQuestions({ keyword: stem1, origin: 'user' })
  assert.equal(imported.total, 1)
  assert.equal(imported.items[0].source, '批量导入')
  assert.deepEqual(imported.items[0].answer, 1)
  assert.equal(imported.items[0].solution, '导入解析')

  // 再看拼音写词语 JSON（带完整 options）导入成功
  const pinyinStem = stemOf('导入拼音题')
  const json = JSON.stringify([
    {
      subject: '语文',
      grade: 1,
      type: '看拼音写词语',
      stem: pinyinStem,
      options: { words: [{ pinyin: ['chūn', 'tiān'], chars: ['春', '天'] }] },
      answer: '春天',
      solution: '读准声调'
    }
  ])
  const pinyinResult = commitImportSource(json, 'pinyin.json')
  assert.equal(pinyinResult.inserted, 1)
  const pinyinPage = pageQuestions({ keyword: pinyinStem, origin: 'user' })
  assert.equal(pinyinPage.total, 1)
  assert.equal(pinyinPage.items[0].type, 'pinyin_word')
})

// ───────────────────────── 升级保留 ─────────────────────────

test('模拟题库升级覆盖 bank.db 后，用户题/修改副本/隐藏记录均保留', () => {
  const buildBankVersion = (() => {
    const probe = new Database(join(root, 'build', 'bank.db'), { readonly: true })
    const row = probe.prepare("SELECT value FROM ref_meta WHERE key = 'version'").get() as {
      value: string
    }
    probe.close()
    return row.value
  })()
  assert.ok(ctx.persistUserQuestionId && ctx.hiddenBankId && ctx.keptOverrideBankId)

  closeDb()

  // 把用户目录的 bank.db 标记为旧版本，下次 initDb 会用随包新题库覆盖
  const bankFile = join(dataDir, 'bank.db')
  const probe = new Database(bankFile)
  probe.prepare("UPDATE ref_meta SET value = 'old-0.1.4' WHERE key = 'version'").run()
  probe.close()

  initDb()

  // 题库文件已升级
  const upgraded = new Database(bankFile, { readonly: true })
  const version = (
    upgraded.prepare("SELECT value FROM ref_meta WHERE key = 'version'").get() as { value: string }
  ).value
  upgraded.close()
  assert.equal(version, buildBankVersion)

  // 用户题保留且可读
  const persisted = getQuestion(ctx.persistUserQuestionId!)
  assert.ok(persisted, '升级后用户题丢失')
  assert.equal(persisted!.origin, 'user')
  assert.equal(persisted!.stem, ctx.persistUserQuestionStem)

  // 内置题修改副本保留
  const overridden = getQuestion(ctx.keptOverrideBankId!)
  assert.ok(overridden, '升级后内置题修改副本丢失')
  assert.equal(overridden!.origin, 'override')
  assert.ok(overridden!.stem.includes('（升级保留）'))
  assert.equal(overridden!.solution, '升级后应保留')

  // 隐藏记录保留
  assert.equal(getQuestion(ctx.hiddenBankId!), null)

  // 用户库表仍存在
  assert.ok(existsSync(join(dataDir, 'study-platform.db')))
})

// ───────────────────────── runner ─────────────────────────

async function main(): Promise<void> {
  initPlatform({ userDataDir: dataDir, resourcesDir: join(root, 'build'), appRootDir: root })
  initDb()
  let passed = 0
  const failures: string[] = []
  for (const item of tests) {
    try {
      await item.fn()
      passed += 1
      console.log(`ok   ${item.name}`)
    } catch (error) {
      failures.push(item.name)
      console.error(`FAIL ${item.name}`)
      console.error(error instanceof Error ? error.stack ?? error.message : String(error))
    }
  }
  console.log(`\n${passed}/${tests.length} 通过`)
  try {
    closeDb()
  } catch {
    // 忽略清理失败
  }
  rmSync(dataDir, { recursive: true, force: true })
  if (failures.length > 0) {
    console.error(`失败用例：\n- ${failures.join('\n- ')}`)
    process.exit(1)
  }
}

void main()
