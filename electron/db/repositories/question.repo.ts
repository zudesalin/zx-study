import { createHash } from 'node:crypto'
import { getDb } from '../connection'
import { ValidationError } from '../../errors'
import { EFFECTIVE_QUESTION_SQL } from '../question-merge'
import {
  CUSTOM_QUESTION_ID_BASE,
  USER_QUESTION_ID_BASE
} from '../../../shared/constants'
import { normalizeQuestionOptions, validateQuestionContent } from '../../../shared/question-validate'
import type {
  NewQuestion,
  Question,
  QuestionFilter,
  QuestionOrigin,
  QuestionPage,
  QuestionType
} from '../../../shared/types'

export interface QuestionRow {
  id: number
  subject_id: number
  stage: string
  grade: number
  knowledge_id: number | null
  knowledge_name?: string | null
  type: string
  difficulty: number
  stem: string
  options: string | null
  answer: string
  solution: string | null
  score: number
  source: string | null
  origin?: string | null
}

const BASE_SELECT = `
  SELECT q.id, q.subject_id, q.stage, q.grade, q.knowledge_id, k.name AS knowledge_name,
         q.type, q.difficulty, q.stem, q.options, q.answer, q.solution, q.score, q.source, q.origin
  FROM (${EFFECTIVE_QUESTION_SQL}) q
  LEFT JOIN bank.knowledge_point k ON k.id = q.knowledge_id
`

const CUSTOM_BASE_SELECT = `
  SELECT cq.id + ? AS id, cq.subject_id, 'primary' AS stage, cq.grade, cq.knowledge_id,
         k.name AS knowledge_name, cq.type, cq.difficulty, cq.stem, cq.options, cq.answer,
         cq.solution, cq.score, cq.source
  FROM custom_question cq
  LEFT JOIN bank.knowledge_point k ON k.id = cq.knowledge_id
`

function parseJson(value: string | null): unknown {
  if (!value) return null
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}

export function mapQuestion(row: QuestionRow): Question {
  const origin: QuestionOrigin =
    row.origin === 'bank' || row.origin === 'user' || row.origin === 'override'
      ? row.origin
      : row.id >= USER_QUESTION_ID_BASE
        ? 'user'
        : 'bank'
  return {
    id: row.id,
    origin,
    subjectId: row.subject_id,
    stage: row.stage as Question['stage'],
    grade: row.grade,
    knowledgeId: row.knowledge_id,
    knowledgeName: row.knowledge_name ?? null,
    type: row.type as QuestionType,
    difficulty: row.difficulty,
    stem: row.stem,
    options: parseJson(row.options),
    answer: parseJson(row.answer) as Question['answer'],
    solution: row.solution,
    score: row.score,
    source: row.source
  }
}

export function fingerprintOf(input: {
  subjectId: number
  grade: number
  type: string
  stem: string
  options?: unknown
}): string {
  const optionsKey = input.options === undefined ? '' : JSON.stringify(input.options)
  return createHash('sha1')
    .update(`${input.subjectId}|${input.grade}|${input.type}|${input.stem.trim()}|${optionsKey}`)
    .digest('hex')
}

function buildWhere(filter: QuestionFilter): { sql: string; params: unknown[] } {
  const clauses: string[] = []
  const params: unknown[] = []

  if (filter.stage) {
    clauses.push('q.stage = ?')
    params.push(filter.stage)
  }
  if (filter.subjectId) {
    clauses.push('q.subject_id = ?')
    params.push(filter.subjectId)
  }
  if (filter.grade) {
    clauses.push('q.grade = ?')
    params.push(filter.grade)
  }
  if (filter.types && filter.types.length > 0) {
    clauses.push(`q.type IN (${filter.types.map(() => '?').join(',')})`)
    params.push(...filter.types)
  }
  if (filter.difficulties && filter.difficulties.length > 0) {
    clauses.push(`q.difficulty IN (${filter.difficulties.map(() => '?').join(',')})`)
    params.push(...filter.difficulties)
  }
  if (filter.knowledgeIds && filter.knowledgeIds.length > 0) {
    clauses.push(`q.knowledge_id IN (${filter.knowledgeIds.map(() => '?').join(',')})`)
    params.push(...filter.knowledgeIds)
  }
  if (filter.origin) {
    clauses.push('q.origin = ?')
    params.push(filter.origin)
  }
  if (filter.keyword) {
    const keyword = filter.keyword.trim().replace(/[\\%_]/g, (char) => `\\${char}`)
    const pattern = `%${keyword}%`
    clauses.push(
      "(q.stem LIKE ? ESCAPE '\\' OR COALESCE(q.solution, '') LIKE ? ESCAPE '\\' OR COALESCE(q.source, '') LIKE ? ESCAPE '\\')"
    )
    params.push(pattern, pattern, pattern)
  }

  return {
    sql: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '',
    params
  }
}

