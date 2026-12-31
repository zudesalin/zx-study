/**
 * 向现有 build/bank.db 追加内置完整试卷示例（不重建题库，保留原题目 id）。
 * 运行：npm run seed:full-exam
 */
import Database from 'better-sqlite3'
import { join } from 'node:path'
import { seedBuiltInFullExam } from '../electron/db/seed/full-exam'

const OUT = join(process.cwd(), 'build', 'bank.db')
const db = new Database(OUT)
db.pragma('foreign_keys = ON')

const summary = seedBuiltInFullExam(db)
const maxQuestion = (db.prepare('SELECT MAX(id) AS id FROM question').get() as { id: number }).id
const paperQuestions = (
  db.prepare('SELECT COUNT(*) AS c, MIN(sort) AS minSort, MAX(sort) AS maxSort, SUM(score) AS sum FROM paper_question WHERE paper_id = ?').get(
    summary.paperId
  ) as { c: number; minSort: number; maxSort: number; sum: number }
)
const now = new Date().toISOString()
const version = now.slice(0, 19)
db.prepare("INSERT OR REPLACE INTO ref_meta(key, value) VALUES ('version', ?)").run(version)
db.prepare("INSERT OR REPLACE INTO ref_meta(key, value) VALUES ('built_at', ?)").run(now)
db.pragma('wal_checkpoint(TRUNCATE)')
db.close()

console.log('完整试卷示例已写入', {
  ...summary,
  maxQuestionId: maxQuestion,
  paperQuestions,
  bankVersion: version
})
