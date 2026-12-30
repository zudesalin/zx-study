#!/usr/bin/env node
/**
 * 构建飞牛 fnOS 原生 fpk 安装包（x86_64，本地调试包，不签名）。
 * 流程：构建渲染层与服务端 → 准备 Linux x64 原生依赖 → 装配暂存目录 → fnpack 打包
 *       → 规范化 tar 权限/属主/换行/manifest checksum。
 * Windows 上优先用 WSL 里的 Linux 版 fnpack 打包；可用 FNPACK_USE_WSL=0 或 FNPACK_BIN 覆盖。
 * 用法：npm run fpk:build [-- --skip-build]
 */
import { spawnSync } from 'node:child_process'
import { cp, copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = new Set(process.argv.slice(2))
const skipBuild = args.has('--skip-build')

const templateDir = join(root, 'fpk', 'zxstudy')
const cacheDir = join(root, '.tmp', 'fpk-cache')
const stageDir = join(root, '.tmp', 'fpk-stage', 'zxstudy')
const distDir = join(root, 'dist-fpk')
const APP_NAME = 'zxstudy'
const outFile = join(distDir, `${APP_NAME}.fpk`)
const fnpackDir = join(root, '.tmp', 'fnpack')
const linuxFnpackBin = join(fnpackDir, 'fnpack')
const hostFnpackBin =
  process.env.FNPACK_BIN ||
  join(fnpackDir, process.platform === 'win32' ? 'fnpack.exe' : 'fnpack')

// fnOS 的 nodejs_v22 依赖应用提供 Node.js 22，对应原生模块 ABI 127
const NODE_ABI = '127'
const FNPACK_VERSION = '1.3.4'

function run(cmd, cmdArgs, options = {}) {
  const needsShell =
    process.platform === 'win32' && (cmd === 'npm' || /\.(cmd|bat)$/i.test(cmd))
  console.log(`[fpk] $ ${cmd} ${cmdArgs.join(' ')}`)
  const result = needsShell
    ? spawnSync([cmd, ...cmdArgs].join(' '), {
        cwd: root,
        stdio: 'inherit',
        ...options,
        shell: true
      })
    : spawnSync(cmd, cmdArgs, { cwd: root, stdio: 'inherit', ...options })
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(`命令执行失败（退出码 ${result.status}）：${cmd} ${cmdArgs.join(' ')}`)
  }
}

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'))
}

async function download(url, dest, label) {
  const minBytes = 1024
  if (existsSync(dest) && (await stat(dest)).size > minBytes) return dest
  await rm(dest, { force: true })
  await mkdir(dirname(dest), { recursive: true })
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      console.log(`[fpk] 下载 ${label}（第 ${attempt} 次）：${url}`)
      const res = await fetch(url, { signal: AbortSignal.timeout(180_000) })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = Buffer.from(await res.arrayBuffer())
      if (data.length <= minBytes) throw new Error('响应内容过小')
      await writeFile(dest, data)
      return dest
    } catch (error) {
      if (attempt === 3) {
        const reason = error instanceof Error ? error.message : String(error)
        throw new Error(`下载 ${label} 失败：${reason}（${url}）`)
      }
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 2000 * attempt))
    }
  }
  return dest
}

async function extractTgz(archive, dest) {
  await rm(dest, { recursive: true, force: true })
  await mkdir(dest, { recursive: true })
  run('tar', ['-xzf', archive, '-C', dest])
}

async function copyDir(from, to) {
  await mkdir(dirname(to), { recursive: true })
  await cp(from, to, { recursive: true, force: true })
}

async function buildArtifacts() {
  if (skipBuild) {
    console.log('[fpk] 跳过前端与服务端构建（--skip-build）')
    return
  }
  run('npm', ['run', 'build'])
  run('npm', ['run', 'server:build'])
}

async function checkpointBank() {
  const bank = join(root, 'build', 'bank.db')
  if (!existsSync(bank)) throw new Error('缺少 build/bank.db，请先运行 npm run seed:build')
  const wal = `${bank}-wal`
  const electron =
    process.platform === 'win32'
      ? join(root, 'node_modules', 'electron', 'dist', 'electron.exe')
      : join(root, 'node_modules', 'electron', 'dist', 'electron')
  if (!existsSync(electron)) {
    if (existsSync(wal) && (await stat(wal)).size > 0) {
      throw new Error('无法合并 bank.db 的 WAL 日志：缺少 Electron 运行时')
    }
    return
  }
  await mkdir(cacheDir, { recursive: true })
  const script = join(cacheDir, 'checkpoint.cjs')
  const sqlitePath = join(root, 'node_modules', 'better-sqlite3')
  await writeFile(
    script,
    `const Database = require(${JSON.stringify(sqlitePath)})\n` +
      `const db = new Database(process.argv[2])\n` +
      `db.pragma('wal_checkpoint(TRUNCATE)')\n` +
      `db.close()\n`,
    'utf8'
  )
  run(electron, [script, bank], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } })
}