export function listQuestionIds(
  filter: QuestionFilter,
  limit = 200
): { ids: number[]; total: number } {
  const where = buildWhere(filter)
  const db = getDb()
  const total = (
    db.prepare(`SELECT COUNT(*) AS c FROM (${EFFECTIVE_QUESTION_SQL}) q ${where.sql}`).get(...where.params) as {
      c: number
    }
  ).c
  const rows = db
    .prepare(
      `SELECT q.id AS id FROM (${EFFECTIVE_QUESTION_SQL}) q ${where.sql} ORDER BY q.id ASC LIMIT ?`
    )
    .all(...where.params, Math.max(1, limit)) as { id: number }[]
  return { ids: rows.map((row) => row.id), total }
}

export function pageQuestions(filter: QuestionFilter): QuestionPage {
  const page = Math.max(1, filter.page ?? 1)
  const pageSize = Math.min(100, Math.max(1, filter.pageSize ?? 20))
  const where = buildWhere(filter)
  const db = getDb()

  const total = (
    db
      .prepare(`SELECT COUNT(*) AS count FROM (${EFFECTIVE_QUESTION_SQL}) q ${where.sql}`)
      .get(...where.params) as { count: number }
  ).count

  const rows = db
    .prepare(`${BASE_SELECT} ${where.sql} ORDER BY q.id DESC LIMIT ? OFFSET ?`)
    .all(...where.params, pageSize, (page - 1) * pageSize) as QuestionRow[]

  return { items: rows.map(mapQuestion), total, page, pageSize }
}

export function sampleQuestions(filter: QuestionFilter, limit: number): Question[] {
  const where = buildWhere(filter)
  const size = Math.min(200, Math.max(1, Math.floor(limit)))
  const rows = getDb()
    .prepare(`${BASE_SELECT} ${where.sql} ORDER BY RANDOM() LIMIT ?`)
    .all(...where.params, Math.min(600, size * 3)) as QuestionRow[]
  // 同一套卷内按题干+选项去重，避免抽到重复题
  const seen = new Set<string>()
  const picked: Question[] = []
  for (const row of rows) {
    const question = mapQuestion(row)
    const key = `${question.type}|${question.stem.trim()}|${JSON.stringify(question.options ?? null)}`
    if (seen.has(key)) continue
    seen.add(key)
    picked.push(question)
    if (picked.length >= size) break
  }
  return picked
}

export function getQuestion(id: number): Question | null {
  if (id >= USER_QUESTION_ID_BASE) {
    const row = getDb()
      .prepare(
        `SELECT uq.id + ? AS id, uq.subject_id, uq.stage, uq.grade, uq.knowledge_id,
                k.name AS knowledge_name, uq.type, uq.difficulty, uq.stem, uq.options, uq.answer,
                uq.solution, uq.score, uq.source, 'user' AS origin
         FROM user_question uq
         LEFT JOIN bank.knowledge_point k ON k.id = uq.knowledge_id
         WHERE uq.id = ? AND uq.source_bank_id IS NULL AND uq.deleted_at IS NULL`
      )
      .get(USER_QUESTION_ID_BASE, id - USER_QUESTION_ID_BASE) as QuestionRow | undefined
    return row ? mapQuestion(row) : null
  }
  if (id >= CUSTOM_QUESTION_ID_BASE) {
    const row = getDb()
      .prepare(`${CUSTOM_BASE_SELECT} WHERE cq.id = ?`)
      .get(CUSTOM_QUESTION_ID_BASE, id - CUSTOM_QUESTION_ID_BASE) as QuestionRow | undefined
    return row ? mapQuestion(row) : null
  }
  const row = getDb().prepare(`${BASE_SELECT} WHERE q.id = ?`).get(id) as QuestionRow | undefined
  return row ? mapQuestion(row) : null
}

