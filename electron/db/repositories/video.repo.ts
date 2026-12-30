import { getDb } from '../connection'
import { ValidationError } from '../../errors'
import { videoFilePath } from '../../video/storage'
import type {
  VideoAdminItem,
  VideoAdminListFilter,
  VideoInput,
  VideoOrigin,
  VideoProgressResult,
  VideoSourceType,
  VideoStatus,
  VideoSummary,
  VideoTerm
} from '../../../shared/video'

interface VideoRow {
  id: number
  title: string
  subject_id: number
  subject_name: string | null
  grade: number
  term: VideoTerm
  sort: number
  status: VideoStatus
  source_type: VideoSourceType
  origin: VideoOrigin | null
  author: string | null
  missing: number
  description: string | null
  file_name: string | null
  external_path: string | null
  original_name: string | null
  mime_type: string | null
  size_bytes: number
  duration_sec: number | null
  created_at: string
  updated_at: string
}

interface StudentVideoRow extends VideoRow {
  position_sec: number
  completed: number
}

export interface VideoRecord extends VideoAdminItem {
  fileName: string | null
}

export type CreateVideoInput = VideoInput

const VIDEO_SELECT = `
  SELECT v.*, s.name AS subject_name
  FROM video v
  LEFT JOIN bank.subject s ON s.id = v.subject_id
`

function mapAdmin(row: VideoRow): VideoRecord {
  const hasFile =
    row.source_type === 'path' ? Boolean(row.external_path) : Boolean(row.file_name)
  const origin: VideoOrigin =
    row.origin === 'douyin' || row.origin === 'reference' || row.origin === 'scan'
      ? row.origin
      : 'local'
  let filePath: string | null = null
  if (row.source_type === 'path') {
    filePath = row.external_path || null
  } else if (row.file_name) {
    try {
      filePath = videoFilePath(row.file_name)
    } catch {
      filePath = null
    }
  }
  return {
    id: row.id,
    title: row.title,
    subjectId: row.subject_id,
    subjectName: row.subject_name || '',
    grade: row.grade,
    term: row.term,
    sort: row.sort,
    status: row.status,
    sourceType: row.source_type,
    origin,
    author: row.author,
    filePath,
    missing: Boolean(row.missing),
    description: row.description,
    externalPath: row.external_path,
    originalName: row.original_name,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    durationSec: row.duration_sec,
    hasFile,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    fileName: row.file_name
  }
}

function mapSummary(row: StudentVideoRow): VideoSummary {
  return {
    id: row.id,
    title: row.title,
    subjectId: row.subject_id,
    subjectName: row.subject_name || '',
    grade: row.grade,
    term: row.term,
    sort: row.sort,
    description: row.description,
    durationSec: row.duration_sec,
    positionSec: row.position_sec,
    completed: Boolean(row.completed)
  }
}

function assertSubject(subjectId: number): void {
  const row = getDb().prepare('SELECT id FROM bank.subject WHERE id = ?').get(subjectId)
  if (!row) throw new ValidationError('学科不存在')
}

function getRow(id: number): VideoRow | undefined {
  return getDb().prepare(`${VIDEO_SELECT} WHERE v.id = ?`).get(id) as VideoRow | undefined
}

export function getVideo(id: number): VideoRecord | null {
  if (!Number.isInteger(id) || id <= 0) return null
  const row = getRow(id)
  return row ? mapAdmin(row) : null
}

/** 标记视频来源（本地上传 / 抖音链接）与作者，供家长端列表展示。 */
export function setVideoOrigin(
  id: number,
  origin: VideoOrigin,
  author: string | null = null
): VideoRecord {
  const db = getDb()
  db.prepare(
    "UPDATE video SET origin = ?, author = ?, updated_at = datetime('now','localtime') WHERE id = ?"
  ).run(origin, author, id)
  const updated = getVideo(id)
  if (!updated) throw new ValidationError('视频不存在')
  return updated
}

export function createVideo(input: CreateVideoInput): VideoRecord {
  const title = String(input.title ?? '').trim()
  if (!title) throw new ValidationError('请填写视频标题')
  if (!Number.isInteger(input.grade) || input.grade < 1 || input.grade > 6) {
    throw new ValidationError('年级不合法')
  }
  if (input.term !== 'first' && input.term !== 'second') {
    throw new ValidationError('册次不合法')
  }
  assertSubject(input.subjectId)
  const sort = Number.isFinite(input.sort) ? Math.trunc(Number(input.sort)) : 0
  const description = input.description?.trim() ? input.description.trim() : null
  const result = getDb()
    .prepare(
      `INSERT INTO video(title, subject_id, grade, term, sort, status, description)
       VALUES (?, ?, ?, ?, ?, 'published', ?)`
    )
    .run(title, input.subjectId, input.grade, input.term, sort, description)
  return getVideo(Number(result.lastInsertRowid))!
}