async function stageNativeModules(stageModules) {
  const hostModules = join(root, 'node_modules')
  const bsHost = join(hostModules, 'better-sqlite3')
  const sherpaHost = join(hostModules, 'sherpa-onnx-node')

  // better-sqlite3：JS 部分取本机安装版本，原生二进制取 Linux x64（Node 22）预编译包
  const bsVersion = (await readJson(join(bsHost, 'package.json'))).version
  const bsArchive = join(
    cacheDir,
    `better-sqlite3-v${bsVersion}-node-v${NODE_ABI}-linux-x64.tar.gz`
  )
  await download(
    `https://registry.npmmirror.com/-/binary/better-sqlite3/v${bsVersion}/better-sqlite3-v${bsVersion}-node-v${NODE_ABI}-linux-x64.tar.gz`,
    bsArchive,
    `better-sqlite3 ${bsVersion} Linux 预编译包`
  )
  const bsExtract = join(cacheDir, 'better-sqlite3-linux')
  await extractTgz(bsArchive, bsExtract)
  const bsTarget = join(stageModules, 'better-sqlite3')
  await mkdir(join(bsTarget, 'build', 'Release'), { recursive: true })
  await copyFile(join(bsHost, 'package.json'), join(bsTarget, 'package.json'))
  await copyDir(join(bsHost, 'lib'), join(bsTarget, 'lib'))
  await copyFile(
    join(bsExtract, 'build', 'Release', 'better_sqlite3.node'),
    join(bsTarget, 'build', 'Release', 'better_sqlite3.node')
  )
  await copyDir(join(hostModules, 'bindings'), join(stageModules, 'bindings'))
  await copyDir(join(hostModules, 'file-uri-to-path'), join(stageModules, 'file-uri-to-path'))

  // sherpa-onnx-node：可选语音识别依赖，加载 Linux x64 原生包；缺失时服务端自动降级
  const sherpaVersion = (await readJson(join(sherpaHost, 'package.json'))).version
  const sherpaArchive = join(cacheDir, `sherpa-onnx-linux-x64-${sherpaVersion}.tgz`)
  await download(
    `https://registry.npmmirror.com/sherpa-onnx-linux-x64/-/sherpa-onnx-linux-x64-${sherpaVersion}.tgz`,
    sherpaArchive,
    `sherpa-onnx-linux-x64 ${sherpaVersion}`
  )
  const sherpaExtract = join(cacheDir, 'sherpa-onnx-linux')
  await extractTgz(sherpaArchive, sherpaExtract)
  await copyDir(sherpaHost, join(stageModules, 'sherpa-onnx-node'))
  await copyDir(
    join(sherpaExtract, 'package'),
    join(stageModules, 'sherpa-onnx-linux-x64')
  )

  // 汉字笔画数据：汉字学习与打印卷直接读取 JSON 文件
  await copyDir(join(hostModules, 'hanzi-writer-data'), join(stageModules, 'hanzi-writer-data'))
}

async function stageApp(stageAppDir, pkg) {
  await copyFile(join(root, 'out-server', 'server.cjs'), join(stageAppDir, 'server.cjs'))
  await copyDir(join(root, 'out', 'renderer'), join(stageAppDir, 'renderer'))
  await writeFile(
    join(stageAppDir, 'package.json'),
    `${JSON.stringify(
      { name: pkg.name, version: pkg.version, description: pkg.description },
      null,
      2
    )}\n`,
    'utf8'
  )

  await copyFile(join(root, 'build', 'bank.db'), join(stageAppDir, 'bank.db'))
  await copyDir(join(root, 'build', 'audio'), join(stageAppDir, 'audio'))
  const asrDir = join(root, 'build', 'asr')
  if (existsSync(asrDir)) {
    await copyDir(asrDir, join(stageAppDir, 'asr'))
  } else {
    console.warn('[fpk] 未找到 build/asr 模型，语音识别在 NAS 上将不可用')
  }

  await stageNativeModules(join(stageAppDir, 'node_modules'))
  // 安装向导目录：应用没有配置项，保留空目录供 fnpack 校验
  await mkdir(join(stageDir, 'wizard'), { recursive: true })
}

async function ensureLinuxFnpack() {
  if (existsSync(linuxFnpackBin) && (await stat(linuxFnpackBin)).size > 1024) return
  await mkdir(fnpackDir, { recursive: true })
  await download(
    `https://static2.fnnas.com/fnpack/fnpack-${FNPACK_VERSION}-linux-amd64`,
    linuxFnpackBin,
    `fnpack ${FNPACK_VERSION}（Linux x86_64）`
  )
}

async function ensureFnpack() {
  if (existsSync(hostFnpackBin)) return
  if (process.platform !== 'win32') {
    throw new Error('未找到 fnpack，请安装 fnpack 或通过 FNPACK_BIN 指定路径')
  }
  await mkdir(fnpackDir, { recursive: true })
  await download(
    `https://static2.fnnas.com/fnpack/fnpack-${FNPACK_VERSION}-windows-amd64`,
    hostFnpackBin,
    `fnpack ${FNPACK_VERSION}`
  )
}

