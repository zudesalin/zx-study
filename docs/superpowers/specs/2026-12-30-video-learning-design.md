# 视频上传与学习模块设计

日期：2026-12-30
状态：已按主人拍板结论定稿（管理端为“家长管理”独立入口；默认管理密码 329216；MP4/WebM，上限 2GB；学生端按年级 + 上册/下册 + 学科筛选；本期只做视频模块）。

## 意图

在正贤学习平台中新增“视频学习”模块：家长（管理端）上传按年级、上/下册、学科组织的视频；学生在桌面 Electron、iPad、手机浏览器上观看并记录学习进度。UI 按主人确认的效果图实现。

## 目标与非目标

- 目标：学生端“视频学习”列表 + 播放页；家长管理独立路由 `#/admin/videos`（密码登录、上传、编辑、排序、上下架、删除、修改密码）；视频文件在本机/ NAS 数据目录；进度跨设备按孩子账号共享；桌面 Electron 与 Web/fpk 两种形态可用。
- 非目标：服务端转码、断点续传、封面图上传、视频与题库关联、题库教材对齐改造、云同步。

## 核心决策（主人已拍板）

1. 管理端：学生端只显示“🔒 家长管理”按钮，进入独立路由 `#/admin/videos`；默认密码 `329216`（加盐哈希存用户库 `app_setting`，可修改；连续失败 5 次锁定 1 分钟；令牌 30 分钟滑动过期，内存保存）。
2. 格式：MP4（H.264/AAC）、MOV、M4V（iPhone 相册视频常见）与 WebM；单文件默认上限 2GB（`STUDY_VIDEO_MAX_MB` 可调）；客户端与服务端都校验大小、扩展名与文件魔数（ISO BMFF `ftyp` / WebM EBML）；MOV/M4V 按原格式保存并以 `video/quicktime` / `video/x-m4v` 流式播放，设备无法解码时提示家长在手机相册导出为 MP4；中文明确报错。
3. 学生端：默认当前孩子年级、可切年级；上册/下册分段页签；学科筛选（全部/语文/数学/英语）；只显示已上架且文件存在的视频；卡片含 16:9 占位缩略区（按学科渐变）、标题、学科标签、册次、时长、进度条、状态。
4. 播放页：返回按钮、16:9 原生 `<video controls playsinline>`、标题与学科/册次/时长、上次进度/继续播放提示、右侧同册同学科视频列表；进度每 5 秒及暂停/结束/隐藏页面时上报；完成阈值 90%（或距结尾 ≤5 秒）。
5. 存储：元数据与进度在用户库 `study-platform.db` 新表 `video` / `video_progress` / `app_setting`（自动建表，升级不丢）；文件在 `getUserDataDir()/videos/`：桌面为 Electron userData，Web/fpk 为 `TRIM_PKGVAR`；随机 UUID 文件名，临时 `.part` 写完再原子改名；不打包进 fpk。
6. 上传：Web 走流式 `POST /api/video/:id/file?filename=...`（`X-Admin-Token` 请求头与 `token` 查询参数同时携带，服务端优先读请求头并兼容查询参数；服务端同时兼容 `PUT`；改 POST 是为了兼容飞牛统一网关可能只放行 GET/POST 的限制）；上传路径按当前页面目录解析（兼容 `/app/zxstudy` 网关前缀无尾斜杠场景）；文件选择采用视觉隐藏但保留渲染的 `<input type=file accept="video/*">`（不是 `display:none`，兼容 iOS Safari 对 `input.click()` 的限制）加可见按钮/虚线区域调用 `input.click()`（飞牛手机端 WebView 对透明覆盖的原生 file input 不响应点击，透明覆盖方案在 0.1.6 回退）；`change` 事件收到空文件或不支持的类型时在页面底部和文件区域给出明确提示；错误与进度固定显示在弹窗底部，校验与上传失败同时输出 `[video-admin]` / `[video-upload]` 浏览器控制台日志；XHR 网络异常时用 fetch 重试一次；服务端在 `app.log` 记录 `[video-upload]` 上传开始/完成/失败与 `[api]` 上传链路通道日志。桌面 Electron 通过 `webUtils.getPathForFile` 取路径后主进程复制导入（`video:admin-import`，服务端为拒绝桩）。
7. 播放流：Web `GET /api/video/:id/stream?t=<playToken>` 支持 Range/HEAD（206/416）；桌面注册自定义协议 `zxvideo://video/<id>?t=<playToken>`，共用 Range 流逻辑；`index.html` CSP `media-src` 增加 `zxvideo:`。
8. 响应式：桌面侧栏 + 底部“家长管理”；手机（<640px）增加底部导航（首页/视频学习/玩法/更多），抽屉内同样有“家长管理”；学生卡片 3 列 >980、2 列 641–980、1 列 ≤640；管理端表格桌面、手机卡片/横向滚动；播放页双栏 >980，窄屏上下堆叠。

