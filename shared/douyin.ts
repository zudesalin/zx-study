import type { VideoAdminItem } from './video'

export interface DouyinVideoInfo {
  awemeId: string
  title: string
  author: string | null
  durationSec: number | null
  sizeBytes: number | null
  coverUrl: string | null
  /** 是否解析到无水印地址（false 表示已退回带水印/有画面版本） */
  watermarkFree: boolean
  /** 给界面展示的下载说明 */
  downloadNote: string
}

export interface DouyinResolveResult {
  info: DouyinVideoInfo
}

export interface DouyinStartResult {
  jobId: string
}

export type DouyinJobStatus = 'resolving' | 'downloading' | 'finishing' | 'done' | 'error' | 'canceled'

export interface DouyinDownloadProgress {
  jobId: string
  status: DouyinJobStatus
  /** 0-100；无法估算时为 null（界面显示不确定进度） */
  percent: number | null
  downloadedBytes: number
  totalBytes: number | null
  message: string | null
  video: VideoAdminItem | null
}

export interface ExtractedDouyinLink {
  url: string
  awemeId: string | null
  kind: 'video' | 'note' | 'short'
}

function withScheme(raw: string): string {
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
}

/**
 * 从抖音分享文本中提取作品链接。支持：
 * - 短链：v.douyin.com / z.douyin.com
 * - 电脑/手机网页：www.douyin.com/video/<id>、m.douyin.com/share/video/<id>
 * - 分享页：www.iesdouyin.com/share/video/<id>
 * - 带 modal_id / aweme_id 参数的作品页
 */
export function extractDouyinLink(text: string): ExtractedDouyinLink | null {
  if (!text) return null
  const normalized = String(text).replace(/[\u200b-\u200f\ufeff]/g, '')
  const boundary = '(?<![A-Za-z0-9.-])'

  const direct = new RegExp(
    `${boundary}(?:https?:\\/\\/)?(?:(?:www|m)\\.)?douyin\\.com\\/(video|note)\\/(\\d{10,})`,
    'i'
  ).exec(normalized)
  if (direct) {
    return {
      url: withScheme(direct[0]),
      awemeId: direct[2],
      kind: direct[1].toLowerCase() === 'note' ? 'note' : 'video'
    }
  }

  const share = new RegExp(
    `${boundary}(?:https?:\\/\\/)?(?:(?:www|m)\\.)?(?:iesdouyin|douyin)\\.com\\/share\\/(video|note)\\/(\\d{10,})`,
    'i'
  ).exec(normalized)
  if (share) {
    return {
      url: withScheme(share[0]),
      awemeId: share[2],
      kind: share[1].toLowerCase() === 'note' ? 'note' : 'video'
    }
  }

  const modal = new RegExp(
    `${boundary}(?:https?:\\/\\/)?(?:(?:www|m)\\.)?douyin\\.com\\/[^\\s"'<>]*[?&](?:modal_id|aweme_id)=(\\d{10,})`,
    'i'
  ).exec(normalized)
  if (modal) {
    return { url: withScheme(modal[0]), awemeId: modal[1], kind: 'video' }
  }

  const short = new RegExp(
    `${boundary}(?:https?:\\/\\/)?(?:v|z)\\.douyin\\.com\\/[A-Za-z0-9_-]+\\/?`,
    'i'
  ).exec(normalized)
  if (short) {
    return { url: withScheme(short[0]), awemeId: null, kind: 'short' }
  }

  return null
}
