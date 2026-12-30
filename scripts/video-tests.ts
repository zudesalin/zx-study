/**
 * 视频模块核心测试：storage / repo / auth / importer / play-token。
 * 运行：npm run test:video
 */
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { initPlatform } from '../electron/platform'
import { closeDb, getDb, initDb } from '../electron/db/connection'
import {
  detectVideoFormat,
  getVideoUploadConfig,
  getVideosDir,
  mimeTypeForExtension,
  mimeTypeForFormat,
  parseRangeHeader,
  validateVideoFileHeader
} from '../electron/video/storage'
import {
  createScannedVideo,
  createVideo,
  deleteVideo,
  getStudentVideo,
  getVideo,
  listAdminVideos,
  listStudentVideos,
  resetVideoProgress,
  saveVideoProgress,
  setVideoFile,
  setVideoDuration,
  setVideoPath,
  setVideoStatus,
  updateVideo
} from '../electron/db/repositories/video.repo'
import {
  DEFAULT_ADMIN_PASSWORD,
  authenticateAdmin,
  changeAdminPassword,
  resetAdminAuthState,
  revokeAdminToken,
  verifyAdminToken
} from '../electron/video/auth'
import { commitImportedVideo } from '../electron/video/importer'
import { resolveVideoSource, validateExternalVideoPath } from '../electron/video/source'
import {
  getVideoRootDirs,
  parseScannedFileName,
  resolveGradeFolder,
  resolveTermFolder,
  saveVideoRootDirs,
  scanVideoRootDirs
} from '../electron/video/sync'
import { resetPlayTokensForTests, issuePlayToken, verifyPlayToken } from '../electron/video/play-token'
import { relocateVideoPath } from '../electron/video/relocate'
import { resolveApiPath, resolvePlaybackSrc } from '../src/utils/api-url'
import {
  describePlaybackError,
  mediaErrorCodeName,
  networkStateName,
  readyStateName,
  redactMediaUrl
} from '../src/utils/video-playback'
import {
  detectClientVideoFormat,
  getFileExt,
  resolveClientVideoExtension,
  validateClientVideoFile
} from '../src/utils/video'

const root = join(__dirname, '..')
const dataDir = mkdtempSync(join(tmpdir(), 'zx-video-test-'))

type TestCase = { name: string; fn: () => void | Promise<void> }
const tests: TestCase[] = []
function test(name: string, fn: () => void | Promise<void>): void {
  tests.push({ name, fn })
}

function mp4Header(): Buffer {
  const buf = Buffer.alloc(32, 0)
  buf.writeUInt32BE(24, 0)
  buf.write('ftypisom', 4, 'latin1')
  return buf
}
function webmHeader(): Buffer {
  const buf = Buffer.alloc(32, 0)
  Buffer.from([0x1a, 0x45, 0xdf, 0xa3]).copy(buf, 0)
  return buf
}
function movHeader(): Buffer {
  const buf = Buffer.alloc(32, 0)
  buf.writeUInt32BE(20, 0)
  buf.write('ftypqt  ', 4, 'latin1')
  return buf
}

function cleanDb(): void {
  const db = getDb()
  db.exec('DELETE FROM video_progress; DELETE FROM video; DELETE FROM app_setting; DELETE FROM user;')
  resetAdminAuthState()
  resetPlayTokensForTests()
  delete process.env.STUDY_VIDEO_MAX_BYTES
  delete process.env.STUDY_VIDEO_MAX_MB
  delete process.env.STUDY_ADMIN_LOCK_MS
  delete process.env.STUDY_ADMIN_TOKEN_TTL_MS
  delete process.env.STUDY_VIDEO_PLAY_TTL_MS
}

function makeUser(id: number, name = '测试学生'): void {
  getDb().prepare('INSERT INTO user(id, name, grade) VALUES (?, ?, 3)').run(id, name)
}

function makeVideo(overrides: Partial<Parameters<typeof createVideo>[0]> = {}) {
  return createVideo({
    title: '万以内的加法和减法',
    subjectId: 2,
    grade: 3,
    term: 'first',
    sort: 10,
    description: '本课重点',
    ...overrides
  })
}

// ---------- storage ----------
test('parseRangeHeader 解析常见 Range', () => {
  assert.equal(parseRangeHeader(null, 1000), null)
  assert.deepEqual(parseRangeHeader('bytes=0-99', 1000), { start: 0, end: 99 })
  assert.deepEqual(parseRangeHeader('bytes=100-', 1000), { start: 100, end: 999 })
  assert.deepEqual(parseRangeHeader('bytes=-100', 1000), { start: 900, end: 999 })
  assert.deepEqual(parseRangeHeader('bytes=900-2000', 1000), { start: 900, end: 999 })
  assert.equal(parseRangeHeader('bytes=1000-', 1000), 'invalid')
  assert.equal(parseRangeHeader('bytes=5-2', 1000), 'invalid')
  assert.equal(parseRangeHeader('bytes=-0', 1000), 'invalid')
  assert.equal(parseRangeHeader('items=0-1', 1000), 'invalid')
  assert.equal(parseRangeHeader('bytes=0-0', 0), 'invalid')
})

test('detectVideoFormat 识别 MP4 / WebM 魔数', () => {
  assert.equal(detectVideoFormat(mp4Header()), 'mp4')
  assert.equal(detectVideoFormat(webmHeader()), 'webm')
  assert.equal(detectVideoFormat(Buffer.from('not a video at all')), null)
  assert.equal(detectVideoFormat(Buffer.alloc(4)), null)
})

