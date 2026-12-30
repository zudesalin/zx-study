import type { PrintDocument, PrintOptions, PrintRequest } from '../../shared/print'

export type PrintBatchResult = { canceled: boolean; dir?: string; count?: number }
export type PrintSaveResult = { canceled: boolean; path?: string }

/**
 * 打印服务接口：Electron 桌面端由 print/service.ts 提供（隐藏窗口 + printToPDF + 系统对话框），
 * Web 端由 server/print.web.ts 提供（仅生成任务文档，由浏览器打印/另存 PDF）。
 */
export interface PrintService {
  buildDocument(payload: unknown): PrintDocument
  getPayload(token: string): PrintDocument
  markReady(token: string): void
  previewPdf(token: string): Promise<{ pdf: string }>
  previewRequest(payload: unknown): Promise<{ token: string }>
  printRequest(payload: unknown): Promise<{ ok: boolean }>
  saveBatch(payload: unknown): Promise<PrintBatchResult>
  saveJob(token: string): Promise<PrintSaveResult>
  saveRequest(payload: unknown): Promise<PrintSaveResult>
  startPrintJanitor(): void
}

let current: PrintService | null = null

export function setPrintService(service: PrintService): void {
  current = service
}

export function getPrintService(): PrintService {
  if (!current) throw new Error('打印服务尚未初始化')
  return current
}

export type { PrintOptions, PrintRequest }
