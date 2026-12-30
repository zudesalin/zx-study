import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync
} from 'node:fs'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { initPlatform } from '../electron/platform'
import { setPrintService } from '../electron/print/registry'
import { registerIpcHandlers, type WireHandler } from '../electron/ipc'
import { closeDb, initDb } from '../electron/db/connection'
import { getVideo } from '../electron/db/repositories/video.repo'
import { verifyAdminToken } from '../electron/video/auth'
import { verifyPlayToken } from '../electron/video/play-token'
import { commitImportedVideo } from '../electron/video/importer'
import { resolveVideoSource } from '../electron/video/source'
import {
  createTempVideoPath,
  formatVideoLimit,
  getFileExtension,
  getVideoUploadConfig,
  isSupportedVideoExtension,
  openVideoStream,
  removeFileQuietly,
  sanitizeOriginalName
} from '../electron/video/storage'
import { setVideoTransferService } from '../electron/video/transfer'
import { createWebPrintService } from './print.web'
import { IPC_CHANNELS } from '../shared/ipc'

const MAX_BODY_BYTES = 64 * 1024 * 1024

// 上传链路相关的管理通道写入 app.log，便于在 NAS 上核对前端是否发出请求
const UPLOAD_FLOW_CHANNELS = new Set([
  'video:admin-create',
  'video:admin-update',
  'video:admin-delete',
  'video:admin-finalize',
  'video:admin-import',
  'video:admin-reference',
  'video:admin-douyin-resolve',
  'video:admin-douyin-start',
  'video:admin-douyin-cancel',
  'video:admin-relocate'
])

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.wasm': 'application/wasm',
  '.map': 'application/json; charset=utf-8'
}

function env(name: string): string {
  return (process.env[name] ?? '').trim()
}

function appVersion(root: string): string {
  try {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version?: string }
    return pkg.version ?? ''
  } catch {
    return ''
  }
}

// 统一网关前缀（如 /app/zxstudy）：去掉末尾斜杠，空值表示直接按根路径提供
function normalizePrefix(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, '')
  if (!trimmed || trimmed === '/') return ''
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store'
  })
  res.end(text)
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolveBody, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error('请求内容过大'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function resolveStaticFile(root: string, pathname: string): string | null {
  let decoded: string
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return null
  }
  if (decoded.includes('\0')) return null
  const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '')
  const target = resolve(root, normalize(relative))
  const rootWithSep = root.endsWith(sep) ? root : root + sep
  if (target !== root && !target.startsWith(rootWithSep)) return null
  return target
}

function serveStatic(root: string, req: IncomingMessage, res: ServerResponse, pathname: string): void {
  const file = resolveStaticFile(root, pathname)
  if (!file) {
    sendJson(res, 400, { code: 400, message: '路径不合法' })
    return
  }
  let target = file
  if (!existsSync(target) || !statSync(target).isFile()) {
    // 单页应用回退（hash 路由只需要 index.html）
    if (extname(target)) {
      sendJson(res, 404, { code: 404, message: '资源不存在' })
      return
    }
    target = join(root, 'index.html')
    if (!existsSync(target)) {
      sendJson(res, 404, { code: 404, message: '前端资源未构建' })
      return
    }
  }
  const stat = statSync(target)
  const ext = extname(target).toLowerCase()
  const hashedAsset = pathname.startsWith('/assets/')
  const headers: Record<string, string | number> = {
    'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': hashedAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff'
  }
  res.writeHead(200, headers)
  if (req.method === 'HEAD') {
    res.end()
    return
  }
  createReadStream(target)
    .on('error', () => {
      if (!res.headersSent) res.writeHead(500)
      res.end()
    })
    .pipe(res)
}

function logUpload(message: string): void {
  console.log(`[video-upload] ${new Date().toISOString()} ${message}`)
}

function logStream(message: string): void {
  console.log(`[video-stream] ${new Date().toISOString()} ${message}`)
}

const streamLoggedTokens = new Set<string>()