test('validateVideoFileHeader 校验扩展名与魔数一致，并给出中文错误', () => {
  assert.equal(validateVideoFileHeader('mp4', mp4Header()), 'mp4')
  assert.equal(validateVideoFileHeader('webm', webmHeader()), 'webm')
  assert.equal(validateVideoFileHeader('mov', movHeader()), 'mov')
  assert.equal(validateVideoFileHeader('M4V', mp4Header()), 'm4v')
  assert.equal(mimeTypeForFormat('mov'), 'video/quicktime')
  assert.equal(mimeTypeForFormat('m4v'), 'video/x-m4v')
  assert.equal(mimeTypeForFormat('webm'), 'video/webm')
  assert.equal(mimeTypeForExtension('.MOV'), 'video/quicktime')
  assert.equal(mimeTypeForExtension('m4v'), 'video/x-m4v')
  assert.equal(mimeTypeForExtension('bin'), 'video/mp4')
  assert.throws(() => validateVideoFileHeader('mp4', webmHeader()), /文件内容与扩展名不符/)
  assert.throws(() => validateVideoFileHeader('webm', mp4Header()), /文件内容与扩展名不符/)
  assert.throws(() => validateVideoFileHeader('mov', webmHeader()), /文件内容与扩展名不符/)
  assert.throws(() => validateVideoFileHeader('avi', mp4Header()), /仅支持 MP4/)
  assert.throws(() => validateVideoFileHeader('mp4', Buffer.from('plain')), /文件内容与扩展名不符/)
  assert.throws(() => validateVideoFileHeader(undefined, mp4Header()), /仅支持 MP4/)
})

test('客户端识别 MOV/M4V 扩展名与 MIME，并校验魔数', async () => {
  assert.equal(resolveClientVideoExtension({ name: 'IMG_0001.MOV', type: 'video/quicktime' }), 'mov')
  assert.equal(resolveClientVideoExtension({ name: 'clip.m4v', type: '' }), 'm4v')
  assert.equal(resolveClientVideoExtension({ name: 'noext', type: 'video/quicktime' }), 'mov')
  assert.equal(resolveClientVideoExtension({ name: 'noext', type: 'video/mp4' }), 'mp4')
  assert.equal(resolveClientVideoExtension({ name: 'bad.avi', type: 'video/mp4' }), null)
  assert.equal(resolveClientVideoExtension({ name: 'bad.txt', type: 'text/plain' }), null)
  const movFile = new File([movHeader()], 'IMG_0001.MOV', { type: 'video/quicktime' })
  assert.equal(await validateClientVideoFile(movFile, 1024 * 1024), 'mov')
  const m4vFile = new File([mp4Header()], 'clip.m4v', { type: 'video/x-m4v' })
  assert.equal(await validateClientVideoFile(m4vFile, 1024 * 1024), 'm4v')
  const noExtMov = new File([movHeader()], 'video', { type: 'video/quicktime' })
  assert.equal(await validateClientVideoFile(noExtMov, 1024 * 1024), 'mov')
  await assert.rejects(
    () => validateClientVideoFile(new File(['hello'], 'note.txt', { type: 'text/plain' }), 1024),
    /不支持的文件类型/
  )
  await assert.rejects(
    () => validateClientVideoFile(new File(['not video'], 'fake.mov', { type: 'video/quicktime' }), 1024),
    /文件内容与扩展名不符/
  )
})

test('getVideoUploadConfig 默认 2GB 且支持环境变量调整', () => {
  delete process.env.STUDY_VIDEO_MAX_BYTES
  delete process.env.STUDY_VIDEO_MAX_MB
  const def = getVideoUploadConfig()
  assert.equal(def.maxBytes, 2048 * 1024 * 1024)
  assert.equal(def.maxMb, 2048)
  process.env.STUDY_VIDEO_MAX_MB = '256'
  assert.equal(getVideoUploadConfig().maxBytes, 256 * 1024 * 1024)
  process.env.STUDY_VIDEO_MAX_BYTES = '1234'
  assert.equal(getVideoUploadConfig().maxBytes, 1234)
})

// ---------- repo ----------
test('createVideo 默认已上架，按年级/册次/学科排序并带学科名', () => {
  cleanDb()
  const a = makeVideo({ title: 'B 视频', sort: 20 })
  const b = makeVideo({ title: 'A 视频', sort: 5, subjectId: 1, term: 'second' })
  assert.equal(a.status, 'published')
  assert.equal(a.subjectName, '数学')
  assert.equal(a.hasFile, false)
  const firstTerm = listAdminVideos({ grade: 3, term: 'first' })
  assert.equal(firstTerm.length, 1)
  assert.equal(firstTerm[0].title, 'B 视频')
  const all = listAdminVideos({})
  assert.equal(all.length, 2)
  assert.deepEqual(
    all.map((v) => v.id),
    [a.id, b.id]
  )
  assert.deepEqual(
    listAdminVideos({ subjectId: 2 }).map((v) => v.id),
    [a.id]
  )
})

test('学生列表只返回已上架且有文件的视频，并带进度字段', () => {
  cleanDb()
  makeUser(1)
  const v1 = makeVideo({ title: '有文件' })
  setVideoFile(v1.id, {
    fileName: 'abc.mp4',
    originalName: 'math.mp4',
    mimeType: 'video/mp4',
    sizeBytes: 1024
  })
  const v2 = makeVideo({ title: '无文件' })
  const v3 = makeVideo({ title: '已下架' })
  setVideoFile(v3.id, {
    fileName: 'def.mp4',
    originalName: 'math2.mp4',
    mimeType: 'video/mp4',
    sizeBytes: 1024
  })
  setVideoStatus(v3.id, 'draft')

  const list = listStudentVideos({ userId: 1, grade: 3, term: 'first' })
  assert.deepEqual(
    list.map((v) => v.id),
    [v1.id]
  )
  assert.equal(list[0].positionSec, 0)
  assert.equal(list[0].completed, false)
  assert.equal(list[0].durationSec, null)
  assert.equal(getStudentVideo(1, v2.id), null)
  assert.equal(getStudentVideo(1, v3.id), null)
  assert.ok(getStudentVideo(1, v1.id))
})

