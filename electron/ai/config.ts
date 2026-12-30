import { randomUUID } from 'node:crypto'
import { getDb } from '../db/connection'
import { ValidationError } from '../errors'
import type {
  AiConfigResponse,
  AiProfileDraft,
  AiProfileInput,
  AiProfilePublic
} from '../../shared/ai'

export interface AiRuntimeProfile {
  id: string
  name: string
  baseUrl: string
  apiKey: string
  model: string
  temperature: number
  maxConcurrency: number
  timeoutMs: number
}

interface StoredAiProfile extends AiRuntimeProfile {
  createdAt: string
  updatedAt: string
}

const PROFILES_KEY = 'ai_profiles_v1'
const ACTIVE_KEY = 'ai_active_profile_id_v1'

function safeLog(message: string): void {
  console.log(`[ai] ${new Date().toISOString()} ${message}`)
}

export function maskApiKey(apiKey: string): string {
  const value = String(apiKey ?? '')
  if (!value) return ''
  if (value.length <= 8) return '••••••'
  return `${value.slice(0, 3)}••••${value.slice(-4)}`
}

function normalizeBaseUrl(raw: string): string {
  const value = String(raw ?? '').trim().replace(/\/+$/, '')
  if (!value) throw new ValidationError('请填写 Base URL')
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    throw new ValidationError('Base URL 格式不正确，应以 http:// 或 https:// 开头')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ValidationError('Base URL 仅支持 http:// 或 https:// 地址')
  }
  return value
}

function readProfiles(): StoredAiProfile[] {
  const row = getDb()
    .prepare('SELECT value FROM app_setting WHERE key = ?')
    .get(PROFILES_KEY) as { value: string } | undefined
  if (!row?.value) return []
  try {
    const parsed = JSON.parse(row.value) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item) => {
        const timeoutMs = Number(item.timeoutMs)
        const maxConcurrency = Number(item.maxConcurrency)
        const temperature = Number(item.temperature)
        return {
          id: String(item.id ?? ''),
          name: String(item.name ?? ''),
          baseUrl: String(item.baseUrl ?? ''),
          apiKey: String(item.apiKey ?? ''),
          model: String(item.model ?? ''),
          temperature: Number.isFinite(temperature) && temperature >= 0 && temperature <= 2 ? temperature : 0.3,
          maxConcurrency:
            Number.isInteger(maxConcurrency) && maxConcurrency >= 1 && maxConcurrency <= 8
              ? maxConcurrency
              : 2,
          timeoutMs:
            Number.isFinite(timeoutMs) && timeoutMs >= 5000 && timeoutMs <= 600000
              ? Math.floor(timeoutMs)
              : 60000,
          createdAt: String(item.createdAt ?? ''),
          updatedAt: String(item.updatedAt ?? '')
        }
      })
      .filter((item) => item.id && item.name && item.baseUrl && item.model)
  } catch {
    return []
  }
}

