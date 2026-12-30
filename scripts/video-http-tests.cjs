/**
 * 视频模块 HTTP 集成测试：启动 out-server/server.cjs，覆盖上传、Range 播放、
 * 权限/错误分支、引用路径、目录扫描与删除语义。
 * 运行：npm run server:build && node scripts/run-electron-node.cjs scripts/video-http-tests.cjs
 */
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const root = path.join(__dirname, '..')
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zx-video-http-'))
const nasDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zx-video-nas-'))
const port = 39000 + Math.floor(Math.random() * 1000)
const base = `http://127.0.0.1:${port}`
const MAX_BYTES = 20000

function mp4(size) {
  const buf = Buffer.alloc(Math.max(size, 32), 0)
  buf.writeUInt32BE(24, 0)
  buf.write('ftypisom', 4, 'latin1')
  for (let i = 32; i < buf.length; i += 1) buf[i] = i % 251
  return buf
}

function mov(size) {
  const buf = Buffer.alloc(Math.max(size, 32), 0)
  buf.writeUInt32BE(20, 0)
  buf.write('ftypqt  ', 4, 'latin1')
  for (let i = 32; i < buf.length; i += 1) buf[i] = i % 251
  return buf
}

const server = spawn(process.execPath, [path.join(root, 'out-server', 'server.cjs')], {
  env: {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
    STUDY_DATA_DIR: dataDir,
    STUDY_RESOURCES_DIR: path.join(root, 'build'),
    STUDY_APP_ROOT: root,
    STUDY_RENDERER_DIR: path.join(root, 'out', 'renderer'),
    STUDY_HOST: '127.0.0.1',
    STUDY_PORT: String(port),
    STUDY_VIDEO_MAX_BYTES: String(MAX_BYTES)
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
  const res = await fetch(`${base}/api/invoke`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ channel, payload: payload ?? {} })
  })
  return res.json()
}

async function upload(videoId, fileName, body, token, options = {}) {
  const method = options.method || 'PUT'
  const baseUrl = options.baseUrl || base
  const headers = { 'Content-Type': 'application/octet-stream' }
  if (token) headers['X-Admin-Token'] = token
  let url = `${baseUrl}/api/video/${videoId}/file?filename=${encodeURIComponent(fileName)}`
  if (options.queryToken) url += `&token=${encodeURIComponent(options.queryToken)}`
  const res = await fetch(url, {
    method,
    headers,
    body
  })
  let json = null
  try {
    json = await res.json()
  } catch {
    json = null
  }
  return { status: res.status, json }
}

const tests = []
function test(name, fn) {
  tests.push({ name, fn })
}

let context = {}

test('管理员默认密码登录/错误密码提示', async () => {
  const bad = await invoke('video:admin-auth', { password: '000000' })
  assert.equal(bad.code, 400)
  assert.match(bad.message, /密码错误/)
  const ok = await invoke('video:admin-auth', { password: '329216' })
  assert.equal(ok.code, 200)
  assert.ok(ok.data.token)
  assert.equal(ok.data.maxBytes, MAX_BYTES)
  context.token = ok.data.token
})

test('创建学生与视频元数据', async () => {
  const user = await invoke('user:create', { name: '测试学生', grade: 3 })
  assert.equal(user.code, 200)
  context.userId = user.data.id
  const created = await invoke('video:admin-create', {
    token: context.token,
    input: { title: '万以内的加法和减法', subjectId: 2, grade: 3, term: 'first', sort: 1 }
  })
  assert.equal(created.code, 200)
  assert.equal(created.data.hasFile, false)
  assert.equal(created.data.status, 'published')
  context.videoId = created.data.id
})

test('无令牌上传返回 401，学生端尚不可见无文件记录', async () => {
  const noAuth = await upload(context.videoId, 'math.mp4', mp4(100))
  assert.equal(noAuth.status, 401)
  assert.match(noAuth.json.message, /管理登录已失效/)
  const list = await invoke('video:list', {
    userId: context.userId,
    grade: 3,
    term: 'first'
  })
  assert.equal(list.code, 200)
  assert.equal(list.data.length, 0)
})

