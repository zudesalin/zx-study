import { ValidationError } from '../errors'
import type { AiRuntimeProfile } from './config'

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export function buildChatCompletionsUrl(baseUrl: string): string {
  const value = String(baseUrl ?? '').trim().replace(/\/+$/, '')
  if (/\/chat\/completions$/i.test(value)) return value
  // 常见 OpenAI 兼容地址：/v1、/api/v3、/compatible-mode/v1、/api/paas/v4 等
  if (/\/v\d+(?:beta\d*)?$/i.test(value) || /\/api\/v\d+$/i.test(value)) {
    return `${value}/chat/completions`
  }
  if (/\/api\/v\d+\/[a-z0-9-]+$/i.test(value)) {
    return `${value}/chat/completions`
  }
  return `${value}/v1/chat/completions`
}

function safeLog(message: string): void {
  console.log(`[ai] ${new Date().toISOString()} ${message}`)
}

function errorMessageFromBody(text: string): string {
  const raw = String(text ?? '').trim()
  if (!raw) return ''
  try {
    const parsed = JSON.parse(raw) as {
      error?: { message?: string } | string
      message?: string
    }
    if (parsed && typeof parsed === 'object') {
      if (parsed.error && typeof parsed.error === 'object' && typeof parsed.error.message === 'string') {
        return parsed.error.message
      }
      if (typeof parsed.error === 'string') return parsed.error
      if (typeof parsed.message === 'string') return parsed.message
    }
  } catch {
    // 非 JSON 错误体
  }
  return raw.slice(0, 240)
}

function extractMessageContent(data: unknown): string {
  if (!data || typeof data !== 'object') return ''
  const root = data as Record<string, unknown>
  const choices = root.choices
  if (!Array.isArray(choices) || choices.length === 0) return ''
  const first = choices[0]
  if (!first || typeof first !== 'object') return ''
  const choice = first as Record<string, unknown>
  const message = choice.message
  if (message && typeof message === 'object') {
    const content = (message as Record<string, unknown>).content
    if (typeof content === 'string') return content
    if (Array.isArray(content)) {
      return content
        .map((part) => {
          if (typeof part === 'string') return part
          if (part && typeof part === 'object') {
            const record = part as Record<string, unknown>
            if (typeof record.text === 'string') return record.text
          }
          return ''
        })
        .join('')
    }
  }
  if (typeof choice.text === 'string') return choice.text
  return ''
}