test('进度保存：90% 阈值完成、完成后不回退、非本人隔离', () => {
  cleanDb()
  makeUser(1, '甲')
  makeUser(2, '乙')
  const v = makeVideo()
  setVideoFile(v.id, {
    fileName: 'abc.mp4',
    originalName: 'math.mp4',
    mimeType: 'video/mp4',
    sizeBytes: 1024
  })
  let progress = saveVideoProgress({ userId: 1, videoId: v.id, positionSec: 45, durationSec: 100 })
  assert.equal(progress.completed, false)
  assert.equal(progress.positionSec, 45)
  progress = saveVideoProgress({ userId: 1, videoId: v.id, positionSec: 95, durationSec: 100 })
  assert.equal(progress.completed, true)
  progress = saveVideoProgress({ userId: 1, videoId: v.id, positionSec: 20, durationSec: 100 })
  assert.equal(progress.completed, true)
  const other = listStudentVideos({ userId: 2, grade: 3, term: 'first' })
  assert.equal(other[0].positionSec, 0)
  assert.equal(other[0].completed, false)

  resetVideoProgress(v.id)
  const afterReset = listStudentVideos({ userId: 1, grade: 3, term: 'first' })
  assert.equal(afterReset[0].positionSec, 0)
  assert.equal(afterReset[0].completed, false)
})

test('短视频完成阈值不会把前半段误判为已完成', () => {
  cleanDb()
  makeUser(1)
  const v = makeVideo()
  setVideoFile(v.id, {
    fileName: 'short.mp4',
    originalName: 'short.mp4',
    mimeType: 'video/mp4',
    sizeBytes: 1024
  })
  let progress = saveVideoProgress({ userId: 1, videoId: v.id, positionSec: 1.2, durationSec: 4 })
  assert.equal(progress.completed, false)
  progress = saveVideoProgress({ userId: 1, videoId: v.id, positionSec: 3.7, durationSec: 4 })
  assert.equal(progress.completed, true)
})

test('updateVideo / setVideoStatus / deleteVideo 级联清进度并返回文件名', () => {
  cleanDb()
  makeUser(1)
  const v = makeVideo({ term: 'first' })
  setVideoFile(v.id, {
    fileName: 'abc.mp4',
    originalName: 'math.mp4',
    mimeType: 'video/mp4',
    sizeBytes: 1024
  })
  saveVideoProgress({ userId: 1, videoId: v.id, positionSec: 10, durationSec: 100 })
  const updated = updateVideo(v.id, {
    title: '新标题',
    subjectId: 1,
    grade: 4,
    term: 'second',
    sort: 3,
    description: '新简介'
  })
  assert.equal(updated.title, '新标题')
  assert.equal(updated.grade, 4)
  assert.equal(updated.term, 'second')
  assert.equal(updated.subjectName, '语文')
  assert.equal(updated.sort, 3)
  assert.equal(updated.originalName, 'math.mp4')

  setVideoStatus(v.id, 'draft')
  assert.equal(listStudentVideos({ userId: 1, grade: 4, term: 'second' }).length, 0)
  setVideoStatus(v.id, 'published')
  assert.equal(listStudentVideos({ userId: 1, grade: 4, term: 'second' }).length, 1)

  setVideoDuration(v.id, 123.5)
  assert.equal(getStudentVideo(1, v.id)?.durationSec, 123.5)

  const removed = deleteVideo(v.id)
  assert.equal(removed.deleted, true)
  assert.equal(removed.fileName, 'abc.mp4')
  const progressCount = getDb()
    .prepare('SELECT COUNT(*) AS n FROM video_progress WHERE video_id = ?')
    .get(v.id) as { n: number }
  assert.equal(progressCount.n, 0)
})

test('saveVideoProgress 校验用户存在', () => {
  cleanDb()
  const v = makeVideo()
  assert.throws(
    () => saveVideoProgress({ userId: 999, videoId: v.id, positionSec: 10, durationSec: 100 }),
    /用户不存在/
  )
})

// ---------- auth ----------
test('默认管理密码 329216 可登录，密码以加盐哈希存储', () => {
  cleanDb()
  assert.equal(DEFAULT_ADMIN_PASSWORD, '329216')
  const result = authenticateAdmin('329216')
  assert.ok(result.token.length >= 32)
  assert.ok(result.expiresAt > Date.now())
  assert.equal(result.maxBytes, 2048 * 1024 * 1024)
  const stored = getDb()
    .prepare("SELECT value FROM app_setting WHERE key = 'video_admin_password'")
    .get() as { value: string } | undefined
  assert.ok(stored)
  assert.match(stored.value, /^scrypt\$[0-9a-f]+\$[0-9a-f]+$/)
  assert.equal(stored.value.includes('329216'), false)
  assert.equal(verifyAdminToken(result.token), true)
  assert.equal(verifyAdminToken('bad-token'), false)
})