test('魔数不符返回 400 中文提示且清理临时文件', async () => {
  const bad = await upload(context.videoId, 'fake.mp4', Buffer.from('this is not a video'), context.token)
  assert.equal(bad.status, 400)
  assert.match(bad.json.message, /文件内容与扩展名不符/)
  const tmpDir = path.join(dataDir, 'videos', '.tmp')
  const leftovers = fs.existsSync(tmpDir) ? fs.readdirSync(tmpDir) : []
  assert.deepEqual(leftovers, [])
})

test('超过大小上限返回 413 中文提示', async () => {
  const big = await upload(context.videoId, 'big.mp4', mp4(MAX_BYTES + 1), context.token)
  assert.equal(big.status, 413)
  assert.match(big.json.message, /视频文件过大/)
})

test('上传合法 MP4 成功，学生列表可见', async () => {
  const payload = mp4(1024)
  const res = await upload(context.videoId, '数学 三年级.mp4', payload, context.token)
  assert.equal(res.status, 200)
  assert.equal(res.json.code, 200)
  assert.equal(res.json.data.hasFile, true)
  assert.equal(res.json.data.originalName, '数学 三年级.mp4')
  context.fileSize = payload.length
  const list = await invoke('video:list', { userId: context.userId, grade: 3, term: 'first' })
  assert.equal(list.data.length, 1)
  assert.equal(list.data[0].title, '万以内的加法和减法')
  assert.equal(list.data[0].completed, false)
  assert.equal(list.data[0].positionSec, 0)
  const files = fs.readdirSync(path.join(dataDir, 'videos')).filter((name) => name !== '.tmp')
  assert.equal(files.length, 1)
  context.fileName = files[0]
})

test('播放鉴权与 Range 206/HEAD/416', async () => {
  const play = await invoke('video:play', { userId: context.userId, videoId: context.videoId })
  assert.equal(play.code, 200)
  assert.match(play.data.src, /^api\/video\/\d+\/stream\?t=/)
  context.playSrc = play.data.src

  const noToken = await fetch(`${base}/api/video/${context.videoId}/stream`)
  assert.equal(noToken.status, 403)

  const partial = await fetch(`${base}/${context.playSrc}`, { headers: { Range: 'bytes=0-99' } })
  assert.equal(partial.status, 206)
  assert.equal(partial.headers.get('content-range'), `bytes 0-99/${context.fileSize}`)
  assert.equal(partial.headers.get('accept-ranges'), 'bytes')
  assert.equal(partial.headers.get('content-type'), 'video/mp4')
  assert.equal((await partial.arrayBuffer()).byteLength, 100)

  const suffix = await fetch(`${base}/${context.playSrc}`, { headers: { Range: 'bytes=-50' } })
  assert.equal(suffix.status, 206)
  assert.equal(suffix.headers.get('content-range'), `bytes ${context.fileSize - 50}-${context.fileSize - 1}/${context.fileSize}`)
  assert.equal((await suffix.arrayBuffer()).byteLength, 50)

  const head = await fetch(`${base}/${context.playSrc}`, { method: 'HEAD' })
  assert.equal(head.status, 200)
  assert.equal(head.headers.get('accept-ranges'), 'bytes')
  assert.equal(head.headers.get('content-length'), String(context.fileSize))

  const invalid = await fetch(`${base}/${context.playSrc}`, { headers: { Range: 'bytes=999999-' } })
  assert.equal(invalid.status, 416)
  await new Promise((resolve) => setTimeout(resolve, 80))
  assert.match(serverLog, /\[video-stream\][^\n]*响应 id=\d+ method=GET range="bytes=0-99" status=206 type=video\/mp4/)
  assert.match(serverLog, /\[video-stream\][^\n]*拒绝播放：凭证无效或已过期/)
})

test('进度保存与完成阈值', async () => {
  const saved = await invoke('video:progress-save', {
    userId: context.userId,
    videoId: context.videoId,
    positionSec: 9,
    durationSec: 10
  })
  assert.equal(saved.code, 200)
  assert.equal(saved.data.completed, true)
  const list = await invoke('video:list', { userId: context.userId, grade: 3, term: 'first' })
  assert.equal(list.data[0].completed, true)
})