export async function chatCompletion(
  profile: AiRuntimeProfile,
  messages: ChatMessage[],
  options: { temperature?: number; maxTokens?: number } = {}
): Promise<string> {
  const endpoint = buildChatCompletionsUrl(profile.baseUrl)
  const controller = new AbortController()
  let timedOut = false
  const timeoutMs = Math.max(5000, profile.timeoutMs || 60000)
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  const startedAt = Date.now()
  const body: Record<string, unknown> = {
    model: profile.model,
    messages,
    temperature: options.temperature ?? profile.temperature
  }
  if (typeof options.maxTokens === 'number' && options.maxTokens > 0) {
    body.max_tokens = Math.round(options.maxTokens)
  }
  safeLog(
    `请求 model=${profile.model} url=${endpoint} messages=${messages.length} timeoutMs=${timeoutMs}`
  )
  let response: Response
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${profile.apiKey}`
      },
      body: JSON.stringify(body),
      signal: controller.signal
    })
  } catch (error) {
    clearTimeout(timer)
    const elapsed = Date.now() - startedAt
    if (timedOut) {
      safeLog(`请求超时 model=${profile.model} elapsedMs=${elapsed}`)
      throw new ValidationError(
        `AI 请求超时（${Math.round(timeoutMs / 1000)} 秒），请增大超时时间或减少每次发送的题目数量后重试`
      )
    }
    const detail = error instanceof Error ? error.message : String(error)
    safeLog(`网络错误 model=${profile.model} error=${detail}`)
    throw new ValidationError(
      `无法连接 AI 接口：${detail}。请检查 Base URL 是否正确以及当前网络能否访问该接口`
    )
  }
  clearTimeout(timer)
  const rawText = await response.text().catch(() => '')
  const elapsed = Date.now() - startedAt
  if (!response.ok) {
    const detail = errorMessageFromBody(rawText)
    safeLog(
      `HTTP ${response.status} model=${profile.model} elapsedMs=${elapsed} detail=${detail.replace(/\s+/g, ' ').slice(0, 160)}`
    )
    if (response.status === 401 || response.status === 403) {
      throw new ValidationError(
        `AI 接口鉴权失败（HTTP ${response.status}）：请检查 API Key 是否正确、是否有该模型权限${detail ? `（${detail}）` : ''}`
      )
    }
    if (response.status === 404) {
      throw new ValidationError(
        `AI 接口地址不存在（HTTP 404）：请检查 Base URL 是否支持 OpenAI 兼容的 /chat/completions 接口${detail ? `（${detail}）` : ''}`
      )
    }
    if (response.status === 429) {
      throw new ValidationError(
        `AI 接口限流或额度不足（HTTP 429），请稍后重试、降低并发或减少每次题量${detail ? `（${detail}）` : ''}`
      )
    }
    if (response.status === 400 || response.status === 422) {
      throw new ValidationError(
        `AI 接口请求参数错误（HTTP ${response.status}）${detail ? `：${detail}` : ''}`
      )
    }
    if (response.status >= 500) {
      throw new ValidationError(
        `AI 服务暂时不可用（HTTP ${response.status}），请稍后重试${detail ? `（${detail}）` : ''}`
      )
    }
    throw new ValidationError(
      `AI 接口请求失败（HTTP ${response.status}）${detail ? `：${detail}` : ''}`
    )
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(rawText)
  } catch {
    safeLog(`响应非 JSON model=${profile.model} status=${response.status} elapsedMs=${elapsed}`)
    throw new ValidationError('AI 接口返回的不是 JSON（请确认 Base URL 指向 /chat/completions 接口）')
  }
  const content = extractMessageContent(parsed).trim()
  if (!content) {
    safeLog(`响应内容为空 model=${profile.model} elapsedMs=${elapsed}`)
    throw new ValidationError('AI 接口返回内容为空，请检查模型名是否正确或稍后重试')
  }
  safeLog(`响应成功 model=${profile.model} status=${response.status} elapsedMs=${elapsed} chars=${content.length}`)
  return content
}

function parseJsonSafely(text: string): { ok: boolean; value?: unknown } {
  try {
    return { ok: true, value: JSON.parse(text) }
  } catch {
    return { ok: false }
  }
}

function findBalancedJson(text: string, start: number): string | null {
  const opener = text[start]
  if (opener !== '{' && opener !== '[') return null
  const stack: string[] = []
  let inString = false
  let quote = ''
  let escaped = false
  for (let index = start; index < text.length; index += 1) {
    const ch = text[index]
    if (inString) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === quote) inString = false
      continue
    }
    if (ch === '"' || ch === "'") {
      inString = true
      quote = ch
    } else if (ch === '{') {
      stack.push('}')
    } else if (ch === '[') {
      stack.push(']')
    } else if (ch === '}' || ch === ']') {
      if (stack.length === 0 || stack[stack.length - 1] !== ch) return null
      stack.pop()
      if (stack.length === 0) return text.slice(start, index + 1)
    }
  }
  return null
}

export function extractJsonFromText(text: string): unknown {
  const raw = String(text ?? '')
    .replace(/^\ufeff/, '')
    .trim()
  if (!raw) throw new ValidationError('AI 返回内容为空')
  const direct = parseJsonSafely(raw)
  if (direct.ok) return direct.value
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw)
  if (fence) {
    const fenced = parseJsonSafely(fence[1].trim())
    if (fenced.ok) return fenced.value
  }
  const candidates = [raw]
  if (fence) candidates.unshift(fence[1].trim())
  for (const candidate of candidates) {
    for (let index = 0; index < candidate.length; index += 1) {
      const ch = candidate[index]
      if (ch !== '{' && ch !== '[') continue
      const slice = findBalancedJson(candidate, index)
      if (!slice) continue
      const parsed = parseJsonSafely(slice)
      if (parsed.ok) return parsed.value
    }
  }
  throw new ValidationError('AI 返回内容不是有效 JSON，请重试，或将要求描述得更具体后再次生成')
}

export async function requestAiJson(
  profile: AiRuntimeProfile,
  messages: ChatMessage[],
  options: { temperature?: number; maxTokens?: number } = {}
): Promise<unknown> {
  const content = await chatCompletion(profile, messages, options)
  return extractJsonFromText(content)
}
