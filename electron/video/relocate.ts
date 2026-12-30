import {
  accessSync,
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  renameSync,
  statSync,
  unlinkSync
} from 'node:fs'
import { basename, dirname, isAbsolute, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { ValidationError } from '../errors'
import {
  findPathVideo,
  getVideo,
  updateVideoLocation,
  type VideoRecord
} from '../db/repositories/video.repo'
import { validateExternalVideoPath } from './source'
import {
  formatVideoLimit,
  getFileExtension,
  getVideoUploadConfig,
  getVideosDir,
  isValidVideoFileName,
  mimeTypeForExtension,
  readFileHeader,
  removeFileQuietly,
  validateVideoFileHeader,
  videoFilePath
} from './storage'

function logRelocate(message: string): void {
  console.log(`[video-relocate] ${new Date().toISOString()} ${message}`)
}

function isSamePath(a: string, b: string): boolean {
  if (process.platform === 'win32') return a.toLowerCase() === b.toLowerCase()
  return a === b
}

function permissionHint(): string {
  return '请检查目录权限；fnOS 应用写入 /vol1 等目录前需在「应用设置 → 可访问文件」中授权对应目录'
}

function mapFileSystemError(error: unknown, action: string): ValidationError {
  const code = (error as NodeJS.ErrnoException)?.code
  const detail = error instanceof Error && error.message ? error.message : String(error)
  if (code === 'EACCES' || code === 'EPERM') {
    return new ValidationError(`${action}失败：没有权限。${permissionHint()}`)
  }
  if (code === 'ENOENT') {
    return new ValidationError(`${action}失败：源文件或目标目录不存在，请检查路径`)
  }
  if (code === 'EEXIST') {
    return new ValidationError(`${action}失败：目标路径已存在，不能覆盖`)
  }
  if (code === 'ENOSPC') {
    return new ValidationError(`${action}失败：磁盘空间不足`)
  }
  if (code === 'EROFS') {
    return new ValidationError(`${action}失败：目标文件系统为只读`)
  }
  return new ValidationError(`${action}失败：${detail}`)
}

function rollbackLibraryMove(movedTo: string, original: string): void {
  try {
    if (existsSync(movedTo) && !existsSync(original)) {
      try {
        renameSync(movedTo, original)
      } catch {
        copyFileSync(movedTo, original)
        unlinkSync(movedTo)
      }
    }
  } catch {
    // 回滚尽力而为，不覆盖原始错误
  }
}

function moveLibraryFile(sourcePath: string, targetPath: string, sizeBytes: number): void {
  try {
    renameSync(sourcePath, targetPath)
    return
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code
    if (code !== 'EXDEV') {
      throw mapFileSystemError(error, '移动视频文件')
    }
  }
  // 跨磁盘/分区：先复制到目标目录临时文件，校验大小后再原子改名并删除原文件
  const tempTarget = resolve(
    dirname(targetPath),
    `.${basename(targetPath)}.${randomUUID()}.part`
  )
  try {
    copyFileSync(sourcePath, tempTarget)
    const copied = statSync(tempTarget)
    if (copied.size !== sizeBytes) {
      removeFileQuietly(tempTarget)
      throw new ValidationError('复制视频文件失败：复制后文件大小与原文件不一致')
    }
    renameSync(tempTarget, targetPath)
  } catch (error) {
    removeFileQuietly(tempTarget)
    if (error instanceof ValidationError) throw error
    throw mapFileSystemError(error, '复制移动视频文件')
  }
  try {
    unlinkSync(sourcePath)
  } catch (error) {
    removeFileQuietly(targetPath)
    throw mapFileSystemError(error, '删除原视频文件')
  }
}

/**
 * 更改视频文件位置：
 * - 库内文件（上传/抖音）：把实际文件移动到目标绝对路径（同盘 rename，跨盘 copy+rename），
 *   然后更新记录；目标在视频库根目录时保留为库内文件，否则转为绝对路径引用（保留原来源标记）。
 * - 引用/目录文件：只更新 external_path，移动磁盘文件由用户自行完成。
 * 操作不会删除学习进度，也不会重置时长。
 */
export function relocateVideoPath(id: number, targetPathRaw: string): VideoRecord {
  const current = getVideo(id)
  if (!current) throw new ValidationError('视频不存在')
  const raw = String(targetPathRaw ?? '').trim()
  if (!raw) throw new ValidationError('请填写新的文件路径')
  if (raw.includes('\0')) throw new ValidationError('目标路径不合法')
  if (!isAbsolute(raw)) {
    throw new ValidationError('目标路径必须是绝对路径（例如 /vol1/1000/videos/课程.mp4）')
  }
  const targetPath = resolve(raw)
  const originalPath = current.filePath

  logRelocate(
    `请求 id=${id} sourceType=${current.sourceType} origin=${current.origin} from=${originalPath ?? '无'} to=${targetPath}`
  )

  if (current.sourceType === 'path') {
    let validated
    try {
      validated = validateExternalVideoPath(targetPath)
    } catch (error) {
      const message = error instanceof Error ? error.message : '目标路径不合法'
      logRelocate(`失败 id=${id} ${message}`)
      throw new ValidationError(message)
    }
    const duplicate = findPathVideo(validated.path)
    if (duplicate && duplicate.id !== id) {
      const message = `该路径已被视频「${duplicate.title}」引用，不能重复设置`
      logRelocate(`失败 id=${id} ${message}`)
      throw new ValidationError(message)
    }
    if (originalPath && isSamePath(originalPath, validated.path)) {
      logRelocate(`无需修改 id=${id} 路径未变化`)
      return current
    }
    const updated = updateVideoLocation(id, {
      sourceType: 'path',
      fileName: null,
      externalPath: validated.path,
      originalName: validated.originalName,
      mimeType: validated.mimeType,
      sizeBytes: validated.sizeBytes
    })
    logRelocate(`成功 id=${id} mode=reference from=${originalPath ?? '无'} to=${validated.path}`)
    return updated
  }

  // 库内视频文件（source_type = file）
  if (!current.fileName) {
    throw new ValidationError('该视频没有库内文件，无法移动')
  }
  const sourcePath = videoFilePath(current.fileName)
  if (!existsSync(sourcePath)) {
    const message = `当前视频文件缺失，无法移动：${sourcePath}`
    logRelocate(`失败 id=${id} ${message}`)
    throw new ValidationError(message)
  }
  let sourceStat
  try {
    sourceStat = statSync(sourcePath)
  } catch (error) {
    throw mapFileSystemError(error, '读取原视频文件')
  }
  if (!sourceStat.isFile()) {
    throw new ValidationError('原视频路径不是普通文件，无法移动')
  }
  const config = getVideoUploadConfig()
  if (sourceStat.size > config.maxBytes) {
    throw new ValidationError(`视频文件过大，单个文件不能超过 ${formatVideoLimit(config.maxBytes)}`)
  }
  const ext = getFileExtension(targetPath)
  let header: Buffer
  try {
    header = readFileHeader(sourcePath, 16)
  } catch (error) {
    throw mapFileSystemError(error, '读取原视频文件')
  }
  try {
    validateVideoFileHeader(ext, header)
  } catch (error) {
    throw new ValidationError(error instanceof Error ? error.message : '目标文件格式不合法')
  }
  if (existsSync(targetPath)) {
    if (originalPath && isSamePath(originalPath, targetPath)) {
      logRelocate(`无需修改 id=${id} 路径未变化`)
      return current
    }
    const message = `目标文件已存在，不能覆盖：${targetPath}`
    logRelocate(`失败 id=${id} ${message}`)
    throw new ValidationError(message)
  }
  const targetParent = dirname(targetPath)
  if (existsSync(targetParent)) {
    let parentStat
    try {
      parentStat = statSync(targetParent)
    } catch (error) {
      throw mapFileSystemError(error, '读取目标目录')
    }
    if (!parentStat.isDirectory()) {
      throw new ValidationError('目标路径的父级不是文件夹，请填写包含文件名的完整路径')
    }
  } else {
    try {
      mkdirSync(targetParent, { recursive: true })
      logRelocate(`已创建目标目录 id=${id} dir=${targetParent}`)
    } catch (error) {
      throw mapFileSystemError(error, '创建目标目录')
    }
  }
  try {
    accessSync(targetParent, constants.W_OK)
  } catch (error) {
    throw mapFileSystemError(error, '检查目标目录写权限')
  }

  const existingPathRef = findPathVideo(targetPath)
  if (existingPathRef && existingPathRef.id !== id) {
    const message = `目标路径已被视频「${existingPathRef.title}」引用，不能覆盖`
    logRelocate(`失败 id=${id} ${message}`)
    throw new ValidationError(message)
  }

  try {
    moveLibraryFile(sourcePath, targetPath, sourceStat.size)
  } catch (error) {
    const message = error instanceof Error ? error.message : '移动视频文件失败'
    logRelocate(`失败 id=${id} ${message}`)
    throw error
  }

  const videosDir = resolve(getVideosDir())
  const insideLibrary = resolve(dirname(targetPath)) === videosDir && isValidVideoFileName(basename(targetPath))
  const mimeType = mimeTypeForExtension(ext)
  try {
    const updated = updateVideoLocation(id, {
      sourceType: insideLibrary ? 'file' : 'path',
      fileName: insideLibrary ? basename(targetPath) : null,
      externalPath: insideLibrary ? null : targetPath,
      originalName: basename(targetPath),
      mimeType,
      sizeBytes: sourceStat.size,
      origin: current.origin
    })
    logRelocate(
      `成功 id=${id} mode=${insideLibrary ? 'library' : 'external'} from=${sourcePath} to=${targetPath}`
    )
    return updated
  } catch (error) {
    rollbackLibraryMove(targetPath, sourcePath)
    logRelocate(`失败 id=${id} 更新数据库失败，已尝试回滚文件`)
    throw error
  }
}
