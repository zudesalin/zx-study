/**
 * AI 配置、批量修改与 AI 出题测试：使用本地 mock OpenAI 兼容服务（/v1/chat/completions）。
 * 运行：node scripts/run-electron-node.cjs .tmp/ai-tests.cjs
 */
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { initPlatform } from '../electron/platform'
import { closeDb, getDb, initDb } from '../electron/db/connection'
import { setPrintService } from '../electron/print/registry'
import { registerIpcHandlers, type WireHandler } from '../electron/ipc'
import { IPC } from '../shared/ipc'
import { getQuestion, pageQuestions } from '../electron/db/repositories/question.repo'
import { buildChatCompletionsUrl } from '../electron/ai/client'

const root = join(__dirname, '..')
const dataDir = mkdtempSync(join(tmpdir(), 'zx-ai-test-'))
const MOCK_KEY = 'sk-mock-test-key-123456'

type TestCase = { name: string; fn: () => void | Promise<void> }
const tests: TestCase[] = []
const originalLog = console.log
const backendLogs: string[] = []
const capturedRequests: Array<{ url: string; authorization: string; body: Record<string, unknown> }> = []

function test(name: string, fn: () => void | Promise<void>): void {
  tests.push({ name, fn })
}

function log(...args: unknown[]): void {
  const text = args.map((item) => String(item)).join(' ')
  backendLogs.push(text)
  originalLog(...args)
}

const mockState: {
  modifyMode: 'ok' | 'invalid' | 'badjson' | '429' | '500' | 'missing'
  generateMode: 'ok' | 'invalid' | 'badjson' | '429' | '500' | 'missingkeywords'
  counter: number
} = {
  modifyMode: 'ok',
  generateMode: 'ok',
  counter: 1
}

function replyJson(res: http.ServerResponse, status: number, content: string): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(
    JSON.stringify({
      id: 'chatcmpl-mock',
      object: 'chat.completion',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }]
    })
  )
}

function replyError(res: http.ServerResponse, status: number, message: string): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify({ error: { message } }))
}

