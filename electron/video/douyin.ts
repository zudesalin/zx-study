import { createWriteStream } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { ValidationError } from '../errors'
import type { VideoAdminItem, VideoInput } from '../../shared/video'
import {
  extractDouyinLink,
  type DouyinDownloadProgress,
  type DouyinJobStatus,
  type DouyinResolveResult,
  type DouyinStartResult,
  type DouyinVideoInfo
} from '../../shared/douyin'
import {
  createVideo,
  deleteVideo,
  getVideo,
  setVideoDuration,
  setVideoOrigin
} from '../db/repositories/video.repo'
import { commitImportedVideo } from './importer'
import {
  createTempVideoPath,
  formatVideoLimit,
  getVideoUploadConfig,
  removeFileQuietly,
  validateVideoFileHeader,
  videoFilePath
} from './storage'

const MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'

const JOB_TTL_MS = 15 * 60 * 1000
const RESOLVE_CACHE_TTL_MS = 5 * 60 * 1000

function requestTimeoutMs(): number {
  const raw = Number(process.env.STUDY_DOUYIN_TIMEOUT_MS)
  return Number.isFinite(raw) && raw > 0 ? raw : 15000
}

function logDouyin(message: string): void {
  console.log(`[douyin] ${new Date().toISOString()} ${message}`)
}

class DouyinCanceledError extends Error {
  constructor() {
    super('已取消下载')
    this.name = 'DouyinCanceledError'
  }
}

interface PlayCandidate {
  url: string
  watermarkFree: boolean
  source: 'clean' | 'derived' | 'fallback'
}

export interface ParsedDouyinShare {
  awemeId: string
  title: string
  author: string | null
  durationSec: number | null
  coverUrl: string | null
  sizeHint: number | null
  candidates: PlayCandidate[]
}

interface ResolvedDouyin {
  info: DouyinVideoInfo
  playUrl: string
  watermarkFree: boolean
}

interface SimpleResponse {
  status: number
  statusText: string
  headers: Headers
  text: string
}

interface FetchSimpleOptions {
  timeoutMs?: number
  signal?: AbortSignal
  redirect?: 'follow' | 'manual' | 'error'
  readBody?: boolean
}

function pageHeaders(): Record<string, string> {
  return {
    'User-Agent': MOBILE_UA,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.6',
    Referer: 'https://www.douyin.com/'
  }
}

function videoHeaders(): Record<string, string> {
  return {
    'User-Agent': MOBILE_UA,
    Accept: '*/*',
    'Accept-Language': 'zh-CN,zh;q=0.9',
    Referer: 'https://www.iesdouyin.com/'
  }
}

async function fetchSimple(
  url: string,
  init: RequestInit,
  options: FetchSimpleOptions = {}
): Promise<SimpleResponse> {
  const controller = new AbortController()
  let timedOut = false
  const timeoutMs = options.timeoutMs ?? requestTimeoutMs()
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  const external = options.signal
  const onAbort = (): void => controller.abort()
  if (external) {
    if (external.aborted) controller.abort()
    else external.addEventListener('abort', onAbort, { once: true })
  }
  try {
    const response = await fetch(url, {
      ...init,
      redirect: options.redirect ?? 'follow',
      signal: controller.signal
    })
    let text = ''
    if (options.readBody === false) {
      void response.body?.cancel().catch(() => undefined)
    } else {
      text = await response.text()
    }
    return {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
      text
    }
  } catch (error) {
    if (external?.aborted) throw new DouyinCanceledError()
    if (timedOut) throw new ValidationError('网络超时：连接抖音超时，请检查网络后重试')
    if (error instanceof ValidationError) throw error
    throw new ValidationError('网络连接失败：无法连接抖音，请检查网络后重试')
  } finally {
    clearTimeout(timer)
    if (external) external.removeEventListener('abort', onAbort)
  }
}

