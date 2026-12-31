import type Database from 'better-sqlite3'
import { createHash } from 'node:crypto'
import {
  MATH_G4_FINAL_EXAM,
  buildFullExamMeta,
  flattenFullExam,
  type FullExamSeed
} from '../../../shared/full-exam-sample'

export interface FullExamSeedSummary {
  paperId: number
  paperCreated: boolean
  firstQuestionId: number
  lastQuestionId: number
  insertedQuestions: number
  itemCount: number
  totalScore: number
}

function fingerprint(input: {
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

/** 把完整试卷示例写入题库库；重复执行时复用同指纹题目并重建试卷关联。 */
export function seedBuiltInFullExam(
  db: Database.Database,
  seed: FullExamSeed = MATH_G4_FINAL_EXAM
): FullExamSeedSummary {
  const subject = db
    .prepare('SELECT id FROM subject WHERE stage = ? AND name = ?')
    .get(seed.stage, seed.subjectName) as { id: number } | undefined
  if (!subject) throw new Error(`题库缺少学科：${seed.subjectName}`)

  const knowledgeRows = db
    .prepare('SELECT id, name FROM knowledge_point WHERE subject_id = ? AND grade = ?')
    .all(subject.id, seed.grade) as { id: number; name: string }[]
  const knowledgeMap = new Map(knowledgeRows.map((row) => [row.name, row.id]))

  const meta = buildFullExamMeta(seed)
  const questions = flattenFullExam(seed)
  const rule = JSON.stringify({ mode: 'fixed', demoKey: seed.key, meta })

  const findQuestion = db.prepare('SELECT id FROM question WHERE fingerprint = ?')
  const insertQuestion = db.prepare(
    `INSERT INTO question(subject_id, stage, grade, knowledge_id, type, difficulty, stem, options, answer, solution, score, source, fingerprint)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(fingerprint) DO UPDATE SET
       subject_id = excluded.subject_id,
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
       updated_at = datetime('now','localtime')`
  )
  const findPaper = db.prepare(
    "SELECT id FROM paper WHERE type = 'exam' AND rule LIKE ? ORDER BY id ASC LIMIT 1"
  )
  const insertPaper = db.prepare(
    `INSERT INTO paper(title, stage, grade, subject_id, type, rule, duration, total_score)
     VALUES (?, ?, ?, ?, 'exam', ?, ?, ?)`
  )
  const updatePaper = db.prepare(
    `UPDATE paper SET title = ?, stage = ?, grade = ?, subject_id = ?, rule = ?, duration = ?, total_score = ?
     WHERE id = ?`
  )
  const deletePaperQuestions = db.prepare('DELETE FROM paper_question WHERE paper_id = ?')
  const insertPaperQuestion = db.prepare(
    'INSERT INTO paper_question(paper_id, question_id, sort, score) VALUES (?, ?, ?, ?)'
  )

  const run = db.transaction((): FullExamSeedSummary => {
    const existingPaper = findPaper.get(`%${seed.key}%`) as { id: number } | undefined
    let paperId: number
    let paperCreated = false
    if (existingPaper) {
      paperId = existingPaper.id
      updatePaper.run(
        seed.title,
        seed.stage,
        seed.grade,
        subject.id,
        rule,
        seed.duration,
        seed.totalScore,
        paperId
      )
      deletePaperQuestions.run(paperId)
    } else {
      const result = insertPaper.run(
        seed.title,
        seed.stage,
        seed.grade,
        subject.id,
        rule,
        seed.duration,
        seed.totalScore
      )
      paperId = Number(result.lastInsertRowid)
      paperCreated = true
    }

    const questionIds: number[] = []
    let insertedQuestions = 0
    let totalScore = 0

    questions.forEach((item, index) => {
      const knowledgeId = knowledgeMap.get(item.knowledge) ?? null
      if (knowledgeId === null) {
        throw new Error(`题库缺少知识点：${seed.subjectName} ${seed.grade} 年级 ${item.knowledge}`)
      }
      const optionsKey = item.options === undefined ? undefined : item.options
      const fp = fingerprint({
        subjectId: subject.id,
        grade: seed.grade,
        type: item.type,
        stem: item.stem,
        options: optionsKey
      })
      const existed = findQuestion.get(fp) as { id: number } | undefined
      insertQuestion.run(
        subject.id,
        seed.stage,
        seed.grade,
        knowledgeId,
        item.type,
        item.difficulty,
        item.stem,
        optionsKey === undefined ? null : JSON.stringify(optionsKey),
        JSON.stringify(item.answer),
        item.solution,
        item.score,
        seed.source,
        fp
      )
      const row = existed ?? (findQuestion.get(fp) as { id: number })
      if (!existed) insertedQuestions += 1
      questionIds.push(row.id)
      const sort = index + 1
      insertPaperQuestion.run(paperId, row.id, sort, item.score)
      totalScore += item.score
    })

    return {
      paperId,
      paperCreated,
      firstQuestionId: Math.min(...questionIds),
      lastQuestionId: Math.max(...questionIds),
      insertedQuestions,
      itemCount: questionIds.length,
      totalScore: Math.round(totalScore * 100) / 100
    }
  })

  return run()
}
