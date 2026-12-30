/**
 * 抖音链接下载视频测试：链接/短链解析、HTML 解析、无水印与回退、mock 下载进度/取消/失败、IPC 入库。
 * 运行：node scripts/run-electron-node.cjs .tmp/douyin-tests.cjs
 */
import assert from 'node:assert/strict'
import http from 'node:http'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { initPlatform } from '../electron/platform'
import { closeDb, getDb, initDb } from '../electron/db/connection'
import { setPrintService } from '../electron/print/registry'
import { registerIpcHandlers, type WireHandler } from '../electron/ipc'
import { IPC } from '../shared/ipc'
import { extractDouyinLink } from '../shared/douyin'
import {
  buildPlayCandidates,
  parseDouyinShareHtml,
  resetDouyinStateForTests
} from '../electron/video/douyin'
import { listAdminVideos } from '../electron/db/repositories/video.repo'
import { getVideosDir } from '../electron/video/storage'

const root = join(__dirname, '..')
const dataDir = mkdtempSync(join(tmpdir(), 'zx-douyin-test-'))
const SHARE_ID_OK = '7000000000000000001'
const SHARE_ID_DELETED = '7000000000000000002'
const SHARE_ID_PRIVATE = '7000000000000000003'
const SHARE_ID_CLEAN = '7000000000000000004'
const SHARE_ID_FALLBACK = '7000000000000000005'
const SHARE_ID_IMAGE = '7000000000000000006'
const SHARE_ID_BAD_HTML = '7000000000000000007'
const SHARE_ID_SLOW = '7000000000000000008'
const SHARE_ID_BIG = '7000000000000000009'
const SHARE_ID_BAD_MAGIC = '7000000000000000010'
const SHARE_ID_FORBIDDEN = '7000000000000000011'
const SHARE_ID_TIMEOUT = '7000000000000000012'

function makeMp4(size = 1024): Buffer {
  const buf = Buffer.alloc(size, 0)
  buf.writeUInt32BE(24, 0)
  buf.write('ftypisom', 4, 'latin1')
  for (let i = 32; i < size; i += 1) buf[i] = i % 251
  return buf
}
const sampleMp4 = makeMp4(1024)

let mockPort = 0
let handlers = new Map<string, WireHandler>()
const consoleLines: string[] = []
const originalConsoleLog = console.log