export function updateVideo(id: number, input: CreateVideoInput): VideoRecord {
  const current = getVideo(id)
  if (!current) throw new ValidationError('视频不存在')
  const title = String(input.title ?? '').trim()
  if (!title) throw new ValidationError('请填写视频标题')
  if (!Number.isInteger(input.grade) || input.grade < 1 || input.grade > 6) {
    throw new ValidationError('年级不合法')
  }
  if (input.term !== 'first' && input.term !== 'second') {
    throw new ValidationError('册次不合法')
  }
  assertSubject(input.subjectId)
  const sort = Number.isFinite(input.sort) ? Math.trunc(Number(input.sort)) : 0
  const description = input.description?.trim() ? input.description.trim() : null
  getDb()
    .prepare(
      `UPDATE video SET title = ?, subject_id = ?, grade = ?, term = ?, sort = ?, description = ?,
       updated_at = datetime('now','localtime') WHERE id = ?`
    )
    .run(title, input.subjectId, input.grade, input.term, sort, description, id)
  return getVideo(id)!
}

export function setVideoStatus(id: number, status: VideoStatus): VideoRecord {
  if (status !== 'published' && status !== 'draft') throw new ValidationError('状态不合法')
  const current = getVideo(id)
  if (!current) throw new ValidationError('视频不存在')
  if (status === 'published' && current.missing) {
    throw new ValidationError('视频文件缺失，无法上架，请先修复文件并重新扫描目录')
  }
  getDb()
    .prepare("UPDATE video SET status = ?, updated_at = datetime('now','localtime') WHERE id = ?")
    .run(status, id)
  return getVideo(id)!
}

export function setVideoFile(
  id: number,
  file: { fileName: string; originalName: string; mimeType: string; sizeBytes: number }
): VideoRecord {
  const current = getVideo(id)
  if (!current) throw new ValidationError('视频不存在')
  if (current.hasFile) throw new ValidationError('该视频已有文件，如需更换请先删除原文件')
  const db = getDb()
  const run = db.transaction(() => {
    db.prepare(
      `UPDATE video SET source_type = 'file', file_name = ?, external_path = NULL, missing = 0,
         original_name = ?, mime_type = ?, size_bytes = ?, updated_at = datetime('now','localtime')
       WHERE id = ?`
    ).run(file.fileName, file.originalName, file.mimeType, file.sizeBytes, id)
    db.prepare('DELETE FROM video_progress WHERE video_id = ?').run(id)
  })
  run()
  return getVideo(id)!
}

export function setVideoPath(
  id: number,
  file: { externalPath: string; originalName: string; mimeType: string; sizeBytes: number }
): VideoRecord {
  const current = getVideo(id)
  if (!current) throw new ValidationError('视频不存在')
  const db = getDb()
  const run = db.transaction(() => {
    db.prepare(
      `UPDATE video SET source_type = 'path', file_name = NULL, external_path = ?, missing = 0,
         original_name = ?, mime_type = ?, size_bytes = ?, duration_sec = NULL, origin = 'reference',
         updated_at = datetime('now','localtime')
       WHERE id = ?`
    ).run(file.externalPath, file.originalName, file.mimeType, file.sizeBytes, id)
    db.prepare('DELETE FROM video_progress WHERE video_id = ?').run(id)
  })
  run()
  return getVideo(id)!
}

export interface VideoLocationUpdate {
  sourceType: VideoSourceType
  fileName: string | null
  externalPath: string | null
  originalName: string
  mimeType: string
  sizeBytes: number
  origin?: VideoOrigin
}

/**
 * 移动/更改视频文件位置后更新记录：不重置时长与学习进度，播放进度保持不变。
 */
export function updateVideoLocation(id: number, location: VideoLocationUpdate): VideoRecord {
  const current = getVideo(id)
  if (!current) throw new ValidationError('视频不存在')
  getDb()
    .prepare(
      `UPDATE video SET source_type = ?, file_name = ?, external_path = ?, missing = 0,
         original_name = ?, mime_type = ?, size_bytes = ?, origin = COALESCE(?, origin),
         updated_at = datetime('now','localtime')
       WHERE id = ?`
    )
    .run(
      location.sourceType,
      location.fileName,
      location.externalPath,
      location.originalName,
      location.mimeType,
      location.sizeBytes,
      location.origin ?? null,
      id
    )
  return getVideo(id)!
}

