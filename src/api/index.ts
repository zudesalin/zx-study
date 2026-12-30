import { IPC } from '@shared/ipc'
import type {
  AchievementItem,
  AnswerRecord,
  ChallengeOutcome,
  CharacterDetail,
  CharacterSummary,
  DailyChallenge,
  DoingPracticeItem,
  EnglishWord,
  ExamSession,
  ExamTemplate,
  FamilyMatchDetail,
  FamilyMatchSummary,
  FamilyOutcome,
  GoalKind,
  GrowthPoint,
  HistoryItem,
  ImportPreview,
  ImportResult,
  IncentiveOverview,
  KnowledgePoint,
  LevelNode,
  LevelOutcome,
  LevelQuiz,
  NewQuestion,
  PaperType,
  PracticeConfig,
  PracticeRecord,
  PracticeSession,
  PrintHistoryPage,
  Question,
  QuestionAnswer,
  QuestionFilter,
  QuestionPage,
  QuestionType,
  QuizAnswerInput,
  RelayMatch,
  RelayQuestionState,
  RelayTurnOutcome,
  SessionResult,
  Stage,
  StatsOverview,
  StudyCalendarDay,
  Subject,
  SubjectStat,
  TimedChallenge,
  TrendPoint,
  User,
  WeeklyGoal,
  WrongBookFilter,
  WrongBookPage
} from '@shared/types'
import type {
  PrintDocument,
  PrintOptions,
  PrintRequest,
  PrintSource,
  PrintSourceQuestion
} from '@shared/print'
import type {
  AiConfigResponse,
  AiGenerateInput,
  AiGenerateResponse,
  AiModifyInput,
  AiModifyResponse,
  AiProfileInput,
  AiProfilePublic,
  AiTestResult
} from '@shared/ai'
import type {
  DouyinDownloadProgress,
  DouyinResolveResult,
  DouyinStartResult
} from '@shared/douyin'
import type {
  VideoAdminAuthResult,
  VideoAdminConfig,
  VideoAdminItem,
  VideoAdminListFilter,
  VideoDirectorySettings,
  VideoInput,
  VideoPlayInfo,
  VideoProgressResult,
  VideoScanResult,
  VideoSourceType,
  VideoStatus,
  VideoSummary,
  VideoTerm
} from '@shared/video'
import { invoke } from './client'
import { resolveApiPath } from '@/utils/api-url'

export { isDesktop } from './client'

export const userApi = {
  list: () => invoke<User[]>(IPC.userList),
  create: (input: { name: string; grade: number; stage?: Stage; pin?: string | null }) =>
    invoke<User>(IPC.userCreate, input),
  update: (
    id: number,
    patch: { name?: string; grade?: number; stage?: Stage; pin?: string | null; avatar?: string | null }
  ) => invoke<User>(IPC.userUpdate, { id, patch }),
  remove: (id: number) => invoke<{ deleted: boolean }>(IPC.userDelete, { id }),
  verifyPin: (id: number, pin: string) =>
    invoke<{ valid: boolean }>(IPC.userVerifyPin, { id, pin })
}

export const contentApi = {
  subjects: (grade?: number) => invoke<Subject[]>(IPC.subjectList, { grade }),
  knowledge: (subjectId: number, grade: number) =>
    invoke<KnowledgePoint[]>(IPC.knowledgeTree, { subjectId, grade })
}

export const characterApi = {
  list: (grade: number) => invoke<CharacterSummary[]>(IPC.characterList, { grade }),
  detail: (char: string) => invoke<CharacterDetail>(IPC.characterDetail, { char }),
  strokeData: (char: string) => invoke<{ data: string }>(IPC.characterStrokeData, { char }),
  explain: (word: string) => invoke<{ text: string | null }>(IPC.characterExplain, { word })
}

export const speechApi = {
  synthesize: (text: string, lang: 'zh-CN' | 'en-US' = 'zh-CN') =>
    invoke<{ audio: string; mime: string; source: 'bundled' | 'edge' }>(IPC.ttsSynthesize, { text, lang })
}

export const englishApi = {
  words: (grade: number) => invoke<EnglishWord[]>(IPC.englishWords, { grade })
}

