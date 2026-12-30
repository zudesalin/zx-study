import type { IpcResponse } from '@shared/types'
import { resolveApiPath } from '@/utils/api-url'

/** 桌面端（Electron）通过 preload 暴露 studyAPI；浏览器访问（fnOS 网页版）没有该对象。 */
export const isDesktop = typeof window !== 'undefined' && Boolean(window.studyAPI)

/**
 * 所有数据访问都经过主进程 IPC，渲染层不直接接触数据库。
 * 桌面端走 window.studyAPI；网页版通过同源 HTTP 接口 POST /api/invoke 转发到同一套处理器。
 * 统一响应结构：{ code, message, data }，非 200 一律抛出中文错误。
 */
export async function invoke<T>(channel: string, payload?: unknown): Promise<T> {
  // contextBridge 只接受可结构化克隆的数据，Vue 的响应式代理需要先转为普通对象
  const plain = payload === undefined ? undefined : (JSON.parse(JSON.stringify(payload)) as unknown)
  const response = window.studyAPI
    ? ((await window.studyAPI.invoke(channel, plain)) as IpcResponse<T>)
    : await invokeOverHttp<T>(channel, plain)
  if (!response || response.code !== 200) {
    throw new Error(response?.message || '操作失败，请稍后重试')
  }
  return response.data as T
}

async function invokeOverHttp<T>(channel: string, payload: unknown): Promise<IpcResponse<T>> {
  let response: Response
  try {
    // 使用相对路径，兼容飞牛统一网关的 /app/zxstudy 前缀与本地根路径访问
    response = await fetch(resolveApiPath(window.location.pathname, 'api/invoke'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel, payload: payload ?? {} })
    })
  } catch {
    throw new Error('无法连接本地服务，请检查服务是否正在运行')
  }
  let body: IpcResponse<T> | null
  try {
    body = (await response.json()) as IpcResponse<T>
  } catch {
    body = null
  }
  if (body && typeof body.code === 'number') return body
  return {
    code: response.status,
    message: response.ok ? '服务返回数据格式异常' : `服务请求失败（${response.status}）`
  }
}
