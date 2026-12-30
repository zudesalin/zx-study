# 正贤学习平台 fnOS fpk 与 Web 化设计

日期：2026-12-30
状态：已批准（主人通过协调者拍板方案 A）

## 意图

把 Electron 桌面应用 zx-study 以飞牛 fnOS 原生 `.fpk` 应用包交付：NAS 无桌面环境，因此把主进程业务能力服务化为一个本机 Node HTTP 服务，浏览器（电脑、iPad、手机）通过 NAS 的固定端口访问；Electron 桌面版继续保留、行为不变。同步补齐 iPad/手机响应式与触控适配。

## 目标与非目标

- 目标：原生 fpk（不依赖 Docker），`install_dep_apps=nodejs_v22`，x86_64，端口直连（默认 3867），本地调试包（`fnpack build --nosign`）；离线 SQLite（题库库与用户库）保留；Web 模式数据存 `TRIM_PKGVAR`。
- 目标：手机端学习主流程优先可用（选账号、首页、练习、考试、错题本、统计、激励/玩法、汉字、英语听力）；题库管理、导入、手动组卷、打印设置以桌面或横屏为主，但页面不横向溢出。
- 非目标：Docker 封装、统一网关/NAS 登录态接入、arm64、应用签名与上架、Web 端服务端生成 PDF。

## 主人已定取舍

1. 方案 A：Web 服务化 + 原生 fpk，无 Docker。
2. 仅 x86_64，端口直连；先出本地调试包，不签名。
3. 手机端学习主流程优先，管理/打印类桌面或横屏为主。
4. 网页打印降级为浏览器打印 / 浏览器另存为 PDF；无服务端 `printToPDF`、无分页预览图、无批量导出目录对话框。
5. 新功能分支开发（`feat/fnos-fpk`）。

## 架构

### 1. 平台适配层（`electron/platform.ts`）

- Electron 启动时由 `main.ts` 用 `app.getPath('userData')`、`app.isPackaged`、`process.resourcesPath`、`app.getAppPath()` 初始化。
- 服务端启动时由环境变量初始化：`STUDY_DATA_DIR`（`TRIM_PKGVAR`）、`STUDY_RESOURCES_DIR`（`TRIM_APPDEST/app`：`bank.db`、`audio/`、`asr/`、`node_modules/hanzi-writer-data`）、`STUDY_APP_ROOT`。
- 移除 `db/connection.ts`、`character.repo.ts`、`print/document.ts`、`asr.ts`、`audio-library.ts` 对 `electron` 的直接依赖；`__dirname` 等不改。

### 2. IPC 注册表与两个适配器

- `electron/ipc.ts` 不再 import `ipcMain`：`registerIpcHandlers(bind)` 接收 `(channel, wireHandler) => void`，`handle()` 继续完成参数校验、成功信封 `{code:200,message:'成功',data}` 与错误映射（ValidationError → 400，其余 → 500）。
- Electron 适配器在 `main.ts`：`ipcMain.handle(channel, (_e, payload) => handler(payload ?? {}))`。
- 服务端适配器：`Map<channel, wireHandler>`，`POST /api/invoke` 查表调用；非法通道返回 403 信封。注册表与静态路由同时支持飞牛统一网关前缀（`/app/zxstudy`），剥离前缀后按根路径处理。

### 3. 打印服务桥接

- `electron/print/core.ts`：从原 `service.ts` 抽出 `normalizeOptions`、`normalizeRequest`、`defaultFileName`、`pdfPageCount` 等纯函数。
- `electron/print/registry.ts`：`PrintService` 接口与 `setPrintService/getPrintService`。
- `electron/print/service.ts`：原 Electron 实现（隐藏窗口 + `printToPDF` + 系统对话框），注册为 Electron 打印服务。
- `server/print.web.ts`：Web 打印服务：`buildDocument` 与原实现共用 `buildPrintDocument`；`previewRequest` 创建内存任务返回 token；`getPayload` 返回文档；`markReady` 写入试卷作品集（每任务一次）；`previewPdf/saveRequest/saveJob/printRequest/saveBatch` 返回明确的中文降级错误。

### 4. Node HTTP 服务（`server/`）

- 入口 `server/index.ts`：初始化平台层、注册 Web 打印服务与全部 IPC 通道、`initDb()`；本地/TCP 模式监听 `STUDY_HOST`（默认 `0.0.0.0`）与 `STUDY_PORT`（默认 `3867`），fnOS 模式监听 `STUDY_SOCKET`（`SOCKET_PATH`，默认 `${TRIM_APPDEST}/app.sock`）并剥离 `STUDY_GATEWAY_PREFIX`（`GATEWAY_PREFIX`，默认 `/app/zxstudy`）；SIGTERM/SIGINT 优雅关闭数据库并清理 Socket。
- 路由（前缀剥离后）：
  - `POST /api/invoke`：`{channel, payload}` → IPC 信封；JSON 上限 64MB（ASR 音频、导入数据）。
  - `GET /api/health`：`{ok, version}`。
  - 其余 GET：托管 `STUDY_RENDERER_DIR`（`out/renderer`）静态文件，防目录穿越，带 hash 的 `/assets/*` 长缓存，`index.html` 不缓存；不带尾斜杠的网关前缀 302 到带斜杠地址，保证相对资源与 API 路径可用。
