import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { getDb } from '../db/connection'
import { ValidationError } from '../errors'
import { getVideoUploadConfig } from './storage'
import type { VideoAdminAuthResult } from '../../shared/video'

export const DEFAULT_ADMIN_PASSWORD = '329216'
const SETTING_KEY = 'video_admin_password'
const MAX_FAILURES = 5
const DEFAULT_TOKEN_TTL_MS = 30 * 60 * 1000
const DEFAULT_LOCK_MS = 60 * 1000

let failures = 0
let lockUntil = 0
const tokens = new Map<string, number>()

function tokenTtlMs(): number {
  const value = Number(process.env.STUDY_ADMIN_TOKEN_TTL_MS)
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_TOKEN_TTL_MS
}

function lockMs(): number {
  const value = Number(process.env.STUDY_ADMIN_LOCK_MS)
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_LOCK_MS
}

export function resetAdminAuthState(): void {
  failures = 0
  lockUntil = 0
  tokens.clear()
}

function hashPassword(password: string): string {
  const salt = randomBytes(16)
  const hash = scryptSync(password, salt, 32)
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split('$')
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false
  const salt = Buffer.from(parts[1], 'hex')
  const expected = Buffer.from(parts[2], 'hex')
  if (salt.length === 0 || expected.length === 0) return false
  const actual = scryptSync(password, salt, expected.length)
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

function getStoredHash(): string {
  const db = getDb()
  const row = db.prepare('SELECT value FROM app_setting WHERE key = ?').get(SETTING_KEY) as
    | { value: string }
    | undefined
  if (row?.value) return row.value
  const initial = hashPassword(DEFAULT_ADMIN_PASSWORD)
  db.prepare('INSERT OR IGNORE INTO app_setting(key, value) VALUES (?, ?)').run(SETTING_KEY, initial)
  const saved = db.prepare('SELECT value FROM app_setting WHERE key = ?').get(SETTING_KEY) as
    | { value: string }
    | undefined
  return saved?.value ?? initial
}

function saveHash(value: string): void {
  getDb()
    .prepare(
      `INSERT INTO app_setting(key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    )
    .run(SETTING_KEY, value)
}

function issueResult(): VideoAdminAuthResult {
  const token = randomBytes(32).toString('hex')
  const expiresAt = Date.now() + tokenTtlMs()
  tokens.set(token, expiresAt)
  const config = getVideoUploadConfig()
  return { token, expiresAt, maxBytes: config.maxBytes, maxMb: config.maxMb }
}

export function authenticateAdmin(password: string): VideoAdminAuthResult {
  const now = Date.now()
  if (lockUntil > now) {
    const seconds = Math.max(1, Math.ceil((lockUntil - now) / 1000))
    throw new ValidationError(`管理密码已锁定，请 ${seconds} 秒后再试`)
  }
  if (lockUntil !== 0 && lockUntil <= now) {
    lockUntil = 0
    failures = 0
  }
  const stored = getStoredHash()
  if (typeof password !== 'string' || !verifyPassword(password, stored)) {
    failures += 1
    if (failures >= MAX_FAILURES) {
      lockUntil = Date.now() + lockMs()
      failures = 0
      const seconds = Math.max(1, Math.ceil(lockMs() / 1000))
      throw new ValidationError(`密码错误，连续失败 5 次，已锁定 ${seconds} 秒`)
    }
    throw new ValidationError(`密码错误，还可尝试 ${MAX_FAILURES - failures} 次`)
  }
  failures = 0
  lockUntil = 0
  return issueResult()
}

export function verifyAdminToken(token: string | null | undefined): boolean {
  if (!token) return false
  const key = String(token)
  const expiresAt = tokens.get(key)
  if (!expiresAt) return false
  const now = Date.now()
  if (expiresAt <= now) {
    tokens.delete(key)
    return false
  }
  tokens.set(key, now + tokenTtlMs())
  return true
}

export function requireAdminToken(token: string | null | undefined): void {
  if (!verifyAdminToken(token)) {
    throw new ValidationError('管理登录已失效，请重新输入管理密码')
  }
}

export function revokeAdminToken(token: string | null | undefined): void {
  if (!token) return
  tokens.delete(String(token))
}

export function changeAdminPassword(
  token: string,
  oldPassword: string,
  newPassword: string
): VideoAdminAuthResult {
  requireAdminToken(token)
  const stored = getStoredHash()
  if (typeof oldPassword !== 'string' || !verifyPassword(oldPassword, stored)) {
    throw new ValidationError('当前密码不正确')
  }
  if (typeof newPassword !== 'string' || newPassword.length < 4 || newPassword.length > 32) {
    throw new ValidationError('新密码长度应为 4-32 位')
  }
  if (/\s/.test(newPassword)) throw new ValidationError('新密码不能包含空格')
  saveHash(hashPassword(newPassword))
  tokens.clear()
  failures = 0
  lockUntil = 0
  return issueResult()
}
