import { randomUUID } from 'node:crypto'
import { buildPrintDocument } from '../electron/print/document'
import { normalizeRequest } from '../electron/print/core'
import type { PrintService } from '../electron/print/registry'
import type { PrintDocument } from '../shared/print'
import { ValidationError } from '../electron/errors'
import { recordPrint } from '../electron/db/repositories/portfolio.repo'

interface WebPrintJob {
  token: string
  userId: number
  document: PrintDocument
  createdAt: number
  recorded: boolean
}

const jobs = new Map<string, WebPrintJob>()
const TTL = 10 * 60 * 1000
let janitor: ReturnType<typeof setInterval> | null = null

function createJob(payload: unknown): WebPrintJob {
  const request = normalizeRequest(payload)
  const document = buildPrintDocument(request)
  const job: WebPrintJob = {
    token: randomUUID(),
    userId: request.userId,
    document,
    createdAt: Date.now(),
    recorded: false
  }
  jobs.set(job.token, job)
  return job
}

function requireJob(token: string): WebPrintJob {
  const job = jobs.get(token)
  if (!job) throw new ValidationError('打印任务已过期，请重新生成')
  return job
}

/** 浏览器打印/另存 PDF 无法统计页数，作品集页数记为 0 */
function recordJob(job: WebPrintJob): void {
  if (job.recorded) return
  job.recorded = true
  try {
    recordPrint({
      userId: job.userId,
      title: job.document.title,
      subjectName: job.document.meta.subject,
      grade: job.document.meta.grade,
      questionCount: job.document.meta.questionCount,
      pages: 0
    })
  } catch (error) {
    console.error('[print] 记录试卷作品集失败：', error)
  }
}

function unsupported(message: string): never {
  throw new ValidationError(message)
}

/** Web 模式打印服务：只负责生成打印任务文档，由浏览器完成打印与另存 PDF */
export function createWebPrintService(): PrintService {
  return {
    buildDocument(payload) {
      return buildPrintDocument(normalizeRequest(payload))
    },
    getPayload(token) {
      return requireJob(token).document
    },
    markReady(token) {
      recordJob(requireJob(token))
    },
    previewPdf() {
      return unsupported('网页版不支持分页预览，请直接使用浏览器打印预览')
    },
    async previewRequest(payload) {
      return { token: createJob(payload).token }
    },
    async printRequest() {
      return unsupported('网页版请使用浏览器打印或另存为 PDF')
    },
    async saveBatch() {
      return unsupported('网页版不支持批量导出到文件夹，请逐套打印或另存为 PDF')
    },
    async saveJob() {
      return unsupported('网页版请使用浏览器“另存为 PDF”')
    },
    async saveRequest() {
      return unsupported('网页版请使用浏览器“另存为 PDF”')
    },
    startPrintJanitor() {
      if (janitor) return
      janitor = setInterval(() => {
        const now = Date.now()
        for (const [token, job] of jobs) {
          if (now - job.createdAt > TTL) jobs.delete(token)
        }
      }, 60_000)
      janitor.unref?.()
    }
  }
}