export function pickRandomQuestions(filter: QuestionFilter, count: number, exclude: number[] = []): Question[] {
  const where = buildWhere(filter)
  const conditions: string[] = []
  const params: unknown[] = [...where.params]

  if (where.sql) conditions.push(where.sql.replace(/^WHERE\s+/, ''))
  if (exclude.length > 0) {
    conditions.push(`q.id NOT IN (${exclude.map(() => '?').join(',')})`)
    params.push(...exclude)
  }

  const sql = `${BASE_SELECT} ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''} ORDER BY RANDOM() LIMIT ?`
  const rows = getDb().prepare(sql).all(...params, Math.max(1, count)) as QuestionRow[]
  return rows.map(mapQuestion)
}

function prepareContent(input: NewQuestion): {
  subjectId: number
  stage: string
  grade: number
  knowledgeId: number | null
  type: QuestionType
  difficulty: number
  stem: string
  options: unknown
  answer: unknown
  solution: string | null
  score: number
  source: string | null
  fingerprint: string
} {
  const db = getDb()
  const subject = db.prepare('SELECT stage FROM bank.subject WHERE id = ?').get(input.subjectId) as
    | { stage: string }
    | undefined
  if (!subject) throw new ValidationError('学科不存在')

  const stem = typeof input.stem === 'string' ? input.stem.trim() : ''
  if (!stem) throw new ValidationError('题干不能为空')
  const options = normalizeQuestionOptions(input.type, input.options, input.answer)
  const contentError = validateQuestionContent({
    type: input.type,
    stem,
    options,
    answer: input.answer
  })
  if (contentError) throw new ValidationError(contentError)

  const fingerprint = fingerprintOf({
    subjectId: input.subjectId,
    grade: input.grade,
    type: input.type,
    stem,
    options: options ?? undefined
  })
  const source = input.source?.trim() ? input.source.trim() : '手动录入'
  return {
    subjectId: input.subjectId,
    stage: subject.stage,
    grade: input.grade,
    knowledgeId: input.knowledgeId ?? null,
    type: input.type,
    difficulty: input.difficulty ?? 2,
    stem,
    options,
    answer: input.answer,
    solution: input.solution?.trim() ? input.solution.trim() : null,
    score: input.score ?? 2,
    source,
    fingerprint
  }
}

export function findDuplicateQuestion(fingerprint: string): boolean {
  const row = getDb()
    .prepare(`SELECT q.id FROM (${EFFECTIVE_QUESTION_SQL}) q WHERE q.fingerprint = ? LIMIT 1`)
    .get(fingerprint) as { id: number } | undefined
  return Boolean(row)
}

function assertNoDuplicate(fingerprint: string, excludeId: number | null): void {
  const params: unknown[] = [fingerprint]
  let sql = `SELECT q.id FROM (${EFFECTIVE_QUESTION_SQL}) q WHERE q.fingerprint = ?`
  if (excludeId !== null) {
    sql += ' AND q.id != ?'
    params.push(excludeId)
  }
  sql += ' LIMIT 1'
  const duplicate = getDb().prepare(sql).get(...params) as { id: number } | undefined
  if (duplicate) throw new ValidationError('题库中已存在相同题目（题干与选项相同）')
}

