import { randomBytes } from 'node:crypto'

interface PlayTokenEntry {
  videoId: number
  userId: number
  expiresAt: number
}

const DEFAULT_PLAY_TTL_MS = 6 * 60 * 60 * 1000
const entries = new Map<string, PlayTokenEntry>()

function playTtlMs(): number {
  const value = Number(process.env.STUDY_VIDEO_PLAY_TTL_MS)
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_PLAY_TTL_MS
}

export function issuePlayToken(videoId: number, userId: number): string {
  const token = randomBytes(24).toString('hex')
  entries.set(token, { videoId, userId, expiresAt: Date.now() + playTtlMs() })
  return token
}

export function verifyPlayToken(
  token: string | null | undefined,
  videoId: number
): { videoId: number; userId: number } | null {
  if (!token) return null
  const key = String(token)
  const entry = entries.get(key)
  if (!entry) return null
  if (entry.expiresAt <= Date.now()) {
    entries.delete(key)
    return null
  }
  if (entry.videoId !== videoId) return null
  return { videoId: entry.videoId, userId: entry.userId }
}

export function resetPlayTokensForTests(): void {
  entries.clear()
}
