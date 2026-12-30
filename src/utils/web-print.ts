import { printApi } from '@/api'
import type { PrintRequest } from '@shared/print'

export function printPageUrl(token: string, autoprint: boolean): string {
  const base = `${window.location.origin}${window.location.pathname}`
  const query = `token=${encodeURIComponent(token)}${autoprint ? '&autoprint=1' : ''}`
  return `${base}#/print?${query}`
}

/**
 * 网页版打印：在浏览器里打开打印页，由浏览器打印对话框完成打印或另存为 PDF。
 * 先同步打开新标签页，避免异步取到令牌后再开窗被弹窗拦截；开窗失败时退回当前标签页。
 */
export async function openWebPrint(request: PrintRequest): Promise<void> {
  const win = window.open('', '_blank')
  try {
    const { token } = await printApi.preview(request)
    const url = printPageUrl(token, true)
    if (win) {
      win.opener = null
      win.location.href = url
    } else {
      window.location.href = url
    }
  } catch (cause) {
    win?.close()
    throw cause
  }
}