## 数据表（study-platform.db）

```sql
CREATE TABLE IF NOT EXISTS video (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  subject_id INTEGER NOT NULL,
  grade INTEGER NOT NULL CHECK(grade BETWEEN 1 AND 6),
  term TEXT NOT NULL CHECK(term IN ('first','second')),
  sort INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('published','draft')),
  description TEXT,
  file_name TEXT,
  original_name TEXT,
  mime_type TEXT,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  duration_sec REAL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_video_org ON video(grade, term, subject_id, sort, id);
CREATE TABLE IF NOT EXISTS video_progress (
  user_id INTEGER NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  video_id INTEGER NOT NULL REFERENCES video(id) ON DELETE CASCADE,
  position_sec REAL NOT NULL DEFAULT 0,
  duration_sec REAL,
  completed INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  PRIMARY KEY (user_id, video_id)
);
CREATE TABLE IF NOT EXISTS app_setting (key TEXT PRIMARY KEY, value TEXT NOT NULL);
```

## 分层与文件

- 共享：`shared/video.ts`（类型、常量）、`shared/ipc.ts`（新增通道）、`shared/validators.ts`、`shared/types.ts`（`StudyApi.getPathForFile`）。
- 后端：`electron/video/storage.ts`（路径、上限配置、魔数校验、Range 解析）、`electron/video/auth.ts`（密码哈希、失败锁定、令牌）、`electron/video/play-token.ts`、`electron/video/importer.ts`（提交临时文件）、`electron/video/transfer.ts` + `transfer.electron.ts`（桌面复制导入服务注册表）、`electron/video/protocol.ts`（zxvideo 协议）、`electron/db/repositories/video.repo.ts`、`electron/ipc.ts`、`electron/main.ts`、`electron/preload.ts`、`server/index.ts`。
- 前端：`src/views/video/VideoListView.vue`、`src/views/video/VideoPlayerView.vue`、`src/views/admin/VideoAdminView.vue`、`src/components/layout/MobileBottomNav.vue`、`src/components/layout/AppLayout.vue`、`AppSidebar.vue`、`UserGateView.vue`、`src/router/index.ts`、`src/api/index.ts`、`src/utils/video.ts`、`index.html`。
- 测试：`scripts/video-tests.ts`（核心逻辑 + 仓库 + 鉴权 + HTTP 集成），`package.json` 增加 `test:video`。

## 错误与边界

- 上传无/错管理令牌 → 401；超限 → 413；格式/魔数不符 → 400；重复上传 → 400；空间不足/写文件失败 → 500 中文提示；上传中断清理 `.part`。
- 学生播放草稿/不存在/文件缺失视频 → 明确中文错误；播放令牌无效 → 403。
- 管理端删除同时删文件并级联删进度；替换/重新上传清空该视频进度。
- 编辑元数据不移动文件。
