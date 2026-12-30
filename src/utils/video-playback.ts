export interface PlaybackProbe {
  status: number | null
  statusText?: string
  contentType: string
  contentLength?: string | null
  acceptRanges?: string | null
  error?: string
}

export interface PlaybackErrorInfo {
  code: number | null
  message?: string
  networkState?: number | null
  readyState?: number | null
  probe?: PlaybackProbe | null
}

const MEDIA_ERROR_NAMES: Record<number, string> = {
  1: 'MEDIA_ERR_ABORTED',
  2: 'MEDIA_ERR_NETWORK',
  3: 'MEDIA_ERR_DECODE',
  4: 'MEDIA_ERR_SRC_NOT_SUPPORTED'
}

const NETWORK_STATE_NAMES: Record<number, string> = {
  0: 'NETWORK_EMPTY',
  1: 'NETWORK_IDLE',
  2: 'NETWORK_LOADING',
  3: 'NETWORK_NO_SOURCE'
}

const READY_STATE_NAMES: Record<number, string> = {
  0: 'HAVE_NOTHING',
  1: 'HAVE_METADATA',
  2: 'HAVE_CURRENT_DATA',
  3: 'HAVE_FUTURE_DATA',
  4: 'HAVE_ENOUGH_DATA'
}

export function mediaErrorCodeName(code: number | null | undefined): string {
  if (typeof code !== 'number') return 'UNKNOWN'
  return MEDIA_ERROR_NAMES[code] ?? `MEDIA_ERR_${code}`
}

export function networkStateName(state: number | null | undefined): string {
  if (typeof state !== 'number') return 'UNKNOWN'
  return NETWORK_STATE_NAMES[state] ?? `NETWORK_${state}`
}

export function readyStateName(state: number | null | undefined): string {
  if (typeof state !== 'number') return 'UNKNOWN'
  return READY_STATE_NAMES[state] ?? `READY_${state}`
}

/** 日志里隐藏播放令牌，避免把长期有效的凭证打到控制台/日志。 */
export function redactMediaUrl(url: string): string {
  return String(url ?? '').replace(/([?&]t=)[^&#]+/g, '$1***')
}

/**
 * 根据 HTMLMediaElement 的 MediaError code/message、networkState 与地址探测结果生成准确的中文提示。
 * 不再把所有 error（尤其是 MEDIA_ERR_SRC_NOT_SUPPORTED）都误判为 MOV/HEVC 编码问题。
 */
export function describePlaybackError(info: PlaybackErrorInfo): string {
  const code = typeof info.code === 'number' ? info.code : null
  const codeName = mediaErrorCodeName(code)
  const netName = networkStateName(info.networkState)
  const native = info.message ? `：${info.message}` : ''
  const probe = info.probe ?? null

  if (code === 1) {
    return `视频播放被中止（MEDIA_ERR_ABORTED，${netName}），请点击“重新加载视频”重试。`
  }
  if (code === 2) {
    return `视频加载失败（MEDIA_ERR_NETWORK，${netName}）：网络中断或网关连接失败，请检查网络后点击“重新加载视频”重试。`
  }
  if (code === 3) {
    return `视频解码失败（MEDIA_ERR_DECODE，${netName}）：文件可能损坏，或当前设备不支持该视频编码（如 HEVC/H.265、特殊音频）；请联系家长导出为 MP4（H.264/AAC）后重新上传。`
  }
  if (code === 4) {
    if (probe) {
      if (probe.status === null) {
        return `无法访问视频地址（MEDIA_ERR_SRC_NOT_SUPPORTED，${netName}）：${probe.error || '播放地址请求失败'}，请检查网络后重试。`
      }
      if (probe.status === 401 || probe.status === 403) {
        return `播放凭证无效或已过期（HTTP ${probe.status}，MEDIA_ERR_SRC_NOT_SUPPORTED，${netName}），请点击“重新加载视频”重新获取播放地址。`
      }
      if (probe.status === 404 || probe.status === 410) {
        return `视频不存在或文件缺失（HTTP ${probe.status}，MEDIA_ERR_SRC_NOT_SUPPORTED，${netName}），请联系家长确认视频已上架且文件存在。`
      }
      if (probe.status < 200 || probe.status >= 300) {
        return `视频加载失败（HTTP ${probe.status}，MEDIA_ERR_SRC_NOT_SUPPORTED，${netName}）：网关或服务返回异常，请稍后点击“重新加载视频”重试。`
      }
      const contentType = String(probe.contentType || '').toLowerCase()
      if (
        contentType &&
        !contentType.startsWith('video/') &&
        !contentType.startsWith('application/octet-stream')
      ) {
        return `播放地址返回的不是视频（${contentType}，MEDIA_ERR_SRC_NOT_SUPPORTED，${netName}），可能被网关或登录页拦截，请刷新页面后重试。`
      }
    }
    return `视频无法播放（MEDIA_ERR_SRC_NOT_SUPPORTED，${netName}）：当前设备不支持该视频格式或编码，或播放地址已失效；请点击“重新加载视频”，如仍失败请联系家长改用 MP4（H.264/AAC）重新上传。`
  }
  if (info.networkState === 3) {
    return `视频地址无法加载（NETWORK_NO_SOURCE${native}），请检查网络后点击“重新加载视频”重试。`
  }
  return `视频播放失败（MediaError code=${code === null ? 'unknown' : code} ${codeName}${native}，${netName}），请点击“重新加载视频”重试。`
}
