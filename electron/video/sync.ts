import { accessSync, constants, readdirSync, statSync, type Dirent } from 'node:fs'
import { isAbsolute, join, resolve, sep } from 'node:path'
import { getDb } from '../db/connection'
import {
  absolutePathVideoMissingCheck,
  createScannedVideo,
  findPathVideo,
  setVideoMissing,
  updateScannedVideo
} from '../db/repositories/video.repo'
import { describeExternalPathError, validateExternalVideoPath } from './source'
import { getFileExtension, isSupportedVideoExtension, mimeTypeForFormat } from './storage'
import type {
  VideoScanIgnored,
  VideoScanMissing,
  VideoScanResult,
  VideoTerm
} from '../../shared/video'

const ROOT_DIRS_KEY = 'video_root_dirs'

const GRADE_ALIASES: Record<string, number> = {
  '1': 1,
  '一': 1,
  '一年级': 1,
  '1年级': 1,
  'g1': 1,
  '2': 2,
  '二': 2,
  '二年级': 2,
  '2年级': 2,
  'g2': 2,
  '3': 3,
  '三': 3,
  '三年级': 3,
  '3年级': 3,
  'g3': 3,
  '4': 4,
  '四': 4,
  '四年级': 4,
  '4年级': 4,
  'g4': 4,
  '5': 5,
  '五': 5,
  '五年级': 5,
  '5年级': 5,
  'g5': 5,
  '6': 6,
  '六': 6,
  '六年级': 6,
  '6年级': 6,
  'g6': 6
}

const TERM_ALIASES: Record<string, VideoTerm> = {
  '上册': 'first',
  '上学期': 'first',
  '上': 'first',
  '第一学期': 'first',
  '上期': 'first',
  'first': 'first',
  '下册': 'second',
  '下学期': 'second',
  '下': 'second',
  '第二学期': 'second',
  '下期': 'second',
  'second': 'second'
}

const SUBJECT_ALIASES: Record<string, string> = {
  '语文': '语文',
  '语文科': '语文',
  'chinese': '语文',
  'yuwen': '语文',
  '数学': '数学',
  '数学科': '数学',
  'math': '数学',
  'mathematics': '数学',
  'shuxue': '数学',
  '英语': '英语',
  '英语科': '英语',
  'english': '英语',
  'yingyu': '英语'
}

function normalizeKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, '')
}

export function resolveGradeFolder(name: string): number | null {
  return GRADE_ALIASES[normalizeKey(name)] ?? null
}

export function resolveTermFolder(name: string): VideoTerm | null {
  return TERM_ALIASES[normalizeKey(name)] ?? null
}

function resolveSubjectFolder(name: string): { id: number; name: string } | null {
  const subjectName = SUBJECT_ALIASES[normalizeKey(name)]
  if (!subjectName) return null
  const row = getDb().prepare('SELECT id, name FROM bank.subject WHERE name = ?').get(subjectName) as
    | { id: number; name: string }
    | undefined
  return row ?? null
}

export function parseScannedFileName(fileName: string): { title: string; sort: number } {
  const ext = getFileExtension(fileName)
  const base = ext ? fileName.slice(0, fileName.length - ext.length - 1) : fileName
  const match = /^(\d{1,4})[_\-\s]+(.+)$/.exec(base)
  if (match && match[2].trim()) {
    return { title: match[2].trim(), sort: Number(match[1]) }
  }
  const title = base.trim() || fileName
  return { title, sort: 0 }
}

/** 校验并规范化视频根目录；不合法时抛出带中文原因的 Error。 */
export function validateVideoRootDir(input: string): string {
  const raw = String(input ?? '').trim()
  if (!raw) throw new Error('视频根目录不能为空')
  if (raw.includes('\0')) throw new Error('视频根目录不合法')
  if (!isAbsolute(raw)) {
    throw new Error(`视频根目录必须是绝对路径：${raw}`)
  }
  const normalized = resolve(raw)
  let stat
  try {
    stat = statSync(normalized)
  } catch (error) {
    throw new Error(
      `无法访问视频根目录 ${raw}：${describeExternalPathError(error).message}`,
      { cause: error }
    )
  }
  if (!stat.isDirectory()) throw new Error(`视频根目录不是文件夹：${raw}`)
  try {
    accessSync(normalized, constants.R_OK)
  } catch (error) {
    throw new Error(`无法读取视频根目录 ${raw}：${describeExternalPathError(error).message}`, {
      cause: error
    })
  }
  return normalized
}

