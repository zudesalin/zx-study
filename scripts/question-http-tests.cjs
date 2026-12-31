/**
 * 题库管理 HTTP 集成测试：启动 out-server/server.cjs，覆盖家长端鉴权、
 * 列表/筛选/搜索/分页、新增（必填答案）/编辑/删除、内置题只读覆盖与隐藏、
 * 批量导入、以及新增题目进入练习与组卷（打印题库来源）。
 * 运行：npm run server:build && node scripts/run-electron-node.cjs scripts/question-http-tests.cjs
 */
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const root = path.join(__dirname, '..')
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zx-question-http-'))
const port = 40000 + Math.floor(Math.random() * 1000)
const base = `http://127.0.0.1:${port}`

const server = spawn(process.execPath, [path.join(root, 'out-server', 'server.cjs')], {
  env: {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
    STUDY_DATA_DIR: dataDir,
    STUDY_RESOURCES_DIR: path.join(root, 'build'),
    STUDY_APP_ROOT: root,
    STUDY_RENDERER_DIR: path.join(root, 'out', 'renderer'),
    STUDY_HOST: '127.0.0.1',
    STUDY_PORT: String(port)
  },
  stdio: ['ignore', 'pipe', 'pipe']
})
let serverLog = ''
server.stdout.on('data', (chunk) => {
  serverLog += chunk.toString()
})
server.stderr.on('data', (chunk) => {
  serverLog += chunk.toString()
})

async function waitReady() {
  for (let i = 0; i < 80; i += 1) {
    try {
      const res = await fetch(`${base}/api/health`)
      if (res.ok) return
    } catch {
      // 继续等待
    }
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  throw new Error(`服务未就绪：\n${serverLog}`)
}

async function invoke(channel, payload) {
  const body = JSON.stringify({ channel, payload: payload ?? {} })
  // Windows 本机偶发瞬时 ENOBUFS，对连接失败做有限重试；HTTP 业务错误照常返回
  let lastError
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const res = await fetch(`${base}/api/invoke`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body
      })
      return await res.json()
    } catch (error) {
      lastError = error
      await new Promise((resolve) => setTimeout(resolve, 120 * (attempt + 1)))
    }
  }
  throw lastError
}

function sha256(file) {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}

const tests = []
function test(name, fn) {
  tests.push({ name, fn })
}

let seq = 0
function stemOf(prefix) {
  seq += 1
  return `${prefix}_${Date.now()}_${seq}`
}

const context = {}

function singleInput(overrides) {
  return {
    subjectId: 2,
    grade: 3,
    type: 'single',
    difficulty: 2,
    stem: stemOf('HTTP单选'),
    options: ['选项 A', '选项 B', '选项 C', '选项 D'],
    answer: 1,
    solution: 'HTTP 测试解析',
    score: 2,
    source: 'HTTP集成测试',
    ...overrides
  }
}

test('默认密码登录，令牌与视频模块共用', async () => {
  const bad = await invoke('video:admin-auth', { password: '000000' })
  assert.equal(bad.code, 400)
  assert.match(bad.message, /密码错误/)
  const ok = await invoke('video:admin-auth', { password: '329216' })
  assert.equal(ok.code, 200)
  assert.ok(ok.data.token)
  context.token = ok.data.token
})

test('管理端接口必须带令牌，学生只读浏览接口无需令牌', async () => {
  for (const [channel, payload] of [
    ['question:admin-page', { token: '', filter: { page: 1, pageSize: 1 } }],
    ['question:create', { token: '', input: singleInput() }],
    ['question:update', { token: '', id: 1, input: singleInput() }],
    ['question:delete', { token: '', id: 1 }],
    ['import:preview', { token: '', raw: '题干\n题', fileName: 'a.csv' }],
    ['import:commit', { token: '', raw: '题干\n题', fileName: 'a.csv' }]
  ]) {
    const denied = await invoke(channel, payload)
    assert.equal(denied.code, 400, `${channel} 未拦截无令牌请求`)
    assert.match(denied.message, /管理登录已失效|令牌|登录/)
  }

  const browse = await invoke('question:page', { subjectId: 2, grade: 3, page: 1, pageSize: 5 })
  assert.equal(browse.code, 200)
  assert.ok(browse.data.total > 0)
  assert.equal(browse.data.items.length, 5)
  const stats = await invoke('question:type-stats', { subjectId: 2, grade: 3 })
  assert.equal(stats.code, 200)
  assert.ok(stats.data.some((item) => item.type === 'single' && item.count > 0))
})