function writeProfiles(profiles: StoredAiProfile[]): void {
  getDb()
    .prepare('INSERT INTO app_setting(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(PROFILES_KEY, JSON.stringify(profiles))
}

function readActiveId(): string | null {
  const row = getDb()
    .prepare('SELECT value FROM app_setting WHERE key = ?')
    .get(ACTIVE_KEY) as { value: string } | undefined
  return row?.value ? String(row.value) : null
}

function writeActiveId(id: string | null): void {
  getDb()
    .prepare('INSERT INTO app_setting(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(ACTIVE_KEY, id ?? '')
}

function toPublic(profile: StoredAiProfile, activeId: string | null): AiProfilePublic {
  return {
    id: profile.id,
    name: profile.name,
    baseUrl: profile.baseUrl,
    model: profile.model,
    apiKeyMasked: maskApiKey(profile.apiKey),
    hasApiKey: Boolean(profile.apiKey),
    temperature: profile.temperature,
    maxConcurrency: profile.maxConcurrency,
    timeoutMs: profile.timeoutMs,
    isActive: profile.id === activeId,
    updatedAt: profile.updatedAt
  }
}

export function getAiConfig(): AiConfigResponse {
  const profiles = readProfiles()
  let activeId = readActiveId()
  if (!activeId || !profiles.some((item) => item.id === activeId)) {
    activeId = profiles[0]?.id ?? null
  }
  return {
    profiles: profiles.map((item) => toPublic(item, activeId)),
    activeId
  }
}

export function saveAiProfile(input: AiProfileInput): AiProfilePublic {
  const profiles = readProfiles()
  const existingIndex = input.id ? profiles.findIndex((item) => item.id === input.id) : -1
  const existing = existingIndex >= 0 ? profiles[existingIndex] : null
  if (input.id && !existing) throw new ValidationError('要修改的 AI 配置不存在')
  const baseUrl = normalizeBaseUrl(input.baseUrl)
  const model = String(input.model ?? '').trim()
  if (!model) throw new ValidationError('请填写模型名')
  const name = String(input.name ?? '').trim() || model
  const incomingKey = String(input.apiKey ?? '').trim()
  const apiKey = incomingKey || existing?.apiKey || ''
  if (!apiKey) throw new ValidationError('请填写 API Key')
  const now = new Date().toISOString()
  const timeoutRaw = input.timeoutMs ?? existing?.timeoutMs ?? 60000
  const concurrencyRaw = input.maxConcurrency ?? existing?.maxConcurrency ?? 2
  const temperatureRaw = input.temperature ?? existing?.temperature ?? 0.3
  const profile: StoredAiProfile = {
    id: existing?.id ?? randomUUID(),
    name: name.slice(0, 60),
    baseUrl,
    apiKey,
    model: model.slice(0, 120),
    temperature: Math.min(2, Math.max(0, Number.isFinite(temperatureRaw) ? temperatureRaw : 0.3)),
    maxConcurrency: Math.min(8, Math.max(1, Math.trunc(Number.isFinite(concurrencyRaw) ? concurrencyRaw : 2))),
    timeoutMs: Math.min(600000, Math.max(5000, Math.trunc(Number.isFinite(timeoutRaw) ? timeoutRaw : 60000))),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now
  }
  if (existingIndex >= 0) profiles[existingIndex] = profile
  else profiles.push(profile)
  writeProfiles(profiles)
  let activeId = readActiveId()
  if (!activeId || !profiles.some((item) => item.id === activeId)) {
    activeId = profile.id
    writeActiveId(activeId)
  }
  safeLog(`保存配置 id=${profile.id} name=${profile.name} model=${profile.model} baseUrl=${profile.baseUrl} key=${maskApiKey(apiKey)}`)
  return toPublic(profile, activeId)
}

export function deleteAiProfile(id: string): AiConfigResponse {
  const profiles = readProfiles()
  const next = profiles.filter((item) => item.id !== id)
  if (next.length === profiles.length) throw new ValidationError('AI 配置不存在')
  writeProfiles(next)
  let activeId = readActiveId()
  if (activeId === id) {
    activeId = next[0]?.id ?? null
    writeActiveId(activeId)
  }
  safeLog(`删除配置 id=${id}`)
  return {
    profiles: next.map((item) => toPublic(item, activeId)),
    activeId
  }
}

export function setActiveAiProfile(id: string): AiConfigResponse {
  const profiles = readProfiles()
  if (!profiles.some((item) => item.id === id)) throw new ValidationError('AI 配置不存在')
  writeActiveId(id)
  safeLog(`切换当前配置 id=${id}`)
  return {
    profiles: profiles.map((item) => toPublic(item, id)),
    activeId: id
  }
}

export function resolveAiProfileForRequest(profileId?: string): AiRuntimeProfile {
  const profiles = readProfiles()
  if (profiles.length === 0) {
    throw new ValidationError('请先在「AI 设置」中配置并保存 AI 接口（Base URL、API Key、模型名）')
  }
  const activeId = readActiveId()
  const target =
    (profileId ? profiles.find((item) => item.id === profileId) : null) ??
    (activeId ? profiles.find((item) => item.id === activeId) : null) ??
    profiles[0]
  if (profileId && !profiles.some((item) => item.id === profileId)) {
    throw new ValidationError('所选 AI 配置不存在，请重新选择')
  }
  return {
    id: target.id,
    name: target.name,
    baseUrl: target.baseUrl,
    apiKey: target.apiKey,
    model: target.model,
    temperature: target.temperature,
    maxConcurrency: target.maxConcurrency,
    timeoutMs: target.timeoutMs
  }
}

export function resolveDraftProfile(input: {
  profileId?: string
  draft?: AiProfileDraft
}): AiRuntimeProfile {
  const profiles = readProfiles()
  const draft = input.draft ?? {}
  const referencedId = draft.id || input.profileId
  const saved = referencedId ? profiles.find((item) => item.id === referencedId) : undefined
  if (referencedId && !saved && !draft.baseUrl && !draft.model) {
    throw new ValidationError('所选 AI 配置不存在')
  }
  const activeId = readActiveId()
  const fallback = saved ?? (activeId ? profiles.find((item) => item.id === activeId) : undefined) ?? profiles[0]
  const baseUrlRaw = draft.baseUrl?.trim() || fallback?.baseUrl || ''
  if (!baseUrlRaw) throw new ValidationError('请填写 Base URL')
  const baseUrl = normalizeBaseUrl(baseUrlRaw)
  const model = draft.model?.trim() || fallback?.model || ''
  if (!model) throw new ValidationError('请填写模型名')
  const apiKey = draft.apiKey?.trim() || saved?.apiKey || fallback?.apiKey || ''
  if (!apiKey) throw new ValidationError('请填写 API Key')
  return {
    id: fallback?.id ?? 'draft',
    name: draft.id ? fallback?.name || '未保存配置' : '未保存配置',
    baseUrl,
    apiKey,
    model,
    temperature: draft.temperature ?? fallback?.temperature ?? 0.3,
    maxConcurrency: draft.maxConcurrency ?? fallback?.maxConcurrency ?? 2,
    timeoutMs: draft.timeoutMs ?? fallback?.timeoutMs ?? 60000
  }
}