test('下架后学生列表不可见且播放/流返回错误', async () => {
  const draft = await invoke('video:admin-set-status', {
    token: context.token,
    id: context.videoId,
    status: 'draft'
  })
  assert.equal(draft.code, 200)
  const list = await invoke('video:list', { userId: context.userId, grade: 3, term: 'first' })
  assert.equal(list.data.length, 0)
  const play = await invoke('video:play', { userId: context.userId, videoId: context.videoId })
  assert.equal(play.code, 400)
  assert.match(play.message, /不存在或已下架/)
  const stream = await fetch(`${base}/${context.playSrc}`, { headers: { Range: 'bytes=0-10' } })
  assert.equal(stream.status, 404)
  const pub = await invoke('video:admin-set-status', {
    token: context.token,
    id: context.videoId,
    status: 'published'
  })
  assert.equal(pub.code, 200)
})

test('引用 NAS 路径：校验、播放 Range、删除保留原文件', async () => {
  const refDir = path.join(nasDir, '一年级', '上册', '语文')
  fs.mkdirSync(refDir, { recursive: true })
  const refFile = path.join(refDir, '02_静夜思.mp4')
  const refBuf = mp4(1500)
  fs.writeFileSync(refFile, refBuf)

  const created = await invoke('video:admin-create', {
    token: context.token,
    input: { title: '临时', subjectId: 1, grade: 1, term: 'first', sort: 0 }
  })
  assert.equal(created.code, 200)
  const rel = await invoke('video:admin-reference', {
    token: context.token,
    id: created.data.id,
    path: 'relative/a.mp4'
  })
  assert.equal(rel.code, 400)
  assert.match(rel.message, /绝对路径/)

  const fakePath = path.join(refDir, 'fake.mp4')
  fs.writeFileSync(fakePath, Buffer.from('not video'))
  const fake = await invoke('video:admin-reference', {
    token: context.token,
    id: created.data.id,
    path: fakePath
  })
  assert.equal(fake.code, 400)

  const ok = await invoke('video:admin-reference', {
    token: context.token,
    id: created.data.id,
    path: refFile
  })
  assert.equal(ok.code, 200)
  assert.equal(ok.data.sourceType, 'path')
  assert.equal(ok.data.externalPath, refFile)
  assert.equal(ok.data.hasFile, true)

  const play = await invoke('video:play', { userId: context.userId, videoId: created.data.id })
  assert.equal(play.code, 200)
  const range = await fetch(`${base}/${play.data.src}`, { headers: { Range: 'bytes=0-31' } })
  assert.equal(range.status, 206)
  assert.equal(range.headers.get('content-length'), '32')
  assert.deepEqual(Buffer.from(await range.arrayBuffer()), refBuf.subarray(0, 32))

  const removed = await invoke('video:admin-delete', { token: context.token, id: created.data.id })
  assert.equal(removed.code, 200)
  assert.equal(removed.data.sourceType, 'path')
  assert.equal(fs.existsSync(refFile), true)
})

test('目录设置、扫描收录、缺失下架与重复扫描不重复创建', async () => {
  const save = await invoke('video:admin-save-settings', {
    token: context.token,
    rootDirs: [nasDir]
  })
  assert.equal(save.code, 200)
  assert.deepEqual(save.data.rootDirs, [nasDir])
  const badSave = await invoke('video:admin-save-settings', {
    token: context.token,
    rootDirs: ['relative/path']
  })
  assert.equal(badSave.code, 400)
  assert.match(badSave.message, /绝对路径/)

  const scan1 = await invoke('video:admin-scan', { token: context.token })
  assert.equal(scan1.code, 200)
  assert.equal(scan1.data.added, 1)
  assert.equal(scan1.data.errors.length, 0)
  const adminList = await invoke('video:admin-list', { token: context.token, grade: 1, term: 'first' })
  assert.equal(adminList.data.length, 1)
  const scanned = adminList.data[0]
  assert.equal(scanned.title, '静夜思')
  assert.equal(scanned.sort, 2)
  assert.equal(scanned.sourceType, 'path')
  assert.equal(scanned.externalPath, path.join(nasDir, '一年级', '上册', '语文', '02_静夜思.mp4'))
  const studentList = await invoke('video:list', { userId: context.userId, grade: 1, term: 'first' })
  assert.equal(studentList.data.length, 1)

  const scan2 = await invoke('video:admin-scan', { token: context.token })
  assert.equal(scan2.data.added, 0)
  assert.equal(scan2.data.unchanged, 1)

  const refFile = scanned.externalPath
  fs.rmSync(refFile)
  const scan3 = await invoke('video:admin-scan', { token: context.token })
  assert.equal(scan3.data.missing.length, 1)
  const after = await invoke('video:admin-list', { token: context.token, grade: 1, term: 'first' })
  assert.equal(after.data[0].missing, true)
  assert.equal(after.data[0].status, 'draft')
  const publishMissing = await invoke('video:admin-set-status', {
    token: context.token,
    id: scanned.id,
    status: 'published'
  })
  assert.equal(publishMissing.code, 400)
  assert.match(publishMissing.message, /缺失/)
})