async function handleVideoApi(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  query: URLSearchParams
): Promise<void> {
  const streamMatch = /^\/api\/video\/(\d+)\/stream$/.exec(pathname)
  if (streamMatch && (method === 'GET' || method === 'HEAD')) {
    const id = Number(streamMatch[1])
    const token = query.get('t')
    if (!verifyPlayToken(token, id)) {
      logStream(`拒绝播放：凭证无效或已过期 id=${id} method=${method}`)
      sendJson(res, 403, { code: 403, message: '播放凭证无效或已过期' })
      return
    }
    const record = getVideo(id)
    if (!record || record.status !== 'published' || record.missing) {
      logStream(`拒绝播放：视频不存在或已下架 id=${id}`)
      sendJson(res, 404, { code: 404, message: '视频不存在或已下架' })
      return
    }
    let source: { filePath: string; mimeType: string }
    try {
      source = resolveVideoSource(record)
    } catch (error) {
      const message = error instanceof Error ? error.message : '视频不可用'
      logStream(`拒绝播放：${message} id=${id}`)
      sendJson(res, /权限/.test(message) ? 403 : 404, { code: 404, message })
      return
    }
    let result
    try {
      result = openVideoStream(source.filePath, {
        rangeHeader: (req.headers.range as string | undefined) ?? null,
        mimeType: source.mimeType,
        method
      })
    } catch (error) {
      sendJson(res, 403, {
        code: 403,
        message: error instanceof Error ? error.message : '无法读取视频文件'
      })
      return
    }
    if (result.status === 404) {
      logStream(`视频文件缺失 id=${id}`)
      sendJson(res, 404, { code: 404, message: '视频文件不存在' })
      return
    }
    const tokenKey = token ? String(token) : ''
    const firstForToken = Boolean(tokenKey && !streamLoggedTokens.has(tokenKey))
    if (firstForToken) {
      if (streamLoggedTokens.size > 500) streamLoggedTokens.clear()
      streamLoggedTokens.add(tokenKey)
    }
    if (firstForToken || (result.status !== 200 && result.status !== 206)) {
      const userAgent = String(req.headers['user-agent'] ?? '').replace(/\s+/g, ' ').slice(0, 120)
      logStream(
        `响应 id=${id} method=${method} range=${JSON.stringify(String(req.headers.range ?? ''))} status=${result.status} type=${source.mimeType} ua=${JSON.stringify(userAgent)}`
      )
    }
    res.writeHead(result.status, result.headers)
    if (method === 'HEAD' || !result.stream) {
      res.end()
      return
    }
    const stream = result.stream
    // 播放器切进度/关闭页面会中断响应，及时销毁读流并吞掉断管错误，避免服务进程崩溃
    res.on('error', () => {
      stream.destroy()
    })
    res.on('close', () => {
      if (!res.writableEnded) stream.destroy()
    })
    stream.on('error', () => {
      if (!res.headersSent) res.writeHead(500)
      res.end()
    })
    stream.pipe(res)
    return
  }

  const fileMatch = /^\/api\/video\/(\d+)\/file$/.exec(pathname)
  if (fileMatch && (method === 'PUT' || method === 'POST')) {
    const headerToken = String(req.headers['x-admin-token'] ?? '')
    const queryToken = query.get('token') ?? ''
    const token = headerToken || queryToken
    const id = Number(fileMatch[1])
    if (!verifyAdminToken(token)) {
      logUpload(`拒绝未授权上传 method=${method} id=${id}`)
      sendJson(res, 401, { code: 401, message: '管理登录已失效，请重新输入管理密码' })
      req.resume()
      return
    }
    const record = getVideo(id)
    if (!record) {
      logUpload(`拒绝上传，视频不存在 method=${method} id=${id}`)
      sendJson(res, 404, { code: 404, message: '视频不存在' })
      req.resume()
      return
    }
    if (record.hasFile) {
      logUpload(`拒绝上传，已有文件 method=${method} id=${id}`)
      sendJson(res, 400, { code: 400, message: '该视频已有文件，如需更换请先删除原文件' })
      req.resume()
      return
    }
    const originalName = sanitizeOriginalName(query.get('filename') || 'video')
    const ext = getFileExtension(originalName)
    if (!isSupportedVideoExtension(ext)) {
      logUpload(`拒绝上传，格式不支持 method=${method} id=${id} filename=${originalName}`)
      sendJson(res, 400, { code: 400, message: '仅支持 MP4、MOV、M4V 或 WebM 格式的视频' })
      req.resume()
      return
    }
    const config = getVideoUploadConfig()
    const contentLength = Number(req.headers['content-length'])
    if (Number.isFinite(contentLength) && contentLength > config.maxBytes) {
      logUpload(`拒绝上传，文件过大 method=${method} id=${id} filename=${originalName} size=${contentLength}`)
      sendJson(res, 413, {
        code: 413,
        message: `视频文件过大，单个文件不能超过 ${formatVideoLimit(config.maxBytes)}`
      })
      req.resume()
      return
    }
    const userAgent = String(req.headers['user-agent'] ?? '').replace(/\s+/g, ' ').slice(0, 120)
    logUpload(
      `开始 method=${method} id=${id} filename=${originalName} contentLength=${Number.isFinite(contentLength) ? contentLength : 'chunked'} ua=${JSON.stringify(userAgent)}`
    )

    const tempPath = createTempVideoPath()
    const headerBuffer = Buffer.alloc(16)
    let headerLength = 0
    let size = 0
    let finished = false
    const out = createWriteStream(tempPath)

    await new Promise<void>((resolveUpload) => {
      const fail = (status: number, message: string): void => {
        if (finished) return
        finished = true
        logUpload(`失败 id=${id} status=${status} message=${message}`)
        removeFileQuietly(tempPath)
        req.unpipe(out)
        out.destroy()
        if (!res.headersSent) sendJson(res, status, { code: status, message })
        resolveUpload()
      }

      req.on('data', (chunk: Buffer) => {
        if (finished) return
        size += chunk.length
        if (size > config.maxBytes) {
          fail(413, `视频文件过大，单个文件不能超过 ${formatVideoLimit(config.maxBytes)}`)
          req.resume()
          return
        }
        if (headerLength < 16) {
          const take = Math.min(16 - headerLength, chunk.length)
          chunk.copy(headerBuffer, headerLength, 0, take)
          headerLength += take
        }
      })
      req.on('aborted', () => fail(400, '上传已中断，请重试'))
      req.on('error', () => fail(400, '上传失败，请检查网络连接'))
      out.on('error', () => fail(500, '保存视频文件失败，请检查磁盘空间与权限'))
      out.on('finish', () => {
        if (finished) return
        finished = true
        try {
          if (size <= 0) throw new Error('视频文件为空')
          const item = commitImportedVideo(id, {
            tempPath,
            originalName,
            sizeBytes: size,
            header: headerBuffer.subarray(0, headerLength)
          })
          logUpload(`完成 id=${id} filename=${originalName} size=${size}`)
          sendJson(res, 200, { code: 200, message: '成功', data: item })
        } catch (error) {
          const message = error instanceof Error ? error.message : '保存视频失败'
          logUpload(`失败 id=${id} status=400 message=${message}`)
          removeFileQuietly(tempPath)
          sendJson(res, 400, {
            code: 400,
            message
          })
        }
        resolveUpload()
      })
      req.pipe(out)
    })
    return
  }

  sendJson(res, 404, { code: 404, message: '接口不存在' })
}

