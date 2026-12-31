export type Stage = 'primary' | 'junior' | 'senior'

export type QuestionType =
  | 'single'
  | 'multiple'
  | 'judge'
  | 'fill'
  | 'short_answer'
  | 'cloze'
  | 'matching'
  | 'sorting'
  | 'calculation'
  | 'pinyin_word'

export interface Subject {
  id: number
  stage: Stage
  name: string
  icon: string
  sort: number
}

export interface KnowledgePoint {
  id: number
  subjectId: number
  grade: number
  parentId: number | null
  name: string
  sort: number
  children?: KnowledgePoint[]
}

export interface User {
  id: number
  name: string
  avatar: string | null
  stage: Stage
  grade: number
  role: 'student' | 'parent' | 'teacher'
  hasPin: boolean
  createdAt: string
}

/** 答案类型随题型变化，落库为 JSON 字符串 */
export type QuestionAnswer =
  | number
  | number[]
  | string
  | string[]
  | Record<string, unknown>

/** 题目来源归属：内置题库 / 家长新增 / 家长修改内置题 */
export type QuestionOrigin = 'bank' | 'user' | 'override'

export interface Question {
  id: number
  origin?: QuestionOrigin
  subjectId: number
  stage: Stage
  grade: number
  knowledgeId: number | null
  knowledgeName?: string | null
  type: QuestionType
  difficulty: number
  stem: string
  options: unknown
  answer: QuestionAnswer
  solution: string | null
  score: number
  source: string | null
}

export interface CharacterSummary {
  char: string
  grade: number
}

export interface EnglishWord {
  id: number
  word: string
  grade: number
  volume: string | null
  phonetic: string | null
  meaning: string
  sentence: string | null
  sentenceZh: string | null
}

export interface CharacterStroke {
  name: string
  glyph: string
  type: string | null
  foldCount: number | null
}

export interface CharacterCode {
  unicode: string
  gbk: string
  sijiao: string
  cangjie: string
  fiveStroke: string
  uniform: string
}

export interface CharacterDetail {
  char: string
  pinyin: string
  initial: string
  final: string
  tone: number
  polyphonic: string[]
  isPolyphonic: boolean
  radical: string | null
  radicalCount: number | null
  structure: string | null
  strokeCount: number
  strokes: CharacterStroke[]
  words: string[]
  idioms: string[]
  traditional: string | null
  fiveElement: string | null
  method: string | null
  markSpell: string | null
  codes: CharacterCode
}

export interface QuestionFilter {
  subjectId?: number
  grade?: number
  stage?: Stage
  types?: QuestionType[]
  difficulties?: number[]
  knowledgeIds?: number[]
  /** 来源归属：bank 内置题库 / user 家长新增 / override 家长修改 */
  origin?: QuestionOrigin
  keyword?: string
  page?: number
  pageSize?: number
}

export interface QuestionPage {
  items: Question[]
  total: number
  page: number
  pageSize: number
}

export interface NewQuestion {
  subjectId: number
  grade: number
  knowledgeId?: number | null
  type: QuestionType
  difficulty: number
  stem: string
  options?: unknown
  answer: QuestionAnswer
  solution?: string | null
  score?: number
  source?: string | null
}

export type PaperType = 'practice' | 'exam'

export interface PaperQuestion {
  questionId: number
  sort: number
  score: number
  question: Question
}

/** 完整试卷卷头信息（在线作答/结果页展示用） */
export interface PaperHeader {
  title?: string
  subtitle?: string
  examDate?: string
  durationText?: string
  totalScoreText?: string
  infoFields?: string[]
  notice?: string
}

/** 完整试卷大题分组：按 paper_question / exam_question 的 sort 范围归组 */
export interface PaperSection {
  title: string
  instruction?: string
  score?: number
  startSort: number
  endSort: number
}

export interface PaperMeta {
  // 完整试卷示例的卷头与大题分组；普通试卷没有该字段
  header?: PaperHeader
  sections?: PaperSection[]
  /** 原卷大题数（拆分小题前的题号数） */
  questionCount?: number
  /** 拆分后的可判分小题数 */
  itemCount?: number
}