test('连续 5 次密码错误锁定 1 分钟，锁定期内正确密码也拒绝', async () => {
  cleanDb()
  process.env.STUDY_ADMIN_LOCK_MS = '60'
  for (let i = 1; i <= 4; i += 1) {
    assert.throws(() => authenticateAdmin('wrong'), /密码错误/)
  }
  assert.throws(() => authenticateAdmin('wrong'), /连续失败 5 次/)
  assert.throws(() => authenticateAdmin('329216'), /锁定/)
  await new Promise((resolveDelay) => setTimeout(resolveDelay, 90))
  const ok = authenticateAdmin('329216')
  assert.ok(ok.token)
})

test('修改管理密码需旧密码正确，成功后旧令牌失效', () => {
  cleanDb()
  const first = authenticateAdmin('329216')
  assert.throws(() => changeAdminPassword(first.token, 'bad-old', '654321'), /当前密码不正确/)
  const changed = changeAdminPassword(first.token, '329216', '654321')
  assert.equal(verifyAdminToken(first.token), false)
  assert.equal(verifyAdminToken(changed.token), true)
  assert.throws(() => authenticateAdmin('329216'), /密码错误/)
  const relogin = authenticateAdmin('654321')
  revokeAdminToken(relogin.token)
  assert.equal(verifyAdminToken(relogin.token), false)
})

test('管理令牌过期后失效（TTL 可配置）', async () => {
  cleanDb()
  process.env.STUDY_ADMIN_TOKEN_TTL_MS = '30'
  const result = authenticateAdmin('329216')
  await new Promise((resolveDelay) => setTimeout(resolveDelay, 60))
  assert.equal(verifyAdminToken(result.token), false)
})

// ---------- importer ----------
test('commitImportedVideo 校验魔数、移入 videos 目录并更新记录', () => {
  cleanDb()
  const v = makeVideo()
  const tmpDir = join(getVideosDir(), '.tmp')
  mkdirSync(tmpDir, { recursive: true })
  const tempPath = join(tmpDir, 'upload-test.part')
  writeFileSync(tempPath, Buffer.concat([mp4Header(), Buffer.from('payload')]))
  const item = commitImportedVideo(v.id, {
    tempPath,
    originalName: '数学 三年级.mp4',
    sizeBytes: readFileSync(tempPath).length,
    header: mp4Header()
  })
  assert.equal(item.hasFile, true)
  assert.equal(item.mimeType, 'video/mp4')
  assert.equal(item.originalName, '数学 三年级.mp4')
  assert.equal(existsSync(tempPath), false)
  const stored = getDb()
    .prepare('SELECT file_name FROM video WHERE id = ?')
    .get(v.id) as { file_name: string }
  assert.match(stored.file_name, /^[0-9a-f-]+\.mp4$/)
  assert.equal(existsSync(join(getVideosDir(), stored.file_name)), true)
  assert.equal(readFileSync(join(getVideosDir(), stored.file_name)).length, 39)
})

test('commitImportedVideo 支持 iPhone MOV 并保存 video/quicktime', () => {
  cleanDb()
  const v = makeVideo()
  const tmpDir = join(getVideosDir(), '.tmp')
  mkdirSync(tmpDir, { recursive: true })
  const tempPath = join(tmpDir, 'mov-test.part')
  writeFileSync(tempPath, Buffer.concat([movHeader(), Buffer.from('mov-payload')]))
  const item = commitImportedVideo(v.id, {
    tempPath,
    originalName: 'IMG_0001.MOV',
    sizeBytes: readFileSync(tempPath).length,
    header: movHeader()
  })
  assert.equal(item.hasFile, true)
  assert.equal(item.mimeType, 'video/quicktime')
  assert.equal(item.originalName, 'IMG_0001.MOV')
  const stored = getDb()
    .prepare('SELECT file_name, mime_type FROM video WHERE id = ?')
    .get(v.id) as { file_name: string; mime_type: string }
  assert.match(stored.file_name, /^[0-9a-f-]+\.mov$/)
  assert.equal(stored.mime_type, 'video/quicktime')
  assert.equal(existsSync(join(getVideosDir(), stored.file_name)), true)
  const resolved = resolveVideoSource({
    sourceType: 'file',
    fileName: stored.file_name,
    externalPath: null,
    mimeType: stored.mime_type
  })
  assert.equal(resolved.mimeType, 'video/quicktime')
})

test('commitImportedVideo 拒绝扩展名与魔数不符并清理临时文件', () => {
  cleanDb()
  const v = makeVideo()
  const tmpDir = join(getVideosDir(), '.tmp')
  mkdirSync(tmpDir, { recursive: true })
  const tempPath = join(tmpDir, 'bad.part')
  writeFileSync(tempPath, webmHeader())
  assert.throws(
    () =>
      commitImportedVideo(v.id, {
        tempPath,
        originalName: 'fake.mp4',
        sizeBytes: 32,
        header: webmHeader()
      }),
    /文件内容与扩展名不符/
  )
  assert.equal(existsSync(tempPath), false)
})

test('commitImportedVideo 拒绝超过上限的文件', () => {
  cleanDb()
  process.env.STUDY_VIDEO_MAX_BYTES = '100'
  const v = makeVideo()
  const tmpDir = join(getVideosDir(), '.tmp')
  mkdirSync(tmpDir, { recursive: true })
  const tempPath = join(tmpDir, 'big.part')
  writeFileSync(tempPath, mp4Header())
  assert.throws(
    () =>
      commitImportedVideo(v.id, {
        tempPath,
        originalName: 'big.mp4',
        sizeBytes: 101,
        header: mp4Header()
      }),
    /超过/
  )
  assert.equal(existsSync(tempPath), false)
})

