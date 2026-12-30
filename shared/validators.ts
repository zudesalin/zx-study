import { z } from 'zod'
import { validateQuestionContent } from './question-validate'

// 统一中文错误提示，避免 zod 默认英文直接透传到界面
z.config(z.locales.zhCN())

export const questionTypeSchema = z.enum([
  'single',
  'multiple',
  'judge',
  'fill',
  'short_answer',
  'cloze',
  'matching',
  'sorting',
  'calculation',
  'pinyin_word'
])

export const stageSchema = z.enum(['primary', 'junior', 'senior'])

export const userCreateSchema = z.object({
  name: z.string().trim().min(1, '请填写姓名').max(20, '姓名不能超过 20 个字'),
  grade: z.number().int().min(1).max(12),
  stage: stageSchema.optional(),
  pin: z
    .string()
    .regex(/^\d{4,6}$/, 'PIN 码应为 4-6 位数字')
    .nullable()
    .optional(),
  role: z.enum(['student', 'parent', 'teacher']).optional()
})

export const userUpdateSchema = z.object({
  id: z.number().int().positive(),
  patch: z.object({
    name: z.string().trim().min(1).max(20).optional(),
    grade: z.number().int().min(1).max(12).optional(),
    stage: stageSchema.optional(),
    pin: z
      .string()
      .regex(/^\d{4,6}$/, 'PIN 码应为 4-6 位数字')
      .nullable()
      .optional(),
    avatar: z.string().nullable().optional()
  })
})

export const verifyPinSchema = z.object({
  id: z.number().int().positive(),
  pin: z.string().max(10)
})

export const practiceConfigSchema = z.object({
  userId: z.number().int().positive(),
  subjectId: z.number().int().positive(),
  grade: z.number().int().min(1).max(12),
  types: z.array(questionTypeSchema).min(1, '至少选择一种题型'),
  difficulties: z.array(z.number().int().min(1).max(3)),
  count: z.number().int().min(1).max(100),
  knowledgeIds: z.array(z.number().int().positive()).optional(),
  mode: z.enum(['random', 'wrong', 'knowledge']),
  custom: z
    .object({
      type: questionTypeSchema,
      params: z.record(
        z.string(),
        z.union([z.string(), z.number(), z.boolean()])
      )
    })
    .optional()
})

export const practiceDoingSchema = z.object({
  userId: z.number().int().positive(),
  limit: z.number().int().min(1).max(50).optional()
})

export const practiceDiscardDoingSchema = z.object({
  userId: z.number().int().positive()
})

export const answerSchema = z.object({
  userId: z.number().int().positive(),
  recordId: z.number().int().positive(),
  questionId: z.number().int().positive(),
  answer: z.unknown()
})

export const finishSchema = z.object({
  userId: z.number().int().positive(),
  recordId: z.number().int().positive(),
  durationSec: z.number().min(0).max(60 * 60 * 12)
})

export const gradeSchema = z.object({
  userId: z.number().int().positive(),
  answerRecordId: z.number().int().positive(),
  isCorrect: z.boolean()
})

export const examStartSchema = z.object({
  userId: z.number().int().positive(),
  paperId: z.number().int().positive()
})

export const questionOriginSchema = z.enum(['bank', 'user', 'override'])

export const questionFilterSchema = z.object({
  subjectId: z.number().int().positive().optional(),
  grade: z.number().int().min(1).max(12).optional(),
  stage: stageSchema.optional(),
  types: z.array(questionTypeSchema).optional(),
  difficulties: z.array(z.number().int().min(1).max(3)).optional(),
  knowledgeIds: z.array(z.number().int().positive()).optional(),
  origin: questionOriginSchema.optional(),
  keyword: z.string().max(100).optional(),
  page: z.number().int().min(1).optional(),
  pageSize: z.number().int().min(1).max(100).optional()
})

export const questionInputSchema = z
  .object({
    subjectId: z.number().int().positive('请选择学科'),
    grade: z.number().int().min(1, '年级不合法').max(12, '年级不合法'),
    knowledgeId: z.number().int().positive().nullable().optional(),
    type: questionTypeSchema,
    difficulty: z.number().int().min(1, '难度不合法').max(3, '难度不合法'),
    stem: z.string().trim().min(1, '题干不能为空').max(5000, '题干不能超过 5000 字'),
    options: z.unknown().optional(),
    answer: z.unknown().optional(),
    solution: z.string().max(5000, '解析不能超过 5000 字').nullable().optional(),
    score: z.number().min(0).max(100).optional(),
    source: z.string().trim().max(60, '来源不能超过 60 字').nullable().optional()
  })
  .superRefine((input, ctx) => {
    const message = validateQuestionContent({
      type: input.type,
      stem: input.stem,
      options: input.options,
      answer: input.answer
    })
    if (message) {
      ctx.addIssue({ code: 'custom', message, path: ['answer'] })
    }
  })