export function setVideoDuration(id: number, durationSec: number | null | undefined): VideoRecord {
  const current = getVideo(id)
  if (!current) throw new ValidationError('视频不存在')
  const value =
    typeof durationSec === 'number' && Number.isFinite(durationSec) && durationSec > 0
      ? durationSec
      : null
  getDb()
    .prepare(
      "UPDATE video SET duration_sec = ?, updated_at = datetime('now','localtime') WHERE id = ?"
    )
    .run(value, id)
  return getVideo(id)!
}

export function deleteVideo(id: number): {
  deleted: boolean
  fileName: string | null
  externalPath: string | null
  sourceType: VideoSourceType
} {
  const current = getVideo(id)
  if (!current) throw new ValidationError('视频不存在')
  getDb().prepare('DELETE FROM video WHERE id = ?').run(id)
  return {
    deleted: true,
    fileName: current.fileName,
    externalPath: current.externalPath,
    sourceType: current.sourceType
  }
}

export function listAdminVideos(filter: VideoAdminListFilter = {}): VideoRecord[] {
  const where: string[] = []
  const params: unknown[] = []
  if (filter.grade !== undefined) {
    where.push('v.grade = ?')
    params.push(filter.grade)
  }
  if (filter.term !== undefined) {
    where.push('v.term = ?')
    params.push(filter.term)
  }
  if (filter.subjectId !== undefined) {
    where.push('v.subject_id = ?')
    params.push(filter.subjectId)
  }
  if (filter.status !== undefined) {
    where.push('v.status = ?')
    params.push(filter.status)
  }
  const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''
  const rows = getDb()
    .prepare(`${VIDEO_SELECT} ${clause} ORDER BY v.grade ASC, v.term ASC, v.sort ASC, v.id ASC`)
    .all(...params) as VideoRow[]
  return rows.map(mapAdmin)
}

function studentSelect(): string {
  return `
    SELECT v.*, s.name AS subject_name,
           COALESCE(p.position_sec, 0) AS position_sec,
           COALESCE(p.completed, 0) AS completed
    FROM video v
    LEFT JOIN video_progress p ON p.video_id = v.id AND p.user_id = ?
    LEFT JOIN bank.subject s ON s.id = v.subject_id
  `
}

const STUDENT_VISIBLE = `
  v.status = 'published' AND v.missing = 0 AND (
    (v.source_type = 'file' AND v.file_name IS NOT NULL AND v.file_name <> '') OR
    (v.source_type = 'path' AND v.external_path IS NOT NULL AND v.external_path <> '')
  )
`

export function listStudentVideos(input: {
  userId: number
  grade: number
  term: VideoTerm
  subjectId?: number
}): VideoSummary[] {
  const params: unknown[] = [input.userId, input.grade, input.term]
  let subjectClause = ''
  if (input.subjectId !== undefined) {
    subjectClause = ' AND v.subject_id = ?'
    params.push(input.subjectId)
  }
  const rows = getDb()
    .prepare(
      `${studentSelect()}
       WHERE ${STUDENT_VISIBLE} AND v.grade = ? AND v.term = ?${subjectClause}
       ORDER BY v.sort ASC, v.id ASC`
    )
    .all(...params) as StudentVideoRow[]
  return rows.map(mapSummary)
}

export function getStudentVideo(userId: number, videoId: number): VideoSummary | null {
  const row = getDb()
    .prepare(`${studentSelect()} WHERE v.id = ? AND ${STUDENT_VISIBLE}`)
    .get(userId, videoId) as StudentVideoRow | undefined
  return row ? mapSummary(row) : null
}