export interface Paper {
  id: number
  title: string
  stage: Stage
  grade: number | null
  subjectId: number | null
  type: PaperType
  duration: number | null
  totalScore: number | null
  meta?: PaperMeta | null
  questions: PaperQuestion[]
}

export interface CustomPracticeConfig {
  /** 要生成的题型；与标准题型互斥 */
  type: QuestionType
  /** 生成参数，键来自 shared/question-params.ts */
  params: Record<string, string | number | boolean>
}

export interface PracticeConfig {
  userId: number
  subjectId: number
  grade: number
  types: QuestionType[]
  difficulties: number[]
  count: number
  knowledgeIds?: number[]
  mode: 'random' | 'wrong' | 'knowledge'
  /** 自定义组卷：由生成器实时生成，不写入题库 */
  custom?: CustomPracticeConfig
}

export interface PracticeRecord {
  id: number
  userId: number
  paperId: number | null
  subjectId: number | null
  grade: number | null
  questionCount: number
  correctCount: number
  durationSec: number
  status: 'doing' | 'done'
  startedAt: string
  finishedAt: string | null
}

export interface ExamRecord {
  id: number
  userId: number
  paperId: number
  totalScore: number | null
  userScore: number | null
  durationSec: number
  status: 'doing' | 'done' | 'expired'
  startedAt: string
  finishedAt: string | null
}

export interface AnswerRecord {
  id: number
  recordId: number
  recordType: PaperType
  questionId: number
  userAnswer: unknown
  isCorrect: boolean | null
  score: number
  answeredAt: string
}

export interface PracticeSession {
  record: PracticeRecord
  paper: Paper
  answers: AnswerRecord[]
}

export interface ExamSession {
  record: ExamRecord
  paper: Paper
  answers: AnswerRecord[]
}

export interface ResultItem {
  question: Question
  userAnswer: unknown
  isCorrect: boolean | null
  score: number
  order: number
  answerId: number | null
}

export interface SessionResult {
  title: string
  type: PaperType
  recordId: number
  questionCount: number
  correctCount: number
  wrongCount: number
  pendingCount: number
  userScore: number
  totalScore: number
  durationSec: number
  accuracy: number
  meta?: PaperMeta | null
  items: ResultItem[]
  /** 本次结算获得的成长值，仅交卷返回时存在 */
  growthGained?: number
  /** 本次结算解锁的成就代码 */
  unlockedAchievements?: string[]
}

export interface WrongBookItem {
  id: number
  question: Question
  wrongCount: number
  lastWrongAt: string
  mastered: boolean
}

export interface WrongBookFilter {
  userId: number
  subjectId?: number
  grade?: number
  mastered?: boolean
  page?: number
  pageSize?: number
}

export interface WrongBookPage {
  items: WrongBookItem[]
  total: number
}

export interface StatsOverview {
  practiceCount: number
  examCount: number
  answeredCount: number
  correctCount: number
  accuracy: number
  studyMinutes: number
  wrongCount: number
  masteredCount: number
}

export interface SubjectStat {
  subjectId: number
  name: string
  answered: number
  correct: number
  accuracy: number
}

export interface TrendPoint {
  date: string
  answered: number
  correct: number
  accuracy: number
}

export interface ImportPreview {
  kind: 'questions'
  format?: 'csv' | 'json' | 'text' | 'docx'
  total: number
  valid?: number
  invalid?: number
  skipped?: number
  preview: Record<string, unknown>[]
  columns: string[]
  errors?: string[]
}

export interface ImportResult {
  inserted: number
  skipped: number
  errors: string[]
}

export interface ExamTemplate {
  paper: Paper
  bestScore: number | null
  attemptCount: number
}

/** IPC 统一响应结构，对齐 HTTP 语义：code=200 成功，4xx 参数错误，5xx 内部错误 */
export interface IpcResponse<T> {
  code: number
  message: string
  data?: T
}

export interface HistoryItem {
  id: number
  type: PaperType
  title: string
  subjectName: string
  grade: number
  questionCount: number
  correctCount: number
  score: number
  totalScore: number
  accuracy: number
  durationSec: number
  startedAt: string
  finishedAt: string | null
}