export const wrongFilterSchema = z.object({
  userId: z.number().int().positive(),
  subjectId: z.number().int().positive().optional(),
  grade: z.number().int().min(1).max(12).optional(),
  mastered: z.boolean().optional(),
  page: z.number().int().min(1).optional(),
  pageSize: z.number().int().min(1).max(100).optional()
})

const adminTokenField = z.string().min(1, '管理登录已失效，请重新输入管理密码')

export const questionAdminListSchema = z.object({
  token: adminTokenField,
  filter: questionFilterSchema.optional()
})

export const questionAdminIdSchema = z.object({
  token: adminTokenField,
  id: z.number().int().positive('题目编号不合法')
})

export const questionAdminCreateSchema = z.object({
  token: adminTokenField,
  input: questionInputSchema
})

export const questionAdminUpdateSchema = z.object({
  token: adminTokenField,
  id: z.number().int().positive('题目编号不合法'),
  input: questionInputSchema
})

export const importPreviewSchema = z.object({
  token: adminTokenField,
  raw: z.string().min(1, '文件内容为空'),
  fileName: z.string().min(1)
})

export const importCommitSchema = z.object({
  token: adminTokenField,
  raw: z.string().min(1, '文件内容为空'),
  fileName: z.string().min(1)
})

const printPartSchema = z.enum(['student', 'answer', 'answerSheet'])
const paperSizeSchema = z.enum(['A4', 'A3', 'B4', '8K', '16K', 'B5'])
const paperKindSchema = z.enum(['custom', 'unit', 'midterm', 'final', 'monthly', 'practice'])

export const printSourceQuestionSchema = z.object({
  id: z.number().int(),
  subjectId: z.number().int().positive(),
  subjectName: z.string().max(20),
  grade: z.number().int().min(1).max(6),
  type: questionTypeSchema,
  stem: z.string().min(1).max(5000),
  options: z.unknown().optional(),
  answer: z.unknown(),
  solution: z.string().max(5000).nullable().optional(),
  score: z.number().min(0).max(100),
  difficulty: z.number().int().min(1).max(3),
  knowledgeName: z.string().max(50).nullable().optional(),
  source: z.string().max(100).nullable().optional()
})

const printOptionsSchema = z
  .object({
    size: paperSizeSchema.optional(),
    orientation: z.enum(['portrait', 'landscape']).optional(),
    columns: z.union([z.literal(1), z.literal(2)]).optional(),
    template: z.enum(['exam', 'homework', 'worksheet', 'copybook']).optional(),
    fontScale: z.number().min(0.8).max(1.3).optional(),
    parts: z.array(printPartSchema).min(1).optional(),
    showScore: z.boolean().optional(),
    showDifficulty: z.boolean().optional(),
    judgeStyle: z.enum(['bracket', 'options']).optional(),
    scratch: z.enum(['none', 'below', 'page']).optional(),
    blankScale: z.number().min(0.7).max(1.6).optional(),
    answerLines: z.enum(['compact', 'normal', 'loose']).optional(),
    showSolution: z.boolean().optional(),
    pageNumber: z.boolean().optional(),
    showScoreTable: z.boolean().optional(),
    scoreTableReviewer: z.boolean().optional(),
    oralColumns: z.number().int().min(2).max(6).optional(),
    verticalColumns: z.number().int().min(2).max(6).optional(),
    scoreScheme: z.enum(['source', 'standard']).optional(),
    sectionScoreBox: z.boolean().optional(),
    sectionNaming: z.enum(['auto', 'standard', 'primary']).optional(),
    handwritingScore: z.number().int().min(0).max(10).optional(),
    sealLine: z.boolean().optional(),
    graphPaper: z.enum(['none', 'grid', 'dot']).optional(),
    graphPaperHeight: z.number().min(30).max(160).optional(),
    bonusScore: z.number().int().min(0).max(20).optional(),
    essayColumns: z.union([z.literal(15), z.literal(20)]).optional(),
    essayCellMm: z.number().min(7).max(12).optional(),
    essayMark: z.boolean().optional(),
    answerStandard: z.boolean().optional(),
    paperKind: paperKindSchema.optional(),
    printRuler: z.boolean().optional(),
    choiceColumns: z.union([z.literal('auto'), z.literal(1), z.literal(2), z.literal(4)]).optional(),
    header: z
      .object({
        school: z.string().max(60).optional(),
        title: z.string().max(120).optional(),
        duration: z.number().int().min(0).max(300).nullable().optional(),
        totalScore: z.number().int().min(0).max(300).nullable().optional(),
        infoLine: z.boolean().optional(),
        infoLayout: z.enum(['top', 'left']).optional(),
        notice: z.string().max(2000).optional()
      })
      .loose()
      .optional()
  })
  .loose()

const printSourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('practice'), recordId: z.number().int().positive() }),
  z.object({ kind: z.literal('exam'), recordId: z.number().int().positive() }),
  z.object({ kind: z.literal('paper'), paperId: z.number().int().positive() }),
  z
    .object({
      kind: z.literal('wrongbook'),
      subjectId: z.number().int().positive().optional(),
      grade: z.number().int().min(1).max(6).optional(),
      mastered: z.boolean().optional()
    })
    .loose(),
  z.object({ kind: z.literal('bank'), filter: questionFilterSchema, limit: z.number().int().min(1).max(500) }),
  z.object({
    kind: z.literal('manual'),
    subjectId: z.number().int().positive(),
    grade: z.number().int().min(1).max(6),
    questions: z.array(printSourceQuestionSchema).max(300)
  }),
  z.object({
    kind: z.literal('custom'),
    subjectId: z.number().int().positive(),
    grade: z.number().int().min(1).max(6),
    types: z.array(questionTypeSchema).min(1, '至少选择一种题型').max(12),
    params: z.record(z.string(), z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]))).optional(),
    count: z.number().int().min(1, '题量至少 1 题').max(200, '题量最多 200 题'),
    knowledgeIds: z.array(z.number().int().positive()).optional(),
    difficulties: z.array(z.number().int().min(1).max(3)).optional()
  }),
  z.object({
    kind: z.literal('hanzi'),
    grade: z.number().int().min(1).max(6),
    grid: z.enum(['tian', 'mi', 'huigong', 'pinyin-tian']),
    limit: z.number().int().min(1).max(100),
    charsPerRow: z.number().int().min(1).max(20).optional(),
    cellsPerChar: z.number().int().min(1).max(6).optional()
  }),
  z.object({
    kind: z.literal('english'),
    grade: z.number().int().min(1).max(6),
    mode: z.enum(['word', 'sentence', 'dictation']),
    limit: z.number().int().min(1).max(100)
  }),
  z.object({
    kind: z.literal('oral-card'),
    grade: z.number().int().min(1).max(6),
    count: z.number().int().min(1).max(100),
    maxValue: z.number().int().min(1).max(100),
    operations: z.enum(['add', 'sub', 'mul', 'div', 'mixed', 'all'])
  }),
  z.object({
    kind: z.literal('pinyin-word'),
    grade: z.number().int().min(1).max(6),
    count: z.number().int().min(1).max(60)
  })
])

export const printRequestSchema = z.object({
  userId: z.number().int().positive(),
  source: printSourceSchema,
  options: printOptionsSchema
})

export const printGenerateSchema = z.object({
  subjectId: z.number().int().positive(),
  grade: z.number().int().min(1).max(6),
  types: z.array(questionTypeSchema).min(1, '至少选择一种题型').max(12),
  params: z.record(z.string(), z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]))).optional(),
  count: z.number().int().min(1, '题量至少 1 题').max(200, '题量最多 200 题'),
  knowledgeIds: z.array(z.number().int().positive()).optional(),
  difficulties: z.array(z.number().int().min(1).max(3)).optional()
})

export const printTokenSchema = z.object({
  token: z.string().min(1, '打印任务无效')
})

export const printTemplateIdSchema = z.object({
  userId: z.number().int().positive(),
  id: z.number().int().positive()
})

export const printTemplateSaveSchema = z.object({
  userId: z.number().int().positive(),
  name: z.string().trim().min(1, '请填写模板名称').max(60, '模板名称不能超过 60 个字'),
  subjectId: z.number().int().positive(),
  grade: z.number().int().min(1).max(6),
  payload: z.string().min(1, '模板内容为空').max(512 * 1024, '模板内容过大，请减少题目数量')
})

export const printTemplateListSchema = z.object({
  userId: z.number().int().positive()
})