test('修改密码后旧令牌失效，新密码可登录', async () => {
  const changed = await invoke('video:admin-change-password', {
    token: context.token,
    oldPassword: '329216',
    newPassword: '654321'
  })
  assert.equal(changed.code, 200)
  const oldToken = await invoke('video:admin-list', { token: context.token })
  assert.equal(oldToken.code, 400)
  assert.match(oldToken.message, /管理登录已失效/)
  context.token = changed.data.token
  const ok = await invoke('video:admin-list', { token: context.token })
  assert.equal(ok.code, 200)
  const oldPassword = await invoke('video:admin-auth', { password: '329216' })
  assert.equal(oldPassword.code, 400)
  const newPassword = await invoke('video:admin-auth', { password: '654321' })
  assert.equal(newPassword.code, 200)
})

test('删除上传文件类型的视频会删除本地文件', async () => {
  const target = path.join(dataDir, 'videos', context.fileName)
  assert.equal(fs.existsSync(target), true)
  const removed = await invoke('video:admin-delete', { token: context.token, id: context.videoId })
  assert.equal(removed.code, 200)
  assert.equal(removed.data.sourceType, 'file')
  assert.equal(fs.existsSync(target), false)
})

test('POST 上传（前端默认方式）成功并记录 app.log 可查的上传日志', async () => {
  const created = await invoke('video:admin-create', {
    token: context.token,
    input: { title: 'POST 上传测试', subjectId: 2, grade: 3, term: 'first', sort: 2 }
  })
  assert.equal(created.code, 200)
  const payload = mp4(2048)
  const uploaded = await upload(created.data.id, '手机上传.mp4', payload, context.token, { method: 'POST' })
  assert.equal(uploaded.status, 200)
  assert.equal(uploaded.json.code, 200)
  assert.equal(uploaded.json.data.hasFile, true)
  assert.equal(uploaded.json.data.originalName, '手机上传.mp4')
  const stored = fs.readdirSync(path.join(dataDir, 'videos')).filter((name) => name !== '.tmp')
  assert.ok(stored.some((name) => fs.statSync(path.join(dataDir, 'videos', name)).size === payload.length))
  const finalized = await invoke('video:admin-finalize', {
    token: context.token,
    id: created.data.id,
    durationSec: 12
  })
  assert.equal(finalized.code, 200)
  assert.equal(finalized.data.durationSec, 12)
  const logEscapedId = String(created.data.id)
  assert.match(serverLog, new RegExp(`\\[video-upload\\][^\\n]*开始 method=POST id=${logEscapedId}\\b`))
  assert.match(serverLog, new RegExp(`\\[video-upload\\][^\\n]*完成 id=${logEscapedId}\\b`))
  assert.match(serverLog, /\[api\] video:admin-create -> 200/)
  assert.match(serverLog, /\[api\] video:admin-finalize -> 200/)
  const removed = await invoke('video:admin-delete', { token: context.token, id: created.data.id })
  assert.equal(removed.code, 200)
})