function extractBalancedObject(text: string, start: number): string | null {
  if (text[start] !== '{') return null
  let depth = 0
  let inString = false
  let quote = ''
  let escaped = false
  for (let index = start; index < text.length; index += 1) {
    const ch = text[index]
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === quote) {
        inString = false
      }
      continue
    }
    if (ch === '"' || ch === "'") {
      inString = true
      quote = ch
    } else if (ch === '{') {
      depth += 1
    } else if (ch === '}') {
      depth -= 1
      if (depth === 0) return text.slice(start, index + 1)
    }
  }
  return null
}

function findVideoInfoRes(root: unknown): Record<string, unknown> | null {
  const queue: Array<{ value: unknown; depth: number }> = [{ value: root, depth: 0 }]
  while (queue.length > 0) {
    const current = queue.shift()
    if (!current || current.depth > 4) continue
    const value = current.value
    if (Array.isArray(value)) {
      for (const item of value) queue.push({ value: item, depth: current.depth + 1 })
      continue
    }
    if (!value || typeof value !== 'object') continue
    const record = value as Record<string, unknown>
    if (record.videoInfoRes && typeof record.videoInfoRes === 'object') {
      return record.videoInfoRes as Record<string, unknown>
    }
    for (const child of Object.values(record)) {
      if (child && typeof child === 'object') {
        queue.push({ value: child, depth: current.depth + 1 })
      }
    }
  }
  return null
}

function collectStrings(value: unknown, out: string[]): void {
  if (typeof value === 'string' && value.trim()) {
    out.push(value.trim())
  } else if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out)
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value as Record<string, unknown>)) collectStrings(item, out)
  }
}

function describeFilter(infoRes: Record<string, unknown>): string {
  const texts: string[] = []
  collectStrings(infoRes.status_msg, texts)
  collectStrings(infoRes.filter_list, texts)
  collectStrings(infoRes.filter_detail, texts)
  const combined = texts.join(' ')
  if (/删除|不存在|下架|not\s*found|gone|已失效/i.test(combined)) {
    return '无法解析该链接：作品不存在或已被删除，请检查链接是否完整'
  }
  if (/私密|登录|权限|仅自己|好友|private|login|permission|auth/i.test(combined)) {
    return '该视频需要登录或为私密作品，暂时无法下载'
  }
  if (/审核|违规|封禁|review|ban/i.test(combined)) {
    return '该作品正在审核或已被限制，暂时无法下载'
  }
  return '无法解析该链接：作品不存在、已删除或需要登录后观看，请检查链接是否完整'
}

function normalizeUrl(value: string): string {
  const trimmed = value.trim()
  if (trimmed.startsWith('//')) return `https:${trimmed}`
  return trimmed
}

function uniqueStrings(values: string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const value of values) {
    if (!value || seen.has(value)) continue
    seen.add(value)
    result.push(value)
  }
  return result
}

function isWatermarkUrl(url: string): boolean {
  return /playwm/i.test(url) || /[?&]watermark=1/i.test(url)
}

function deriveNoWatermarkUrl(url: string): string | null {
  if (!isWatermarkUrl(url)) return url
  const replaced = url.replace(/\/playwm(\/|\?|$)/i, '/play$1')
  return replaced !== url && !isWatermarkUrl(replaced) ? replaced : null
}

function firstUrl(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null
  const urlList = (value as Record<string, unknown>).url_list
  if (!Array.isArray(urlList)) return null
  for (const item of urlList) {
    if (typeof item === 'string' && item.trim()) return normalizeUrl(item)
  }
  return null
}

function numberOrNull(value: unknown): number | null {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : null
}

function cleanTitle(raw: string): string {
  let withoutControl = ''
  for (const ch of String(raw ?? '')) {
    const code = ch.charCodeAt(0)
    withoutControl += code < 32 || code === 127 ? ' ' : ch
  }
  const text = withoutControl.replace(/\s+/g, ' ').trim()
  return Array.from(text).slice(0, 80).join('')
}

