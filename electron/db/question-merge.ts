/**
 * 可用题库的合并视图（子查询）：
 * - bank.question 原题，叠加 user_question 中 source_bank_id 的修改副本，排除 bank_question_hidden 隐藏题；
 * - user_question 中家长新增题（未删除、非修改副本），对外 id 偏移到 USER_QUESTION_ID_BASE。
 * 同时输出 origin（bank / override / user）与 fingerprint，供筛选与查重使用。
 *
 * 注意：SQLite 视图不能跨 attached database，因此以子查询片段复用。
 * 所有 ID 常量直接写字面量，避免调用方额外绑定参数。
 */
import { USER_QUESTION_ID_BASE } from '../../shared/constants'

const CASE_OVERRIDE = (column: string): string =>
  `CASE WHEN uq.id IS NOT NULL THEN uq.${column} ELSE bq.${column} END AS ${column}`

const OVERRIDE_COLUMNS = [
  'subject_id',
  'stage',
  'grade',
  'knowledge_id',
  'type',
  'difficulty',
  'stem',
  'options',
  'answer',
  'solution',
  'score',
  'source',
  'fingerprint'
]
  .map(CASE_OVERRIDE)
  .join(',\n         ')

export const EFFECTIVE_QUESTION_SQL = `
  SELECT bq.id AS id,
         ${OVERRIDE_COLUMNS},
         CASE WHEN uq.id IS NOT NULL THEN 'override' ELSE 'bank' END AS origin
  FROM bank.question bq
  LEFT JOIN user_question uq
    ON uq.source_bank_id = bq.id AND uq.deleted_at IS NULL
  WHERE NOT EXISTS (
    SELECT 1 FROM bank_question_hidden h WHERE h.bank_id = bq.id
  )
  UNION ALL
  SELECT uq.id + ${USER_QUESTION_ID_BASE} AS id,
         uq.subject_id, uq.stage, uq.grade, uq.knowledge_id, uq.type, uq.difficulty,
         uq.stem, uq.options, uq.answer, uq.solution, uq.score, uq.source, uq.fingerprint,
         'user' AS origin
  FROM user_question uq
  WHERE uq.deleted_at IS NULL AND uq.source_bank_id IS NULL
`