test('新增题目必须填写答案并校验格式', async () => {
  const noAnswer = { ...singleInput() }
  delete noAnswer.answer
  const missing = await invoke('question:create', { token: context.token, input: noAnswer })
  assert.equal(missing.code, 400)
  assert.match(missing.message, /答案/)

  const badSingle = await invoke('question:create', {
    token: context.token,
    input: singleInput({ options: ['A', 'B'], answer: 5 })
  })
  assert.equal(badSingle.code, 400)
  assert.match(badSingle.message, /单选答案/)

  const emptyStem = await invoke('question:create', {
    token: context.token,
    input: singleInput({ stem: '   ' })
  })
  assert.equal(emptyStem.code, 400)

  const created = await invoke('question:create', {
    token: context.token,
    input: singleInput({ stem: stemOf('新增单选'), solution: '独特解析标记' })
  })
  assert.equal(created.code, 200)
  assert.ok(created.data.id >= 2000000000)
  assert.equal(created.data.origin, 'user')
  assert.equal(created.data.subjectId, 2)
  assert.equal(created.data.grade, 3)
  assert.equal(created.data.answer, 1)
  context.singleId = created.data.id
  context.singleStem = created.data.stem

  const duplicate = await invoke('question:create', {
    token: context.token,
    input: singleInput({ stem: context.singleStem })
  })
  assert.equal(duplicate.code, 400)
  assert.match(duplicate.message, /已存在相同题目/)
})

test('筛选、关键词搜索与分页', async () => {
  const solutionMarker = `解析关键词_${Date.now()}_${++seq}`
  const sourceMarker = `来源关键词_${Date.now()}_${++seq}`
  const created = await invoke('question:create', {
    token: context.token,
    input: singleInput({
      subjectId: 1,
      grade: 5,
      type: 'judge',
      difficulty: 1,
      stem: stemOf('判断筛选目标'),
      options: null,
      answer: 0,
      solution: `含 ${solutionMarker}`,
      source: sourceMarker
    })
  })
  assert.equal(created.code, 200)

  const byStem = await invoke('question:admin-page', {
    token: context.token,
    filter: { keyword: '判断筛选目标', page: 1, pageSize: 10 }
  })
  assert.equal(byStem.code, 200)
  assert.equal(byStem.data.total, 1)
  assert.equal(byStem.data.items[0].id, created.data.id)
  assert.deepEqual(byStem.data.items[0].options, ['正确', '错误'])

  const bySolution = await invoke('question:admin-page', {
    token: context.token,
    filter: { keyword: solutionMarker }
  })
  assert.equal(bySolution.data.total, 1)
  const bySource = await invoke('question:admin-page', {
    token: context.token,
    filter: { keyword: sourceMarker }
  })
  assert.equal(bySource.data.total, 1)

  const filtered = await invoke('question:admin-page', {
    token: context.token,
    filter: { subjectId: 1, grade: 5, types: ['judge'], origin: 'user', page: 1, pageSize: 10 }
  })
  assert.equal(filtered.code, 200)
  assert.ok(filtered.data.items.every((item) => item.subjectId === 1 && item.grade === 5 && item.type === 'judge'))
  assert.ok(filtered.data.items.some((item) => item.id === created.data.id))

  const paged = await invoke('question:admin-page', {
    token: context.token,
    filter: { subjectId: 2, grade: 3, types: ['single'], origin: 'user', page: 1, pageSize: 1 }
  })
  assert.equal(paged.data.items.length, 1)
  assert.ok(paged.data.total >= 1)
  const page2 = await invoke('question:admin-page', {
    token: context.token,
    filter: { subjectId: 2, grade: 3, types: ['single'], origin: 'user', page: 2, pageSize: 1 }
  })
  assert.equal(page2.code, 200)
  if (paged.data.total > 1) assert.notEqual(page2.data.items[0].id, paged.data.items[0].id)

  const bankOnly = await invoke('question:admin-page', {
    token: context.token,
    filter: { keyword: '判断筛选目标', origin: 'bank' }
  })
  assert.equal(bankOnly.data.total, 0)
})

