import {
  closeSync,
  createReadStream,
  existsSync,
  mkdirSync,
  openSync,
  readSync,
  statSync,
  unlinkSync
} from 'node:fs'
import type { Readable } from 'node:stream'
import { extname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { getUserDataDir } from '../platform'
import {
  DEFAULT_VIDEO_MAX_MB,
  VIDEO_ACCEPT_EXTENSIONS,
  VIDEO_ACCEPT_MIME_TYPES
} from '../../shared/video'

export interface VideoUploadConfig {
  maxBytes: number
  maxMb: number
  acceptExtensions: string[]
  acceptMimeTypes: string[]
}

export type VideoFormat = 'mp4' | 'mov' | 'm4v' | 'webm'

export interface ByteRange {
  start: number
  end: number
}

export interface VideoStreamResult {
  status: number
  headers: Record<string, string | number>
  stream?: Readable
}

export function getVideoUploadConfig(): VideoUploadConfig {
  const rawBytes = Number(process.env.STUDY_VIDEO_MAX_BYTES)
  if (Number.isFinite(rawBytes) && rawBytes > 0) {
    const maxBytes = Math.floor(rawBytes)
    return {
      maxBytes,
      maxMb: maxBytes / (1024 * 1024),
      acceptExtensions: [...VIDEO_ACCEPT_EXTENSIONS],
      acceptMimeTypes: [...VIDEO_ACCEPT_MIME_TYPES]
    }
  }
  const rawMb = Number(process.env.STUDY_VIDEO_MAX_MB)
  const maxMb = Number.isFinite(rawMb) && rawMb > 0 ? rawMb : DEFAULT_VIDEO_MAX_MB
  const maxBytes = Math.floor(maxMb * 1024 * 1024)
  return {
    maxBytes,
    maxMb,
    acceptExtensions: [...VIDEO_ACCEPT_EXTENSIONS],
    acceptMimeTypes: [...VIDEO_ACCEPT_MIME_TYPES]
  }
}

export function formatVideoLimit(maxBytes: number): string {
  if (maxBytes >= 1024 * 1024 * 1024) {
    const gb = maxBytes / (1024 * 1024 * 1024)
    return `${Number.isInteger(gb) ? gb : gb.toFixed(1)} GB`
  }
  const mb = maxBytes / (1024 * 1024)
  return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB`
}

export function getVideosDir(): string {
  return join(getUserDataDir(), 'videos')
}

export function getVideosTmpDir(): string {
  return join(getVideosDir(), '.tmp')
}

export function ensureVideoDirs(): void {
  mkdirSync(getVideosTmpDir(), { recursive: true })
}

export function isValidVideoFileName(fileName: string): boolean {
  const text = String(fileName ?? '')
  if (!text || text === '.' || text === '..' || text.startsWith('.')) return false
  if (/[\\/<>:"|?*]/.test(text)) return false
  for (const ch of text) {
    const code = ch.charCodeAt(0)
    if (code < 32 || code === 127) return false
  }
  return VIDEO_ACCEPT_EXTENSIONS.includes(getFileExtension(text))
}

export function videoFilePath(fileName: string): string {
  if (!isValidVideoFileName(fileName)) {
    throw new Error('视频文件名不合法')
  }
  return join(getVideosDir(), fileName)
}

export function createVideoFileName(format: VideoFormat): string {
  return `${randomUUID()}.${format}`
}

export function createTempVideoPath(): string {
  ensureVideoDirs()
  return join(getVideosTmpDir(), `${randomUUID()}.part`)
}

export function sanitizeOriginalName(value: string | undefined | null): string {
  const base = String(value ?? '').replace(/\\/g, '/').split('/').pop()?.trim() ?? ''
  if (!base) return 'video'
  return base.slice(0, 200)
}

export function getFileExtension(fileName: string | undefined | null): string {
  return extname(String(fileName ?? '')).replace(/^\./, '').toLowerCase()
}

export function detectVideoFormat(header: Buffer): VideoFormat | null {
  if (header.length >= 12 && header.subarray(4, 8).toString('latin1') === 'ftyp') {
    return 'mp4'
  }
  if (
    header.length >= 4 &&
    header[0] === 0x1a &&
    header[1] === 0x45 &&
    header[2] === 0xdf &&
    header[3] === 0xa3
  ) {
    return 'webm'
  }
  return null
}

export function isSupportedVideoExtension(extension: string | undefined | null): boolean {
  return VIDEO_ACCEPT_EXTENSIONS.includes(String(extension ?? '').toLowerCase())
}

export function validateVideoFileHeader(
  extension: string | undefined | null,
  header: Buffer
): VideoFormat {
  const ext = String(extension ?? '').toLowerCase()
  if (!VIDEO_ACCEPT_EXTENSIONS.includes(ext)) {
    throw new Error('仅支持 MP4、MOV、M4V 或 WebM 格式的视频')
  }
  const detected = detectVideoFormat(header)
  const isWebm = ext === 'webm'
  if (!detected || (detected === 'webm') !== isWebm) {
    throw new Error('文件内容与扩展名不符，请上传真实的 MP4、MOV、M4V 或 WebM 视频')
  }
  return ext as VideoFormat
}

export function validateVideoSize(sizeBytes: number, maxBytes?: number): void {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    throw new Error('视频文件为空')
  }
  const limit = maxBytes ?? getVideoUploadConfig().maxBytes
  if (sizeBytes > limit) {
    throw new Error(`视频文件过大，单个文件不能超过 ${formatVideoLimit(limit)}`)
  }
}

export function mimeTypeForFormat(format: VideoFormat): string {
  if (format === 'webm') return 'video/webm'
  if (format === 'mov') return 'video/quicktime'
  if (format === 'm4v') return 'video/x-m4v'
  return 'video/mp4'
}

export function mimeTypeForExtension(extension: string | undefined | null): string {
  const ext = String(extension ?? '').replace(/^\./, '').toLowerCase()
  return isSupportedVideoExtension(ext) ? mimeTypeForFormat(ext as VideoFormat) : 'video/mp4'
}

export function readFileHeader(filePath: string, length = 16): Buffer {
  const fd = openSync(filePath, 'r')
  try {
    const buffer = Buffer.alloc(length)
    const bytes = readSync(fd, buffer, 0, length, 0)
    return buffer.subarray(0, bytes)
  } finally {
    closeSync(fd)
  }
}

export function removeFileQuietly(filePath: string | null | undefined): void {
  if (!filePath) return
  try {
    if (existsSync(filePath)) {
      unlinkSync(filePath)
    }
  } catch {
    // 清理失败不阻塞主流程
  }
}

/**
 * 解析单段 HTTP Range。
 * 返回 null 表示没有 Range 头；'invalid' 表示范围不合法；否则为闭区间 [start, end]。
 */
export function parseRangeHeader(
  header: string | null | undefined,
  size: number
): ByteRange | 'invalid' | null {
  if (header === null || header === undefined || header === '') return null
  const text = String(header).trim()
  const match = /^bytes=(\d*)-(\d*)$/.exec(text)
  if (!match) return 'invalid'
  if (!Number.isFinite(size) || size <= 0) return 'invalid'
  const startText = match[1]
  const endText = match[2]
  if (!startText && !endText) return 'invalid'
  if (!startText) {
    const suffix = Number(endText)
    if (!Number.isInteger(suffix) || suffix <= 0) return 'invalid'
    const start = Math.max(0, size - suffix)
    return { start, end: size - 1 }
  }
  const start = Number(startText)
  if (!Number.isInteger(start) || start < 0 || start >= size) return 'invalid'
  if (!endText) return { start, end: size - 1 }
  const parsedEnd = Number(endText)
  if (!Number.isInteger(parsedEnd) || parsedEnd < start) return 'invalid'
  return { start, end: Math.min(parsedEnd, size - 1) }
}

export function openVideoStream(
  filePath: string,
  options: { rangeHeader: string | null; mimeType: string; method?: string }
): VideoStreamResult {
  if (!existsSync(filePath)) {
    return { status: 404, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
  }
  const stat = statSync(filePath)
  if (!stat.isFile()) {
    return { status: 404, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
  }
  const size = stat.size
  const baseHeaders: Record<string, string | number> = {
    'Content-Type': options.mimeType || 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  }
  const range = parseRangeHeader(options.rangeHeader, size)
  if (range === 'invalid') {
    return {
      status: 416,
      headers: { ...baseHeaders, 'Content-Range': `bytes */${size}`, 'Content-Length': 0 }
    }
  }
  const method = (options.method ?? 'GET').toUpperCase()
  if (range === null) {
    return {
      status: 200,
      headers: { ...baseHeaders, 'Content-Length': size },
      stream: method === 'HEAD' ? undefined : createReadStream(filePath)
    }
  }
  const length = range.end - range.start + 1
  return {
    status: 206,
    headers: {
      ...baseHeaders,
      'Content-Range': `bytes ${range.start}-${range.end}/${size}`,
      'Content-Length': length
    },
    stream:
      method === 'HEAD'
        ? undefined
        : createReadStream(filePath, { start: range.start, end: range.end })
  }
}
