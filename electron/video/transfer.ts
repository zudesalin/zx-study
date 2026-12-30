import type { VideoRecord } from '../db/repositories/video.repo'
import { ValidationError } from '../errors'

export interface VideoTransferService {
  mode: 'electron' | 'web'
  importFromPath(id: number, sourcePath: string): Promise<VideoRecord>
}

let service: VideoTransferService = {
  mode: 'web',
  async importFromPath(): Promise<VideoRecord> {
    throw new ValidationError('网页端请直接在页面选择文件上传')
  }
}

export function setVideoTransferService(next: VideoTransferService): void {
  service = next
}

export function getVideoTransferService(): VideoTransferService {
  return service
}