async function main(): Promise<void> {
  const resourcesDir = env('STUDY_RESOURCES_DIR') || join(process.cwd(), 'build')
  const appRootDir = env('STUDY_APP_ROOT') || process.cwd()
  const dataDir = env('STUDY_DATA_DIR') || env('TRIM_PKGVAR') || join(process.cwd(), '.data-web')
  const rendererDir = resolve(env('STUDY_RENDERER_DIR') || join(process.cwd(), 'out', 'renderer'))
  const host = env('STUDY_HOST') || '0.0.0.0'
  const port = Number(env('STUDY_PORT') || env('TRIM_SERVICE_PORT') || 3867)
  const socketPath = env('STUDY_SOCKET') || env('SOCKET_PATH')
  const gatewayPrefix = normalizePrefix(
    env('STUDY_GATEWAY_PREFIX') || env('GATEWAY_PREFIX') || (socketPath ? '/app/zxstudy' : '')
  )

  mkdirSync(dataDir, { recursive: true })
  initPlatform({ userDataDir: dataDir, resourcesDir, appRootDir })
  setPrintService(createWebPrintService())
  setVideoTransferService({
    mode: 'web',
    async importFromPath() {
      throw new Error('网页端请直接在页面选择文件上传')
    }
  })
  initDb()

  const handlers = new Map<string, WireHandler>()
  registerIpcHandlers((channel, handler) => handlers.set(channel, handler))
  const allowedChannels = new Set(IPC_CHANNELS)
  const version = appVersion(appRootDir)

  const server = createServer((req, res) => {
    void (async () => {
      const method = req.method ?? 'GET'
      let pathname: string
      let search: string
      let searchParams: URLSearchParams
      try {
        const parsed = new URL(req.url ?? '/', 'http://localhost')
        pathname = parsed.pathname
        search = parsed.search
        searchParams = parsed.searchParams
      } catch {
        sendJson(res, 400, { code: 400, message: '请求地址不合法' })
        return
      }

      if (gatewayPrefix && pathname === gatewayPrefix) {
        if (method === 'GET' || method === 'HEAD') {
          res.writeHead(302, { Location: `${gatewayPrefix}/${search}` })
          res.end()
          return
        }
        pathname = '/'
      } else if (gatewayPrefix && pathname.startsWith(`${gatewayPrefix}/`)) {
        pathname = pathname.slice(gatewayPrefix.length) || '/'
      }

      if (pathname === '/api/health' && (method === 'GET' || method === 'HEAD')) {
        sendJson(res, 200, { ok: true, version })
        return
      }

      if (pathname.startsWith('/api/video/')) {
        await handleVideoApi(req, res, method, pathname, searchParams)
        return
      }

      if (pathname === '/api/invoke') {
        if (method !== 'POST') {
          sendJson(res, 405, { code: 405, message: '请求方法不支持' })
          return
        }
        let body: { channel?: unknown; payload?: unknown }
        try {
          body = JSON.parse((await readBody(req)) || '{}') as { channel?: unknown; payload?: unknown }
        } catch (error) {
          const message = error instanceof Error ? error.message : '请求内容不合法'
          sendJson(res, 400, { code: 400, message })
          return
        }
        const channel = typeof body.channel === 'string' ? body.channel : ''
        const handler = handlers.get(channel)
        if (!allowedChannels.has(channel) || !handler) {
          sendJson(res, 403, { code: 403, message: '非法的调用通道' })
          return
        }
        try {
          const payload =
            body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)
              ? (body.payload as Record<string, unknown>)
              : {}
          const result = await handler(payload)
          if (UPLOAD_FLOW_CHANNELS.has(channel)) {
            const code = result && typeof result === 'object' ? (result as { code?: unknown }).code : undefined
            const message =
              result && typeof result === 'object' ? (result as { message?: unknown }).message : undefined
            console.log(`[api] ${channel} -> ${String(code)}${code === 200 ? '' : ` ${String(message ?? '')}`}`)
          }
          sendJson(res, 200, result)
        } catch (error) {
          console.error(`[server] ${channel} 处理失败：`, error)
          sendJson(res, 200, { code: 500, message: error instanceof Error ? error.message : '操作失败' })
        }
        return
      }

      if (method !== 'GET' && method !== 'HEAD') {
        sendJson(res, 405, { code: 405, message: '请求方法不支持' })
        return
      }

      serveStatic(rendererDir, req, res, pathname)
    })().catch((error) => {
      console.error('[server] 请求处理异常：', error)
      if (!res.headersSent) sendJson(res, 500, { code: 500, message: '服务内部错误' })
      else res.end()
    })
  })

  function cleanupSocket(): void {
    if (!socketPath) return
    try {
      rmSync(socketPath, { force: true })
    } catch {
      // 已删除或进程无权清理时忽略
    }
  }

  let closing = false
  server.requestTimeout = 0
  server.headersTimeout = 60_000
  function shutdown(signal: string): void {
    if (closing) return
    closing = true
    console.log(`[server] 收到 ${signal}，正在关闭`)
    server.close(() => {
      cleanupSocket()
      closeDb()
      process.exit(0)
    })
    setTimeout(() => {
      cleanupSocket()
      closeDb()
      process.exit(0)
    }, 3000).unref()
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))
  process.on('exit', cleanupSocket)

  server.on('error', (error) => {
    console.error('[server] 监听失败：', error)
    cleanupSocket()
    process.exit(1)
  })

  if (socketPath) {
    cleanupSocket()
    server.listen(socketPath, () => {
      const target = `${gatewayPrefix || '/'} → unix:${socketPath}`
      console.log(`[server] 正贤学习平台 Web 服务已启动：${target}`)
      console.log(`[server] 数据目录：${dataDir}`)
      console.log(`[server] 前端目录：${rendererDir}`)
    })
    return
  }

  server.listen(port, host, () => {
    console.log(`[server] 正贤学习平台 Web 服务已启动：http://${host}:${port}`)
    console.log(`[server] 数据目录：${dataDir}`)
    console.log(`[server] 前端目录：${rendererDir}`)
  })
}

void main().catch((error) => {
  console.error('[server] 启动失败：', error)
  process.exit(1)
})