test('编辑用户题：更新内容、重复校验、答案必填', async () => {
  const newStem = stemOf('编辑后的题干')
  const updated = await invoke('question:update', {
    token: context.token,
    id: context.singleId,
    input: singleInput({ stem: newStem, answer: 2, difficulty: 1, solution: '编辑后的解析' })
  })
  assert.equal(updated.code, 200)
  assert.equal(updated.data.id, context.singleId)
  assert.equal(updated.data.stem, newStem)
  assert.equal(updated.data.answer, 2)
  assert.equal(updated.data.difficulty, 1)
  assert.equal(updated.data.solution, '编辑后的解析')

  const searched = await invoke('question:admin-page', {
    token: context.token,
    filter: { keyword: newStem, origin: 'user' }
  })
  assert.equal(searched.data.total, 1)
  assert.equal(searched.data.items[0].id, context.singleId)

  const noAnswer = { ...singleInput({ stem: newStem }) }
  delete noAnswer.answer
  const rejected = await invoke('question:update', {
    token: context.token,
    id: context.singleId,
    input: noAnswer
  })
  assert.equal(rejected.code, 400)
  assert.match(rejected.message, /答案|单选答案/)

  const duplicate = await invoke('question:create', { token: context.token, input: singleInput() })
  assert.equal(duplicate.code, 200)
  context.extraSingleId = duplicate.data.id
  const dupEdit = await invoke('question:update', {
    token: context.token,
    id: duplicate.data.id,
    input: singleInput({ stem: newStem })
  })
  assert.equal(dupEdit.code, 400)
  assert.match(dupEdit.message, /已存在相同题目/)
  context.singleStem = newStem
})

test('删除用户题（软删除后不可见）', async () => {
  const removed = await invoke('question:delete', { token: context.token, id: context.extraSingleId })
  assert.equal(removed.code, 200)
  const page = await invoke('question:admin-page', {
    token: context.token,
    filter: { keyword: context.singleStem, origin: 'user' }
  })
  assert.equal(page.data.total, 1)
  assert.equal(page.data.items[0].id, context.singleId)
  const again = await invoke('question:delete', { token: context.token, id: context.extraSingleId })
  assert.equal(again.code, 400)
  assert.match(again.message, /不存在或已删除/)
  const editDeleted = await invoke('question:update', {
    token: context.token,
    id: context.extraSingleId,
    input: singleInput({ stem: stemOf('尝试编辑已删除') })
  })
  assert.equal(editDeleted.code, 400)
  assert.match(editDeleted.message, /不存在或已删除/)
})