const mockServer = http.createServer((req, res) => {
  if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
    res.statusCode = 404
    res.end('not found')
    return
  }
  let raw = ''
  req.on('data', (chunk) => {
    raw += chunk
  })
  req.on('end', () => {
    let body: Record<string, unknown> = {}
    try {
      body = JSON.parse(raw) as Record<string, unknown>
    } catch {
      replyError(res, 400, 'bad json')
      return
    }
    const headers = req.headers
    const authorization = String(headers.authorization ?? '')
    capturedRequests.push({ url: req.url || '', authorization, body })
    const model = String(body.model ?? '')
    if (model === 'mock-authfail' || authorization !== `Bearer ${MOCK_KEY}`) {
      replyError(res, 401, 'invalid api key')
      return
    }
    if (model === 'mock-429') {
      replyError(res, 429, 'rate limit exceeded')
      return
    }
    if (model === 'mock-500') {
      replyError(res, 500, 'upstream error')
      return
    }
    if (model === 'mock-400') {
      replyError(res, 400, 'model not found')
      return
    }
    const messages = Array.isArray(body.messages)
      ? (body.messages as Array<{ role?: string; content?: string }>)
      : []
    const userText = messages
      .filter((item) => item.role === 'user')
      .map((item) => String(item.content ?? ''))
      .join('\n')

    if (userText.includes('测试 AI 接口连通性')) {
      replyJson(res, 200, 'OK')
      return
    }

    if (userText.includes('原题列表（JSON）：')) {
      if (mockState.modifyMode === '429') {
        replyError(res, 429, 'rate limit')
        return
      }
      if (mockState.modifyMode === '500') {
        replyError(res, 500, 'server error')
        return
      }
      if (mockState.modifyMode === 'badjson') {
        replyJson(res, 200, '这不是 JSON，只是一段说明文字。')
        return
      }
      const marker = '原题列表（JSON）：'
      const jsonText = userText.slice(userText.indexOf(marker) + marker.length).trim()
      let originals: Array<Record<string, unknown>> = []
      try {
        originals = JSON.parse(jsonText) as Array<Record<string, unknown>>
      } catch {
        replyError(res, 400, 'bad prompt json')
        return
      }
      const items = originals.map((orig, index) => {
        const base = {
          id: orig.id,
          type: orig.type,
          difficulty: Math.min(3, Number(orig.difficulty ?? 2) + 1),
          stem: `${String(orig.stem)}（AI变式）`,
          options: orig.options,
          answer: orig.answer,
          solution: `AI新解析：${String(orig.solution ?? '')}${index === 999 ? '' : ''}`.trim()
        }
        if (mockState.modifyMode === 'invalid' && index === 0) {
          return { ...base, solution: '' }
        }
        return base
      })
      const output = mockState.modifyMode === 'missing' ? items.slice(1) : items
      replyJson(res, 200, JSON.stringify({ items: output }))
      return
    }

    if (userText.includes('请为小学') && userText.includes('生成')) {
      if (mockState.generateMode === '429') {
        replyError(res, 429, 'rate limit')
        return
      }
      if (mockState.generateMode === '500') {
        replyError(res, 500, 'server error')
        return
      }
      if (mockState.generateMode === 'badjson') {
        replyJson(res, 200, '无法输出 JSON')
        return
      }
      const countMatch = /数量：(\d+)\s*道/.exec(userText)
      const count = Math.min(10, Math.max(1, Number(countMatch?.[1] ?? 1)))
      const isShortAnswer = userText.includes('（short_answer）')
      const items = Array.from({ length: count }, (_, index) => {
        const num = mockState.counter++
        const item = isShortAnswer
          ? {
              type: 'short_answer',
              difficulty: 3,
              stem: `【AI出题${num}】新生成的应用题${index + 1}：果园里有 45 个苹果，平均分给 ${num} 个小朋友，每人分到多少个苹果？请列式解答。`,
              answer: {
                reference: `每人分到 ${Math.floor(45 / num)} 个苹果。`,
                keywords: ['平均分', String(Math.floor(45 / num))]
              },
              solution: `AI 解析 ${num}：45 ÷ ${num} = ${Math.floor(45 / num)}（个），答：每人分到 ${Math.floor(45 / num)} 个苹果。`,
              score: 5
            }
          : {
              type: 'single',
              difficulty: 3,
              stem: `【AI出题${num}】新生成的应用题${index + 1}：小明买了 3 盒铅笔，每盒 ${num} 支，一共多少支？`,
              options: ['选项甲', '选项乙', '选项丙', '选项丁'],
              answer: 1,
              solution: `AI 解析 ${num}：3 × ${num} = ${3 * num}（支），选择 B。`,
              score: 2
            }
        if (mockState.generateMode === 'missingkeywords' && isShortAnswer) {
          return { ...item, answer: { reference: '每人分到一些苹果。' } }
        }
        if (mockState.generateMode === 'invalid' && index === 1) {
          return { ...item, solution: '' }
        }
        return item
      })
      replyJson(res, 200, JSON.stringify({ items }))
      return
    }

    replyJson(res, 200, 'OK')
  })
})

let mockPort = 0
let handlers = new Map<string, WireHandler>()
let portCursor = 32300
function nextPort(): number {
  portCursor += 1
  if (portCursor > 48000) portCursor = 32300
  return portCursor
}

