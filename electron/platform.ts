import { join } from 'node:path'

/**
 * 运行期路径适配层：Electron 主进程由 main.ts 用 app 路径初始化，
 * NAS Web 服务由 server/index.ts 用环境变量初始化，业务模块不再直接依赖 electron。
 */
export interface PlatformPaths {
  /** 用户数据目录（用户库 study-platform.db、题库副本、导出文件） */
  userDataDir: string
  /** 随应用分发的资源目录（bank.db、audio/、asr/） */
  resourcesDir: string
  /** 依赖目录根（含 node_modules/hanzi-writer-data） */
  appRootDir: string
}

let current: PlatformPaths | null = null

export function initPlatform(paths: PlatformPaths): void {
  current = { ...paths }
}

function requirePaths(): PlatformPaths {
  if (!current) throw new Error('平台路径尚未初始化')
  return current
}

export function getUserDataDir(): string {
  return requirePaths().userDataDir
}

export function getResourcesDir(): string {
  return requirePaths().resourcesDir
}

export function getAppRootDir(): string {
  return requirePaths().appRootDir
}

export function getBundledBankPath(): string {
  return join(requirePaths().resourcesDir, 'bank.db')
}

export function getBundledAudioDir(): string {
  return join(requirePaths().resourcesDir, 'audio')
}

export function getBundledAsrDir(): string {
  return join(requirePaths().resourcesDir, 'asr')
}

export function getHanziDataDir(): string {
  return join(requirePaths().appRootDir, 'node_modules', 'hanzi-writer-data')
}