export const asrApi = {
  status: () => invoke<{ available: boolean }>(IPC.asrStatus),
  transcribe: (audio: string, sampleRate = 16000) =>
    invoke<{ text: string }>(IPC.asrTranscribe, { audio, sampleRate })
}

export const printApi = {
  preview: (request: PrintRequest) => invoke<{ token: string }>(IPC.printPreview, request),
  save: (request: PrintRequest) =>
    invoke<{ canceled: boolean; path?: string }>(IPC.printSave, request),
  print: (request: PrintRequest) => invoke<{ ok: boolean }>(IPC.printPrint, request),
  build: (request: PrintRequest) => invoke<PrintDocument>(IPC.printBuild, request),
  generate: (input: {
    subjectId: number
    grade: number
    types: QuestionType[]
    params: Record<string, Record<string, string | number | boolean>>
    count: number
    knowledgeIds?: number[]
    difficulties?: number[]
  }) => invoke<PrintSourceQuestion[]>(IPC.printGenerate, input),
  payload: (token: string) => invoke<PrintDocument>(IPC.printPayload, { token }),
  ready: (token: string) => invoke<{ ready: boolean }>(IPC.printReady, { token }),
  saveJob: (token: string) =>
    invoke<{ canceled: boolean; path?: string }>(IPC.printSaveJob, { token }),
  previewPdf: (token: string) => invoke<{ pdf: string }>(IPC.printPreviewPdf, { token }),
  batch: (input: {
    userId: number
    requests: Array<{ source: PrintSource; options: PrintOptions }>
  }) => invoke<{ canceled: boolean; dir?: string; count?: number }>(IPC.printBatch, input)
}

export const printTemplateApi = {
  list: (userId: number) =>
    invoke<
      Array<{
        id: number
        name: string
        subjectId: number | null
        grade: number | null
        createdAt: string
      }>
    >(IPC.printTemplateList, { userId }),
  get: (userId: number, id: number) =>
    invoke<{
      id: number
      name: string
      subjectId: number | null
      grade: number | null
      createdAt: string
      payload: string
    } | null>(IPC.printTemplateGet, { userId, id }),
  save: (input: {
    userId: number
    name: string
    subjectId: number
    grade: number
    payload: string
  }) => invoke<{ id: number; name: string }>(IPC.printTemplateSave, input),
  remove: (userId: number, id: number) =>
    invoke<{ deleted: boolean }>(IPC.printTemplateDelete, { userId, id })
}

/** 家长管理端公共鉴权：视频管理 / 题库管理 / 批量导入共用同一令牌 */
export const parentAdminApi = {
  auth: (password: string) =>
    invoke<VideoAdminAuthResult>(IPC.videoAdminAuth, { password }),
  logout: (token: string) => invoke<{ ok: boolean }>(IPC.videoAdminLogout, { token }),
  changePassword: (token: string, oldPassword: string, newPassword: string) =>
    invoke<VideoAdminAuthResult>(IPC.videoAdminChangePassword, { token, oldPassword, newPassword })
}

export const questionApi = {
  /** 学生端/组卷只读浏览（无需管理令牌，读取合并后的有效题库） */
  browse: (filter: QuestionFilter) => invoke<QuestionPage>(IPC.questionPage, filter),
  typeStats: (filter: QuestionFilter) =>
    invoke<{ type: QuestionType; count: number }[]>(IPC.questionTypeStats, filter),
  /** 家长端管理接口（需要管理令牌） */
  page: (token: string, filter: QuestionFilter) =>
    invoke<QuestionPage>(IPC.questionAdminPage, { token, filter }),
  ids: (token: string, filter: QuestionFilter, limit = 100) =>
    invoke<{ ids: number[]; total: number }>(IPC.questionAdminIds, { token, filter, limit }),
  create: (token: string, input: NewQuestion) =>
    invoke<Question>(IPC.questionCreate, { token, input }),
  update: (token: string, id: number, input: NewQuestion) =>
    invoke<Question>(IPC.questionUpdate, { token, id, input }),
  remove: (token: string, id: number) =>
    invoke<{ deleted: boolean }>(IPC.questionDelete, { token, id })
}

