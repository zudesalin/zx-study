export type VideoTerm = 'first' | 'second'
export type VideoStatus = 'published' | 'draft'
export type VideoSourceType = 'file' | 'path'
export type VideoOrigin = 'local' | 'douyin' | 'reference' | 'scan'

export const VIDEO_TERM_LABELS: Record<VideoTerm, string> = {
  first: '上册',
  second: '下册'
}

export const VIDEO_TERMS: VideoTerm[] = ['first', 'second']
export const VIDEO_GRADES = [1, 2, 3, 4, 5, 6]
export const DEFAULT_VIDEO_MAX_MB = 2048
export const VIDEO_ACCEPT_EXTENSIONS = ['mp4', 'mov', 'm4v', 'webm']
export const VIDEO_ACCEPT_MIME_TYPES = ['video/mp4', 'video/quicktime', 'video/x-m4v', 'video/webm']

export interface VideoAdminItem {
  id: number
  title: string
  subjectId: number
  subjectName: string
  grade: number
  term: VideoTerm
  sort: number
  status: VideoStatus
  sourceType: VideoSourceType
  origin: VideoOrigin
  author: string | null
  /** 实际文件路径：本地/抖音为视频库绝对路径，引用/目录为 external_path；缺失时仍尽量显示原路径 */
  filePath: string | null
  missing: boolean
  description: string | null
  externalPath: string | null
  originalName: string | null
  mimeType: string | null
  sizeBytes: number
  durationSec: number | null
  hasFile: boolean
  createdAt: string
  updatedAt: string
}

export interface VideoSummary {
  id: number
  title: string
  subjectId: number
  subjectName: string
  grade: number
  term: VideoTerm
  sort: number
  description: string | null
  durationSec: number | null
  positionSec: number
  completed: boolean
}

export interface VideoPlayInfo {
  src: string
  video: VideoSummary
}

export interface VideoAdminAuthResult {
  token: string
  expiresAt: number
  maxBytes: number
  maxMb: number
}

export interface VideoAdminConfig {
  maxBytes: number
  maxMb: number
  acceptExtensions: string[]
  acceptMimeTypes: string[]
}

export interface VideoProgressResult {
  videoId: number
  positionSec: number
  durationSec: number | null
  completed: boolean
}

export interface VideoDirectorySettings {
  rootDirs: string[]
}

export interface VideoScanIgnored {
  path: string
  reason: string
}

export interface VideoScanError {
  rootDir: string
  message: string
}

export interface VideoScanMissing {
  id: number
  title: string
  externalPath: string
}

export interface VideoScanResult {
  scannedAt: string
  rootDirs: string[]
  added: number
  updated: number
  unchanged: number
  ignored: VideoScanIgnored[]
  errors: VideoScanError[]
  missing: VideoScanMissing[]
}

export interface VideoAdminListFilter {
  grade?: number
  term?: VideoTerm
  subjectId?: number
  status?: VideoStatus
}

export interface VideoInput {
  title: string
  subjectId: number
  grade: number
  term: VideoTerm
  sort?: number
  description?: string | null
}

export function formatVideoDuration(seconds: number | null | undefined): string {
  const total = Number(seconds)
  if (!Number.isFinite(total) || total <= 0) return '--:--'
  const whole = Math.floor(total)
  const minutes = Math.floor(whole / 60)
  const rest = whole % 60
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
}

export function formatVideoSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB'
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