test('上传令牌可通过查询参数传递（兼容丢失自定义请求头的网关）', async () => {
  const created = await invoke('video:admin-create', {
    token: context.token,
    input: { title: '查询参数令牌上传', subjectId: 3, grade: 4, term: 'second', sort: 3 }
  })
  assert.equal(created.code, 200)
  const uploaded = await upload(created.data.id, 'query-token.mp4', mp4(700), '', {
    method: 'POST',
    queryToken: context.token
  })
  assert.equal(uploaded.status, 200)
  assert.equal(uploaded.json.code, 200)
  assert.equal(uploaded.json.data.hasFile, true)
  const wrong = await upload(created.data.id, 'query-token.mp4', mp4(700), '', {
    method: 'POST',
    queryToken: 'invalid-token'
  })
  assert.equal(wrong.status, 401)
  const removed = await invoke('video:admin-delete', { token: context.token, id: created.data.id })
  assert.equal(removed.code, 200)
})

test('手机 MOV/M4V 视频可上传并按对应 MIME 播放，不支持扩展名明确拒绝', async () => {
  const createdMov = await invoke('video:admin-create', {
    token: context.token,
    input: { title: 'MOV 上传测试', subjectId: 2, grade: 3, term: 'first', sort: 4 }
  })
  assert.equal(createdMov.code, 200)
  const movPayload = mov(1800)
  const uploadedMov = await upload(createdMov.data.id, 'IMG_0001.MOV', movPayload, context.token, {
    method: 'POST'
  })
  assert.equal(uploadedMov.status, 200)
  assert.equal(uploadedMov.json.code, 200)
  assert.equal(uploadedMov.json.data.hasFile, true)
  assert.equal(uploadedMov.json.data.mimeType, 'video/quicktime')
  assert.equal(uploadedMov.json.data.originalName, 'IMG_0001.MOV')

  const play = await invoke('video:play', { userId: context.userId, videoId: createdMov.data.id })
  assert.equal(play.code, 200)
  const stream = await fetch(`${base}/${play.data.src}`, { headers: { Range: 'bytes=0-15' } })
  assert.equal(stream.status, 206)
  assert.equal(stream.headers.get('content-type'), 'video/quicktime')
  assert.equal((await stream.arrayBuffer()).byteLength, 16)

  const createdM4v = await invoke('video:admin-create', {
    token: context.token,
    input: { title: 'M4V 上传测试', subjectId: 2, grade: 3, term: 'first', sort: 5 }
  })
  assert.equal(createdM4v.code, 200)
  const uploadedM4v = await upload(createdM4v.data.id, 'clip.M4V', mp4(1400), context.token, {
    method: 'POST'
  })
  assert.equal(uploadedM4v.status, 200)
  assert.equal(uploadedM4v.json.data.mimeType, 'video/x-m4v')

  const createdBad = await invoke('video:admin-create', {
    token: context.token,
    input: { title: 'AVI 拒绝测试', subjectId: 2, grade: 3, term: 'first', sort: 6 }
  })
  assert.equal(createdBad.code, 200)
  const rejected = await upload(createdBad.data.id, 'clip.avi', mp4(800), context.token, {
    method: 'POST'
  })
  assert.equal(rejected.status, 400)
  assert.match(rejected.json.message, /仅支持 MP4/)

  for (const id of [createdMov.data.id, createdM4v.data.id, createdBad.data.id]) {
    const removed = await invoke('video:admin-delete', { token: context.token, id })
    assert.equal(removed.code, 200)
  }
})