export const printBatchSchema = z.object({
  userId: z.number().int().positive(),
  requests: z
    .array(
      z.object({
        source: printSourceSchema,
        options: printOptionsSchema
      })
    )
    .min(1)
    .max(50)
})

export const videoTermSchema = z.enum(['first', 'second'])
export const videoStatusSchema = z.enum(['published', 'draft'])

const videoIdSchema = z.number().int().positive()

export const videoListSchema = z.object({
  userId: z.number().int().positive(),
  grade: z.number().int().min(1, '年级不合法').max(6, '年级不合法'),
  term: videoTermSchema,
  subjectId: z.number().int().positive().optional()
})

export const videoPlaySchema = z.object({
  userId: z.number().int().positive(),
  videoId: videoIdSchema
})

export const videoProgressSaveSchema = z.object({
  userId: z.number().int().positive(),
  videoId: videoIdSchema,
  positionSec: z.number().min(0).max(24 * 3600),
  durationSec: z.number().min(0).max(24 * 3600).nullable().optional()
})

export const videoAdminAuthSchema = z.object({
  password: z.string().min(1, '请输入管理密码').max(100)
})

export const videoAdminTokenSchema = z.object({
  token: z.string().min(1, '管理登录已失效，请重新输入管理密码')
})

export const videoAdminChangePasswordSchema = z.object({
  token: z.string().min(1, '管理登录已失效，请重新输入管理密码'),
  oldPassword: z.string().min(1, '请输入当前管理密码').max(100),
  newPassword: z
    .string()
    .min(4, '新密码至少 4 位')
    .max(32, '新密码不能超过 32 位')
    .regex(/^\S+$/, '新密码不能包含空格')
})

export const videoAdminListSchema = z.object({
  token: z.string().min(1, '管理登录已失效，请重新输入管理密码'),
  grade: z.number().int().min(1).max(6).optional(),
  term: videoTermSchema.optional(),
  subjectId: z.number().int().positive().optional(),
  status: videoStatusSchema.optional()
})

export const videoInputSchema = z.object({
  title: z.string().trim().min(1, '请填写视频标题').max(80, '标题不能超过 80 个字'),
  subjectId: z.number().int().positive('请选择学科'),
  grade: z.number().int().min(1, '年级不合法').max(6, '年级不合法'),
  term: videoTermSchema,
  sort: z.number().int().min(-9999).max(9999).optional(),
  description: z.string().trim().max(500, '简介不能超过 500 个字').nullable().optional()
})

export const videoAdminCreateSchema = z.object({
  token: z.string().min(1, '管理登录已失效，请重新输入管理密码'),
  input: videoInputSchema
})

export const videoAdminUpdateSchema = z.object({
  token: z.string().min(1, '管理登录已失效，请重新输入管理密码'),
  id: videoIdSchema,
  input: videoInputSchema
})

export const videoAdminIdSchema = z.object({
  token: z.string().min(1, '管理登录已失效，请重新输入管理密码'),
  id: videoIdSchema
})

export const videoAdminStatusSchema = z.object({
  token: z.string().min(1, '管理登录已失效，请重新输入管理密码'),
  id: videoIdSchema,
  status: videoStatusSchema
})

export const videoAdminFinalizeSchema = z.object({
  token: z.string().min(1, '管理登录已失效，请重新输入管理密码'),
  id: videoIdSchema,
  durationSec: z.number().min(0).max(24 * 3600).nullable().optional()
})

export const videoAdminImportSchema = z.object({
  token: z.string().min(1, '管理登录已失效，请重新输入管理密码'),
  id: videoIdSchema,
  sourcePath: z.string().min(1, '请选择视频文件').max(1000)
})

export const videoAdminReferenceSchema = z.object({
  token: z.string().min(1, '管理登录已失效，请重新输入管理密码'),
  id: videoIdSchema,
  path: z.string().trim().min(1, '请填写视频文件的绝对路径').max(1000, '路径过长')
})

export const videoAdminSaveSettingsSchema = z.object({
  token: z.string().min(1, '管理登录已失效，请重新输入管理密码'),
  rootDirs: z.array(z.string().trim().min(1, '根目录不能为空').max(1000, '路径过长')).max(20, '最多配置 20 个根目录')
})

export const videoAdminScanSchema = z.object({
  token: z.string().min(1, '管理登录已失效，请重新输入管理密码')
})

const douyinTextSchema = z.string().trim().min(1, '请粘贴抖音分享链接或分享文本').max(5000, '分享文本过长')