/** 从视频信息节点收集候选下载地址：无水印 → playwm 改 play → 带水印回退。 */
export function buildPlayCandidates(video: Record<string, unknown>): PlayCandidate[] {
  const playUrls: string[] = []
  const downloadUrls: string[] = []
  const push = (target: string[], node: unknown): void => {
    if (!node || typeof node !== 'object') return
    const urlList = (node as Record<string, unknown>).url_list
    if (!Array.isArray(urlList)) return
    for (const item of urlList) {
      if (typeof item === 'string' && item.trim()) target.push(normalizeUrl(item))
    }
  }
  push(playUrls, video.play_addr)
  push(playUrls, video.play_addr_h264)
  push(playUrls, video.play_addr_bytevc1)
  const bitRates = video.bit_rate
  if (Array.isArray(bitRates)) {
    for (const item of bitRates) {
      if (item && typeof item === 'object') {
        push(playUrls, (item as Record<string, unknown>).play_addr)
      }
    }
  }
  push(downloadUrls, video.download_addr)

  const clean = uniqueStrings(playUrls.filter((url) => !isWatermarkUrl(url))).map((url) => ({
    url,
    watermarkFree: true,
    source: 'clean' as const
  }))
  const derived = uniqueStrings(
    playUrls
      .map((url) => deriveNoWatermarkUrl(url))
      .filter((url): url is string => Boolean(url))
  ).map((url) => ({ url, watermarkFree: true, source: 'derived' as const }))
  const fallback = uniqueStrings([
    ...playUrls.filter((url) => isWatermarkUrl(url)),
    ...downloadUrls
  ]).map((url) => ({ url, watermarkFree: false, source: 'fallback' as const }))

  const seen = new Set<string>()
  const result: PlayCandidate[] = []
  for (const candidate of [...clean, ...derived, ...fallback]) {
    if (seen.has(candidate.url)) continue
    seen.add(candidate.url)
    result.push(candidate)
  }
  return result
}

/** 解析 iesdouyin 分享页 HTML 中的 `_ROUTER_DATA`，得到标题/作者/时长与候选视频地址。 */
export function parseDouyinShareHtml(html: string, awemeId: string): ParsedDouyinShare {
  const text = String(html ?? '')
  const markerIndex = text.indexOf('_ROUTER_DATA')
  if (markerIndex < 0) {
    if (/验证码|滑块|安全验证|captcha|verify|robot/i.test(text)) {
      throw new ValidationError('解析失败：抖音返回了安全验证页面，请稍后重试或更换链接')
    }
    throw new ValidationError('解析失败：抖音页面数据缺失，无法读取视频信息，请稍后重试')
  }
  const braceStart = text.indexOf('{', markerIndex)
  const jsonText = braceStart >= 0 ? extractBalancedObject(text, braceStart) : null
  if (!jsonText) {
    throw new ValidationError('解析失败：抖音页面数据不完整，请稍后重试')
  }
  let data: unknown
  try {
    data = JSON.parse(jsonText)
  } catch {
    throw new ValidationError('解析失败：无法读取抖音页面数据，请稍后重试')
  }
  const infoRes = findVideoInfoRes(data)
  if (!infoRes) {
    throw new ValidationError('解析失败：抖音页面中未找到视频信息，请稍后重试')
  }
  const itemList = Array.isArray(infoRes.item_list) ? infoRes.item_list : []
  if (itemList.length === 0) {
    throw new ValidationError(describeFilter(infoRes))
  }
  const rawItem = itemList[0]
  if (!rawItem || typeof rawItem !== 'object') {
    throw new ValidationError(describeFilter(infoRes))
  }
  const item = rawItem as Record<string, unknown>
  const images = item.images
  if (Array.isArray(images) && images.length > 0) {
    throw new ValidationError('该作品是图文，暂不支持下载视频，请粘贴视频分享链接')
  }
  const videoRaw = item.video
  if (!videoRaw || typeof videoRaw !== 'object') {
    throw new ValidationError('该作品没有可下载的视频（可能是图文或需要登录后观看）')
  }
  const video = videoRaw as Record<string, unknown>
  const candidates = buildPlayCandidates(video)
  if (candidates.length === 0) {
    throw new ValidationError('该作品没有可下载的视频地址（可能需要登录或为私密作品）')
  }
  const desc =
    typeof item.desc === 'string'
      ? item.desc
      : typeof item.preview_title === 'string'
        ? item.preview_title
        : ''
  const title = cleanTitle(desc) || `抖音视频 ${awemeId}`
  const authorRaw = item.author
  let author: string | null = null
  if (authorRaw && typeof authorRaw === 'object') {
    const nickname = (authorRaw as Record<string, unknown>).nickname
    if (typeof nickname === 'string' && nickname.trim()) author = nickname.trim().slice(0, 60)
  }
  const durationMs = numberOrNull(video.duration) ?? numberOrNull(item.duration)
  const durationSec = durationMs ? Math.round(durationMs / 100) / 10 : null
  const coverUrl = firstUrl(video.cover) || firstUrl(video.origin_cover)
  const playAddr = video.play_addr
  const sizeHint =
    playAddr && typeof playAddr === 'object'
      ? numberOrNull((playAddr as Record<string, unknown>).data_size)
      : null

  return { awemeId, title, author, durationSec, coverUrl, sizeHint, candidates }
}