type TestCase = { name: string; fn: () => void | Promise<void> }
const tests: TestCase[] = []
function test(name: string, fn: () => void | Promise<void>): void {
  tests.push({ name, fn })
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function makeItem(id: string, options: { title?: string; author?: string; playUrl?: string; cleanUrl?: string; images?: boolean } = {}): Record<string, unknown> {
  if (options.images) {
    return {
      aweme_id: id,
      desc: '图文作品标题',
      author: { nickname: '图文作者' },
      images: [{ url_list: ['https://example.com/a.jpg'] }]
    }
  }
  const video: Record<string, unknown> = {
    duration: 18360,
    play_addr: { url_list: [options.playUrl || `http://127.0.0.1:${mockPort}/aweme/v1/playwm/?video_id=v${options.title ?? 'default'}`] }
  }
  if (options.cleanUrl) {
    video.play_addr_h264 = { url_list: [options.cleanUrl] }
  }
  return {
    aweme_id: id,
    desc: options.title ?? '四年级上册期末总复习（人教版）',
    author: { nickname: options.author ?? '数学王老师' },
    duration: 18360,
    video
  }
}

function routerHtml(data: unknown, extra = ''): string {
  return `<!doctype html><html><head><script>${extra}</script></head><body><script>window._ROUTER_DATA = ${JSON.stringify(data)}</script></body></html>`
}

function pageHtml(id: string, options: { item?: Record<string, unknown> | null; filter?: unknown[]; statusCode?: number; statusMsg?: string; extra?: string } = {}): string {
  const itemList = options.item ? [options.item] : []
  return routerHtml(
    {
      loaderData: {
        'video_(id)/page': {
          videoInfoRes: {
            status_code: options.statusCode ?? 0,
            status_msg: options.statusMsg ?? '',
            filter_list: options.filter ?? [],
            item_list: itemList
          }
        }
      }
    },
    options.extra ?? ''
  )
}

const sharePages = new Map<string, () => Promise<Response>>()
sharePages.set(SHARE_ID_OK, async () =>
  new Response(pageHtml(SHARE_ID_OK, { item: makeItem(SHARE_ID_OK, { title: '测试视频标题', playUrl: `http://127.0.0.1:${mockPort}/aweme/v1/playwm/?video_id=v7001` }) }), {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' }
  })
)
sharePages.set(SHARE_ID_DELETED, async () =>
  new Response(
    pageHtml(SHARE_ID_DELETED, { filter: [{ filter_reason: '作品已删除' }] }),
    { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  )
)
sharePages.set(SHARE_ID_PRIVATE, async () =>
  new Response(
    pageHtml(SHARE_ID_PRIVATE, { filter: [{ detail_msg: '该作品为私密作品，需要登录后观看' }] }),
    { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  )
)
sharePages.set(SHARE_ID_CLEAN, async () =>
  new Response(
    pageHtml(SHARE_ID_CLEAN, {
      item: makeItem(SHARE_ID_CLEAN, {
        title: '无水印直链视频',
        author: '干净作者',
        playUrl: `http://127.0.0.1:${mockPort}/aweme/v1/playwm/?video_id=v7004`,
        cleanUrl: `http://127.0.0.1:${mockPort}/cdn/v7004.mp4`
      })
    }),
    { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  )
)
sharePages.set(SHARE_ID_FALLBACK, async () =>
  new Response(
    pageHtml(SHARE_ID_FALLBACK, {
      item: makeItem(SHARE_ID_FALLBACK, {
        title: '带回退视频',
        playUrl: `http://127.0.0.1:${mockPort}/aweme/v1/playwm/?video_id=v7005`
      })
    }),
    { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  )
)
sharePages.set(SHARE_ID_IMAGE, async () =>
  new Response(pageHtml(SHARE_ID_IMAGE, { item: makeItem(SHARE_ID_IMAGE, { images: true }) }), {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' }
  })
)
sharePages.set(SHARE_ID_BAD_HTML, async () =>
  new Response('<html><body>请完成安全验证后继续访问</body></html>', {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' }
  })
)
sharePages.set(SHARE_ID_SLOW, async () =>
  new Response(
    pageHtml(SHARE_ID_SLOW, { item: makeItem(SHARE_ID_SLOW, { title: '慢速下载', playUrl: `http://127.0.0.1:${mockPort}/aweme/v1/playwm/?video_id=v7008` }) }),
    { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  )
)
sharePages.set(SHARE_ID_BIG, async () =>
  new Response(
    pageHtml(SHARE_ID_BIG, { item: makeItem(SHARE_ID_BIG, { title: '超大视频', playUrl: `http://127.0.0.1:${mockPort}/aweme/v1/playwm/?video_id=v7009` }) }),
    { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  )
)
sharePages.set(SHARE_ID_BAD_MAGIC, async () =>
  new Response(
    pageHtml(SHARE_ID_BAD_MAGIC, { item: makeItem(SHARE_ID_BAD_MAGIC, { title: '坏文件', playUrl: `http://127.0.0.1:${mockPort}/aweme/v1/playwm/?video_id=v7010` }) }),
    { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  )
)
sharePages.set(SHARE_ID_FORBIDDEN, async () =>
  new Response(
    pageHtml(SHARE_ID_FORBIDDEN, { item: makeItem(SHARE_ID_FORBIDDEN, { title: '禁止下载', playUrl: `http://127.0.0.1:${mockPort}/aweme/v1/playwm/?video_id=v7011` }) }),
    { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  )
)
sharePages.set(SHARE_ID_TIMEOUT, async () => {
  await sleep(600)
  return new Response(pageHtml(SHARE_ID_TIMEOUT, { item: makeItem(SHARE_ID_TIMEOUT) }), {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' }
  })
})

function serveRange(req: http.IncomingMessage, res: http.ServerResponse, buf: Buffer): void {
  const range = req.headers.range
  res.setHeader('Content-Type', 'video/mp4')
  res.setHeader('Accept-Ranges', 'bytes')
  if (range) {
    const match = /^bytes=(\d+)-(\d+)$/.exec(range)
    if (match) {
      const start = Number(match[1])
      const end = Math.min(Number(match[2]), buf.length - 1)
      res.statusCode = 206
      res.setHeader('Content-Range', `bytes ${start}-${end}/${buf.length}`)
      res.setHeader('Content-Length', end - start + 1)
      res.end(buf.subarray(start, end + 1))
      return
    }
  }
  res.statusCode = 200
  res.setHeader('Content-Length', buf.length)
  res.end(buf)
}

const mockServer = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${mockPort}`)
  const path = url.pathname
  if (path === '/aweme/v1/play/' || path === '/aweme/v1/playwm/') {
    const videoId = url.searchParams.get('video_id') || ''
    const isPlay = path.endsWith('/play/')
    if (videoId === 'v7005' && isPlay) {
      res.statusCode = 404
      res.end('not found')
      return
    }
    let target = '/cdn/data.mp4'
    if (videoId === 'v7004') target = '/cdn/v7004.mp4'
    else if (videoId === 'v7008' && isPlay) target = '/cdn/slow.mp4'
    else if (videoId === 'v7009') target = '/cdn/big.mp4'
    else if (videoId === 'v7010') target = '/cdn/bad.mp4'
    else if (videoId === 'v7011') target = '/cdn/forbidden.mp4'
    res.statusCode = 302
    res.setHeader('Location', target)
    res.end()
    return
  }
  if (path === '/cdn/data.mp4' || path === '/cdn/v7004.mp4') {
    serveRange(req, res, sampleMp4)
    return
  }
  if (path === '/cdn/big.mp4') {
    serveRange(req, res, makeMp4(2000))
    return
  }
  if (path === '/cdn/bad.mp4') {
    serveRange(req, res, Buffer.from('this is definitely not a valid mp4 file'))
    return
  }
  if (path === '/cdn/forbidden.mp4') {
    if (req.headers.range) {
      serveRange(req, res, sampleMp4)
    } else {
      res.statusCode = 403
      res.end('forbidden')
    }
    return
  }
  if (path === '/cdn/slow.mp4') {
    if (req.headers.range) {
      serveRange(req, res, sampleMp4)
      return
    }
    res.statusCode = 200
    res.setHeader('Content-Type', 'video/mp4')
    res.setHeader('Content-Length', String(sampleMp4.length * 20))
    let sent = 0
    const timer = setInterval(() => {
      if (sent >= sampleMp4.length * 20) {
        clearInterval(timer)
        res.end()
        return
      }
      const chunk = Buffer.alloc(256, 1)
      sent += chunk.length
      res.write(chunk)
    }, 80)
    req.on('close', () => clearInterval(timer))
    return
  }
  res.statusCode = 404
  res.end('not found')
})

let localPortCursor = 32000
function nextLocalPort(): number {
  localPortCursor += 1
  if (localPortCursor > 48000) localPortCursor = 32000
  return localPortCursor
}

interface ForwardInit {
  method?: string
  headers?: Record<string, string>
  body?: unknown
  signal?: AbortSignal
  redirect?: 'follow' | 'manual' | 'error'
}

function forwardHttp(url: URL, init: ForwardInit, redirects = 0): Promise<Response> {
  return new Promise((resolve, reject) => {
    const signal = init.signal
    if (signal?.aborted) {
      reject(new DOMException('The operation was aborted', 'AbortError'))
      return
    }
    const headers: Record<string, string> = {}
    for (const [key, value] of Object.entries(init.headers || {})) headers[key] = String(value)
    const request = http.request(
      {
        hostname: url.hostname,
        port: Number(url.port) || 80,
        path: `${url.pathname}${url.search}`,
        method: init.method || 'GET',
        headers,
        localAddress: '127.0.0.1',
        localPort: nextLocalPort()
      },
      (res) => {
        const status = res.statusCode || 500
        const location = res.headers.location
        if (location && status >= 300 && status < 400 && init.redirect !== 'manual') {
          res.resume()
          if (redirects >= 5) {
            reject(new Error('too many redirects'))
            return
          }
          const next = new URL(location, url)
          forwardHttp(next, { ...init, redirect: init.redirect }, redirects + 1).then(resolve, reject)
          return
        }
        const responseHeaders = new Headers()
        for (const [key, value] of Object.entries(res.headers)) {
          if (Array.isArray(value)) for (const item of value) responseHeaders.append(key, item)
          else if (value !== undefined) responseHeaders.set(key, String(value))
        }
        if (init.method === 'HEAD' || status === 204 || status === 304) {
          res.resume()
          resolve(new Response(null, { status, statusText: res.statusMessage, headers: responseHeaders }))
          return
        }
        let streamController: ReadableStreamDefaultController<Uint8Array> | null = null
        const onAbort = (): void => {
          request.destroy()
          try {
            streamController?.error(new DOMException('The operation was aborted', 'AbortError'))
          } catch {
            // 忽略重复错误
          }
        }
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            streamController = controller
            if (signal) {
              if (signal.aborted) onAbort()
              else signal.addEventListener('abort', onAbort, { once: true })
            }
            res.on('data', (chunk: Buffer) => {
              try {
                controller.enqueue(new Uint8Array(chunk))
              } catch {
                // 流已关闭
              }
            })
            res.on('end', () => {
              try {
                controller.close()
              } catch {
                // 已关闭
              }
            })
            res.on('error', (error) => {
              try {
                controller.error(error)
              } catch {
                // 已报错
              }
            })
          },
          cancel() {
            request.destroy()
          }
        })
        resolve(new Response(stream, { status, statusText: res.statusMessage, headers: responseHeaders }))
      }
    )
    request.on('error', (error) => {
      if (signal?.aborted) reject(new DOMException('The operation was aborted', 'AbortError'))
      else reject(error)
    })
    if (init.body !== undefined && init.body !== null) request.write(String(init.body))
    request.end()
  })
}

const fetchMock = async (input: unknown, init: ForwardInit = {}): Promise<Response> => {
  const raw = typeof input === 'string' ? input : String((input as { url?: string }).url || input)
  const url = new URL(raw)
  if (init.signal?.aborted) throw new DOMException('The operation was aborted', 'AbortError')
  if (url.hostname === 'www.iesdouyin.com' && url.pathname.startsWith('/share/')) {
    const match = /^\/share\/(video|note)\/(\d+)/.exec(url.pathname)
    if (!match) {
      return new Response('not found', { status: 404 })
    }
    if (match[1] === 'note') {
      return new Response(pageHtml(match[2], { item: makeItem(match[2], { images: true }) }), {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      })
    }
    const id = match[2]
    if (id === '7099000000000000000') return new Response('not found', { status: 404 })
    const handler = sharePages.get(id)
    if (!handler) return new Response('not found', { status: 404 })
    const promise = handler()
    if (!init.signal) return promise
    return new Promise<Response>((resolve, reject) => {
      const signal = init.signal as AbortSignal
      const onAbort = (): void => reject(new DOMException('The operation was aborted', 'AbortError'))
      if (signal.aborted) {
        onAbort()
        return
      }
      signal.addEventListener('abort', onAbort, { once: true })
      promise.then(
        (response) => {
          signal.removeEventListener('abort', onAbort)
          resolve(response)
        },
        (error) => {
          signal.removeEventListener('abort', onAbort)
          reject(error)
        }
      )
    })
  }
  if (url.hostname === 'v.douyin.com' || url.hostname === 'z.douyin.com') {
    const shortId = url.pathname.replace(/^\/+/, '').replace(/\/+$/, '')
    if (shortId === 'iRNBho6u') {
      return new Response(null, {
        status: 302,
        headers: { Location: `https://www.iesdouyin.com/share/video/${SHARE_ID_OK}/?region=CN` }
      })
    }
    if (shortId === 'noteLink') {
      return new Response(null, {
        status: 302,
        headers: { Location: `https://www.iesdouyin.com/share/note/${SHARE_ID_IMAGE}/` }
      })
    }
    if (shortId === 'deadLink') {
      return new Response(null, {
        status: 302,
        headers: { Location: 'sslocal://webcast_redirect?entry=welfare' }
      })
    }
    if (shortId === 'homeLink') {
      return new Response(null, { status: 302, headers: { Location: 'https://www.douyin.com/' } })
    }
    return new Response(null, { status: 302, headers: { Location: `https://www.douyin.com/video/${SHARE_ID_OK}` } })
  }
  return forwardHttp(url, init)
}

async function call(channel: string, payload: Record<string, unknown>): Promise<{ code: number; message: string; data?: unknown }> {
  const handler = handlers.get(channel)
  if (!handler) throw new Error(`missing handler ${channel}`)
  return (await handler(payload)) as { code: number; message: string; data?: unknown }
}

async function callOk<T>(channel: string, payload: Record<string, unknown>): Promise<T> {
  const result = await call(channel, payload)
  assert.equal(result.code, 200, `${channel} 失败：${result.message}`)
  return result.data as T
}

interface ResolveInfo {
  awemeId: string
  title: string
  author: string | null
  durationSec: number | null
  sizeBytes: number | null
  watermarkFree: boolean
  downloadNote: string
}

interface ProgressInfo {
  jobId: string
  status: string
  percent: number | null
  downloadedBytes: number
  totalBytes: number | null
  message: string | null
  video: {
    id: number
    title: string
    origin: string
    author: string | null
    mimeType: string | null
    sizeBytes: number
    durationSec: number | null
    hasFile: boolean
    sourceType: string
  } | null
}

async function waitJob(token: string, jobId: string, until: (p: ProgressInfo) => boolean, timeoutMs = 8000): Promise<ProgressInfo> {
  const start = Date.now()
  let last: ProgressInfo | null = null
  while (Date.now() - start < timeoutMs) {
    last = await callOk<ProgressInfo>(IPC.videoAdminDouyinProgress, { token, jobId })
    if (until(last)) return last
    await sleep(50)
  }
  throw new Error(`等待任务状态超时：${JSON.stringify(last)}`)
}

function videoInput(title: string): Record<string, unknown> {
  return { title, subjectId: 2, grade: 4, term: 'first', sort: 10, description: '抖音简介' }
}

let token = ''
let userId = 0

test('提取抖音链接：短链/视频页/分享页/modal_id/图文与无效文本', () => {
  const short = extractDouyinLink('7.43 复制打开抖音，看看【数学王老师的作品】 https://v.douyin.com/iRNBho6u/ 复制此链接')
  assert.equal(short?.kind, 'short')
  assert.equal(short?.url, 'https://v.douyin.com/iRNBho6u/')
  const shortNoScheme = extractDouyinLink('打开 v.douyin.com/abc123 看看')
  assert.equal(shortNoScheme?.url, 'https://v.douyin.com/abc123')
  const video = extractDouyinLink('https://www.douyin.com/video/6961737553342991651?previous_page=app_code_link')
  assert.equal(video?.kind, 'video')
  assert.equal(video?.awemeId, '6961737553342991651')
  const share = extractDouyinLink('https://www.iesdouyin.com/share/video/6961737553342991651/?region=CN')
  assert.equal(share?.awemeId, '6961737553342991651')
  const mobileShare = extractDouyinLink('https://m.douyin.com/share/video/6961737553342991651')
  assert.equal(mobileShare?.awemeId, '6961737553342991651')
  const modal = extractDouyinLink('https://www.douyin.com/discover?modal_id=6961737553342991651')
  assert.equal(modal?.awemeId, '6961737553342991651')
  const note = extractDouyinLink('https://www.douyin.com/note/6961737553342991651')
  assert.equal(note?.kind, 'note')
  assert.equal(extractDouyinLink('这不是抖音链接'), null)
  assert.equal(extractDouyinLink('https://notdouyin.com/video/6961737553342991651'), null)
})

test('解析分享页 HTML：标题/作者/时长/候选地址排序与错误提示', () => {
  const html = pageHtml(SHARE_ID_OK, {
    item: makeItem(SHARE_ID_OK, { title: '标题 A', author: '作者 A', playUrl: 'https://aweme.snssdk.com/aweme/v1/playwm/?video_id=abc' })
  })
  const parsed = parseDouyinShareHtml(html, SHARE_ID_OK)
  assert.equal(parsed.title, '标题 A')
  assert.equal(parsed.author, '作者 A')
  assert.equal(parsed.durationSec, 18.4)
  assert.ok(parsed.candidates.length >= 2)
  assert.equal(parsed.candidates[0].watermarkFree, true)
  assert.equal(parsed.candidates[0].url, 'https://aweme.snssdk.com/aweme/v1/play/?video_id=abc')
  assert.equal(parsed.candidates[1].watermarkFree, false)
  assert.equal(parsed.candidates[1].url, 'https://aweme.snssdk.com/aweme/v1/playwm/?video_id=abc')

  const cleanHtml = pageHtml(SHARE_ID_CLEAN, {
    item: makeItem(SHARE_ID_CLEAN, {
      playUrl: 'https://aweme.snssdk.com/aweme/v1/playwm/?video_id=abc',
      cleanUrl: 'https://cdn.example.com/clean.mp4'
    })
  })
  const clean = parseDouyinShareHtml(cleanHtml, SHARE_ID_CLEAN)
  assert.equal(clean.candidates[0].source, 'clean')
  assert.equal(clean.candidates[0].url, 'https://cdn.example.com/clean.mp4')
  assert.equal(buildPlayCandidates({ play_addr: { url_list: ['//cdn.example.com/a.mp4'] } })[0].url, 'https://cdn.example.com/a.mp4')

  assert.throws(() => parseDouyinShareHtml('<html>安全验证</html>', '1'), /安全验证/)
  assert.throws(
    () => parseDouyinShareHtml(pageHtml('1', { filter: [{ filter_reason: '作品已删除' }] }), '1'),
    /不存在或已被删除/
  )
  assert.throws(
    () => parseDouyinShareHtml(pageHtml('1', { filter: [{ filter_reason: '私密作品需要登录' }] }), '1'),
    /需要登录或为私密/
  )
  assert.throws(
    () => parseDouyinShareHtml(pageHtml('1', { item: makeItem('1', { images: true }) }), '1'),
    /图文/
  )
})

test('初始化平台、管理员登录与学生账号', async () => {
  initPlatform({ userDataDir: dataDir, resourcesDir: join(root, 'build'), appRootDir: root })
  initDb()
  setPrintService({ startPrintJanitor() {} } as unknown as Parameters<typeof setPrintService>[0])
  registerIpcHandlers((channel, handler) => handlers.set(channel, handler))
  const auth = await callOk<{ token: string }>(IPC.videoAdminAuth, { password: '329216' })
  token = auth.token
  const user = await callOk<{ id: number }>(IPC.userCreate, { name: '抖音测试学生', grade: 4 })
  userId = user.id
})

test('解析 IPC 鉴权与无效链接提示', async () => {
  const noAuth = await call(IPC.videoAdminDouyinResolve, { token: 'bad-token', text: 'https://v.douyin.com/iRNBho6u/' })
  assert.equal(noAuth.code, 400)
  assert.match(noAuth.message, /管理登录已失效/)
  const invalid = await call(IPC.videoAdminDouyinResolve, { token, text: '随便一段没有链接的文字' })
  assert.equal(invalid.code, 400)
  assert.match(invalid.message, /链接无效/)
  const note = await call(IPC.videoAdminDouyinResolve, { token, text: 'https://www.douyin.com/note/6961737553342991651' })
  assert.equal(note.code, 400)
  assert.match(note.message, /图文/)
})

test('短链展开并解析元数据（无水印优先、自动回退提示）', async () => {
  const text = '7.43 复制打开抖音，看看【数学王老师的作品】 https://v.douyin.com/iRNBho6u/ 复制此链接'
  const result = await callOk<{ info: ResolveInfo }>(IPC.videoAdminDouyinResolve, { token, text })
  assert.equal(result.info.awemeId, SHARE_ID_OK)
  assert.equal(result.info.title, '测试视频标题')
  assert.equal(result.info.author, '数学王老师')
  assert.equal(result.info.durationSec, 18.4)
  assert.equal(result.info.sizeBytes, 1024)
  assert.equal(result.info.watermarkFree, true)
  assert.match(result.info.downloadNote, /无水印/)

  const clean = await callOk<{ info: ResolveInfo }>(IPC.videoAdminDouyinResolve, {
    token,
    text: `https://www.douyin.com/video/${SHARE_ID_CLEAN}`
  })
  assert.equal(clean.info.watermarkFree, true)
  assert.match(clean.info.downloadNote, /无水印/)

  const fallback = await callOk<{ info: ResolveInfo }>(IPC.videoAdminDouyinResolve, {
    token,
    text: `https://www.douyin.com/video/${SHARE_ID_FALLBACK}`
  })
  assert.equal(fallback.info.watermarkFree, false)
  assert.match(fallback.info.downloadNote, /带水印/)

  const deadShort = await call(IPC.videoAdminDouyinResolve, { token, text: 'https://v.douyin.com/deadLink/' })
  assert.equal(deadShort.code, 400)
  assert.match(deadShort.message, /短链接已失效/)
  const noteShort = await call(IPC.videoAdminDouyinResolve, { token, text: 'https://v.douyin.com/noteLink/' })
  assert.equal(noteShort.code, 400)
  assert.match(noteShort.message, /图文/)
  const homeShort = await call(IPC.videoAdminDouyinResolve, { token, text: 'https://v.douyin.com/homeLink/' })
  assert.equal(homeShort.code, 400)
  assert.match(homeShort.message, /短链接已失效/)
})

test('解析失败提示：已删除/需要登录/图文/404/验证页面/网络超时', async () => {
  const cases: Array<{ id: string; pattern: RegExp }> = [
    { id: SHARE_ID_DELETED, pattern: /不存在或已被删除/ },
    { id: SHARE_ID_PRIVATE, pattern: /需要登录或为私密/ },
    { id: SHARE_ID_IMAGE, pattern: /图文/ },
    { id: '7099000000000000000', pattern: /HTTP 404/ },
    { id: SHARE_ID_BAD_HTML, pattern: /安全验证/ }
  ]
  for (const item of cases) {
    const result = await call(IPC.videoAdminDouyinResolve, {
      token,
      text: `https://www.douyin.com/video/${item.id}`
    })
    assert.equal(result.code, 400, `case ${item.id} 应失败`)
    assert.match(result.message, item.pattern)
  }
  process.env.STUDY_DOUYIN_TIMEOUT_MS = '150'
  try {
    const timeout = await call(IPC.videoAdminDouyinResolve, {
      token,
      text: `https://www.douyin.com/video/${SHARE_ID_TIMEOUT}`
    })
    assert.equal(timeout.code, 400)
    assert.match(timeout.message, /超时/)
  } finally {
    delete process.env.STUDY_DOUYIN_TIMEOUT_MS
  }
})

test('mock 下载并入库：进度、标题/简介/年级/册次/学科、学生端可见', async () => {
  resetDouyinStateForTests()
  const text = `7.43 复制打开抖音 https://www.douyin.com/video/${SHARE_ID_OK}`
  const resolved = await callOk<{ info: ResolveInfo }>(IPC.videoAdminDouyinResolve, { token, text })
  assert.equal(resolved.info.title, '测试视频标题')
  const started = await callOk<{ jobId: string }>(IPC.videoAdminDouyinStart, {
    token,
    text,
    input: videoInput('老师修改后的标题')
  })
  assert.ok(started.jobId)
  const done = await waitJob(token, started.jobId, (p) => p.status === 'done' || p.status === 'error')
  assert.equal(done.status, 'done', done.message ?? '')
  assert.equal(done.percent, 100)
  assert.equal(done.downloadedBytes, 1024)
  assert.ok(done.video)
  assert.equal(done.video.title, '老师修改后的标题')
  assert.equal(done.video.origin, 'douyin')
  assert.equal(done.video.author, '数学王老师')
  assert.equal(done.video.mimeType, 'video/mp4')
  assert.equal(done.video.sizeBytes, 1024)
  assert.equal(done.video.hasFile, true)
  assert.equal(done.video.sourceType, 'file')
  assert.equal(done.video.durationSec, 18.4)

  const row = getDb()
    .prepare('SELECT origin, author, description, grade, term, subject_id, file_name, original_name FROM video WHERE id = ?')
    .get(done.video.id) as {
    origin: string
    author: string
    description: string
    grade: number
    term: string
    subject_id: number
    file_name: string
    original_name: string
  }
  assert.equal(row.origin, 'douyin')
  assert.equal(row.author, '数学王老师')
  assert.equal(row.description, '抖音简介')
  assert.equal(row.grade, 4)
  assert.equal(row.term, 'first')
  assert.equal(row.subject_id, 2)
  assert.match(row.file_name, /^[0-9a-f-]+\.mp4$/)
  assert.match(row.original_name, /^老师修改后的标题\.mp4$/)
  const filePath = join(getVideosDir(), row.file_name)
  assert.equal(existsSync(filePath), true)
  assert.equal(readFileSync(filePath).length, 1024)
  assert.equal(readFileSync(filePath).subarray(4, 8).toString('latin1'), 'ftyp')

  const adminList = listAdminVideos({ grade: 4, term: 'first', subjectId: 2 })
  assert.ok(adminList.some((item) => item.id === done.video?.id && item.origin === 'douyin'))
  const studentList = await callOk<Array<{ id: number; title: string }>>(IPC.videoList, {
    userId,
    grade: 4,
    term: 'first',
    subjectId: 2
  })
  assert.ok(studentList.some((item) => item.id === done.video?.id && item.title === '老师修改后的标题'))
})

test('下载超时/超限/坏魔数/403 回退与取消清理', async () => {
  resetDouyinStateForTests()
  // 超过大小上限（解析时已得到大小）
  process.env.STUDY_VIDEO_MAX_BYTES = '500'
  try {
    const bigStart = await callOk<{ jobId: string }>(IPC.videoAdminDouyinStart, {
      token,
      text: `https://www.douyin.com/video/${SHARE_ID_BIG}`,
      input: videoInput('超大视频测试')
    })
    const big = await waitJob(token, bigStart.jobId, (p) => p.status === 'error' || p.status === 'done')
    assert.equal(big.status, 'error')
    assert.match(big.message || '', /视频文件过大/)
  } finally {
    delete process.env.STUDY_VIDEO_MAX_BYTES
  }

  // 下载到非 MP4 内容
  const badStart = await callOk<{ jobId: string }>(IPC.videoAdminDouyinStart, {
    token,
    text: `https://www.douyin.com/video/${SHARE_ID_BAD_MAGIC}`,
    input: videoInput('坏文件测试')
  })
  const bad = await waitJob(token, badStart.jobId, (p) => p.status === 'error' || p.status === 'done')
  assert.equal(bad.status, 'error')
  assert.match(bad.message || '', /不是有效的 MP4/)

  // 探测成功但实际下载 403
  const forbidStart = await callOk<{ jobId: string }>(IPC.videoAdminDouyinStart, {
    token,
    text: `https://www.douyin.com/video/${SHARE_ID_FORBIDDEN}`,
    input: videoInput('禁止下载测试')
  })
  const forbid = await waitJob(token, forbidStart.jobId, (p) => p.status === 'error' || p.status === 'done')
  assert.equal(forbid.status, 'error')
  assert.match(forbid.message || '', /HTTP 403/)

  // 取消下载并清理临时文件与记录
  const beforeCount = (getDb().prepare('SELECT COUNT(*) AS c FROM video').get() as { c: number }).c
  const slowStart = await callOk<{ jobId: string }>(IPC.videoAdminDouyinStart, {
    token,
    text: `https://www.douyin.com/video/${SHARE_ID_SLOW}`,
    input: videoInput('取消下载测试')
  })
  const downloading = await waitJob(
    token,
    slowStart.jobId,
    (p) => p.status === 'downloading' && p.downloadedBytes > 0
  )
  assert.equal(downloading.status, 'downloading')
  assert.ok((downloading.totalBytes || 0) > downloading.downloadedBytes)
  const canceled = await callOk<{ canceled: boolean }>(IPC.videoAdminDouyinCancel, {
    token,
    jobId: slowStart.jobId
  })
  assert.equal(canceled.canceled, true)
  const canceledProgress = await callOk<ProgressInfo>(IPC.videoAdminDouyinProgress, {
    token,
    jobId: slowStart.jobId
  })
  assert.equal(canceledProgress.status, 'canceled')
  await sleep(300)
  const afterCount = (getDb().prepare('SELECT COUNT(*) AS c FROM video').get() as { c: number }).c
  assert.equal(afterCount, beforeCount)
  const tmpDir = join(getVideosDir(), '.tmp')
  if (existsSync(tmpDir)) {
    assert.deepEqual(
      readdirSync(tmpDir).filter((name) => name.endsWith('.part')),
      []
    )
  }
  const cancelAgain = await callOk<{ canceled: boolean }>(IPC.videoAdminDouyinCancel, {
    token,
    jobId: slowStart.jobId
  })
  assert.equal(cancelAgain.canceled, false)
})

async function main(): Promise<void> {
  await new Promise<void>((resolve) => {
    mockServer.listen(0, '127.0.0.1', () => {
      const address = mockServer.address()
      mockPort = typeof address === 'object' && address ? address.port : 0
      resolve()
    })
  })
  globalThis.fetch = fetchMock as unknown as typeof fetch
  console.log = (...args: unknown[]) => {
    const text = args.map((item) => String(item)).join(' ')
    if (text.includes('[douyin]')) consoleLines.push(text)
    originalConsoleLog(...args)
  }
  let passed = 0
  const failures: string[] = []
  try {
    for (const item of tests) {
      try {
        await item.fn()
        passed += 1
        console.log(`ok   ${item.name}`)
      } catch (error) {
        failures.push(item.name)
        console.error(`FAIL ${item.name}`)
        console.error(error instanceof Error ? error.stack ?? error.message : String(error))
      }
    }
  } finally {
    baseUrlCleanup()
    mockServer.close()
    await sleep(100)
    try {
      closeDb()
    } catch {
      // 忽略关闭失败
    }
    rmSync(dataDir, { recursive: true, force: true })
  }
  console.log(`\n${passed}/${tests.length} 通过`)
  if (failures.length > 0) {
    console.error(`失败用例：\n- ${failures.join('\n- ')}`)
    process.exit(1)
  }
}

function baseUrlCleanup(): void {
  // 保持接口占位，方便后续清理
}

void main()