export const videoAdminDouyinResolveSchema = z.object({
  token: z.string().min(1, '管理登录已失效，请重新输入管理密码'),
  text: douyinTextSchema
})

export const videoAdminDouyinStartSchema = z.object({
  token: z.string().min(1, '管理登录已失效，请重新输入管理密码'),
  text: douyinTextSchema,
  input: videoInputSchema
})

export const videoAdminDouyinProgressSchema = z.object({
  token: z.string().min(1, '管理登录已失效，请重新输入管理密码'),
  jobId: z.string().trim().min(1, '下载任务不存在').max(100)
})

export const videoAdminDouyinCancelSchema = videoAdminDouyinProgressSchema

export const videoAdminRelocateSchema = z.object({
  token: z.string().min(1, '管理登录已失效，请重新输入管理密码'),
  id: videoIdSchema,
  path: z.string().trim().min(1, '请填写新的文件路径').max(1000, '路径过长')
})

// ───────────────────────── AI 配置与题目助手 ─────────────────────────

const aiProfileInputFields = {
  name: z.string().trim().min(1, '请填写配置名称').max(60, '配置名称不能超过 60 个字'),
  baseUrl: z.string().trim().min(1, '请填写 Base URL').max(500, 'Base URL 过长'),
  apiKey: z.string().max(500, 'API Key 过长').optional(),
  model: z.string().trim().min(1, '请填写模型名').max(120, '模型名过长'),
  temperature: z.number().min(0).max(2).optional(),
  maxConcurrency: z.number().int().min(1).max(8).optional(),
  timeoutMs: z.number().int().min(5000).max(600000).optional()
}

export const aiProfileSaveSchema = z.object({
  token: adminTokenField,
  profile: z.object({
    id: z.string().trim().max(100).optional(),
    ...aiProfileInputFields
  })
})

export const aiProfileIdSchema = z.object({
  token: adminTokenField,
  id: z.string().trim().min(1, '配置不存在').max(100)
})

export const aiTestSchema = z.object({
  token: adminTokenField,
  profileId: z.string().trim().max(100).optional(),
  draft: z
    .object({
      id: z.string().trim().max(100).optional(),
      baseUrl: z.string().trim().max(500).optional(),
      apiKey: z.string().max(500).optional(),
      model: z.string().trim().max(120).optional(),
      temperature: z.number().min(0).max(2).optional(),
      maxConcurrency: z.number().int().min(1).max(8).optional(),
      timeoutMs: z.number().int().min(5000).max(600000).optional()
    })
    .optional()
})

export const questionAdminIdsSchema = z.object({
  token: adminTokenField,
  filter: questionFilterSchema.optional(),
  limit: z.number().int().min(1).max(200).optional()
})

export const questionAiModifySchema = z
  .object({
    token: adminTokenField,
    ids: z.array(z.number().int().positive()).min(1, '请选择要修改的题目').max(200, '一次最多选择 200 题').optional(),
    filter: questionFilterSchema.optional(),
    instruction: z.string().max(2000, '修改要求过长').optional(),
    quickOption: z.string().max(50).optional(),
    batchSize: z.number().int().min(1).max(10).optional(),
    profileId: z.string().trim().max(100).optional(),
    maxQuestions: z.number().int().min(1).max(200).optional()
  })
  .refine((value) => (value.ids && value.ids.length > 0) || Boolean(value.filter), {
    message: '请选择要修改的题目或筛选范围'
  })
  .refine(
    (value) => Boolean(value.quickOption) || Boolean(value.instruction && value.instruction.trim()),
    { message: '请输入修改要求或选择快捷选项' }
  )

export const questionAiGenerateSchema = z.object({
  token: adminTokenField,
  subjectId: z.number().int().positive('请选择学科'),
  grade: z.number().int().min(1, '年级不合法').max(6, '年级不合法'),
  term: z.enum(['first', 'second', 'all']).optional(),
  type: questionTypeSchema,
  count: z.number().int().min(1, '生成数量至少 1 题').max(10, '一次最多生成 10 题'),
  difficultyLevel: z.enum(['basic', 'improve', 'excellent', 'competition']).optional(),
  topic: z.string().trim().max(300, '知识点/要求过长').optional(),
  referenceIds: z.array(z.number().int().positive()).max(10, '参考题目最多 10 题').optional(),
  source: z.string().trim().max(60).optional(),
  profileId: z.string().trim().max(100).optional()
})
