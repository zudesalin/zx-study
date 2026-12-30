export function resolveApiPath(pathname: string, relative: string): string {
  let dir = pathname || '/'
  if (!dir.startsWith('/')) dir = `/${dir}`
  if (!dir.endsWith('/')) {
    const lastSegment = dir.slice(dir.lastIndexOf('/') + 1)
    dir = lastSegment.includes('.') ? dir.slice(0, dir.lastIndexOf('/') + 1) : `${dir}/`
  }
  return `${dir}${relative.replace(/^\/+/, '')}`
}

/**
 * 把服务端返回的播放地址转成浏览器可用的地址：
 * - `http(s):`、`zxvideo:`、`blob:` 等带协议的地址原样使用；
 * - 相对地址（如 `api/video/2/stream?t=...`）按当前页面目录解析，兼容飞牛统一网关 `/app/zxstudy`（有无尾斜杠均可）。
 */
export function resolvePlaybackSrc(rawSrc: string, pathname: string): string {
  const raw = String(rawSrc ?? '').trim()
  if (!raw) return raw
  if (raw.startsWith('//') || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) return raw
  return resolveApiPath(pathname, raw)
}