test('内置题库只读：编辑生成覆盖副本，删除仅隐藏，bank.db 字节不变', async () => {
  const bankFile = path.join(dataDir, 'bank.db')
  const hashBefore = sha256(bankFile)

  const bankPage = await invoke('question:admin-page', {
    token: context.token,
    filter: { subjectId: 2, grade: 5, types: ['single'], origin: 'bank', page: 1, pageSize: 3 }
  })
  assert.equal(bankPage.code, 200)
  assert.ok(bankPage.data.items.length >= 2, '内置题库样本不足')
  const [first, second] = bankPage.data.items

  const modifiedStem = `${first.stem}（家长修订）`
  const overrideRes = await invoke('question:update', {
    token: context.token,
    id: first.id,
    input: {
      subjectId: first.subjectId,
      grade: first.grade,
      difficulty: first.difficulty,
      type: first.type,
      stem: modifiedStem,
      options: first.options,
      answer: first.answer,
      solution: '家长补充解析',
      score: first.score,
      source: '家长修订'
    }
  })
  assert.equal(overrideRes.code, 200)
  assert.equal(overrideRes.data.id, first.id)
  assert.equal(overrideRes.data.origin, 'override')
  assert.equal(overrideRes.data.stem, modifiedStem)

  const overridePage = await invoke('question:admin-page', {
    token: context.token,
    filter: { keyword: '（家长修订）', origin: 'override' }
  })
  assert.ok(overridePage.data.items.some((item) => item.id === first.id))
  const bankKeyword = await invoke('question:admin-page', {
    token: context.token,
    filter: { keyword: '（家长修订）', origin: 'bank' }
  })
  assert.ok(!bankKeyword.data.items.some((item) => item.id === first.id))

  // 删除已覆盖的内置题：隐藏原题并清理副本
  const deleteOverridden = await invoke('question:delete', { token: context.token, id: first.id })
  assert.equal(deleteOverridden.code, 200)
  const afterDelete = await invoke('question:admin-page', {
    token: context.token,
    filter: { keyword: '（家长修订）' }
  })
  assert.ok(!afterDelete.data.items.some((item) => item.id === first.id))
  const editHidden = await invoke('question:update', {
    token: context.token,
    id: first.id,
    input: {
      subjectId: first.subjectId,
      grade: first.grade,
      difficulty: first.difficulty,
      type: first.type,
      stem: modifiedStem,
      options: first.options,
      answer: first.answer,
      solution: '',
      score: first.score,
      source: '家长修订'
    }
  })
  assert.equal(editHidden.code, 400)

  // 删除未修改的内置题
  const deleteBank = await invoke('question:delete', { token: context.token, id: second.id })
  assert.equal(deleteBank.code, 200)
  const gone = await invoke('question:admin-page', {
    token: context.token,
    filter: { keyword: second.stem, subjectId: 2, grade: 5, types: ['single'] }
  })
  assert.ok(!gone.data.items.some((item) => item.id === second.id))

  assert.equal(sha256(bankFile), hashBefore, 'bank.db 不应被修改')
})

test('新增题目进入练习（合并抽题）', async () => {
  const user = await invoke('user:create', { name: '题库HTTP学生', grade: 2 })
  assert.equal(user.code, 200)
  context.userId = user.data.id

  // 隐藏语文 2 年级连线（难度 3）的全部内置题，只留家长新增的一道
  const bankList = await invoke('question:admin-page', {
    token: context.token,
    filter: { subjectId: 1, grade: 2, types: ['matching'], difficulties: [3], origin: 'bank', page: 1, pageSize: 100 }
  })
  assert.equal(bankList.code, 200)
  for (const item of bankList.data.items) {
    const hidden = await invoke('question:delete', { token: context.token, id: item.id })
    assert.equal(hidden.code, 200)
  }

  const matchingStem = stemOf('家长新增连线题')
  const created = await invoke('question:create', {
    token: context.token,
    input: {
      subjectId: 1,
      grade: 2,
      type: 'matching',
      difficulty: 3,
      stem: matchingStem,
      options: { left: ['苹果', '香蕉'], right: ['红色', '黄色'] },
      answer: { '0': '红色', '1': '黄色' },
      solution: '苹果是红色，香蕉是黄色',
      score: 4,
      source: '家长新增'
    }
  })
  assert.equal(created.code, 200)
  assert.equal(created.data.origin, 'user')
  context.matchingId = created.data.id
  context.matchingStem = matchingStem

  const practice = await invoke('practice:create', {
    userId: context.userId,
    subjectId: 1,
    grade: 2,
    types: ['matching'],
    difficulties: [3],
    count: 1,
    mode: 'random'
  })
  assert.equal(practice.code, 200)
  assert.equal(practice.data.paper.questions.length, 1)
  const picked = practice.data.paper.questions[0].question
  assert.equal(picked.id, context.matchingId)
  assert.equal(picked.origin, 'user')
  assert.equal(picked.stem, matchingStem)

  const loaded = await invoke('practice:get', {
    userId: context.userId,
    recordId: practice.data.record.id
  })
  assert.equal(loaded.code, 200)
  assert.equal(loaded.data.paper.questions[0].question.id, context.matchingId)
  assert.equal(loaded.data.paper.questions[0].question.origin, 'user')
})