export const practiceApi = {
  create: (config: PracticeConfig) => invoke<PracticeSession>(IPC.practiceCreate, config),
  get: (userId: number, recordId: number) =>
    invoke<PracticeSession>(IPC.practiceGet, { userId, recordId }),
  list: (userId: number, limit = 20) => invoke<HistoryItem[]>(IPC.practiceList, { userId, limit }),
  doing: (userId: number, limit = 5) =>
    invoke<DoingPracticeItem[]>(IPC.practiceDoing, { userId, limit }),
  discardDoing: (userId: number) =>
    invoke<{ deleted: number }>(IPC.practiceDiscardDoing, { userId }),
  answer: (input: { userId: number; recordId: number; questionId: number; answer: unknown }) =>
    invoke<{ isCorrect: boolean | null; score: number; answer: unknown; solution: string | null }>(
      IPC.practiceAnswer,
      input
    ),
  finish: (userId: number, recordId: number, durationSec: number) =>
    invoke<SessionResult>(IPC.practiceFinish, { userId, recordId, durationSec }),
  grade: (userId: number, answerRecordId: number, isCorrect: boolean) =>
    invoke<{ correctCount: number }>(IPC.practiceGrade, { userId, answerRecordId, isCorrect }),
  result: (userId: number, recordId: number) =>
    invoke<SessionResult>(IPC.practiceResult, { userId, recordId })
}

export const examApi = {
  templates: (userId: number) => invoke<ExamTemplate[]>(IPC.examTemplates, { userId }),
  start: (userId: number, paperId: number) =>
    invoke<ExamSession>(IPC.examStart, { userId, paperId }),
  get: (userId: number, recordId: number) =>
    invoke<ExamSession>(IPC.examGet, { userId, recordId }),
  answer: (input: { userId: number; recordId: number; questionId: number; answer: unknown }) =>
    invoke<{ saved: boolean }>(IPC.examAnswer, input),
  submit: (userId: number, recordId: number, durationSec: number) =>
    invoke<SessionResult>(IPC.examSubmit, { userId, recordId, durationSec }),
  records: (userId: number, limit = 20) => invoke<HistoryItem[]>(IPC.examRecords, { userId, limit }),
  result: (userId: number, recordId: number) =>
    invoke<SessionResult>(IPC.examResult, { userId, recordId })
}

export const wrongApi = {
  page: (filter: WrongBookFilter) => invoke<WrongBookPage>(IPC.wrongPage, filter),
  master: (userId: number, id: number, mastered: boolean) =>
    invoke<{ updated: boolean }>(IPC.wrongMaster, { userId, id, mastered }),
  remove: (userId: number, id: number) => invoke<{ deleted: boolean }>(IPC.wrongRemove, { userId, id }),
  summary: (userId: number) =>
    invoke<{
      total: number
      unmastered: number
      mastered: number
      bySubject: { subjectId: number; name: string; count: number }[]
    }>(IPC.wrongSummary, { userId })
}

export const statsApi = {
  overview: (userId: number) => invoke<StatsOverview>(IPC.statsOverview, { userId }),
  subjects: (userId: number) => invoke<SubjectStat[]>(IPC.statsSubjects, { userId }),
  trend: (userId: number, days = 14) => invoke<TrendPoint[]>(IPC.statsTrend, { userId, days })
}

export const aiApi = {
  config: (token: string) => invoke<AiConfigResponse>(IPC.aiProfiles, { token }),
  saveProfile: (token: string, profile: AiProfileInput) =>
    invoke<AiProfilePublic>(IPC.aiProfileSave, { token, profile }),
  deleteProfile: (token: string, id: string) =>
    invoke<AiConfigResponse>(IPC.aiProfileDelete, { token, id }),
  activateProfile: (token: string, id: string) =>
    invoke<AiConfigResponse>(IPC.aiProfileActivate, { token, id }),
  test: (
    token: string,
    input: { profileId?: string; draft?: Record<string, unknown> }
  ) => invoke<AiTestResult>(IPC.aiTest, { token, ...input }),
  modifyQuestions: (token: string, input: AiModifyInput) =>
    invoke<AiModifyResponse>(IPC.questionAiModify, { token, ...input }),
  generateQuestions: (token: string, input: AiGenerateInput) =>
    invoke<AiGenerateResponse>(IPC.questionAiGenerate, { token, ...input })
}