export function saveVideoProgress(input: {
  userId: number
  videoId: number
  positionSec: number
  durationSec?: number | null
}): VideoProgressResult {
  const db = getDb()
  const user = db.prepare('SELECT id FROM user WHERE id = ?').get(input.userId)
  if (!user) throw new ValidationError('用户不存在')
  const video = getVideo(input.videoId)
  if (!video) throw new ValidationError('视频不存在')
  if (!Number.isFinite(input.positionSec) || input.positionSec < 0) {
    throw new ValidationError('播放进度不合法')
  }
  const duration =
    typeof input.durationSec === 'number' && Number.isFinite(input.durationSec) && input.durationSec > 0
      ? input.durationSec
      : video.durationSec && video.durationSec > 0
        ? video.durationSec
        : null
  let position = Math.max(0, input.positionSec)
  if (duration !== null) position = Math.min(position, duration)
  const existing = db
    .prepare('SELECT position_sec, completed FROM video_progress WHERE user_id = ? AND video_id = ?')
    .get(input.userId, input.videoId) as { position_sec: number; completed: number } | undefined
  // 距离结尾 5 秒内视为完成，但短视频最多按 10% 尾段计算，避免 4 秒视频播到一半就完成
  const remainingThreshold = duration !== null ? Math.min(5, duration * 0.1) : 0
  const reachedEnd = duration !== null && duration - position <= remainingThreshold
  const completed = Boolean(existing?.completed) || reachedEnd ? 1 : 0
  db.prepare(
    `INSERT INTO video_progress(user_id, video_id, position_sec, duration_sec, completed, updated_at)
     VALUES (?, ?, ?, ?, ?, datetime('now','localtime'))
     ON CONFLICT(user_id, video_id) DO UPDATE SET
       position_sec = excluded.position_sec,
       duration_sec = COALESCE(excluded.duration_sec, video_progress.duration_sec),
       completed = MAX(video_progress.completed, excluded.completed),
       updated_at = datetime('now','localtime')`
  ).run(input.userId, input.videoId, position, duration, completed)
  if (duration !== null && (!video.durationSec || video.durationSec <= 0)) {
    db.prepare('UPDATE video SET duration_sec = ? WHERE id = ?').run(duration, input.videoId)
  }
  return {
    videoId: input.videoId,
    positionSec: position,
    durationSec: duration,
    completed: Boolean(completed)
  }
}

export function resetVideoProgress(videoId: number): void {
  getDb().prepare('DELETE FROM video_progress WHERE video_id = ?').run(videoId)
}

export function findPathVideo(externalPath: string): VideoRecord | null {
  const row = getDb()
    .prepare(`${VIDEO_SELECT} WHERE v.source_type = 'path' AND v.external_path = ?`)
    .get(externalPath) as VideoRow | undefined
  return row ? mapAdmin(row) : null
}

export function setVideoMissing(id: number, missing: boolean): VideoRecord {
  const current = getVideo(id)
  if (!current) throw new ValidationError('视频不存在')
  if (missing) {
    getDb()
      .prepare(
        `UPDATE video SET missing = 1,
           status = CASE WHEN status = 'published' THEN 'draft' ELSE status END,
           updated_at = datetime('now','localtime')
         WHERE id = ?`
      )
      .run(id)
  } else {
    getDb()
      .prepare("UPDATE video SET missing = 0, updated_at = datetime('now','localtime') WHERE id = ?")
      .run(id)
  }
  return getVideo(id)!
}

export interface ScannedVideoInput {
  title: string
  subjectId: number
  grade: number
  term: VideoTerm
  sort: number
  externalPath: string
  originalName: string
  mimeType: string
  sizeBytes: number
}

export function createScannedVideo(input: ScannedVideoInput): VideoRecord {
  const result = getDb()
    .prepare(
      `INSERT INTO video(title, subject_id, grade, term, sort, status, source_type, origin,
         external_path, original_name, mime_type, size_bytes, missing)
       VALUES (?, ?, ?, ?, ?, 'published', 'path', 'scan', ?, ?, ?, ?, 0)`
    )
    .run(
      input.title,
      input.subjectId,
      input.grade,
      input.term,
      input.sort,
      input.externalPath,
      input.originalName,
      input.mimeType,
      input.sizeBytes
    )
  return getVideo(Number(result.lastInsertRowid))!
}

export function updateScannedVideo(id: number, input: ScannedVideoInput): VideoRecord {
  const current = getVideo(id)
  if (!current) throw new ValidationError('视频不存在')
  getDb()
    .prepare(
      `UPDATE video SET title = ?, subject_id = ?, grade = ?, term = ?, sort = ?,
         source_type = 'path', file_name = NULL, external_path = ?, original_name = ?,
         mime_type = ?, size_bytes = ?, missing = 0, origin = 'scan',
         updated_at = datetime('now','localtime')
       WHERE id = ?`
    )
    .run(
      input.title,
      input.subjectId,
      input.grade,
      input.term,
      input.sort,
      input.externalPath,
      input.originalName,
      input.mimeType,
      input.sizeBytes,
      id
    )
  return getVideo(id)!
}

export function absolutePathVideoMissingCheck(): Array<{
  id: number
  title: string
  externalPath: string
  missing: boolean
}> {
  const rows = getDb()
    .prepare(
      "SELECT id, title, external_path AS externalPath, missing FROM video WHERE source_type = 'path' AND external_path IS NOT NULL"
    )
    .all() as Array<{ id: number; title: string; externalPath: string; missing: number }>
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    externalPath: row.externalPath,
    missing: Boolean(row.missing)
  }))
}