test('数学应用题（简答）：管理端筛选、学生端题库、练习与组卷均可见', async () => {
  const stats = await invoke('question:type-stats', { subjectId: 2, grade: 3 })
  assert.equal(stats.code, 200)
  const shortStat = stats.data.find((item) => item.type === 'short_answer')
  assert.ok(shortStat && shortStat.count > 0, '数学三年级缺少简答/应用题')

  const admin = await invoke('question:admin-page', {
    token: context.token,
    filter: { subjectId: 2, grade: 3, types: ['short_answer'], origin: 'bank', page: 1, pageSize: 5 }
  })
  assert.equal(admin.code, 200)
  assert.ok(admin.data.total > 0, '管理端筛选不到数学应用题')
  const sample = admin.data.items[0]
  assert.equal(sample.type, 'short_answer')
  assert.ok(sample.solution && sample.solution.length > 0)
  const answer = sample.answer
  assert.ok(answer && typeof answer.reference === 'string' && answer.reference.length > 0)
  assert.ok(Array.isArray(answer.keywords) && answer.keywords.length > 0)

  const browse = await invoke('question:page', {
    subjectId: 2,
    grade: 3,
    types: ['short_answer'],
    page: 1,
    pageSize: 5
  })
  assert.equal(browse.code, 200)
  assert.ok(browse.data.total > 0, '学生端题库筛选不到数学应用题')

  const user = await invoke('user:create', { name: '数学应用题HTTP学生', grade: 3 })
  assert.equal(user.code, 200)
  const practice = await invoke('practice:create', {
    userId: user.data.id,
    subjectId: 2,
    grade: 3,
    types: ['short_answer'],
    difficulties: [sample.difficulty],
    count: 1,
    mode: 'random'
  })
  assert.equal(practice.code, 200, practice.message)
  assert.equal(practice.data.paper.questions.length, 1)
  assert.equal(practice.data.paper.questions[0].question.type, 'short_answer')

  const built = await invoke('print:build', {
    userId: user.data.id,
    source: {
      kind: 'bank',
      filter: {
        subjectId: 2,
        grade: 3,
        types: ['short_answer'],
        difficulties: [sample.difficulty],
        keyword: sample.stem
      },
      limit: 2
    },
    options: {}
  })
  assert.equal(built.code, 200, built.message)
  const printed = JSON.stringify(built.data)
  assert.ok(
    admin.data.items.some((item) => printed.includes(item.stem)),
    '组卷/打印未包含数学应用题'
  )
})

test('新增题目进入组卷/打印（bank 来源合并抽题）', async () => {
  const built = await invoke('print:build', {
    userId: context.userId,
    source: {
      kind: 'bank',
      filter: {
        subjectId: 1,
        grade: 2,
        types: ['matching'],
        difficulties: [3],
        origin: 'user',
        keyword: context.matchingStem
      },
      limit: 5
    },
    options: {}
  })
  assert.equal(built.code, 200, built.message)
  const text = JSON.stringify(built.data)
  assert.ok(text.includes(context.matchingStem), '打印组卷未包含新增题目')
})

test('批量导入：令牌校验、预览、缺答案报错、重复跳过、写入用户题', async () => {
  const stem = stemOf('导入单选HTTP')
  const csv = [
    '学科,年级,题型,题干,选项,答案,解析,难度',
    `语文,2,单选,${stem},甲|乙|丙,B,导入解析,2`,
    '语文,2,单选,导入缺答案题,甲|乙,,,2',
    `语文,2,单选,${stem},甲|乙|丙,B,,2`
  ].join('\n')

  const preview = await invoke('import:preview', {
    token: context.token,
    raw: csv,
    fileName: 'questions.csv'
  })
  assert.equal(preview.code, 200)
  assert.equal(preview.data.total, 3)

  const result = await invoke('import:commit', {
    token: context.token,
    raw: csv,
    fileName: 'questions.csv'
  })
  assert.equal(result.code, 200)
  assert.equal(result.data.inserted, 1)
  assert.equal(result.data.skipped, 1)
  assert.ok(result.data.errors.some((item) => item.includes('答案')))

  const imported = await invoke('question:admin-page', {
    token: context.token,
    filter: { keyword: stem, origin: 'user' }
  })
  assert.equal(imported.data.total, 1)
  assert.equal(imported.data.items[0].source, '批量导入')
  assert.equal(imported.data.items[0].answer, 1)
  assert.equal(imported.data.items[0].solution, '导入解析')
})