function canUseWsl() {
  if (process.platform !== 'win32' || process.env.FNPACK_USE_WSL === '0') return false
  if (process.env.FNPACK_BIN) return false
  const probe = spawnSync('wsl.exe', ['-e', 'bash', '-c', 'true'], { stdio: 'ignore' })
  return !probe.error && probe.status === 0
}

function toWslPath(file) {
  const match = /^([A-Za-z]):[\\/](.*)$/.exec(file)
  if (!match) return file.replace(/\\/g, '/')
  return `/mnt/${match[1].toLowerCase()}/${match[2].replace(/\\/g, '/')}`
}

function shellQuote(value) {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

function findPython() {
  const candidates = [
    process.env.PYTHON,
    process.platform === 'win32' ? 'python' : 'python3',
    'python3',
    'python'
  ].filter(Boolean)
  for (const candidate of candidates) {
    const probe = spawnSync(candidate, ['--version'], { stdio: 'ignore' })
    if (!probe.error && probe.status === 0) return candidate
  }
  throw new Error('需要 Python 3 来规范化 fpk 归档，请安装 python3 或设置 PYTHON')
}

// Windows 检出可能把模板文本转成 CRLF，打包前统一为 LF，避免 Linux 上执行脚本失败
async function normalizeLf(...relatives) {
  for (const relative of relatives) {
    const file = join(stageDir, relative)
    if (!existsSync(file)) continue
    const text = await readFile(file, 'utf8')
    const normalized = text.replace(/\r\n/g, '\n')
    if (normalized !== text) await writeFile(file, normalized, 'utf8')
  }
}

async function normalizeTemplateLineEndings() {
  const cmdFiles = (await readdir(join(stageDir, 'cmd'))).map((name) => join('cmd', name))
  await normalizeLf(
    'manifest',
    'config/privilege',
    'config/resource',
    'app/ui/config',
    ...cmdFiles
  )
}

async function pack() {
  await mkdir(distDir, { recursive: true })
  await rm(outFile, { force: true })
  if (canUseWsl()) {
    // Linux 版 fnpack 保留 WSL 当前用户的属主信息，与参考的 mys 包一致
    await ensureLinuxFnpack()
    console.log('[fpk] 使用 WSL 中的 Linux 版 fnpack 打包...')
    const script =
      `chmod +x ${shellQuote(toWslPath(linuxFnpackBin))} && ` +
      `cd ${shellQuote(toWslPath(distDir))} && ` +
      `${shellQuote(toWslPath(linuxFnpackBin))} build --nosign --directory ${shellQuote(toWslPath(stageDir))}`
    run('wsl.exe', ['-e', 'bash', '-c', script])
  } else {
    await ensureFnpack()
    run(hostFnpackBin, ['build', '--nosign', '--directory', stageDir], { cwd: distDir })
  }

  const candidates = [
    join(distDir, `${APP_NAME}.fpk`),
    join(root, `${APP_NAME}.fpk`),
    join(stageDir, '..', `${APP_NAME}.fpk`),
    join(stageDir, `${APP_NAME}.fpk`)
  ]
  if (existsSync(candidates[0])) return
  const produced = candidates.slice(1).find((candidate) => existsSync(candidate))
  if (!produced) throw new Error(`fnpack 已完成但未找到生成的 ${APP_NAME}.fpk`)
  await cp(produced, outFile)
  await rm(produced, { force: true })
}

async function normalizeFpk() {
  const python = findPython()
  const script = join(root, 'scripts', 'fix-fnos-fpk.py')
  console.log('[fpk] 规范化归档权限、属主、换行与 manifest checksum...')
  run(python, [script, outFile])
}

async function main() {
  const started = Date.now()
  const pkg = await readJson(join(root, 'package.json'))
  await buildArtifacts()

  for (const required of [
    join(root, 'out', 'renderer', 'index.html'),
    join(root, 'out-server', 'server.cjs')
  ]) {
    if (!existsSync(required)) throw new Error(`缺少构建产物：${required}`)
  }

  await checkpointBank()

  console.log('[fpk] 组装暂存目录...')
  await rm(stageDir, { recursive: true, force: true })
  await mkdir(dirname(stageDir), { recursive: true })
  await cp(templateDir, stageDir, { recursive: true })

  // 版本号以 package.json 为准，staging 内同步写回 manifest（保持与 mys 一致的对齐格式）
  const manifestPath = join(stageDir, 'manifest')
  let manifest = await readFile(manifestPath, 'utf8')
  if (/^version\s*=/m.test(manifest)) {
    manifest = manifest.replace(/^version\s*=.*$/m, `${'version'.padEnd(21)} = ${pkg.version}`)
  }
  await writeFile(manifestPath, manifest, 'utf8')
  await normalizeTemplateLineEndings()

  const stageAppDir = join(stageDir, 'app')
  await stageApp(stageAppDir, pkg)

  console.log('[fpk] 调用 fnpack 打包...')
  await pack()
  await normalizeFpk()

  const info = await stat(outFile)
  console.log(
    `[fpk] 完成：${outFile}（${(info.size / 1024 / 1024).toFixed(1)} MB，用时 ${((Date.now() - started) / 1000).toFixed(1)}s）`
  )
}

main().catch((error) => {
  console.error(`[fpk] 构建失败：${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
})