export interface DoingPracticeItem {
  id: number
  title: string
  subjectName: string
  questionCount: number
  startedAt: string
  resumable: boolean
}

/** 成长值等级信息 */
export interface GrowthLevel {
  index: number
  name: string
  min: number
  nextAt: number | null
}

export interface IncentiveOverview {
  growth: number
  level: GrowthLevel
  streak: number
  today: { answered: number; correct: number; accuracy: number }
  weekGrowth: number
}

export interface AchievementItem {
  code: string
  title: string
  description: string
  unlocked: boolean
  unlockedAt: string | null
}

export interface DailyChallenge {
  date: string
  question: Question
  answered: boolean
  isCorrect: boolean | null
  userAnswer: unknown
  answer: QuestionAnswer | null
  solution: string | null
}

export interface StudyCalendarDay {
  date: string
  answered: number
  correct: number
}

export interface GrowthPoint {
  date: string
  delta: number
}

/** 通用答题提交项，玩法类功能共用 */
export interface QuizAnswerInput {
  questionId: number
  answer: unknown
}

export type GoalKind = 'count' | 'accuracy'

export interface WeeklyGoal {
  weekStart: string
  kind: GoalKind
  target: number
  current: number
  achieved: boolean
}

export type LevelStatus = 'locked' | 'current' | 'passed'

export interface LevelNode {
  index: number
  knowledgeId: number
  name: string
  questionCount: number
  status: LevelStatus
  bestRate: number | null
}

export interface LevelQuiz {
  subjectId: number
  levelIndex: number
  name: string
  questions: Question[]
}

export interface LevelOutcome {
  rate: number
  correct: number
  total: number
  passed: boolean
  unlockedNext: boolean
  bestRate: number
}

export interface TimedChallenge {
  questions: Question[]
  seconds: number
  bestScore: number
  plays: number
}

export interface ChallengeOutcome {
  score: number
  correct: number
  wrong: number
  bestScore: number
  improved: boolean
}

export interface FamilyEntry {
  userId: number
  name: string
  correct: number
  total: number
  durationSec: number
  finishedAt: string | null
}

export interface FamilyMatchSummary {
  id: number
  title: string
  subjectId: number
  subjectName: string
  grade: number
  questionCount: number
  endDate: string | null
  createdAt: string
  entryCount: number
  joined: boolean
}

export interface FamilyMatchDetail extends FamilyMatchSummary {
  questions: Question[]
  entries: FamilyEntry[]
}

export interface FamilyOutcome {
  correct: number
  total: number
  durationSec: number
  entries: FamilyEntry[]
}

export interface PrintHistoryItem {
  id: number
  title: string
  subjectName: string
  grade: number | null
  questionCount: number
  pages: number
  createdAt: string
}

export interface PrintHistoryPage {
  items: PrintHistoryItem[]
  total: number
}

export type RelayStatus = 'running' | 'finished' | 'void'

export interface RelayMatch {
  id: number
  subjectId: number
  subjectName: string
  grade: number
  questionCount: number
  turnSeconds: number
  currentIndex: number
  currentUserId: number | null
  status: RelayStatus
  userA: number
  userB: number
  nameA: string
  nameB: string
  correctA: number
  correctB: number
  createdAt: string
  finishedAt: string | null
  winnerId: number | null
}

export interface RelayQuestionState {
  match: RelayMatch
  question: Question | null
  answered: { index: number; userId: number; isCorrect: boolean | null }[]
}

export interface RelayTurnOutcome {
  isCorrect: boolean | null
  finished: boolean
  winnerId: number | null
  state: RelayQuestionState
}

/** 自定义标题栏窗口控制 API，由 preload 暴露到渲染进程 */
export interface StudyWindowApi {
  minimize: () => void
  toggleMaximize: () => void
  close: () => void
  onMaximizeChange: (callback: (maximized: boolean) => void) => () => void
}

export interface StudyApi {
  invoke: (channel: string, payload?: unknown) => Promise<unknown>
  window: StudyWindowApi
  /** Electron only: 取本地 File 的绝对路径，用于主进程复制导入视频 */
  getPathForFile?: (file: File) => string
}
