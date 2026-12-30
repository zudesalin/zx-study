import { renameSync } from 'node:fs'
import {
  createVideoFileName,
  ensureVideoDirs,
  getFileExtension,
  mimeTypeForFormat,
  removeFileQuietly,
  sanitizeOriginalName,
  validateVideoFileHeader,
  validateVideoSize,
  videoFilePath
} from './storage'
import { getVideo, setVideoFile, type VideoRecord } from '../db/repositories/video.repo'
import { ValidationError } from '../errors'

export interface ImportedVideoSource {
  tempPath: string
  originalName: string
  sizeBytes: number
  header: Buffer
}

/**
 * 提交已写入临时目录的视频文件：校验扩展名/魔数/大小，移入 videos/ 根目录并更新元数据。
 * 任一步失败都会清理临时文件，不留下半截文件。
 */
export function commitImportedVideo(videoId: number, source: ImportedVideoSource): VideoRecord {
  let moved = false
  try {
    const video = getVideo(videoId)
    if (!video) throw new ValidationError('视频不存在')
    if (video.hasFile) throw new ValidationError('该视频已有文件，如需更换请先删除原文件')
    const originalName = sanitizeOriginalName(source.originalName)
    const ext = getFileExtension(originalName)
    validateVideoFileHeader(ext, source.header)
    validateVideoSize(source.sizeBytes)
    const format = ext === 'webm' ? 'webm' : 'mp4'
    ensureVideoDirs()
    const fileName = createVideoFileName(format)
    const finalPath = videoFilePath(fileName)
    renameSync(source.tempPath, finalPath)
    moved = true
    try {
      return setVideoFile(videoId, {
        fileName,
        originalName,
        mimeType: mimeTypeForFormat(format),
        sizeBytes: source.sizeBytes
      })
    } catch (error) {
      removeFileQuietly(finalPath)
      throw error
    }
  } catch (error) {
    if (!moved) removeFileQuietly(source.tempPath)
    throw error
  }
}