test('粘贴文本导入 HTTP：预览统计错误行，确认后写入用户题并校验解析必填', async () => {
  const stamp = `${Date.now()}_${++seq}`
  const text = `1. 【HTTP文本${stamp}】下面哪个数最大？
A. 12
B. 15
C. 9
D. 20
答案：D
解析：20 最大。
年级：二年级
学科：数学
题型：单选

2. 【HTTP文本${stamp}】缺解析题
A. 甲
B. 乙
答案：A
年级：二年级
学科：数学
题型：单选`
  const preview = await invoke('import:preview', {
    token: context.token,
    raw: text,
    fileName: 'paste.txt'
  })
  assert.equal(preview.code, 200)
  assert.equal(preview.data.total, 2)
  assert.equal(preview.data.valid, 1)
  assert.equal(preview.data.invalid, 1)
  assert.ok(preview.data.errors.some((item) => item.includes('缺少解析')))

  const result = await invoke('import:commit', {
    token: context.token,
    raw: text,
    fileName: 'paste.txt'
  })
  assert.equal(result.code, 200)
  assert.equal(result.data.inserted, 1)
  assert.ok(result.data.errors.some((item) => item.includes('缺少解析')))
  const imported = await invoke('question:admin-page', {
    token: context.token,
    filter: { keyword: `【HTTP文本${stamp}】下面哪个数最大`, origin: 'user' }
  })
  assert.equal(imported.data.total, 1)
  assert.equal(imported.data.items[0].answer, 3)
  assert.equal(imported.data.items[0].grade, 2)
  assert.equal(imported.data.items[0].solution, '20 最大。')
})

