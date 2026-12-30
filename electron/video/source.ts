import { accessSync, constants, statSync } from 'node:fs'
import { basename, isAbsolute } from 'node:path'
import {
  getFileExtension,
  isSupportedVideoExtension,
  mimeTypeForExtension,
  mimeTypeForFormat,
  readFileHeader,
  validateVideoFileHeader,
  validateVideoSize,
  videoFilePath,
  type VideoFormat
} from './storage'

export interface ValidatedVideoPath {
  path: string
  format: VideoFormat
  mimeType: string
  sizeBytes: number
  originalName: string
}

export interface VideoSourceRecord {
  sourceType: string
  fileName: string | null
  externalPath: string | null
  mimeType: string | null
}

export function describeExternalPathError(error: unknown): Error {
  const code = (error as NodeJS.ErrnoException)?.code
  if (code === 'EACCES' || code === 'EPERM') {
    return new Error(
      '没有权限读取该路径，请在 fnOS 的应用设置中为本应用开启“可访问文件”授权（或检查文件权限）后重试'
    )
  }
  if (code === 'ENOENT') {
    return new Error('路径不存在，请检查文件是否已放到该位置')
  }
  return new Error('无法读取该路径，请检查路径是否正确以及是否有读取权限')
}

/** 校验引用的外部视频路径：绝对路径、存在、普通文件、大小/扩展名/魔数合法、可读。 */
export function validateExternalVideoPath(input: string): ValidatedVideoPath {
  const raw = String(input ?? '').trim()
  if (!raw) throw new Error('请填写视频文件的绝对路径')
  if (raw.includes('\0')) throw new Error('路径不合法')
  if (!isAbsolute(raw)) {
    throw new Error('请填写视频文件的绝对路径（例如 /vol1/1000/videos/xxx.mp4）')
  }
  let stat
  try {
    stat = statSync(raw)
  } catch (error) {
    throw describeExternalPathError(error)
  }
  if (!stat.isFile()) throw new Error('该路径不是视频文件')
  const ext = getFileExtension(raw)
  if (!isSupportedVideoExtension(ext)) {
    throw new Error('仅支持 MP4、MOV、M4V 或 WebM 格式的视频')
  }
  validateVideoSize(stat.size)
  let header: Buffer
  try {
    header = readFileHeader(raw, 16)
  } catch (error) {
    throw describeExternalPathError(error)
  }
  const format = validateVideoFileHeader(ext, header)
  try {
    accessSync(raw, constants.R_OK)
  } catch (error) {
    throw describeExternalPathError(error)
  }
  return {
    path: raw,
    format,
    mimeType: mimeTypeForFormat(format),
    sizeBytes: stat.size,
    originalName: basename(raw)
  }
}

/** 播放时把视频记录解析为磁盘文件路径，并在权限/缺失时抛出明确中文错误。 */
export function resolveVideoSource(video: VideoSourceRecord): {
  filePath: string
  mimeType: string
} {
  if (video.sourceType === 'path') {
    const target = String(video.externalPath ?? '').trim()
    if (!target) throw new Error('引用的视频路径为空，请在家长端重新设置')
    let stat
    try {
      stat = statSync(target)
      accessSync(target, constants.R_OK)
    } catch (error) {
      const code = (error as NodeJS.ErrnoException)?.code
      if (code === 'EACCES' || code === 'EPERM') {
        throw new Error(
          '无权读取引用的视频文件，请在 fnOS 应用设置中为本应用开启“可访问文件”授权后重试',
          { cause: error }
        )
      }
      if (code === 'ENOENT') {
        throw new Error('引用的视频文件不存在，请检查 NAS 上的文件是否被移动或删除', { cause: error })
      }
      throw new Error('无法读取引用的视频文件，请检查路径与读取权限', { cause: error })
    }
    if (!stat.isFile()) throw new Error('引用的路径不是视频文件')
    return {
      filePath: target,
      mimeType: video.mimeType || mimeTypeForExtension(getFileExtension(target))
    }
  }
  if (!video.fileName) throw new Error('视频文件尚未上传')
  const filePath = videoFilePath(video.fileName)
  try {
    const stat = statSync(filePath)
    if (!stat.isFile()) {
      throw Object.assign(new Error('not a file'), { code: 'ENOENT' })
    }
    accessSync(filePath, constants.R_OK)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code
    if (code === 'EACCES' || code === 'EPERM') {
      throw new Error('无权读取视频文件，请检查数据目录 videos/ 的文件权限', { cause: error })
    }
    throw new Error('视频文件缺失，请联系家长重新上传', { cause: error })
  }
  return {
    filePath,
    mimeType: video.mimeType || 'video/mp4'
  }
}