function parseTotalSize(headers: Headers): number | null {
  const contentRange = headers.get('content-range')
  if (contentRange) {
    const match = /bytes\s+\d+-\d+\/(\d+)/i.exec(contentRange)
    if (match) {
      const total = Number(match[1])
      if (Number.isFinite(total) && total > 0) return total
    }
  }
  const contentLength = headers.get('content-length')
  if (contentLength) {
    const total = Number(contentLength)
    if (Number.isFinite(total) && total > 0) return total
  }
  return null
}

async function expandShortLink(
  url: string,
  signal?: AbortSignal
): Promise<{ awemeId: string; kind: 'video' | 'note' }> {
  let current = url
  for (let hop = 0; hop < 5; hop += 1) {
    const response = await fetchSimple(
      current,
      { method: 'GET', headers: pageHeaders() },
      { signal, redirect: 'manual', readBody: true, timeoutMs: 10000 }
    )
    const location = response.headers.get('location')
    if (response.status >= 300 && response.status < 400 && location) {
      const nextRaw = location.trim()
      if (/^(sslocal|snssdk|snssdk1128):/i.test(nextRaw)) {
        throw new ValidationError('链接无效或短链接已失效，请重新复制抖音分享链接')
      }
      let next: string
      try {
        next = new URL(nextRaw, current).toString()
      } catch {
        throw new ValidationError('链接无效或短链接已失效，请重新复制抖音分享链接')
      }
      const extracted = extractDouyinLink(next)
      if (extracted?.awemeId) {
        return {
          awemeId: extracted.awemeId,
          kind: extracted.kind === 'note' ? 'note' : 'video'
        }
      }
      if (extracted?.kind === 'short') {
        current = extracted.url
        continue
      }
      const idMatch = /(?:video|note)\/(\d{10,})/.exec(next)
      if (idMatch) {
        return { awemeId: idMatch[1], kind: /\/note\//.test(next) ? 'note' : 'video' }
      }
      throw new ValidationError('链接无效或短链接已失效，请重新复制抖音分享链接')
    }
    if (response.status >= 200 && response.status < 300) {
      const bodyMatch =
        /(?:video|note)\/(\d{10,})/.exec(response.text) ||
        /"aweme_id"\s*:\s*"(\d{10,})"/.exec(response.text) ||
        /aweme_id=(\d{10,})/.exec(response.text)
      if (bodyMatch) {
        return { awemeId: bodyMatch[1], kind: /\/note\//.test(response.text) ? 'note' : 'video' }
      }
      throw new ValidationError('链接无效或短链接已失效，请重新复制抖音分享链接')
    }
    if (response.status === 404 || response.status === 410) {
      throw new ValidationError('链接无效或短链接已失效，请重新复制抖音分享链接')
    }
    throw new ValidationError(`短链接解析失败（HTTP ${response.status}），请重新复制分享链接`)
  }
  throw new ValidationError('短链接跳转次数过多，无法解析')
}

async function chooseCandidate(
  candidates: PlayCandidate[],
  signal?: AbortSignal
): Promise<{ candidate: PlayCandidate; sizeBytes: number | null }> {
  let lastNetworkError: ValidationError | null = null
  for (const candidate of candidates) {
    try {
      const response = await fetchSimple(
        candidate.url,
        {
          method: 'GET',
          headers: { ...videoHeaders(), Range: 'bytes=0-0' }
        },
        { signal, readBody: false, timeoutMs: Math.min(requestTimeoutMs(), 12000) }
      )
      if (response.status === 200 || response.status === 206) {
        const contentType = (response.headers.get('content-type') || '').toLowerCase()
        if (contentType.includes('text/html') || contentType.includes('application/json')) {
          continue
        }
        return { candidate, sizeBytes: parseTotalSize(response.headers) }
      }
    } catch (error) {
      if (signal?.aborted || error instanceof DouyinCanceledError) throw new DouyinCanceledError()
      if (error instanceof ValidationError) lastNetworkError = error
    }
  }
  if (lastNetworkError) throw lastNetworkError
  throw new ValidationError('无法获取视频下载地址：作品可能需要登录、已删除或受版权限制')
}

async function resolveDouyinInternal(text: string, signal?: AbortSignal): Promise<ResolvedDouyin> {
  const link = extractDouyinLink(text)
  if (!link) {
    throw new ValidationError(
      '链接无效：请粘贴抖音分享链接或分享文本（需包含 v.douyin.com 或 douyin.com/video/...）'
    )
  }
  if (link.kind === 'note') {
    throw new ValidationError('该链接是图文作品，暂不支持下载视频，请粘贴视频分享链接')
  }
  let awemeId = link.awemeId
  if (link.kind === 'short' || !awemeId) {
    const expanded = await expandShortLink(link.url, signal)
    if (expanded.kind === 'note') {
      throw new ValidationError('该链接是图文作品，暂不支持下载视频，请粘贴视频分享链接')
    }
    awemeId = expanded.awemeId
  }

  const shareUrl = `https://www.iesdouyin.com/share/video/${awemeId}/`
  const page = await fetchSimple(
    shareUrl,
    { method: 'GET', headers: pageHeaders() },
    { signal, readBody: true, timeoutMs: requestTimeoutMs() }
  )
  if (page.status === 404 || page.status === 410) {
    throw new ValidationError('作品不存在或已被删除（HTTP 404），请检查链接是否复制完整')
  }
  if (page.status === 401 || page.status === 403) {
    throw new ValidationError('该视频需要登录或为私密作品，暂时无法下载')
  }
  if (page.status < 200 || page.status >= 300) {
    if (page.status >= 500) {
      throw new ValidationError(`抖音服务暂时不可用（HTTP ${page.status}），请稍后重试`)
    }
    throw new ValidationError(`解析失败：抖音返回异常（HTTP ${page.status}）`)
  }
  const parsed = parseDouyinShareHtml(page.text, awemeId)
  const { candidate, sizeBytes } = await chooseCandidate(parsed.candidates, signal)
  const info: DouyinVideoInfo = {
    awemeId,
    title: parsed.title,
    author: parsed.author,
    durationSec: parsed.durationSec,
    sizeBytes: sizeBytes ?? parsed.sizeHint,
    coverUrl: parsed.coverUrl,
    watermarkFree: candidate.watermarkFree,
    downloadNote: candidate.watermarkFree
      ? '将下载无水印 MP4，保存到 NAS 视频库'
      : '未获取到无水印地址，将下载带水印版本（有画面可正常观看）'
  }
  return { info, playUrl: candidate.url, watermarkFree: candidate.watermarkFree }
}

function cacheKey(text: string): string {
  return extractDouyinLink(text)?.url ?? String(text).trim().replace(/\s+/g, ' ')
}

const resolveCache = new Map<string, { at: number; resolved: ResolvedDouyin }>()

function pruneResolveCache(): void {
  const now = Date.now()
  for (const [key, entry] of resolveCache) {
    if (now - entry.at > RESOLVE_CACHE_TTL_MS) resolveCache.delete(key)
  }
}

/** 解析抖音分享链接（供家长端预览标题/作者/时长/大小）。 */
export async function resolveDouyinVideo(text: string): Promise<DouyinResolveResult> {
  pruneResolveCache()
  const resolved = await resolveDouyinInternal(text)
  resolveCache.set(cacheKey(text), { at: Date.now(), resolved })
  logDouyin(
    `解析成功 aweme=${resolved.info.awemeId} title=${resolved.info.title} clean=${resolved.watermarkFree} size=${resolved.info.sizeBytes ?? 'unknown'}`
  )
  return { info: resolved.info }
}

interface JobInternal {
  id: string
  status: DouyinJobStatus
  percent: number | null
  downloadedBytes: number
  totalBytes: number | null
  message: string | null
  video: VideoAdminItem | null
  controller: AbortController
  createdAt: number
  finishedAt: number | null
}

const jobs = new Map<string, JobInternal>()

function isTerminal(status: DouyinJobStatus): boolean {
  return status === 'done' || status === 'error' || status === 'canceled'
}

function pruneJobs(): void {
  const now = Date.now()
  for (const [jobId, job] of jobs) {
    if (isTerminal(job.status) && job.finishedAt && now - job.finishedAt > JOB_TTL_MS) {
      jobs.delete(jobId)
    }
  }
}

function jobSnapshot(job: JobInternal): DouyinDownloadProgress {
  return {
    jobId: job.id,
    status: job.status,
    percent: job.percent,
    downloadedBytes: job.downloadedBytes,
    totalBytes: job.totalBytes,
    message: job.message,
    video: job.video
  }
}

function errorMessage(error: unknown): string {
  if (error instanceof ValidationError) return error.message
  if (error instanceof Error && error.message) return error.message
  return '下载失败，请稍后重试'
}

function safeOriginalName(title: string, awemeId: string): string {
  let base = title
    .replace(/[\\/:*?"<>|\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!base) base = `抖音视频-${awemeId}`
  base = Array.from(base).slice(0, 80).join('')
  return `${base}.mp4`
}

async function getResolvedForJob(text: string, signal: AbortSignal): Promise<ResolvedDouyin> {
  pruneResolveCache()
  const key = cacheKey(text)
  const hit = resolveCache.get(key)
  if (hit && Date.now() - hit.at < RESOLVE_CACHE_TTL_MS) return hit.resolved
  const resolved = await resolveDouyinInternal(text, signal)
  resolveCache.set(key, { at: Date.now(), resolved })
  return resolved
}

function removeCreatedVideo(videoId: number): void {
  try {
    const removed = deleteVideo(videoId)
    if (removed.sourceType === 'file' && removed.fileName) {
      try {
        removeFileQuietly(videoFilePath(removed.fileName))
      } catch {
        // 文件名异常时忽略文件清理
      }
    }
  } catch {
    // 清理失败不覆盖原始错误
  }
}

async function runDouyinJob(job: JobInternal, text: string, input: VideoInput): Promise<void> {
  let tempPath: string | null = null
  let createdVideoId: number | null = null
  const downloadAbort = new AbortController()
  const onJobAbort = (): void => downloadAbort.abort()
  try {
    const resolved = await getResolvedForJob(text, job.controller.signal)
    if (job.controller.signal.aborted) throw new DouyinCanceledError()
    const config = getVideoUploadConfig()
    const estimated = resolved.info.sizeBytes
    if (estimated && estimated > config.maxBytes) {
      throw new ValidationError(`视频文件过大，单个文件不能超过 ${formatVideoLimit(config.maxBytes)}`)
    }

    job.status = 'downloading'
    job.totalBytes = estimated ?? null
    job.percent = 0
    logDouyin(`下载开始 job=${job.id} aweme=${resolved.info.awemeId} clean=${resolved.watermarkFree}`)

    job.controller.signal.addEventListener('abort', onJobAbort, { once: true })
    let headerTimedOut = false
    const headerTimer = setTimeout(() => {
      headerTimedOut = true
      downloadAbort.abort()
    }, 20000)
    let response: Response
    try {
      response = await fetch(resolved.playUrl, {
        method: 'GET',
        headers: videoHeaders(),
        redirect: 'follow',
        signal: downloadAbort.signal
      })
    } catch {
      clearTimeout(headerTimer)
      if (job.controller.signal.aborted) throw new DouyinCanceledError()
      if (headerTimedOut) throw new ValidationError('网络超时：连接抖音视频服务器超时，请检查网络后重试')
      throw new ValidationError('网络连接失败：视频下载中断，请检查网络后重试')
    }
    clearTimeout(headerTimer)
    if (job.controller.signal.aborted) throw new DouyinCanceledError()
    if (!response.ok) {
      if (response.status === 403 || response.status === 404 || response.status === 410) {
        throw new ValidationError(
          `视频文件下载失败（HTTP ${response.status}），作品可能已删除或需要登录后重试`
        )
      }
      throw new ValidationError(`视频文件下载失败（HTTP ${response.status}），请稍后重试`)
    }
    const contentType = (response.headers.get('content-type') || '').toLowerCase()
    if (contentType.includes('text/html') || contentType.includes('application/json')) {
      throw new ValidationError('下载失败：抖音返回的不是视频文件，请稍后重试')
    }
    const contentLength = Number(response.headers.get('content-length'))
    if (Number.isFinite(contentLength) && contentLength > 0) {
      job.totalBytes = contentLength
      if (contentLength > config.maxBytes) {
        throw new ValidationError(
          `视频文件过大，单个文件不能超过 ${formatVideoLimit(config.maxBytes)}`
        )
      }
    }
    const reader = response.body?.getReader()
    if (!reader) throw new ValidationError('下载失败：抖音未返回视频内容')

    tempPath = createTempVideoPath()
    const out = createWriteStream(tempPath)
    const headerBuffer = Buffer.alloc(16)
    let headerLength = 0
    let downloaded = 0
    let streamEnded = false
    try {
      while (true) {
        if (job.controller.signal.aborted) throw new DouyinCanceledError()
        const { done, value } = await reader.read()
        if (done) break
        if (!value || value.length === 0) continue
        const chunk = Buffer.from(value.buffer, value.byteOffset, value.byteLength)
        downloaded += chunk.length
        if (downloaded > config.maxBytes) {
          throw new ValidationError(
            `视频文件过大，单个文件不能超过 ${formatVideoLimit(config.maxBytes)}`
          )
        }
        if (headerLength < 16) {
          const take = Math.min(16 - headerLength, chunk.length)
          chunk.copy(headerBuffer, headerLength, 0, take)
          headerLength += take
        }
        job.downloadedBytes = downloaded
        if (job.totalBytes && job.totalBytes > 0) {
          job.percent = Math.min(99, Math.floor((downloaded / job.totalBytes) * 100))
        } else {
          job.percent = null
        }
        await new Promise<void>((resolve, reject) => {
          out.write(chunk, (error) => {
            if (error) reject(error)
            else resolve()
          })
        })
      }
      await new Promise<void>((resolve, reject) => {
        out.once('finish', resolve)
        out.once('error', reject)
        out.end()
      })
      streamEnded = true
    } catch (error) {
      out.destroy()
      void reader.cancel().catch(() => undefined)
      if (job.controller.signal.aborted) throw new DouyinCanceledError()
      if (error instanceof ValidationError) throw error
      if (error instanceof DouyinCanceledError) throw error
      if (headerTimedOut) throw new ValidationError('网络超时：视频下载超时，请检查网络后重试')
      throw new ValidationError('网络连接失败：视频下载中断，请检查网络后重试')
    }
    if (!streamEnded) throw new ValidationError('下载失败：视频文件未完整写入')
    if (downloaded <= 0) throw new ValidationError('下载失败：视频文件为空')
    if (downloaded > config.maxBytes) {
      throw new ValidationError(
        `视频文件过大，单个文件不能超过 ${formatVideoLimit(config.maxBytes)}`
      )
    }
    const header = headerBuffer.subarray(0, headerLength)
    try {
      validateVideoFileHeader('mp4', header)
    } catch (error) {
      throw new ValidationError(
        `下载到的文件不是有效的 MP4 视频：${error instanceof Error ? error.message : '格式校验失败'}`
      )
    }

    job.status = 'finishing'
    job.percent = 99
    const created = createVideo(input)
    createdVideoId = created.id
    const committed = commitImportedVideo(created.id, {
      tempPath,
      originalName: safeOriginalName(input.title, resolved.info.awemeId),
      sizeBytes: downloaded,
      header
    })
    tempPath = null
    void committed
    const withOrigin = setVideoOrigin(created.id, 'douyin', resolved.info.author)
    const finished = setVideoDuration(created.id, resolved.info.durationSec)
    void withOrigin
    job.video = finished
    job.status = 'done'
    job.percent = 100
    job.downloadedBytes = downloaded
    job.totalBytes = downloaded
    job.finishedAt = Date.now()
    logDouyin(`完成 job=${job.id} video=${created.id} size=${downloaded}`)
  } catch (error) {
    if (tempPath) removeFileQuietly(tempPath)
    if (createdVideoId !== null) removeCreatedVideo(createdVideoId)
    if (
      job.status === 'canceled' ||
      job.controller.signal.aborted ||
      error instanceof DouyinCanceledError
    ) {
      job.status = 'canceled'
      job.message = null
      job.percent = null
      job.finishedAt = Date.now()
      logDouyin(`已取消 job=${job.id}`)
    } else {
      job.status = 'error'
      job.message = errorMessage(error)
      job.percent = null
      job.finishedAt = Date.now()
      logDouyin(`失败 job=${job.id} ${job.message}`)
    }
  } finally {
    job.controller.signal.removeEventListener('abort', onJobAbort)
  }
}

/** 开始下载并入库任务，立即返回 jobId，进度通过 getDouyinJobProgress 轮询。 */
export function startDouyinJob(text: string, input: VideoInput): DouyinStartResult {
  pruneJobs()
  pruneResolveCache()
  const job: JobInternal = {
    id: randomUUID(),
    status: 'resolving',
    percent: null,
    downloadedBytes: 0,
    totalBytes: null,
    message: null,
    video: null,
    controller: new AbortController(),
    createdAt: Date.now(),
    finishedAt: null
  }
  jobs.set(job.id, job)
  logDouyin(`收到下载请求 job=${job.id} title=${input.title}`)
  void runDouyinJob(job, text, input)
  return { jobId: job.id }
}

export function getDouyinJobProgress(jobId: string): DouyinDownloadProgress {
  const job = jobs.get(jobId)
  if (!job) throw new ValidationError('下载任务不存在或已过期，请重新开始')
  return jobSnapshot(job)
}

export function cancelDouyinJob(jobId: string): { canceled: boolean } {
  const job = jobs.get(jobId)
  if (!job) return { canceled: false }
  if (isTerminal(job.status)) return { canceled: false }
  job.controller.abort()
  job.status = 'canceled'
  job.message = null
  job.percent = null
  job.finishedAt = Date.now()
  return { canceled: true }
}

export function resetDouyinStateForTests(): void {
  for (const job of jobs.values()) {
    if (!isTerminal(job.status)) job.controller.abort()
  }
  jobs.clear()
  resolveCache.clear()
}

export function getDouyinVideoForTests(videoId: number): VideoAdminItem | null {
  return getVideo(videoId)
}