export const importApi = {
  preview: (token: string, raw: string, fileName: string) =>
    invoke<ImportPreview>(IPC.importPreview, { token, raw, fileName }),
  commit: (token: string, raw: string, fileName: string) =>
    invoke<ImportResult>(IPC.importCommit, { token, raw, fileName })
}

export const incentiveApi = {
  overview: (userId: number) => invoke<IncentiveOverview>(IPC.incentiveOverview, { userId }),
  achievements: (userId: number) => invoke<AchievementItem[]>(IPC.incentiveAchievements, { userId }),
  daily: (userId: number) => invoke<DailyChallenge>(IPC.incentiveDailyGet, { userId }),
  answerDaily: (userId: number, answer: unknown) =>
    invoke<{ isCorrect: boolean | null; answer: QuestionAnswer; solution: string | null; gained: number }>(
      IPC.incentiveDailyAnswer,
      { userId, answer }
    ),
  calendar: (userId: number, month: string) =>
    invoke<StudyCalendarDay[]>(IPC.incentiveCalendar, { userId, month }),
  growth: (userId: number, days = 14) => invoke<GrowthPoint[]>(IPC.incentiveGrowth, { userId, days })
}

export const goalApi = {
  get: (userId: number) => invoke<WeeklyGoal>(IPC.goalGet, { userId }),
  set: (userId: number, kind: GoalKind, target: number) =>
    invoke<WeeklyGoal>(IPC.goalSet, { userId, kind, target })
}

export const levelApi = {
  list: (userId: number, subjectId: number, grade: number) =>
    invoke<LevelNode[]>(IPC.levelList, { userId, subjectId, grade }),
  start: (userId: number, subjectId: number, grade: number, levelIndex: number) =>
    invoke<LevelQuiz>(IPC.levelStart, { userId, subjectId, grade, levelIndex }),
  submit: (input: {
    userId: number
    subjectId: number
    grade: number
    levelIndex: number
    answers: QuizAnswerInput[]
  }) => invoke<LevelOutcome>(IPC.levelSubmit, input)
}

export const challengeApi = {
  start: (userId: number, subjectId: number, grade: number) =>
    invoke<TimedChallenge>(IPC.challengeStart, { userId, subjectId, grade }),
  submit: (input: {
    userId: number
    subjectId: number
    grade: number
    answers: QuizAnswerInput[]
  }) => invoke<ChallengeOutcome>(IPC.challengeSubmit, input)
}

export const familyApi = {
  list: (userId: number) => invoke<FamilyMatchSummary[]>(IPC.familyList, { userId }),
  create: (input: {
    userId: number
    subjectId: number
    grade: number
    title: string
    count: number
    endDate: string | null
  }) => invoke<FamilyMatchSummary>(IPC.familyCreate, input),
  get: (userId: number, matchId: number) =>
    invoke<FamilyMatchDetail>(IPC.familyGet, { userId, matchId }),
  submit: (input: {
    userId: number
    matchId: number
    answers: QuizAnswerInput[]
    durationSec: number
  }) => invoke<FamilyOutcome>(IPC.familySubmit, input)
}