export function createQuestion(input: NewQuestion): Question {
  const db = getDb()
  const content = prepareContent(input)
  assertNoDuplicate(content.fingerprint, null)

  const result = db
    .prepare(
      `INSERT INTO user_question(source_bank_id, subject_id, stage, grade, knowledge_id, type,
         difficulty, stem, options, answer, solution, score, source, fingerprint)
       VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      content.subjectId,
      content.stage,
      content.grade,
      content.knowledgeId,
      content.type,
      content.difficulty,
      content.stem,
      content.options === null ? null : JSON.stringify(content.options),
      JSON.stringify(content.answer),
      content.solution,
      content.score,
      content.source,
      content.fingerprint
    )
  return getQuestion(USER_QUESTION_ID_BASE + Number(result.lastInsertRowid))!
}

export function updateQuestion(id: number, input: NewQuestion): Question {
  const db = getDb()
  const content = prepareContent(input)

  if (id >= USER_QUESTION_ID_BASE) {
    const rowId = id - USER_QUESTION_ID_BASE
    const existing = db
      .prepare('SELECT id, source_bank_id FROM user_question WHERE id = ? AND deleted_at IS NULL')
      .get(rowId) as { id: number; source_bank_id: number | null } | undefined
    if (!existing || existing.source_bank_id !== null) {
      throw new ValidationError('题目不存在或已删除')
    }
    assertNoDuplicate(content.fingerprint, id)
    db.prepare(
      `UPDATE user_question SET subject_id = ?, stage = ?, grade = ?, knowledge_id = ?, type = ?,
         difficulty = ?, stem = ?, options = ?, answer = ?, solution = ?, score = ?, source = ?,
         fingerprint = ?, updated_at = datetime('now','localtime')
       WHERE id = ?`
    ).run(
      content.subjectId,
      content.stage,
      content.grade,
      content.knowledgeId,
      content.type,
      content.difficulty,
      content.stem,
      content.options === null ? null : JSON.stringify(content.options),
      JSON.stringify(content.answer),
      content.solution,
      content.score,
      content.source,
      content.fingerprint,
      rowId
    )
    return getQuestion(id)!
  }

  if (id >= CUSTOM_QUESTION_ID_BASE) {
    throw new ValidationError('临时生成的题目不可修改')
  }

  // 内置题库原题：在用户库写入修改副本，bank.db 保持只读
  const bankRow = db.prepare('SELECT id FROM bank.question WHERE id = ?').get(id) as
    | { id: number }
    | undefined
  if (!bankRow) throw new ValidationError('题目不存在')
  const hidden = db.prepare('SELECT 1 AS hit FROM bank_question_hidden WHERE bank_id = ?').get(id)
  if (hidden) throw new ValidationError('题目已删除')

  assertNoDuplicate(content.fingerprint, id)

  db.prepare(
    `INSERT INTO user_question(source_bank_id, subject_id, stage, grade, knowledge_id, type,
       difficulty, stem, options, answer, solution, score, source, fingerprint, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now','localtime'), datetime('now','localtime'))
     ON CONFLICT(source_bank_id) DO UPDATE SET
       subject_id = excluded.subject_id,
       stage = excluded.stage,
       grade = excluded.grade,
       knowledge_id = excluded.knowledge_id,
       type = excluded.type,
       difficulty = excluded.difficulty,
       stem = excluded.stem,
       options = excluded.options,
       answer = excluded.answer,
       solution = excluded.solution,
       score = excluded.score,
       source = excluded.source,
       fingerprint = excluded.fingerprint,
       deleted_at = NULL,
       updated_at = datetime('now','localtime')`
  ).run(
    id,
    content.subjectId,
    content.stage,
    content.grade,
    content.knowledgeId,
    content.type,
    content.difficulty,
    content.stem,
    content.options === null ? null : JSON.stringify(content.options),
    JSON.stringify(content.answer),
    content.solution,
    content.score,
    content.source,
    content.fingerprint
  )
  return getQuestion(id)!
}

export function deleteQuestion(id: number): void {
  const db = getDb()

  if (id >= USER_QUESTION_ID_BASE) {
    const result = db
      .prepare(
        `UPDATE user_question SET deleted_at = datetime('now','localtime')
         WHERE id = ? AND source_bank_id IS NULL AND deleted_at IS NULL`
      )
      .run(id - USER_QUESTION_ID_BASE)
    if (result.changes === 0) throw new ValidationError('题目不存在或已删除')
    return
  }

  if (id >= CUSTOM_QUESTION_ID_BASE) {
    throw new ValidationError('临时生成的题目不可删除')
  }

  const bankRow = db.prepare('SELECT id FROM bank.question WHERE id = ?').get(id) as
    | { id: number }
    | undefined
  if (!bankRow) throw new ValidationError('题目不存在')
  db.prepare('INSERT OR IGNORE INTO bank_question_hidden(bank_id) VALUES (?)').run(id)
  db.prepare('DELETE FROM user_question WHERE source_bank_id = ?').run(id)
}

export function typeStats(filter: QuestionFilter): { type: QuestionType; count: number }[] {
  const where = buildWhere(filter)
  return getDb()
    .prepare(
      `SELECT q.type AS type, COUNT(*) AS count FROM (${EFFECTIVE_QUESTION_SQL}) q ${where.sql} GROUP BY q.type`
    )
    .all(...where.params) as { type: QuestionType; count: number }[]
}

export function countQuestions(filter: QuestionFilter): number {
  const where = buildWhere(filter)
  return (
    getDb()
      .prepare(`SELECT COUNT(*) AS count FROM (${EFFECTIVE_QUESTION_SQL}) q ${where.sql}`)
      .get(...where.params) as { count: number }
  ).count
}
