export type ClientVideoFormat = 'mp4' | 'webm'

export function detectClientVideoFormat(bytes: Uint8Array): ClientVideoFormat | null {
  if (
    bytes.length >= 12 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    return 'mp4'
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return 'webm'
  }
  return null
}

export function formatLimitText(maxBytes: number): string {
  if (maxBytes >= 1024 * 1024 * 1024) {
    const gb = maxBytes / (1024 * 1024 * 1024)
    return `${Number.isInteger(gb) ? gb : gb.toFixed(1)} GB`
  }
  const mb = maxBytes / (1024 * 1024)
  return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB`
}

export function getFileExt(fileName: string): string {
  const match = /\.([a-zA-Z0-9]+)$/.exec(fileName.trim())
  return match ? match[1].toLowerCase() : ''
}

async function readBlobBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer())
  }
  // 旧版手机 WebView 没有 Blob.arrayBuffer，退回 FileReader
  return await new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(new Error('读取视频文件失败，请重新选择'))
    reader.readAsArrayBuffer(blob)
  })
}

/** 客户端校验：非空、大小上限、扩展名、文件头魔数与扩展名一致。 */
export async function validateClientVideoFile(
  file: File,
  maxBytes: number
): Promise<ClientVideoFormat> {
  if (!file || file.size <= 0) throw new Error('视频文件为空')
  if (file.size > maxBytes) {
    throw new Error(`视频文件过大，单个文件不能超过 ${formatLimitText(maxBytes)}`)
  }
  const ext = getFileExt(file.name)
  if (ext !== 'mp4' && ext !== 'webm') {
    throw new Error('仅支持 MP4（H.264/AAC）或 WebM 格式的视频')
  }
  let header: Uint8Array
  try {
    header = await readBlobBytes(file.slice(0, 16))
  } catch (error) {
    throw new Error('读取视频文件失败，请重新选择', { cause: error })
  }
  const detected = detectClientVideoFormat(header)
  if (!detected || detected !== ext) {
    throw new Error('文件内容与扩展名不符，请上传真实的 MP4 或 WebM 视频')
  }
  return detected
}

export function formatVideoSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB'
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** 读取本地视频时长（秒），失败返回 null。仅用于上传后回填时长，不阻塞上传。 */
export function readVideoDuration(file: File): Promise<number | null> {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return Promise.resolve(null)
  }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    let settled = false
    let timer = 0
    const finish = (value: number | null): void => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      try {
        video.removeAttribute('src')
        video.load()
      } catch {
        // 忽略清理异常
      }
      URL.revokeObjectURL(url)
      resolve(value)
    }
    const report = (): void => {
      const duration = video.duration
      finish(Number.isFinite(duration) && duration > 0 ? duration : null)
    }
    timer = window.setTimeout(() => finish(null), 4000)
    video.preload = 'metadata'
    video.muted = true
    video.playsInline = true
    video.onloadedmetadata = report
    video.ondurationchange = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) report()
    }
    video.onerror = () => finish(null)
    video.src = url
    try {
      video.load()
    } catch {
      // 个别旧浏览器自动开始加载
    }
  })
}