export const videoApi = {
  list: (input: { userId: number; grade: number; term: VideoTerm; subjectId?: number }) =>
    invoke<VideoSummary[]>(IPC.videoList, input),
  play: (userId: number, videoId: number) =>
    invoke<VideoPlayInfo>(IPC.videoPlay, { userId, videoId }),
  saveProgress: (input: {
    userId: number
    videoId: number
    positionSec: number
    durationSec?: number | null
  }) => invoke<VideoProgressResult>(IPC.videoProgressSave, input),
  adminAuth: (password: string) =>
    invoke<VideoAdminAuthResult>(IPC.videoAdminAuth, { password }),
  adminLogout: (token: string) => invoke<{ ok: boolean }>(IPC.videoAdminLogout, { token }),
  adminChangePassword: (token: string, oldPassword: string, newPassword: string) =>
    invoke<VideoAdminAuthResult>(IPC.videoAdminChangePassword, { token, oldPassword, newPassword }),
  adminConfig: (token: string) => invoke<VideoAdminConfig>(IPC.videoAdminConfig, { token }),
  adminList: (token: string, filter: VideoAdminListFilter = {}) =>
    invoke<VideoAdminItem[]>(IPC.videoAdminList, { token, ...filter }),
  adminCreate: (token: string, input: VideoInput) =>
    invoke<VideoAdminItem>(IPC.videoAdminCreate, { token, input }),
  adminUpdate: (token: string, id: number, input: VideoInput) =>
    invoke<VideoAdminItem>(IPC.videoAdminUpdate, { token, id, input }),
  adminSetStatus: (token: string, id: number, status: VideoStatus) =>
    invoke<VideoAdminItem>(IPC.videoAdminSetStatus, { token, id, status }),
  adminDelete: (token: string, id: number) =>
    invoke<{ deleted: boolean; sourceType: VideoSourceType }>(IPC.videoAdminDelete, { token, id }),
  adminFinalize: (token: string, id: number, durationSec: number | null) =>
    invoke<VideoAdminItem>(IPC.videoAdminFinalize, { token, id, durationSec }),
  adminImport: (token: string, id: number, sourcePath: string) =>
    invoke<VideoAdminItem>(IPC.videoAdminImport, { token, id, sourcePath }),
  adminReference: (token: string, id: number, path: string) =>
    invoke<VideoAdminItem>(IPC.videoAdminReference, { token, id, path }),
  adminGetSettings: (token: string) =>
    invoke<VideoDirectorySettings>(IPC.videoAdminGetSettings, { token }),
  adminSaveSettings: (token: string, rootDirs: string[]) =>
    invoke<VideoDirectorySettings>(IPC.videoAdminSaveSettings, { token, rootDirs }),
  adminScan: (token: string) => invoke<VideoScanResult>(IPC.videoAdminScan, { token }),
  douyinResolve: (token: string, text: string) =>
    invoke<DouyinResolveResult>(IPC.videoAdminDouyinResolve, { token, text }),
  douyinStart: (token: string, text: string, input: VideoInput) =>
    invoke<DouyinStartResult>(IPC.videoAdminDouyinStart, { token, text, input }),
  douyinProgress: (token: string, jobId: string) =>
    invoke<DouyinDownloadProgress>(IPC.videoAdminDouyinProgress, { token, jobId }),
  douyinCancel: (token: string, jobId: string) =>
    invoke<{ canceled: boolean }>(IPC.videoAdminDouyinCancel, { token, jobId }),
  adminRelocate: (token: string, id: number, path: string) =>
    invoke<VideoAdminItem>(IPC.videoAdminRelocate, { token, id, path })
}

/**
 * 网页/fpk 端流式上传视频（POST /api/video/:id/file，服务端同时兼容 PUT），带进度回调。
 * - 使用 POST 是为了兼容飞牛统一网关对非 GET/POST 方法的限制；
 * - 文件名和管理令牌同时放在查询参数里（请求头仍携带），避免部分网关/WebView 丢失自定义请求头；
 * - XHR 网络异常时用 fetch 重试一次，并把完整原因输出到浏览器控制台，页面由调用方显示错误。
 */