- 构建：esbuild 打成单文件 CJS，`better-sqlite3` 与 `sherpa-onnx-node` external。

### 5. 渲染层 Web 适配

- `src/api/client.ts`：无 `window.studyAPI` 时改用相对路径 `fetch('api/invoke')`，兼容统一网关前缀与本地根路径；导出 `isDesktop` 供界面分支使用。
- Web 打印流程：`PrintDialog` 的预览/保存 PDF/直接打印统一改为“新建打印任务（`print:preview` 得到 token）→ 新标签打开 `#/print?token=...`”；`PrintView` 在 Web 模式下不请求分页预览，提供“打印 / 另存为 PDF”按钮调用 `window.print()`，`autoprint=1` 时自动弹出打印；`print:ready` 记为作品集。`PaperEditorView` 批量导出在 Web 模式禁用并提示。
- 标题栏窗口按钮仅在 Electron 显示（`window.studyAPI?.window` 存在时）；Web 模式增加移动端菜单按钮。
- `index.html` 增加 `viewport-fit=cover`。

### 6. iPad / 手机响应式

- 断点：≥1024 桌面壳（固定 220px 侧栏）；<1024（iPad 竖屏、手机横竖屏）侧栏改为抽屉 + 遮罩，标题栏显示菜单按钮；<600 手机紧凑布局。
- 安全区：`viewport-fit=cover` + `env(safe-area-inset-*)`；使用 `100dvh` 适配移动浏览器地址栏。
- 触控：按钮/导航项最小点击区域 40px；拖拽类题型保证触控事件可用；输入框字号避免 iOS 自动放大（≥16px 或按组件处理）。
- 全局 `src/styles/responsive.css` 处理页面内边距、栅格降列、表格横向滚动、弹窗接近全屏、纸质打印页缩放等；重点视图单独修补（首页、练习设置/答题/结果、考试、错题本、统计、激励/玩法、汉字、英语听力、线下学习）。
- 验证视口：1360×860 桌面、820×1180 与 1180×820 iPad 横竖屏、390×844 与 844×390 手机横竖屏；确认无横向溢出、导航可达、主流程可完成。

### 7. fpk 包

```
fpk/zxstudy/
├─ manifest            # appname=zxstudy, version, platform=x86, 对齐格式同 mys；
│                      # install_dep_apps=nodejs_v22, desktop_uidir=ui, desktop_applaunchname=zxstudy.main
├─ ICON.PNG / ICON_256.PNG
├─ config/privilege    # run-as=package, username/groupname=zxstudy
├─ config/resource     # {}
├─ cmd/                # main(start/stop/status，含僵尸进程检测与就绪等待) + install/upgrade/uninstall/config 钩子
├─ app/ui/config       # 桌面入口 zxstudy.main, type=iframe, gatewayPrefix=/app/zxstudy, gatewaySocket=app.sock, url=/app/zxstudy
└─ app/ui/images/icon_64.png, icon_256.png
```

- 构建脚本 `scripts/build-fpk.mjs`：`electron-vite build` 产物 + esbuild 服务端 bundle + 下载 Linux x64 `better-sqlite3`/`sherpa-onnx-linux-x64` + 复制 `build/bank.db`、`build/audio`、`hanzi-writer-data`、可选 `build/asr`，装配到临时暂存目录，调用 `fnpack build --nosign`（Windows 优先用 WSL 的 Linux 版）生成 `dist-fpk/zxstudy.fpk`，再由 `scripts/fix-fnos-fpk.py` 统一归档权限/换行并刷新 manifest `checksum`（md5(app.tgz)）。
- `cmd/main` 启动：`export PATH=/var/apps/nodejs_v22/target/bin:$PATH`，解析 `/var/apps/nodejs_v22/target/bin/node` 或 PATH 中的 `node`，启动 `node "$TRIM_APPDEST/server.cjs"`，传入 `STUDY_DATA_DIR="$TRIM_PKGVAR"`、`STUDY_RESOURCES_DIR="$TRIM_APPDEST"`、`STUDY_RENDERER_DIR="$TRIM_APPDEST/renderer"`、`SOCKET_PATH="$TRIM_APPDEST/app.sock"`、`GATEWAY_PREFIX="/app/zxstudy"`；等待 Socket 就绪，失败时把日志尾部写入 `$TRIM_TEMP_LOGFILE`；日志写 `$TRIM_PKGVAR/app.log`，PID 写 `$TRIM_PKGVAR/app.pid`；`status` 依据 PID 存活返回 0/3。

## 风险与限制

- 无真实 fnOS 设备：仅能在 Docker（node:22）中模拟 `TRIM_*` 环境验证服务与脚本，并用 `unzip`/`tar` 校验 fpk 结构与 `fnpack` 打包结果；真实安装需主人在设备上验证。
- `sherpa-onnx-node` Linux 预编译是否可用待构建时确认；不可用则 ASR 不可用并自动降级（前端已有分支），不影响打包。
- Edge TTS 与部分外部资源依赖 NAS 外网访问；离线时英语听力走随包发音库，中文朗读可能失败。
- Web 模式无服务端 PDF 生成；打印效果依赖浏览器打印引擎与 `print.css`。
