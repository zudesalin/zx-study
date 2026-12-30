export type ClientVideoFormat = 'mp4' | 'mov' | 'm4v' | 'webm'

export const CLIENT_VIDEO_EXTENSIONS: ClientVideoFormat[] = ['mp4', 'mov', 'm4v', 'webm']

/** 识别文件头容器：ISO BMFF（MP4/MOV/M4V 都是 ftyp）返回 mp4，WebM/MKV 返回 webm。 */
export function detectClientVideoFormat(bytes: Uint8Array): 'mp4' | 'webm' | null {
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

/**
 * 得到受支持的视频扩展名：优先取文件名后缀；手机相册/内容提供器偶尔返回无后缀文件名，
 * 此时按浏览器给出的 MIME 类型推断（如 video/quicktime → mov）。
 */
export function resolveClientVideoExtension(file: Pick<File, 'name' | 'type'>): ClientVideoFormat | null {
  const ext = getFileExt(file.name)
  if (ext) return (CLIENT_VIDEO_EXTENSIONS as string[]).includes(ext) ? (ext as ClientVideoFormat) : null
  const mime = String(file.type || '').toLowerCase().split(';')[0].trim()
  const byMime: Record<string, ClientVideoFormat> = {
    'video/mp4': 'mp4',
    'video/quicktime': 'mov',
    'video/x-m4v': 'm4v',
    'video/m4v': 'm4v',
    'video/webm': 'webm'
  }
  return byMime[mime] ?? null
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
  const ext = resolveClientVideoExtension(file)
  if (!ext) {
    const rawExt = getFileExt(file.name)
    const label = rawExt ? `.${rawExt}` : file.type || '未知类型'
    throw new Error(
      `不支持的文件类型（${label}），仅支持 MP4、MOV、M4V、WebM 视频；请在手机相册中导出为 MP4 后再试`
    )
  }
  let header: Uint8Array
  try {
    header = await readBlobBytes(file.slice(0, 16))
  } catch (error) {
    throw new Error('读取视频文件失败，请重新选择', { cause: error })
  }
  const detected = detectClientVideoFormat(header)
  const isWebm = ext === 'webm'
  if (!detected || (detected === 'webm') !== isWebm) {
    throw new Error('文件内容与扩展名不符，请上传真实的 MP4、MOV、M4V 或 WebM 视频')
  }
  return ext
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