export function uploadVideoFile(input: {
  videoId: number
  file: File
  token: string
  onProgress?: (percent: number) => void
}): Promise<VideoAdminItem> {
  const path = resolveApiPath(window.location.pathname, `api/video/${input.videoId}/file`)
  const displayUrl = `${path}?filename=${encodeURIComponent(input.file.name)}`
  const url = `${displayUrl}&token=${encodeURIComponent(input.token)}`
  const contentType = input.file.type || 'application/octet-stream'
  console.info('[video-upload] 开始上传', {
    method: 'POST',
    url: displayUrl,
    page: window.location.pathname,
    size: input.file.size,
    type: contentType
  })

  const parseResponse = (status: number, statusText: string, responseText: string): VideoAdminItem => {
    type UploadResponse = { code?: number; message?: string; data?: VideoAdminItem }
    let body: UploadResponse | null
    try {
      body = JSON.parse(responseText) as UploadResponse
    } catch {
      body = null
    }
    if (status >= 200 && status < 300 && body?.code === 200 && body.data) {
      return body.data
    }
    let message = body?.message
    if (!message) {
      if (status >= 200 && status < 300) {
        message = '上传失败：服务返回数据异常，请确认应用已更新到最新版本'
      } else {
        message = `上传失败（HTTP ${status}${statusText ? ` ${statusText}` : ''}），请检查视频大小或网关设置`
      }
    }
    console.error('[video-upload] 响应异常', {
      url: displayUrl,
      status,
      statusText,
      body: responseText.slice(0, 300)
    })
    throw new Error(message)
  }

  const uploadWithFetch = async (): Promise<VideoAdminItem> => {
    console.warn('[video-upload] XHR 网络异常，改用 fetch 重试', displayUrl)
    input.onProgress?.(-1)
    let response: Response
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'X-Admin-Token': input.token,
          'Content-Type': contentType
        },
        body: input.file
      })
    } catch (error) {
      console.error('[video-upload] fetch 重试失败', error)
      throw new Error('上传失败：无法连接服务，请检查网络或重新打开应用后重试', { cause: error })
    }
    const text = await response.text().catch(() => '')
    const data = parseResponse(response.status, response.statusText, text)
    console.info('[video-upload] fetch 重试成功', { id: data.id })
    return data
  }

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    let settled = false
    const fail = (error: Error): void => {
      if (settled) return
      settled = true
      reject(error)
    }
    const succeed = (data: VideoAdminItem): void => {
      if (settled) return
      settled = true
      resolve(data)
    }
    xhr.open('POST', url)
    xhr.setRequestHeader('X-Admin-Token', input.token)
    xhr.setRequestHeader('Content-Type', contentType)
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && input.onProgress) {
        input.onProgress(Math.round((event.loaded / event.total) * 100))
      }
    }
    xhr.onerror = () => {
      console.error('[video-upload] XHR 网络错误', { url: displayUrl, status: xhr.status, readyState: xhr.readyState })
      if (settled) return
      settled = true
      void uploadWithFetch().then(resolve, reject)
    }
    xhr.onabort = () => {
      console.warn('[video-upload] 上传已取消', displayUrl)
      fail(new Error('上传已取消'))
    }
    xhr.onload = () => {
      try {
        const data = parseResponse(xhr.status, xhr.statusText, xhr.responseText || '')
        console.info('[video-upload] 上传成功', { id: data.id })
        succeed(data)
      } catch (error) {
        console.error('[video-upload] 上传失败', error)
        fail(error instanceof Error ? error : new Error('上传失败'))
      }
    }
    try {
      xhr.send(input.file)
    } catch (error) {
      console.error('[video-upload] 发起 XHR 失败，改用 fetch 重试', error)
      settled = true
      void uploadWithFetch().then(resolve, reject)
    }
  })
}

export const portfolioApi = {
  list: (userId: number, page = 1, pageSize = 20) =>
    invoke<PrintHistoryPage>(IPC.portfolioList, { userId, page, pageSize }),
  remove: (userId: number, id: number) =>
    invoke<{ deleted: boolean }>(IPC.portfolioRemove, { userId, id })
}

export const relayApi = {
  history: (userId: number, limit = 10) =>
    invoke<RelayMatch[]>(IPC.relayHistory, { userId, limit }),
  create: (input: {
    userA: number
    userB: number
    subjectId: number
    grade: number
    count: number
    turnSeconds: number
  }) => invoke<RelayMatch>(IPC.relayCreate, input),
  get: (matchId: number) => invoke<RelayQuestionState>(IPC.relayGet, { matchId }),
  answer: (input: {
    matchId: number
    userId: number
    answer: unknown
    timeout?: boolean
  }) => invoke<RelayTurnOutcome>(IPC.relayAnswer, input),
  void: (matchId: number, userId: number) =>
    invoke<RelayQuestionState>(IPC.relayVoid, { matchId, userId })
}

export type { PracticeRecord, AnswerRecord, PaperType, Question }