test('统一网关前缀 /app/zxstudy 下静态页、invoke、POST 上传与播放均可用', async () => {
  const prefixDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zx-video-http-prefix-'))
  const prefixPort = port + 1
  const prefixBase = `http://127.0.0.1:${prefixPort}`
  const prefixServer = spawn(process.execPath, [path.join(root, 'out-server', 'server.cjs')], {
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      STUDY_DATA_DIR: prefixDataDir,
      STUDY_RESOURCES_DIR: path.join(root, 'build'),
      STUDY_APP_ROOT: root,
      STUDY_RENDERER_DIR: path.join(root, 'out', 'renderer'),
      STUDY_HOST: '127.0.0.1',
      STUDY_PORT: String(prefixPort),
      STUDY_GATEWAY_PREFIX: '/app/zxstudy',
      STUDY_VIDEO_MAX_BYTES: String(MAX_BYTES)
    },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  let prefixLog = ''
  prefixServer.stdout.on('data', (chunk) => {
    prefixLog += chunk.toString()
  })
  prefixServer.stderr.on('data', (chunk) => {
    prefixLog += chunk.toString()
  })
  try {
    let ready = false
    for (let i = 0; i < 80 && !ready; i += 1) {
      try {
        const res = await fetch(`${prefixBase}/app/zxstudy/api/health`)
        if (res.ok) ready = true
      } catch {
        // 继续等待
      }
      if (!ready) await new Promise((resolve) => setTimeout(resolve, 150))
    }
    assert.equal(ready, true, `网关前缀服务未就绪：${prefixLog}`)

    const noSlash = await fetch(`${prefixBase}/app/zxstudy`, { redirect: 'manual' })
    assert.equal(noSlash.status, 302)
    assert.equal(noSlash.headers.get('location'), '/app/zxstudy/')

    const index = await fetch(`${prefixBase}/app/zxstudy/`)
    assert.equal(index.status, 200)
    assert.match(await index.text(), /<div id="app">/)

    const auth = await fetch(`${prefixBase}/app/zxstudy/api/invoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel: 'video:admin-auth', payload: { password: '329216' } })
    }).then((res) => res.json())
    assert.equal(auth.code, 200)

    const created = await fetch(`${prefixBase}/app/zxstudy/api/invoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channel: 'video:admin-create',
        payload: {
          token: auth.data.token,
          input: { title: '网关上传测试', subjectId: 1, grade: 2, term: 'first', sort: 0 }
        }
      })
    }).then((res) => res.json())
    assert.equal(created.code, 200)

    const douyinInvalid = await fetch(`${prefixBase}/app/zxstudy/api/invoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channel: 'video:admin-douyin-resolve',
        payload: { token: auth.data.token, text: '没有抖音链接的文本' }
      })
    }).then((res) => res.json())
    assert.equal(douyinInvalid.code, 400)
    assert.match(douyinInvalid.message, /链接无效/)

    const douyinNoAuth = await fetch(`${prefixBase}/app/zxstudy/api/invoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channel: 'video:admin-douyin-resolve',
        payload: { token: '', text: 'https://www.douyin.com/video/6961737553342991651' }
      })
    }).then((res) => res.json())
    assert.equal(douyinNoAuth.code, 400)
    assert.match(douyinNoAuth.message, /管理登录已失效/)

    const uploaded = await upload(
      created.data.id,
      '网关视频.mp4',
      mp4(1500),
      auth.data.token,
      { method: 'POST', baseUrl: `${prefixBase}/app/zxstudy` }
    )
    assert.equal(uploaded.status, 200)
    assert.equal(uploaded.json.code, 200)
    assert.equal(uploaded.json.data.hasFile, true)
    assert.match(prefixLog, new RegExp(`\\[video-upload\\][^\\n]*完成 id=${created.data.id}\\b`))

    const userRes = await fetch(`${prefixBase}/app/zxstudy/api/invoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel: 'user:create', payload: { name: '网关学生', grade: 2 } })
    }).then((res) => res.json())
    assert.equal(userRes.code, 200)
    const play = await fetch(`${prefixBase}/app/zxstudy/api/invoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channel: 'video:play',
        payload: { userId: userRes.data.id, videoId: created.data.id }
      })
    }).then((res) => res.json())
    assert.equal(play.code, 200)
    assert.match(play.data.src, /^api\/video\/\d+\/stream\?t=/)
    const stream = await fetch(`${prefixBase}/app/zxstudy/${play.data.src}`, {
      headers: { Range: 'bytes=0-15' }
    })
    assert.equal(stream.status, 206)
    assert.equal((await stream.arrayBuffer()).byteLength, 16)
  } finally {
    prefixServer.kill()
    try {
      fs.rmSync(prefixDataDir, { recursive: true, force: true })
    } catch {
      // 忽略清理失败
    }
  }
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
      fs.rmSync(nasDir, { recursive: true, force: true })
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
