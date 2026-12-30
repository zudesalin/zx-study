# fnOS fpk 与 Web 化实施计划

对应设计：`docs/superpowers/specs/2026-12-30-fnos-fpk-web-design.md`

1. **平台适配层**
   - 新增 `electron/platform.ts`：`initPlatform`、`getUserDataDir`、`getResourcesDir`、`getAppRootDir`。
   - 改造 `electron/db/connection.ts`、`electron/db/repositories/character.repo.ts`、`electron/print/document.ts`、`electron/asr.ts`、`electron/audio-library.ts`。
   - `electron/main.ts` 启动时初始化 Electron 平台路径。
   - 验证：`npm run typecheck`。

2. **IPC 注册表 + 打印桥接**
   - 新增 `electron/print/core.ts`（纯函数）、`electron/print/registry.ts`（接口/注入）。
   - 改造 `electron/ipc.ts`：`registerIpcHandlers(bind)`，打印调用走 `getPrintService()`。
   - 改造 `electron/print/service.ts`：import core，组装并导出 Electron 打印服务；`main.ts` 注册。
   - 验证：`tsc -p tsconfig.node.json`。

3. **Node HTTP 服务**
   - 新增 `server/print.web.ts`、`server/index.ts`。
   - `package.json` 的 `server:build`：esbuild bundle → `out-server/server.cjs`。
   - 验证：本地以 Electron-as-Node 启动（Windows），`curl /api/health`、`/api/invoke user:list` 等。

4. **渲染层 Web 适配**
   - `src/api/client.ts`：fetch 回退 + `isDesktop`。
   - `src/components/print/PrintDialog.vue`、`src/views/print/PrintView.vue`、`src/views/print/PaperEditorView.vue`：Web 打印/禁用批量导出。
   - `src/components/layout/AppTitleBar.vue`：Web 模式隐藏窗口按钮、加菜单按钮。
   - 验证：浏览器端到端打印页打开、可触发打印（stub window.print 验证调用）。

5. **响应式与触控**
   - 新增 `src/styles/responsive.css` 并接入 `src/main.ts`。
   - `AppLayout.vue`/`AppSidebar.vue`/`AppTitleBar.vue`：抽屉式侧栏、遮罩、路由切换关闭、安全区。
   - 逐页修补与验证（Playwright 截图 + 溢出检测 + 主流程点击）。

6. **fpk 模板与构建**
   - 新增 `fpk/zxstudy/` 模板（manifest 对齐 mys 格式、cmd 生命周期脚本、统一网关 iframe 入口、config、图标）。
   - 新增 `scripts/build-fpk.mjs`：下载 Linux x64 原生依赖（npmmirror 的 `better-sqlite3` Node 22 预编译包、`sherpa-onnx-linux-x64`）、装配暂存目录、调用 fnpack `build --nosign`（Windows 优先用 WSL 的 Linux 版 fnpack）。
   - 新增 `scripts/fix-fnos-fpk.py`：参照 mys `tools/fix_fnos_fpk.py` 把 `cmd/*` 与目录设为 0755、其余文件 0644、manifest 转 LF 并写入 `checksum=md5(app.tgz)`，支持 `--check` 校验。
   - 输出 `dist-fpk/zxstudy.fpk`；在 WSL 的 Linux Node 22 中按 `cmd/main` 环境模拟安装、启动 Unix Socket 网关服务并验证接口、原生模块与静态页面；对照 mys 参考包校验权限、属主、结构与 manifest。

7. **文档与收尾**
   - README 增补 fnOS/Web 运行与打包说明；`.gitignore` 忽略 `out-server/`、`dist-fpk/`、`.data-web/` 等。
   - 运行 `npm run typecheck`、`npm run lint`、`npm run build`、`npm test`；浏览器回归记录；提交分支；清理临时文件；`worker_done` 回报。
