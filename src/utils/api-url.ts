/**
 * 解析同源 API 的相对路径，兼容飞牛统一网关的 /app/zxstudy 前缀。
 * 如果页面地址没有以斜杠结尾（例如网关直接吐出 /app/zxstudy 或 /app/zxstudy/index.html），
 * 先补全目录部分再拼接，避免相对路径被解析到 /app/api/...。
 */
export function resolveApiPath(pathname: string, relative: string): string {
  let dir = pathname || '/'
  if (!dir.startsWith('/')) dir = `/${dir}`
  if (!dir.endsWith('/')) {
    const lastSegment = dir.slice(dir.lastIndexOf('/') + 1)
    dir = lastSegment.includes('.') ? dir.slice(0, dir.lastIndexOf('/') + 1) : `${dir}/`
  }
  return `${dir}${relative.replace(/^\/+/, '')}`
}