// ---------- play token ----------
test('播放令牌绑定视频，过期失效', async () => {
  cleanDb()
  const token = issuePlayToken(12, 3)
  assert.equal(verifyPlayToken(token, 12)?.videoId, 12)
  assert.equal(verifyPlayToken(token, 13), null)
  process.env.STUDY_VIDEO_PLAY_TTL_MS = '25'
  const short = issuePlayToken(1, 1)
  await new Promise((resolveDelay) => setTimeout(resolveDelay, 50))
  assert.equal(verifyPlayToken(short, 1), null)
})

// ---------- path reference & directory sync ----------
test('validateExternalVideoPath 校验绝对路径、存在性、普通文件、格式与魔数', () => {
  cleanDb()
  const dir = mkdtempSync(join(tmpdir(), 'zx-video-ref-'))
  try {
    const good = join(dir, '数学 三年级.mp4')
    writeFileSync(good, Buffer.concat([mp4Header(), Buffer.from('data')]))
    const fake = join(dir, 'fake.mp4')
    writeFileSync(fake, webmHeader())
    const movPath = join(dir, 'IMG_0002.MOV')
    writeFileSync(movPath, Buffer.concat([movHeader(), Buffer.from('movdata')]))
    const txt = join(dir, 'note.txt')
    writeFileSync(txt, 'hello')
    assert.throws(() => validateExternalVideoPath('relative/a.mp4'), /绝对路径/)
    assert.throws(() => validateExternalVideoPath(join(dir, 'missing.mp4')), /路径不存在/)
    assert.throws(() => validateExternalVideoPath(dir), /不是视频文件/)
    assert.throws(() => validateExternalVideoPath(txt), /仅支持 MP4/)
    assert.throws(() => validateExternalVideoPath(fake), /文件内容与扩展名不符/)
    const ok = validateExternalVideoPath(good)
    assert.equal(ok.format, 'mp4')
    assert.equal(ok.mimeType, 'video/mp4')
    assert.equal(ok.sizeBytes, 36)
    assert.equal(ok.originalName, '数学 三年级.mp4')
    const movOk = validateExternalVideoPath(movPath)
    assert.equal(movOk.format, 'mov')
    assert.equal(movOk.mimeType, 'video/quicktime')
    const movResolved = resolveVideoSource({
      sourceType: 'path',
      fileName: null,
      externalPath: movPath,
      mimeType: null
    })
    assert.equal(movResolved.mimeType, 'video/quicktime')

    const video = makeVideo()
    getDb()
      .prepare(
        "UPDATE video SET source_type='path', external_path=?, mime_type='video/mp4', file_name=NULL WHERE id=?"
      )
      .run(good, video.id)
    const resolved = resolveVideoSource({
      sourceType: 'path',
      fileName: null,
      externalPath: good,
      mimeType: 'video/mp4'
    })
    assert.equal(resolved.filePath, good)
    assert.throws(
      () =>
        resolveVideoSource({
          sourceType: 'path',
          fileName: null,
          externalPath: join(dir, 'gone.mp4'),
          mimeType: 'video/mp4'
        }),
      /不存在/
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('目录别名解析与文件名排序前缀', () => {
  assert.equal(resolveGradeFolder('一年级'), 1)
  assert.equal(resolveGradeFolder('一'), 1)
  assert.equal(resolveGradeFolder('1'), 1)
  assert.equal(resolveGradeFolder('1年级'), 1)
  assert.equal(resolveGradeFolder(' 三 年级 '), 3)
  assert.equal(resolveGradeFolder('7年级'), null)
  assert.equal(resolveTermFolder('上册'), 'first')
  assert.equal(resolveTermFolder('上学期'), 'first')
  assert.equal(resolveTermFolder('第一学期'), 'first')
  assert.equal(resolveTermFolder('上'), 'first')
  assert.equal(resolveTermFolder('下册'), 'second')
  assert.equal(resolveTermFolder('下'), 'second')
  assert.equal(resolveTermFolder('第二学期'), 'second')
  assert.equal(resolveTermFolder('下学期'), 'second')
  assert.equal(resolveTermFolder('middle'), null)
  assert.deepEqual(parseScannedFileName('01_万以内的加法和减法.mp4'), {
    title: '万以内的加法和减法',
    sort: 1
  })
  assert.deepEqual(parseScannedFileName('Unit 1 Hello.webm'), { title: 'Unit 1 Hello', sort: 0 })
  assert.deepEqual(parseScannedFileName('12-分数的初步认识.mp4'), {
    title: '分数的初步认识',
    sort: 12
  })
  void parseScannedFileName
})

test('saveVideoRootDirs 校验绝对路径/存在/目录并持久化', () => {
  cleanDb()
  const dir = mkdtempSync(join(tmpdir(), 'zx-video-root-'))
  try {
    assert.throws(() => saveVideoRootDirs(['relative/dir']), /绝对路径/)
    assert.throws(() => saveVideoRootDirs([join(dir, 'missing')]), /无法访问视频根目录/)
    const file = join(dir, 'a.txt')
    writeFileSync(file, 'x')
    assert.throws(() => saveVideoRootDirs([file]), /不是文件夹/)
    const saved = saveVideoRootDirs([dir, dir])
    assert.deepEqual(saved, [dir])
    assert.deepEqual(getVideoRootDirs(), [dir])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('scanVideoRootDirs 自动收录、更新、忽略原因与缺失下架', () => {
  cleanDb()
  makeUser(1)
  const root = mkdtempSync(join(tmpdir(), 'zx-video-scan-'))
  try {
    mkdirSync(join(root, '三年级', '上册', '数学'), { recursive: true })
    mkdirSync(join(root, '3', '上学期', 'math'), { recursive: true })
    mkdirSync(join(root, '三年级', '上册', '语文'), { recursive: true })
    mkdirSync(join(root, '三年级', '上册', '数学', '子目录'), { recursive: true })
    mkdirSync(join(root, '乱写', '上册', '数学'), { recursive: true })
    const f1 = join(root, '三年级', '上册', '数学', '01_万以内的加法和减法.mp4')
    writeFileSync(f1, Buffer.concat([mp4Header(), Buffer.from('lesson1')]))
    const f2 = join(root, '3', '上学期', 'math', '复习.webm')
    writeFileSync(f2, Buffer.concat([webmHeader(), Buffer.from('lesson2')]))
    writeFileSync(join(root, '三年级', '上册', '数学', '02_封面.txt'), 'not video')
    writeFileSync(join(root, '三年级', '上册', '数学', 'fake.mp4'), webmHeader())
    writeFileSync(join(root, '乱写', '上册', '数学', 'x.mp4'), Buffer.concat([mp4Header(), Buffer.from('x')]))
    writeFileSync(join(root, '顶层.mp4'), Buffer.concat([mp4Header(), Buffer.from('x')]))
    writeFileSync(join(root, '三年级', '上册', '数学', '子目录', 'deep.mp4'), Buffer.concat([mp4Header(), Buffer.from('x')]))
    saveVideoRootDirs([root])

    const first = scanVideoRootDirs()
    assert.equal(first.errors.length, 0)
    assert.equal(first.added, 2)
    assert.equal(first.updated, 0)
    assert.equal(first.missing.length, 0)
    const items = listAdminVideos({})
    assert.equal(items.length, 2)
    const scanned = listAdminVideos({ grade: 3, term: 'first', subjectId: 2 })
    assert.equal(scanned.length, 2)
    const f1Item = scanned.find((v) => v.externalPath === f1)
    const f2Item = scanned.find((v) => v.externalPath === f2)
    assert.ok(f1Item)
    assert.ok(f2Item)
    assert.equal(f1Item.title, '万以内的加法和减法')
    assert.equal(f1Item.sort, 1)
    assert.equal(f1Item.sourceType, 'path')
    assert.equal(f1Item.status, 'published')
    assert.equal(f1Item.hasFile, true)
    assert.equal(f1Item.missing, false)
    assert.equal(f2Item.title, '复习')
    assert.equal(f2Item.sort, 0)
    assert.equal(f2Item.mimeType, 'video/webm')

    const reasons = first.ignored
    assert.ok(!reasons.some((item) => item.path === f1))
    assert.ok(reasons.some((item) => item.path.endsWith('乱写') && item.reason.includes('无法识别的年级文件夹')))
    assert.ok(reasons.some((item) => item.path.endsWith('02_封面.txt') && item.reason.includes('不支持的格式')))
    assert.ok(reasons.some((item) => item.path.endsWith('fake.mp4') && item.reason.includes('文件内容与扩展名不符')))
    assert.ok(reasons.some((item) => item.path.endsWith('顶层.mp4') && item.reason.includes('无法归属层级')))
    assert.ok(reasons.some((item) => item.path.endsWith('子目录') && item.reason.includes('层级过深')))

    const second = scanVideoRootDirs()
    assert.equal(second.added, 0)
    assert.equal(second.unchanged, 2)
    assert.equal(second.updated, 0)

    // 学生端可见（默认已上架）
    const studentList = listStudentVideos({ userId: 1, grade: 3, term: 'first', subjectId: 2 })
    assert.equal(studentList.length, 2)

    // 删除文件后重新扫描：标记缺失并自动下架
    rmSync(f2)
    const third = scanVideoRootDirs()
    assert.equal(third.missing.length, 1)
    assert.equal(third.missing[0].externalPath, f2)
    const gone = getDb()
      .prepare("SELECT status, missing FROM video WHERE external_path = ?")
      .get(f2) as { status: string; missing: number }
    assert.equal(gone.missing, 1)
    assert.equal(gone.status, 'draft')
    const studentAfter = listStudentVideos({ userId: 1, grade: 3, term: 'first', subjectId: 2 })
    assert.equal(studentAfter.length, 1)
    assert.throws(() => setVideoStatus(f2Item.id, 'published'), /缺失/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// ---------- receipt / runner ----------
test('网关前缀下的 API 路径解析与客户端魔数识别', () => {
  assert.equal(
    resolveApiPath('/app/zxstudy/', 'api/video/3/file'),
    '/app/zxstudy/api/video/3/file'
  )
  assert.equal(
    resolveApiPath('/app/zxstudy', 'api/video/3/file'),
    '/app/zxstudy/api/video/3/file'
  )
  assert.equal(
    resolveApiPath('/app/zxstudy/index.html', 'api/video/3/file'),
    '/app/zxstudy/api/video/3/file'
  )
  assert.equal(resolveApiPath('/', 'api/invoke'), '/api/invoke')
  assert.equal(resolveApiPath('/app/zxstudy/', '/api/invoke'), '/app/zxstudy/api/invoke')
  assert.equal(
    resolvePlaybackSrc('api/video/2/stream?t=abc', '/app/zxstudy'),
    '/app/zxstudy/api/video/2/stream?t=abc'
  )
  assert.equal(
    resolvePlaybackSrc('api/video/2/stream?t=abc', '/app/zxstudy/'),
    '/app/zxstudy/api/video/2/stream?t=abc'
  )
  assert.equal(
    resolvePlaybackSrc('api/video/2/stream?t=abc', '/app/zxstudy/index.html'),
    '/app/zxstudy/api/video/2/stream?t=abc'
  )
  assert.equal(resolvePlaybackSrc('api/video/2/stream?t=abc', '/'), '/api/video/2/stream?t=abc')
  assert.equal(
    resolvePlaybackSrc('zxvideo://video/2?t=abc', '/app/zxstudy/'),
    'zxvideo://video/2?t=abc'
  )
  assert.equal(
    resolvePlaybackSrc('https://example.com/a.mp4', '/app/zxstudy/'),
    'https://example.com/a.mp4'
  )
  assert.equal(getFileExt('  MATH.MP4 '), 'mp4')
  const mp4 = new Uint8Array(16)
  mp4.set([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70], 0)
  assert.equal(detectClientVideoFormat(mp4), 'mp4')
  const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0])
  assert.equal(detectClientVideoFormat(webm), 'webm')
  assert.equal(detectClientVideoFormat(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])), null)
})

test('播放失败诊断按 MediaError/networkState/探测结果给出准确提示', () => {
  assert.equal(mediaErrorCodeName(4), 'MEDIA_ERR_SRC_NOT_SUPPORTED')
  assert.equal(mediaErrorCodeName(3), 'MEDIA_ERR_DECODE')
  assert.equal(mediaErrorCodeName(null), 'UNKNOWN')
  assert.equal(networkStateName(3), 'NETWORK_NO_SOURCE')
  assert.equal(readyStateName(1), 'HAVE_METADATA')
  assert.equal(redactMediaUrl('/app/zxstudy/api/video/2/stream?t=secret123&x=1'), '/app/zxstudy/api/video/2/stream?t=***&x=1')

  const forbidden = describePlaybackError({
    code: 4,
    networkState: 3,
    probe: { status: 403, contentType: 'application/json' }
  })
  assert.match(forbidden, /HTTP 403/)
  assert.match(forbidden, /播放凭证无效或已过期/)
  assert.match(forbidden, /MEDIA_ERR_SRC_NOT_SUPPORTED/)
  assert.match(forbidden, /NETWORK_NO_SOURCE/)
  assert.doesNotMatch(forbidden, /MOV\/HEVC/)

  const missing = describePlaybackError({
    code: 4,
    networkState: 3,
    probe: { status: 404, contentType: 'application/json' }
  })
  assert.match(missing, /HTTP 404/)
  assert.match(missing, /视频不存在或文件缺失/)

  const html = describePlaybackError({
    code: 4,
    networkState: 3,
    probe: { status: 200, contentType: 'text/html; charset=utf-8' }
  })
  assert.match(html, /不是视频/)
  assert.match(html, /text\/html/)

  const unsupported = describePlaybackError({
    code: 4,
    networkState: 2,
    probe: { status: 206, contentType: 'video/mp4' }
  })
  assert.match(unsupported, /MEDIA_ERR_SRC_NOT_SUPPORTED/)
  assert.match(unsupported, /重新加载视频/)

  const decode = describePlaybackError({ code: 3, networkState: 2 })
  assert.match(decode, /MEDIA_ERR_DECODE/)
  assert.match(decode, /解码失败/)

  const network = describePlaybackError({ code: 2, networkState: 3 })
  assert.match(network, /MEDIA_ERR_NETWORK/)
  assert.match(network, /网络/)

  const aborted = describePlaybackError({ code: 1, networkState: 2 })
  assert.match(aborted, /MEDIA_ERR_ABORTED/)

  const offline = describePlaybackError({
    code: 4,
    networkState: 3,
    probe: { status: null, contentType: '', error: '播放地址请求失败：Failed to fetch' }
  })
  assert.match(offline, /无法访问视频地址/)
  assert.match(offline, /Failed to fetch/)

  const noSource = describePlaybackError({ code: null, networkState: 3 })
  assert.match(noSource, /NETWORK_NO_SOURCE/)
})

test('视频文件路径显示、库内移动改名与外移为引用路径，进度保持不变', () => {
  cleanDb()
  makeUser(1)
  const v = makeVideo()
  const tmpDir = join(getVideosDir(), '.tmp')
  mkdirSync(tmpDir, { recursive: true })
  const tempPath = join(tmpDir, 'relocate-test.part')
  writeFileSync(tempPath, Buffer.concat([mp4Header(), Buffer.from('relocate-payload')]))
  commitImportedVideo(v.id, {
    tempPath,
    originalName: '原始课程.mp4',
    sizeBytes: readFileSync(tempPath).length,
    header: mp4Header()
  })
  setVideoDuration(v.id, 30)
  saveVideoProgress({ userId: 1, videoId: v.id, positionSec: 12, durationSec: 30 })

  const before = getVideo(v.id)!
  assert.equal(before.sourceType, 'file')
  assert.equal(before.origin, 'local')
  assert.equal(before.filePath, join(getVideosDir(), before.fileName!))
  assert.equal(existsSync(before.filePath!), true)

  // 同一视频库目录内改名为新文件名（保留随机文件名或按新文件名）
  const renamedPath = join(getVideosDir(), '数学复习课.mp4')
  const renamed = relocateVideoPath(v.id, renamedPath)
  assert.equal(renamed.sourceType, 'file')
  assert.equal(renamed.fileName, '数学复习课.mp4')
  assert.equal(renamed.filePath, renamedPath)
  assert.equal(renamed.origin, 'local')
  assert.equal(existsSync(renamedPath), true)
  assert.equal(existsSync(before.filePath!), false)
  const studentAfterRename = getStudentVideo(1, v.id)
  assert.equal(studentAfterRename?.positionSec, 12)
  assert.equal(renamed.durationSec, 30)

  // 移到视频库外的目录（自动创建不存在的父目录），转为 external_path 引用但保留来源与进度
  const externalDir = mkdtempSync(join(tmpdir(), 'zx-video-relocate-'))
  try {
    const externalTarget = join(externalDir, '新目录', '数学复习课.mp4')
    const movedOut = relocateVideoPath(v.id, externalTarget)
    assert.equal(movedOut.sourceType, 'path')
    assert.equal(movedOut.fileName, null)
    assert.equal(movedOut.externalPath, externalTarget)
    assert.equal(movedOut.filePath, externalTarget)
    assert.equal(movedOut.origin, 'local')
    assert.equal(existsSync(externalTarget), true)
    assert.equal(existsSync(renamedPath), false)
    const studentAfterMove = getStudentVideo(1, v.id)
    assert.equal(studentAfterMove?.positionSec, 12)
    assert.equal(getVideo(v.id)?.durationSec, 30)
    const resolved = resolveVideoSource({
      sourceType: 'path',
      fileName: null,
      externalPath: externalTarget,
      mimeType: movedOut.mimeType
    })
    assert.equal(resolved.filePath, externalTarget)
  } finally {
    rmSync(externalDir, { recursive: true, force: true })
  }
})

test('引用视频修改外部路径保留进度，并校验绝对路径/存在/重复/覆盖/格式/权限提示', () => {
  cleanDb()
  makeUser(1)
  const dir = mkdtempSync(join(tmpdir(), 'zx-video-relocate-ref-'))
  try {
    const fileA = join(dir, '旧路径.mp4')
    const fileB = join(dir, '新路径.mp4')
    const payload = Buffer.concat([mp4Header(), Buffer.from('payload-data')])
    writeFileSync(fileA, payload)
    writeFileSync(fileB, payload)
    const v = makeVideo()
    setVideoPath(v.id, {
      externalPath: fileA,
      originalName: '旧路径.mp4',
      mimeType: 'video/mp4',
      sizeBytes: payload.length
    })
    setVideoDuration(v.id, 25)
    saveVideoProgress({ userId: 1, videoId: v.id, positionSec: 9, durationSec: 25 })
    const changed = relocateVideoPath(v.id, fileB)
    assert.equal(changed.sourceType, 'path')
    assert.equal(changed.externalPath, fileB)
    assert.equal(changed.filePath, fileB)
    assert.equal(changed.origin, 'reference')
    assert.equal(existsSync(fileA), true)
    assert.equal(getVideo(v.id)?.durationSec, 25)
    assert.equal(getStudentVideo(1, v.id)?.positionSec, 9)

    assert.throws(() => relocateVideoPath(v.id, 'relative/a.mp4'), /绝对路径/)
    assert.throws(() => relocateVideoPath(v.id, join(dir, '不存在.mp4')), /不存在/)
    writeFileSync(join(dir, 'note.txt'), 'hello')
    assert.throws(() => relocateVideoPath(v.id, join(dir, 'note.txt')), /仅支持 MP4/)

    const v2 = makeVideo({ title: '另一个引用视频' })
    setVideoPath(v2.id, {
      externalPath: fileA,
      originalName: '旧路径.mp4',
      mimeType: 'video/mp4',
      sizeBytes: payload.length
    })
    assert.throws(() => relocateVideoPath(v2.id, fileB), /已被视频/)

    // 库内文件移动失败分支
    const v3 = makeVideo({ title: '库内文件' })
    const tmpDir = join(getVideosDir(), '.tmp')
    mkdirSync(tmpDir, { recursive: true })
    const tempPath = join(tmpDir, 'relocate-error.part')
    writeFileSync(tempPath, payload)
    commitImportedVideo(v3.id, {
      tempPath,
      originalName: '库内文件.mp4',
      sizeBytes: payload.length,
      header: mp4Header()
    })
    assert.throws(() => relocateVideoPath(v3.id, 'relative.mp4'), /绝对路径/)
    assert.throws(() => relocateVideoPath(v3.id, fileA), /目标文件已存在/)
    assert.throws(() => relocateVideoPath(v3.id, join(dir, 'bad.txt')), /仅支持 MP4/)
    writeFileSync(join(dir, 'not-a-dir'), 'x')
    assert.throws(() => relocateVideoPath(v3.id, join(dir, 'not-a-dir', 'x.mp4')), /父级不是文件夹/)
    assert.throws(() => relocateVideoPath(99999, fileA), /视频不存在/)

    const scanned = createScannedVideo({
      title: '扫描视频',
      subjectId: 2,
      grade: 3,
      term: 'first',
      sort: 1,
      externalPath: fileA,
      originalName: '旧路径.mp4',
      mimeType: 'video/mp4',
      sizeBytes: payload.length
    })
    assert.equal(scanned.origin, 'scan')
    assert.equal(scanned.filePath, fileA)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

async function main(): Promise<void> {
  initPlatform({ userDataDir: dataDir, resourcesDir: join(root, 'build'), appRootDir: root })
  initDb()
  let passed = 0
  const failures: string[] = []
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
  console.log(`\n${passed}/${tests.length} 通过`)
  try {
    closeDb()
  } catch {
    // 忽略清理失败
  }
  rmSync(dataDir, { recursive: true, force: true })
  if (failures.length > 0) {
    console.error(`失败用例：\n- ${failures.join('\n- ')}`)
    process.exit(1)
  }
}

void main()
