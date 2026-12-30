import { copyFile, stat } from 'node:fs/promises'
import { getVideo, type VideoRecord } from '../db/repositories/video.repo'
import { ValidationError } from '../errors'
import { commitImportedVideo } from './importer'
import {
  createTempVideoPath,
  getFileExtension,
  isSupportedVideoExtension,
  readFileHeader,
  removeFileQuietly,
  sanitizeOriginalName,
  validateVideoFileHeader,
  validateVideoSize
} from './storage'
import { describeExternalPathError } from './source'
import type { VideoTransferService } from './transfer'

/** Electron 主进程：接收渲染层拿到的本地文件路径，校验后复制到数据目录 videos/。 */
export function createElectronVideoTransferService(): VideoTransferService {
  return {
    mode: 'electron',
    async importFromPath(id: number, sourcePath: string): Promise<VideoRecord> {
      const raw = String(sourcePath ?? '').trim()
      if (!raw) throw new ValidationError('请选择视频文件')
      const video = getVideo(id)
      if (!video) throw new ValidationError('视频不存在')
      if (video.hasFile) throw new ValidationError('该视频已有文件，如需更换请先删除原文件')
      const originalName = sanitizeOriginalName(raw)
      const ext = getFileExtension(originalName)
      if (!isSupportedVideoExtension(ext)) {
        throw new ValidationError('仅支持 MP4、MOV、M4V 或 WebM 格式的视频')
      }
      let info
      try {
        info = await stat(raw)
      } catch (error) {
        throw new ValidationError(describeExternalPathError(error).message)
      }
      if (!info.isFile()) throw new ValidationError('所选路径不是视频文件')
      try {
        validateVideoSize(info.size)
      } catch (error) {
        throw new ValidationError(error instanceof Error ? error.message : '视频文件过大')
      }
      let header: Buffer
      try {
        header = readFileHeader(raw, 16)
      } catch (error) {
        throw new ValidationError(describeExternalPathError(error).message)
      }
      try {
        validateVideoFileHeader(ext, header)
      } catch (error) {
        throw new ValidationError(error instanceof Error ? error.message : '视频格式不合法')
      }
      const tempPath = createTempVideoPath()
      try {
        await copyFile(raw, tempPath)
      } catch (error) {
        removeFileQuietly(tempPath)
        throw new ValidationError(describeExternalPathError(error).message)
      }
      try {
        return commitImportedVideo(id, {
          tempPath,
          originalName,
          sizeBytes: info.size,
          header
        })
      } catch (error) {
        if (error instanceof ValidationError) throw error
        throw new ValidationError(error instanceof Error ? error.message : '导入视频失败')
      }
    }
  }
}