test('HTTP 导入数学应用题（简答）：预览含答案/关键词/解析，入库后可查看并关键词判分', async () => {
  const stamp = `${Date.now()}_${++seq}`
  const stem = `【HTTP数学应用${stamp}】小明有 20 个鸡蛋，吃掉 8 个，又买了 5 个，现在有多少个鸡蛋？请列式计算并写出答语。`
  const rows = [
    {
      subject: '数学',
      grade: 2,
      type: '应用题',
      stem,
      answer: {
        reference: '20 - 8 + 5 = 17（个），答：现在有 17 个鸡蛋。',
        keywords: ['17', '答']
      },
      solution: '先算吃掉后剩下：20 - 8 = 12（个），再算又买后：12 + 5 = 17（个）。',
      difficulty: 2
    },
    {
      subject: '英语',
      grade: 3,
      type: '单选',
      stem: `【HTTP英语单选${stamp}】Which word means “苹果”?`,
      options: ['apple', 'banana', 'orange', 'pear'],
      answer: 'A',
      solution: 'apple 意为“苹果”。',
      difficulty: 1
    }
  ]
  const raw = JSON.stringify(rows)
  const preview = await invoke('import:preview', {
    token: context.token,
    raw,
    fileName: 'math-word-problem.json'
  })
  assert.equal(preview.code, 200, preview.message)
  assert.equal(preview.data.total, 2)
  assert.equal(preview.data.valid, 2)
  assert.equal(preview.data.invalid, 0)
  assert.equal(preview.data.preview.length, 2)
  assert.ok(preview.data.preview[0].stem.includes('小明有 20 个鸡蛋'))

  const result = await invoke('import:commit', {
    token: context.token,
    raw,
    fileName: 'math-word-problem.json'
  })
  assert.equal(result.code, 200, result.message)
  assert.equal(result.data.inserted, 2)
  assert.equal(result.data.errors.length, 0)

  const admin = await invoke('question:admin-page', {
    token: context.token,
    filter: { keyword: `【HTTP数学应用${stamp}】`, origin: 'user' }
  })
  assert.equal(admin.code, 200)
  assert.equal(admin.data.total, 1)
  const question = admin.data.items[0]
  assert.equal(question.type, 'short_answer')
  assert.equal(question.subjectId, 2)
  assert.deepEqual(question.answer, {
    reference: '20 - 8 + 5 = 17（个），答：现在有 17 个鸡蛋。',
    keywords: ['17', '答']
  })
  assert.ok(question.solution.includes('20 - 8 = 12'))

  const user = await invoke('user:create', { name: `HTTP应用${stamp.slice(-8)}`, grade: 2 })
  assert.equal(user.code, 200, user.message)
  const practice = await invoke('practice:create', {
    userId: user.data.id,
    subjectId: 2,
    grade: 2,
    types: ['short_answer'],
    difficulties: [2],
    count: 1,
    mode: 'random'
  })
  assert.equal(practice.code, 200, practice.message)
  const paperItem = practice.data.paper.questions.find(
    (entry) => entry.question.id === question.id
  )
  assert.ok(
    paperItem,
    `练习组卷未包含刚导入的数学应用题（question.id=${question.id}，题数=${practice.data.paper.questions.length}，包含=${JSON.stringify(practice.data.paper.questions.slice(0, 3).map((e) => e.question.id))}）`
  )

  const correct = await invoke('practice:answer', {
    userId: user.data.id,
    recordId: practice.data.record.id,
    questionId: question.id,
    answer: '20 - 8 + 5 = 17（个），答：现在有 17 个鸡蛋。'
  })
  assert.equal(correct.code, 200, correct.message)
  assert.equal(correct.data.isCorrect, true)

  const practice2 = await invoke('practice:create', {
    userId: user.data.id,
    subjectId: 2,
    grade: 2,
    types: ['short_answer'],
    difficulties: [2],
    count: 1,
    mode: 'random'
  })
  assert.equal(practice2.code, 200, practice2.message)
  const wrong = await invoke('practice:answer', {
    userId: user.data.id,
    recordId: practice2.data.record.id,
    questionId: question.id,
    answer: '20 - 8 = 12（个），答：现在有 12 个鸡蛋。'
  })
  assert.equal(wrong.code, 200, wrong.message)
  assert.equal(wrong.data.isCorrect, false)
})

test('退出登录后旧令牌失效，重新登录继续可用', async () => {
  const logout = await invoke('video:admin-logout', { token: context.token })
  assert.equal(logout.code, 200)
  const denied = await invoke('question:admin-page', { token: context.token, filter: {} })
  assert.equal(denied.code, 400)
  assert.match(denied.message, /管理登录已失效/)

  const relogin = await invoke('video:admin-auth', { password: '329216' })
  assert.equal(relogin.code, 200)
  context.token = relogin.data.token
  const ok = await invoke('question:admin-page', { token: context.token, filter: { page: 1, pageSize: 1 } })
  assert.equal(ok.code, 200)
})

async function main() {
  let passed = 0
  const failures = []
  try {
    await waitReady()
    for (const item of tests) {
      try {
        await item.fn()
        passed += 1
        console.log(`ok   ${item.name}`)
      } catch (error) {
        failures.push(item.name)
        console.error(`FAIL ${item.name}`)
        console.error(error instanceof Error ? error.stack ?? error.message : String(error))
      }
    }
  } finally {
    server.kill()
    try {
      fs.rmSync(dataDir, { recursive: true, force: true })
    } catch {
      // 忽略清理失败
    }
  }
  console.log(`\n${passed}/${tests.length} 通过`)
  if (failures.length > 0) {
    console.error(`失败用例：\n- ${failures.join('\n- ')}`)
    console.error(`\n服务端日志：\n${serverLog}`)
    process.exit(1)
  }
}

void main()