function installFetchShim(): void {
  globalThis.fetch = ((input: unknown, init: RequestInit = {}) =>
    new Promise<Response>((resolve, reject) => {
      const rawUrl = typeof input === 'string' ? input : String((input as { url?: string }).url || input)
      const url = new URL(rawUrl)
      if (url.hostname !== '127.0.0.1') {
        reject(new TypeError('mock tests only allow localhost AI endpoint'))
        return
      }
      const headers: Record<string, string> = {}
      const initHeaders = init.headers as Record<string, string> | undefined
      if (initHeaders) {
        for (const [key, value] of Object.entries(initHeaders)) headers[key] = String(value)
      }
      const body = typeof init.body === 'string' ? init.body : null
      if (body !== null) headers['Content-Length'] = String(Buffer.byteLength(body))
      const req = http.request(
        {
          hostname: url.hostname,
          port: Number(url.port) || 80,
          path: `${url.pathname}${url.search}`,
          method: init.method || 'GET',
          headers,
          localAddress: '127.0.0.1',
          localPort: nextPort()
        },
        (res) => {
          const chunks: Buffer[] = []
          res.on('data', (chunk: Buffer) => chunks.push(chunk))
          res.on('end', () => {
            const responseHeaders = new Headers()
            for (const [key, value] of Object.entries(res.headers)) {
              if (Array.isArray(value)) for (const item of value) responseHeaders.append(key, item)
              else if (value !== undefined) responseHeaders.set(key, String(value))
            }
            resolve(
              new Response(Buffer.concat(chunks), {
                status: res.statusCode,
                statusText: res.statusMessage,
                headers: responseHeaders
              })
            )
          })
        }
      )
      const signal = init.signal
      if (signal) {
        if (signal.aborted) {
          req.destroy()
          reject(new DOMException('The operation was aborted', 'AbortError'))
          return
        }
        signal.addEventListener(
          'abort',
          () => {
            req.destroy()
            reject(new DOMException('The operation was aborted', 'AbortError'))
          },
          { once: true }
        )
      }
      req.on('error', (error) => reject(error))
      if (body !== null) req.write(body)
      req.end()
    })) as unknown as typeof fetch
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

let token = ''
const baseUrl = (): string => `http://127.0.0.1:${mockPort}/v1`
let profileA = ''
let profileB = ''

interface BankRow {
  id: number
  type: string
  options: string | null
  answer: string
  solution: string | null
  stem: string
  difficulty: number
}

function pickBankSingle(count: number): BankRow[] {
  const rows = getDb()
    .prepare(
      "SELECT id, type, options, answer, solution, stem, difficulty FROM bank.question WHERE subject_id = 2 AND type = 'single' AND options IS NOT NULL AND solution IS NOT NULL AND difficulty <= 2 ORDER BY id ASC LIMIT ?"
    )
    .all(count) as BankRow[]
  assert.equal(rows.length, count)
  return rows
}

test('buildChatCompletionsUrl 兼容常见 Base URL', () => {
  assert.equal(buildChatCompletionsUrl('https://api.deepseek.com'), 'https://api.deepseek.com/v1/chat/completions')
  assert.equal(buildChatCompletionsUrl('https://api.openai.com/v1'), 'https://api.openai.com/v1/chat/completions')
  assert.equal(
    buildChatCompletionsUrl('https://ark.cn-beijing.volces.com/api/v3'),
    'https://ark.cn-beijing.volces.com/api/v3/chat/completions'
  )
  assert.equal(
    buildChatCompletionsUrl('https://example.com/v1/chat/completions'),
    'https://example.com/v1/chat/completions'
  )
})

test('初始化平台并注册 IPC（管理员登录）', async () => {
  initPlatform({ userDataDir: dataDir, resourcesDir: join(root, 'build'), appRootDir: root })
  initDb()
  setPrintService({ startPrintJanitor() {} } as unknown as Parameters<typeof setPrintService>[0])
  registerIpcHandlers((channel, handler) => handlers.set(channel, handler))
  const auth = await callOk<{ token: string }>(IPC.videoAdminAuth, { password: '329216' })
  token = auth.token
})

test('AI 配置保存/掩码/多套切换/删除/校验，Key 不泄露到返回与日志', async () => {
  const noAuth = await call(IPC.aiProfiles, { token: 'bad-token' })
  assert.equal(noAuth.code, 400)
  assert.match(noAuth.message, /管理登录已失效/)

  const initial = await callOk<{ profiles: unknown[]; activeId: string | null }>(IPC.aiProfiles, { token })
  assert.deepEqual(initial.profiles, [])
  assert.equal(initial.activeId, null)

  const savedA = await callOk<{ id: string; apiKeyMasked: string; hasApiKey: boolean; isActive: boolean }>(
    IPC.aiProfileSave,
    {
      token,
      profile: {
        name: 'Mock 主配置',
        baseUrl: baseUrl(),
        apiKey: MOCK_KEY,
        model: 'mock-chat',
        temperature: 0.2,
        maxConcurrency: 2,
        timeoutMs: 8000
      }
    }
  )
  profileA = savedA.id
  assert.equal(savedA.hasApiKey, true)
  assert.equal(savedA.isActive, true)
  assert.notEqual(savedA.apiKeyMasked, MOCK_KEY)
  assert.ok(!savedA.apiKeyMasked.includes(MOCK_KEY))
  assert.ok(savedA.apiKeyMasked.includes('••••'))

  const savedB = await callOk<{ id: string; isActive: boolean; apiKeyMasked: string }>(
    IPC.aiProfileSave,
    {
      token,
      profile: {
        name: 'Mock 备用配置',
        baseUrl: baseUrl(),
        apiKey: MOCK_KEY,
        model: 'mock-chat-2',
        timeoutMs: 9000
      }
    }
  )
  profileB = savedB.id
  assert.equal(savedB.isActive, false)

  const config = await callOk<{ profiles: Array<{ id: string; apiKeyMasked: string; isActive: boolean }>; activeId: string }>(
    IPC.aiProfiles,
    { token }
  )
  assert.equal(config.profiles.length, 2)
  assert.equal(config.activeId, profileA)
  assert.ok(!JSON.stringify(config).includes(MOCK_KEY))

  // 编辑时留空 API Key 应保留原 Key
  const updatedB = await callOk<{ id: string; apiKeyMasked: string; model: string }>(IPC.aiProfileSave, {
    token,
    profile: { id: profileB, name: 'Mock 备用配置改名', baseUrl: baseUrl(), model: 'mock-chat-3' }
  })
  assert.equal(updatedB.id, profileB)
  assert.equal(updatedB.model, 'mock-chat-3')
  assert.equal(updatedB.apiKeyMasked, savedB.apiKeyMasked)

  const activated = await callOk<{ activeId: string; profiles: Array<{ id: string; isActive: boolean }> }>(
    IPC.aiProfileActivate,
    { token, id: profileB }
  )
  assert.equal(activated.activeId, profileB)
  assert.equal(activated.profiles.find((item) => item.id === profileB)?.isActive, true)
  const reactivated = await callOk<{ activeId: string }>(IPC.aiProfileActivate, { token, id: profileA })
  assert.equal(reactivated.activeId, profileA)

  const missingKey = await call(IPC.aiProfileSave, {
    token,
    profile: { name: '新配置', baseUrl: baseUrl(), model: 'mock-chat' }
  })
  assert.equal(missingKey.code, 400)
  assert.match(missingKey.message, /API Key/)
  const badUrl = await call(IPC.aiProfileSave, {
    token,
    profile: { name: '坏地址', baseUrl: 'ftp://example.com', apiKey: 'x', model: 'm' }
  })
  assert.equal(badUrl.code, 400)
  assert.match(badUrl.message, /Base URL/)

  // 存储在本地 app_setting，接口返回不含原始 Key
  const storedRows = getDb().prepare('SELECT value FROM app_setting').all() as { value: string }[]
  assert.ok(storedRows.some((row) => row.value.includes(MOCK_KEY)))

  const deleted = await callOk<{ profiles: unknown[] }>(IPC.aiProfileDelete, { token, id: profileB })
  assert.equal(deleted.profiles.length, 1)
  assert.ok(!backendLogs.some((line) => line.includes(MOCK_KEY)))
})

test('测试连接：成功、401、429、500、网络错误与未保存草稿', async () => {
  capturedRequests.length = 0
  const ok = await callOk<{ ok: boolean; message: string; model: string }>(IPC.aiTest, {
    token,
    profileId: profileA
  })
  assert.equal(ok.ok, true)
  assert.match(ok.message, /连接成功/)
  const lastRequest = capturedRequests[capturedRequests.length - 1]
  assert.equal(lastRequest.url, '/v1/chat/completions')
  assert.equal(lastRequest.authorization, `Bearer ${MOCK_KEY}`)
  assert.equal(lastRequest.body.model, 'mock-chat')

  const authFail = await call(IPC.aiTest, { token, profileId: profileA, draft: { model: 'mock-authfail' } })
  assert.equal(authFail.code, 400)
  assert.match(authFail.message, /鉴权失败（HTTP 401）/)

  const rateFail = await call(IPC.aiTest, { token, profileId: profileA, draft: { model: 'mock-429' } })
  assert.equal(rateFail.code, 400)
  assert.match(rateFail.message, /限流|额度不足|HTTP 429/)

  const serverFail = await call(IPC.aiTest, { token, profileId: profileA, draft: { model: 'mock-500' } })
  assert.equal(serverFail.code, 400)
  assert.match(serverFail.message, /暂时不可用|HTTP 500/)

  const badReq = await call(IPC.aiTest, { token, profileId: profileA, draft: { model: 'mock-400' } })
  assert.equal(badReq.code, 400)
  assert.match(badReq.message, /参数错误|HTTP 400/)

  const netFail = await call(IPC.aiTest, {
    token,
    draft: { baseUrl: 'http://127.0.0.1:1/v1', apiKey: MOCK_KEY, model: 'mock-chat', timeoutMs: 5000 }
  })
  assert.equal(netFail.code, 400)
  assert.match(netFail.message, /无法连接 AI 接口/)
  assert.ok(!JSON.stringify(backendLogs).includes(MOCK_KEY))
})

test('AI 批量修改：分批请求、逐题预览不改原数据，应用后生成 override 并生效', async () => {
  const bankRows = pickBankSingle(3)
  capturedRequests.length = 0
  const ids = bankRows.map((row) => row.id)
  mockState.modifyMode = 'ok'
  const response = await callOk<{
    results: Array<{ id: number; ok: boolean; error?: string; original?: { stem: string; origin: string }; modified?: Record<string, unknown> }>
    batchCount: number
  }>(IPC.questionAiModify, {
    token,
    ids,
    instruction: '提高难度',
    quickOption: 'harder',
    batchSize: 2,
    profileId: profileA
  })
  assert.equal(response.batchCount, 2)
  assert.equal(capturedRequests.length, 2)
  assert.equal(response.results.length, 3)
  for (const item of response.results) {
    assert.equal(item.ok, true)
    assert.ok(item.modified)
    assert.match(String(item.modified?.stem), /（AI变式）$/)
    assert.match(String(item.modified?.solution), /^AI新解析/)
    assert.equal(item.modified?.subjectId, 2)
    assert.equal(item.modified?.source, 'AI 修改')
    assert.ok(item.original)
  }
  // 每个批次不超过 batchSize 题
  const batchSizes = capturedRequests.map((request) => {
    const messages = (request.body.messages as Array<{ role: string; content: string }>) ?? []
    const user = messages.find((item) => item.role === 'user')?.content ?? ''
    const marker = '原题列表（JSON）：'
    const list = JSON.parse(user.slice(user.indexOf(marker) + marker.length).trim()) as unknown[]
    return list.length
  })
  assert.deepEqual(batchSizes.sort(), [1, 2])

  // 尚未应用：原题完全未改，内置题库记录仍是 bank 原题
  const before = getQuestion(bankRows[0].id)
  assert.equal(before?.origin, 'bank')
  assert.equal(before?.stem, bankRows[0].stem)
  assert.equal(before?.solution, bankRows[0].solution)

  // 应用第 1 题修改结果（与前端调用 question:update 相同）
  const firstResult = response.results[0]
  const applied = await callOk<{ id: number; origin: string; stem: string; solution: string; difficulty: number }>(
    IPC.questionUpdate,
    { token, id: firstResult.id, input: firstResult.modified }
  )
  assert.equal(applied.id, bankRows[0].id)
  assert.equal(applied.origin, 'override')
  assert.equal(applied.stem, `${bankRows[0].stem}（AI变式）`)
  assert.match(applied.solution ?? '', /^AI新解析/)
  assert.equal(applied.difficulty, Math.min(3, bankRows[0].difficulty + 1))
  const bankAfter = getDb()
    .prepare('SELECT stem, solution FROM bank.question WHERE id = ?')
    .get(bankRows[0].id) as { stem: string; solution: string }
  assert.equal(bankAfter.stem, bankRows[0].stem)
  assert.equal(bankAfter.solution, bankRows[0].solution)
  const merged = pageQuestions({ keyword: `${bankRows[0].stem}（AI变式）`, origin: 'override', pageSize: 10 })
  assert.equal(merged.total, 1)
  assert.ok(merged.items.every((item) => !item.stem.includes('（AI变式）') === false))
})

test('AI 批量修改失败不落库：429/500/JSON 不规范/缺少解析/未返回题目，并可重试成功', async () => {
  const bank = pickBankSingle(5)[4]
  const original = getQuestion(bank.id)
  assert.equal(original?.origin, 'bank')

  const cases: Array<{ mode: typeof mockState.modifyMode; pattern: RegExp }> = [
    { mode: '429', pattern: /限流|额度不足|HTTP 429/ },
    { mode: '500', pattern: /暂时不可用|HTTP 500/ },
    { mode: 'badjson', pattern: /不是有效 JSON/ },
    { mode: 'invalid', pattern: /缺少解析/ },
    { mode: 'missing', pattern: /未返回该题/ }
  ]
  for (const itemCase of cases) {
    mockState.modifyMode = itemCase.mode
    const response = await callOk<{ results: Array<{ id: number; ok: boolean; error?: string }> }>(
      IPC.questionAiModify,
      { token, ids: [bank.id], instruction: '提高难度', quickOption: 'harder', profileId: profileA }
    )
    assert.equal(response.results.length, 1)
    assert.equal(response.results[0].ok, false)
    assert.match(response.results[0].error ?? '', itemCase.pattern)
    const current = getQuestion(bank.id)
    assert.equal(current?.origin, 'bank')
    assert.equal(current?.stem, bank.stem)
    assert.equal(current?.solution, bank.solution)
  }

  mockState.modifyMode = 'ok'
  const retried = await callOk<{ results: Array<{ id: number; ok: boolean }> }>(IPC.questionAiModify, {
    token,
    ids: [bank.id],
    instruction: '提高难度',
    profileId: profileA
  })
  assert.equal(retried.results[0].ok, true)
})

test('按筛选批量选择 ids 与按筛选修改（limit 限制）', async () => {
  const filter = { subjectId: 2, grade: 3, types: ['single'], origin: 'bank' as const }
  const idsResult = await callOk<{ ids: number[]; total: number }>(IPC.questionAdminIds, {
    token,
    filter,
    limit: 5
  })
  assert.ok(idsResult.ids.length > 0 && idsResult.ids.length <= 5)
  assert.ok(idsResult.total >= idsResult.ids.length)

  mockState.modifyMode = 'ok'
  const response = await callOk<{ results: Array<{ id: number; ok: boolean }> }>(IPC.questionAiModify, {
    token,
    filter: { ...filter, page: 1, pageSize: 10 },
    instruction: '补充并改写解析',
    maxQuestions: 2,
    profileId: profileA
  })
  assert.equal(response.results.length, 2)
  assert.ok(response.results.every((item) => item.ok))
})

test('AI 出题：预览不入库、强制带答案解析、确认后写入用户题；坏题不落库', async () => {
  const beforeTotal = (getDb().prepare('SELECT COUNT(*) AS c FROM user_question WHERE source_bank_id IS NULL').get() as { c: number }).c
  mockState.generateMode = 'ok'
  capturedRequests.length = 0
  const generated = await callOk<{
    items: Array<{ ok: boolean; error?: string; item?: { type: string; stem: string; options: unknown; answer: unknown; solution: string; source: string; subjectId: number; grade: number } }>
  }>(IPC.questionAiGenerate, {
    token,
    subjectId: 2,
    grade: 4,
    term: 'first',
    type: 'single',
    count: 2,
    difficultyLevel: 'excellent',
    topic: '三位数乘两位数',
    profileId: profileA
  })
  assert.equal(generated.items.length, 2)
  assert.ok(generated.items.every((entry) => entry.ok && entry.item))
  for (const entry of generated.items) {
    assert.equal(entry.item?.type, 'single')
    assert.equal(entry.item?.subjectId, 2)
    assert.equal(entry.item?.grade, 4)
    assert.ok(Array.isArray(entry.item?.answer) === false)
    assert.equal(entry.item?.answer, 1)
    assert.ok((entry.item?.solution ?? '').length > 0)
    assert.equal(entry.item?.source, 'AI 出题')
  }
  const afterPreview = (getDb().prepare('SELECT COUNT(*) AS c FROM user_question WHERE source_bank_id IS NULL').get() as { c: number }).c
  assert.equal(afterPreview, beforeTotal) // 预览阶段不入库

  const first = generated.items[0].item!
  const created = await callOk<{ id: number; origin: string; stem: string; answer: unknown }>(IPC.questionCreate, {
    token,
    input: first
  })
  assert.ok(created.id >= 2_000_000_000)
  assert.equal(created.origin, 'user')
  assert.equal(created.answer, 1)
  const found = pageQuestions({ keyword: first.stem, origin: 'user', pageSize: 10 })
  assert.equal(found.total, 1)

  // 参考内置题生成更难题：请求 prompt 应包含参考题目
  const bank = pickBankSingle(1)[0]
  capturedRequests.length = 0
  mockState.generateMode = 'ok'
  const refGen = await callOk<{ items: Array<{ ok: boolean; item?: { stem: string } }> }>(IPC.questionAiGenerate, {
    token,
    subjectId: 2,
    grade: 3,
    type: 'single',
    count: 1,
    difficultyLevel: 'competition',
    referenceIds: [bank.id],
    source: 'AI 同类加难',
    profileId: profileA
  })
  assert.equal(refGen.items.length, 1)
  assert.equal(refGen.items[0].ok, true)
  const prompt = ((capturedRequests[0].body.messages as Array<{ content: string }>) ?? [])
    .map((item) => item.content)
    .join('\n')
  assert.match(prompt, /参考以下已有题目生成更难的同类新题/)
  assert.ok(!prompt.includes(MOCK_KEY))
  const createdRef = await callOk<{ id: number; source: string }>(IPC.questionCreate, {
    token,
    input: { ...refGen.items[0].item!, source: refGen.items[0].item!.source || 'AI 同类加难' }
  })
  assert.ok(createdRef.id >= 2_000_000_000)

  // AI 返回缺解析的坏题：只允许导入有效题
  mockState.generateMode = 'invalid'
  const mixed = await callOk<{ items: Array<{ ok: boolean; error?: string; item?: Record<string, unknown> }> }>(
    IPC.questionAiGenerate,
    { token, subjectId: 2, grade: 4, type: 'single', count: 2, difficultyLevel: 'improve', profileId: profileA }
  )
  assert.equal(mixed.items.length, 2)
  assert.equal(mixed.items[0].ok, true)
  assert.equal(mixed.items[1].ok, false)
  assert.match(mixed.items[1].error ?? '', /缺少解析/)
})

test('AI 出题：数学简答/应用题强制生成带情境的应用题并给出关键词答案与解析', async () => {
  mockState.generateMode = 'ok'
  capturedRequests.length = 0
  const generated = await callOk<{
    items: Array<{
      ok: boolean
      error?: string
      item?: {
        type: string
        subjectId: number
        grade: number
        stem: string
        answer: unknown
        solution: string
      }
    }>
  }>(IPC.questionAiGenerate, {
    token,
    subjectId: 2,
    grade: 3,
    term: 'all',
    type: 'short_answer',
    count: 2,
    difficultyLevel: 'improve',
    topic: '两步计算应用题',
    profileId: profileA
  })
  assert.equal(capturedRequests.length, 1)
  const prompt = ((capturedRequests[0].body.messages as Array<{ content: string }>) ?? [])
    .map((item) => item.content)
    .join('\n')
  assert.match(prompt, /数学应用题/)
  assert.match(prompt, /生活情境|情境/)
  assert.match(prompt, /keywords/)
  assert.match(prompt, /reference/)
  assert.match(prompt, /解析/)
  assert.equal(generated.items.length, 2)
  for (const entry of generated.items) {
    assert.equal(entry.ok, true, entry.error)
    assert.ok(entry.item)
    assert.equal(entry.item!.type, 'short_answer')
    assert.equal(entry.item!.subjectId, 2)
    assert.equal(entry.item!.grade, 3)
    const answer = entry.item!.answer as { reference?: string; keywords?: string[] }
    assert.ok(typeof answer.reference === 'string' && answer.reference.length > 0)
    assert.ok(Array.isArray(answer.keywords) && answer.keywords.length > 0)
    assert.ok(entry.item!.solution.length > 0)
  }
  const first = generated.items[0].item!
  assert.equal(first.type, 'short_answer')
  assert.match(first.stem, /平均分|苹果/)

  // AI 返回缺少关键词的数学应用题时拒绝该题
  mockState.generateMode = 'missingkeywords'
  const missingKeywords = await callOk<{
    items: Array<{ ok: boolean; error?: string }>
  }>(IPC.questionAiGenerate, {
    token,
    subjectId: 2,
    grade: 3,
    type: 'short_answer',
    count: 1,
    difficultyLevel: 'improve',
    profileId: profileA
  })
  assert.equal(missingKeywords.items.length, 1)
  assert.equal(missingKeywords.items[0].ok, false)
  assert.match(missingKeywords.items[0].error ?? '', /关键词/)
  mockState.generateMode = 'ok'

  // 语文简答不追加数学应用题专项要求
  capturedRequests.length = 0
  await callOk<{ items: unknown[] }>(IPC.questionAiGenerate, {
    token,
    subjectId: 1,
    grade: 3,
    type: 'short_answer',
    count: 1,
    difficultyLevel: 'improve',
    profileId: profileA
  })
  const chinesePrompt = ((capturedRequests[0].body.messages as Array<{ content: string }>) ?? [])
    .map((item) => item.content)
    .join('\n')
  assert.ok(!chinesePrompt.includes('数学应用题专项要求'))
})

test('AI 出题失败提示：429/500/JSON 不规范均返回中文错误且不入库', async () => {
  const before = (getDb().prepare('SELECT COUNT(*) AS c FROM user_question').get() as { c: number }).c
  const cases: Array<{ mode: typeof mockState.generateMode; pattern: RegExp }> = [
    { mode: '429', pattern: /限流|额度不足|HTTP 429/ },
    { mode: '500', pattern: /暂时不可用|HTTP 500/ },
    { mode: 'badjson', pattern: /不是有效 JSON/ }
  ]
  for (const itemCase of cases) {
    mockState.generateMode = itemCase.mode
    const result = await call(IPC.questionAiGenerate, {
      token,
      subjectId: 2,
      grade: 4,
      type: 'single',
      count: 1,
      profileId: profileA
    })
    assert.equal(result.code, 400)
    assert.match(result.message, itemCase.pattern)
  }
  const after = (getDb().prepare('SELECT COUNT(*) AS c FROM user_question').get() as { c: number }).c
  assert.equal(after, before)
  assert.ok(!backendLogs.some((line) => line.includes(MOCK_KEY)))
})

test('未配置 AI 时明确提示先配置；删除全部配置后测试连接报错', async () => {
  const config = await callOk<{ profiles: Array<{ id: string }> }>(IPC.aiProfiles, { token })
  for (const item of config.profiles) {
    await callOk(IPC.aiProfileDelete, { token, id: item.id })
  }
  const modify = await call(IPC.questionAiModify, {
    token,
    ids: [pickBankSingle(1)[0].id],
    instruction: '提高难度'
  })
  assert.equal(modify.code, 400)
  assert.match(modify.message, /AI 设置|配置/)
  const gen = await call(IPC.questionAiGenerate, {
    token,
    subjectId: 2,
    grade: 4,
    type: 'single',
    count: 1
  })
  assert.equal(gen.code, 400)
  assert.match(gen.message, /AI 设置|配置/)
  const testConn = await call(IPC.aiTest, { token })
  assert.equal(testConn.code, 400)
  assert.match(testConn.message, /AI 设置|配置|Base URL|API Key/)
})

async function main(): Promise<void> {
  await new Promise<void>((resolve) => {
    // 固定使用 49152 以下端口，避免与本机 Docker 占用的动态端口冲突
    mockServer.listen(39120, '127.0.0.1', () => {
      mockPort = 39120
      resolve()
    })
  })
  installFetchShim()
  console.log = (...args: unknown[]) => log(...args)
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
        originalLog(`FAIL ${item.name}`)
        originalLog(error instanceof Error ? error.stack ?? error.message : String(error))
      }
    }
  } finally {
    mockServer.close()
    try {
      closeDb()
    } catch {
      // 忽略关闭失败
    }
    rmSync(dataDir, { recursive: true, force: true })
  }
  originalLog(`\n${passed}/${tests.length} 通过`)
  if (failures.length > 0) {
    originalLog(`失败用例：\n- ${failures.join('\n- ')}`)
    process.exit(1)
  }
}

void main()