export function getVideoRootDirs(): string[] {
  const row = getDb().prepare('SELECT value FROM app_setting WHERE key = ?').get(ROOT_DIRS_KEY) as
    | { value: string }
    | undefined
  if (!row?.value) return []
  try {
    const parsed = JSON.parse(row.value) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is string => typeof item === 'string' && item.trim() !== '')
  } catch {
    return []
  }
}

export function saveVideoRootDirs(rootDirs: string[]): string[] {
  const unique: string[] = []
  for (const dir of rootDirs ?? []) {
    const raw = String(dir ?? '').trim()
    if (!raw) continue
    const normalized = validateVideoRootDir(raw)
    if (!unique.includes(normalized)) unique.push(normalized)
  }
  if (unique.length > 20) throw new Error('最多配置 20 个视频根目录')
  getDb()
    .prepare(
      `INSERT INTO app_setting(key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    )
    .run(ROOT_DIRS_KEY, JSON.stringify(unique))
  return unique
}

function readDirSorted(dir: string): Dirent[] {
  return readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
}

function isUnderRoot(target: string, root: string): boolean {
  const normalizedTarget = resolve(target)
  const normalizedRoot = resolve(root)
  return normalizedTarget === normalizedRoot || normalizedTarget.startsWith(normalizedRoot + sep)
}

function fileStillExists(target: string): boolean {
  try {
    accessSync(target, constants.F_OK)
    return true
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code
    return code !== 'ENOENT' && code !== 'ENOTDIR'
  }
}

/**
 * 扫描全部已配置的视频根目录：按 根目录/年级/册次/学科/文件名 自动收录或更新引用记录；
 * 已收录但文件消失的记录标记缺失并下架。
 */
export function scanVideoRootDirs(): VideoScanResult {
  const rootDirs = getVideoRootDirs()
  const ignored: VideoScanIgnored[] = []
  const errors: VideoScanResult['errors'] = []
  const missing: VideoScanMissing[] = []
  let added = 0
  let updated = 0
  let unchanged = 0

  for (const rawRoot of rootDirs) {
    let root: string
    try {
      root = validateVideoRootDir(rawRoot)
    } catch (error) {
      errors.push({ rootDir: rawRoot, message: error instanceof Error ? error.message : String(error) })
      continue
    }
    let gradeEntries: Dirent[]
    try {
      gradeEntries = readDirSorted(root)
    } catch (error) {
      errors.push({
        rootDir: rawRoot,
        message: `无法读取视频根目录 ${rawRoot}：${describeExternalPathError(error).message}`
      })
      continue
    }

    for (const gradeEntry of gradeEntries) {
      const gradePath = join(root, gradeEntry.name)
      if (!gradeEntry.isDirectory()) {
        ignored.push({
          path: gradePath,
          reason: '无法归属层级：需按 根目录/年级/册次/学科/文件名 组织'
        })
        continue
      }
      const grade = resolveGradeFolder(gradeEntry.name)
      if (grade === null) {
        ignored.push({
          path: gradePath,
          reason: `无法识别的年级文件夹「${gradeEntry.name}」（支持 一年级/一/1/1年级 等）`
        })
        continue
      }
      let termEntries: Dirent[]
      try {
        termEntries = readDirSorted(gradePath)
      } catch (error) {
        ignored.push({ path: gradePath, reason: `无法读取目录：${describeExternalPathError(error).message}` })
        continue
      }
      for (const termEntry of termEntries) {
        const termPath = join(gradePath, termEntry.name)
        if (!termEntry.isDirectory()) {
          ignored.push({ path: termPath, reason: '无法归属层级：缺少册次/学科文件夹' })
          continue
        }
        const term = resolveTermFolder(termEntry.name)
        if (term === null) {
          ignored.push({
            path: termPath,
            reason: `无法识别的册次文件夹「${termEntry.name}」（支持 上册/上/上学期/第一学期 与 下册/下/下学期/第二学期）`
          })
          continue
        }
        let subjectEntries: Dirent[]
        try {
          subjectEntries = readDirSorted(termPath)
        } catch (error) {
          ignored.push({ path: termPath, reason: `无法读取目录：${describeExternalPathError(error).message}` })
          continue
        }
        for (const subjectEntry of subjectEntries) {
          const subjectPath = join(termPath, subjectEntry.name)
          if (!subjectEntry.isDirectory()) {
            ignored.push({ path: subjectPath, reason: '无法归属层级：缺小学科文件夹' })
            continue
          }
          const subject = resolveSubjectFolder(subjectEntry.name)
          if (!subject) {
            ignored.push({
              path: subjectPath,
              reason: `无法识别的学科文件夹「${subjectEntry.name}」（支持 语文/数学/英语）`
            })
            continue
          }
          let files: Dirent[]
          try {
            files = readDirSorted(subjectPath)
          } catch (error) {
            ignored.push({ path: subjectPath, reason: `无法读取目录：${describeExternalPathError(error).message}` })
            continue
          }
          for (const fileEntry of files) {
            const filePath = join(subjectPath, fileEntry.name)
            if (fileEntry.isDirectory()) {
              ignored.push({
                path: filePath,
                reason: '层级过深：仅支持 根目录/年级/册次/学科/文件名'
              })
              continue
            }
            if (!fileEntry.isFile()) continue
            const ext = getFileExtension(fileEntry.name)
            if (!isSupportedVideoExtension(ext)) {
              ignored.push({ path: filePath, reason: '不支持的格式：仅支持 MP4、MOV、M4V 或 WebM 视频' })
              continue
            }
            let validated
            try {
              validated = validateExternalVideoPath(filePath)
            } catch (error) {
              ignored.push({
                path: filePath,
                reason: error instanceof Error ? error.message : String(error)
              })
              continue
            }
            const absolutePath = resolve(validated.path)
            const parsed = parseScannedFileName(fileEntry.name)
            const existing = findPathVideo(absolutePath)
            if (existing) {
              const oldParsed = existing.originalName
                ? parseScannedFileName(existing.originalName)
                : { title: '', sort: 0 }
              const autoTitle = existing.title === oldParsed.title
              const nextInput = {
                title: autoTitle ? parsed.title : existing.title,
                sort: autoTitle ? parsed.sort : existing.sort,
                subjectId: subject.id,
                grade,
                term,
                externalPath: absolutePath,
                originalName: fileEntry.name,
                mimeType: mimeTypeForFormat(validated.format),
                sizeBytes: validated.sizeBytes
              }
              const changed =
                nextInput.title !== existing.title ||
                nextInput.sort !== existing.sort ||
                nextInput.subjectId !== existing.subjectId ||
                nextInput.grade !== existing.grade ||
                nextInput.term !== existing.term ||
                nextInput.originalName !== existing.originalName ||
                nextInput.mimeType !== existing.mimeType ||
                nextInput.sizeBytes !== existing.sizeBytes ||
                existing.missing ||
                existing.sourceType !== 'path'
              if (changed) {
                updateScannedVideo(existing.id, nextInput)
                updated += 1
              } else {
                unchanged += 1
              }
            } else {
              createScannedVideo({
                title: parsed.title,
                sort: parsed.sort,
                subjectId: subject.id,
                grade,
                term,
                externalPath: absolutePath,
                originalName: fileEntry.name,
                mimeType: mimeTypeForFormat(validated.format),
                sizeBytes: validated.sizeBytes
              })
              added += 1
            }
          }
        }
      }
    }
  }

  // 文件被删除时标记缺失并下架（仅记录本次新发现缺失的条目用于提示）
  for (const record of absolutePathVideoMissingCheck()) {
    const exists = fileStillExists(record.externalPath)
    if (!exists) {
      if (!record.missing) {
        setVideoMissing(record.id, true)
        missing.push({ id: record.id, title: record.title, externalPath: record.externalPath })
      }
    } else if (record.missing) {
      setVideoMissing(record.id, false)
    }
  }

  return {
    scannedAt: new Date().toISOString(),
    rootDirs,
    added,
    updated,
    unchanged,
    ignored,
    errors,
    missing
  }
}

export function isPathUnderRoot(target: string, root: string): boolean {
  return isUnderRoot(target, root)
}
