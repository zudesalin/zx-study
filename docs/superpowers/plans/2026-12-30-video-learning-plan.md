# 视频上传与学习模块 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为 zx-study 增加按年级/上-下册/学科组织的视频上传与学习模块，覆盖桌面 Electron 与 Web/fpk 双形态。

**Architecture:** 元数据与进度存 `study-platform.db`（新增 `video`/`video_progress`/`app_setting`），文件存 `getUserDataDir()/videos`；Web 走流式 POST（兼容 PUT）上传与 Range GET 播放，桌面走主进程文件复制与 `zxvideo://` 自定义协议；管理端为独立公开路由 `#/admin/videos` + 独立密码令牌，学生端新增列表页与播放页。

**Tech Stack:** Electron 44、Vue 3、TypeScript、PrimeVue 4、better-sqlite3、zod、Node `http`/`fs`；测试用 esbuild 打包 + Electron Node 运行。

**Spec:** `docs/superpowers/specs/2026-12-30-video-learning-design.md`

## Global Constraints

- 默认管理密码 `329216`；5 次失败锁定 1 分钟；令牌 30 分钟；密码存加盐哈希。
- MP4（H.264/AAC）+ WebM；默认上限 2GB（`STUDY_VIDEO_MAX_MB`，测试可用 `STUDY_VIDEO_MAX_BYTES`）；客户端/服务端双重校验大小与魔数。
- 视频文件不放入 fpk、不写入 bank.db；数据目录沿用 `getUserDataDir()`（Web/fpk = `TRIM_PKGVAR`）。
- 学生端仅见“视频学习”与“🔒 家长管理”入口；只返回 `published` 且 `file_name` 非空的视频。
- 版本号升至 `0.1.4`（package.json，fpk manifest 构建时同步）。

## Review Focus

- Range 请求边界（`bytes=0-`、`bytes=-N`、越界、非法）必须返回正确 206/416，iOS Safari 才能播放。
- 上传过程中断/超限必须清理 `.part`，不得留下半截文件或把未完成文件上架。
- 魔数校验必须拒绝“改后缀”的假视频，客户端与服务端判定一致。
- 管理令牌失效/错误密码锁定必须覆盖 IPC 与 HTTP 上传两条路径；学生端不得通过任何接口看到草稿视频。
- 手机 390px 与 iPad 820px 下无横向溢出，底部导航/抽屉/卡片/上传弹窗可操作。

## Tasks

- [ ] **Task 1: 共享类型、校验与 schema**
  - Create `shared/video.ts`；修改 `shared/ipc.ts`、`shared/validators.ts`、`shared/types.ts`、`electron/db/schema.ts`。
  - 测试：`video-tests.ts` 中 schema 建表、校验 schema 用例。
- [ ] **Task 2: 存储、魔数、Range、导入提交（纯函数 + 仓库）**
  - Create `electron/video/storage.ts`、`electron/video/importer.ts`、`electron/db/repositories/video.repo.ts`。
  - 测试：`parseRangeHeader`、`detectVideoFormat`/`validateVideoFileHeader`、CRUD、草稿过滤、进度完成阈值、删除级联。
- [ ] **Task 3: 管理鉴权 + 播放令牌**
  - Create `electron/video/auth.ts`、`electron/video/play-token.ts`。
  - 测试：默认密码 329216、加盐哈希、5 次失败锁定、改密、令牌过期/滑动、播放令牌绑定视频。
- [ ] **Task 4: IPC 通道 + 桌面协议 + 上传服务**
  - Create `electron/video/transfer.ts`、`transfer.electron.ts`、`protocol.ts`；修改 `electron/ipc.ts`、`electron/main.ts`、`electron/preload.ts`、`index.html`。
  - 测试：核心 handler 在临时库上跑通创建/上传提交/列表/进度/改密。
- [ ] **Task 5: HTTP 服务端路由**
  - 修改 `server/index.ts`：`PUT/ POST /api/video/:id/file`、`GET/HEAD /api/video/:id/stream`，超时放宽、上传清理。
  - 测试：集成测试启动 `out-server/server.cjs`，验证 401/413/400/200、Range 206/416、草稿不可见。
- [ ] **Task 6: 学生端 UI（列表 + 播放 + 移动底部导航 + 侧栏入口）**
  - Create `src/views/video/VideoListView.vue`、`src/views/video/VideoPlayerView.vue`、`src/components/layout/MobileBottomNav.vue`、`src/utils/video.ts`；修改 router、api、sidebar、layout、UserGate、i18n。
- [ ] **Task 7: 家长端 UI（登录、列表、筛选、上传/编辑/改密弹窗）**
  - Create `src/views/admin/VideoAdminView.vue`；扩展 `src/api/index.ts` 上传 XHR。
- [ ] **Task 8: 版本 0.1.4、构建、浏览器多视口验证与 fpk**
  - 修改 `package.json` 版本；`npm run typecheck`、`npm run test:video`、`npm test`、`npm run build`、`npm run server:build`；Web 服务器 + CDP 验证 1360×860、820×1180、390×844；启动 Electron 验证；`npm run fpk:build` 产出 `dist-fpk/zxstudy.fpk`。
