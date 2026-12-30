import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import {
  createReadStream,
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
import { createWebPrintService } from './print.web'
import { IPC_CHANNELS } from '../shared/ipc'

const MAX_BODY_BYTES = 64 * 1024 * 1024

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
      try {
        const parsed = new URL(req.url ?? '/', 'http://localhost')
        pathname = parsed.pathname
        search = parsed.search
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
          sendJson(res, 200, await handler(payload))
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
