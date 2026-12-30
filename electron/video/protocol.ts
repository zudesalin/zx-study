import { Readable } from 'node:stream'
import { getVideo } from '../db/repositories/video.repo'
import { verifyPlayToken } from './play-token'
import { resolveVideoSource } from './source'
import { openVideoStream } from './storage'

function jsonResponse(status: number, message: string): Response {
  return new Response(JSON.stringify({ code: status, message }), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  })
}

/** Electron 自定义协议 zxvideo://video/<id>?t=<playToken>，支持 Range 播放。 */
export function handleVideoProtocolRequest(request: Request): Response {
  const method = (request.method || 'GET').toUpperCase()
  if (method !== 'GET' && method !== 'HEAD') return jsonResponse(405, '请求方法不支持')
  let url: URL
  try {
    url = new URL(request.url)
  } catch {
    return jsonResponse(400, '播放地址不合法')
  }
  const match = /^\/(\d+)$/.exec(url.pathname)
  if (url.hostname !== 'video' || !match) return jsonResponse(404, '视频不存在')
  const videoId = Number(match[1])
  const token = url.searchParams.get('t')
  if (!verifyPlayToken(token, videoId)) return jsonResponse(403, '播放凭证无效或已过期')
  const record = getVideo(videoId)
  if (!record || record.status !== 'published' || record.missing) {
    return jsonResponse(404, '视频不存在或已下架')
  }
  let source
  try {
    source = resolveVideoSource(record)
  } catch (error) {
    return jsonResponse(404, error instanceof Error ? error.message : '视频不可用')
  }
  try {
    const result = openVideoStream(source.filePath, {
      rangeHeader: request.headers.get('range'),
      mimeType: source.mimeType,
      method
    })
    const headers = result.headers as unknown as Record<string, string>
    if (result.status === 404) return jsonResponse(404, '视频文件不存在')
    if (result.status === 416) {
      return new Response(null, { status: 416, headers })
    }
    const body = result.stream
      ? (Readable.toWeb(result.stream) as unknown as ReadableStream)
      : null
    return new Response(body, { status: result.status, headers })
  } catch (error) {
    return jsonResponse(403, error instanceof Error ? error.message : '无法读取视频文件')
  }
}
