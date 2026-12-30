# 家长端抖音链接下载视频设计（0.1.9）

日期：2026-12-30
状态：已按主人确认的效果图实现（上传弹窗三来源页签：选择文件 / 抖音链接 / 引用 NAS 路径）。

## 目标

家长在「上传视频」弹窗选择「抖音链接」，粘贴抖音分享文本或链接（含 `v.douyin.com` / `z.douyin.com` 短链、`www.douyin.com/video/<id>`、分享页、`modal_id` 参数）后：

1. 自动展开短链并解析作品标题、作者、时长、大小；
2. 标题自动填入标题框（可修改），简介可选，年级/册次/学科/排序沿用表单；
3. 服务端（Web/fpk 与 Electron 主进程共用 IPC）下载 MP4 到 `videos/`（随机文件名、`.tmp/*.part` 流式写入后校验并原子改名），入库后立即可在学生端观看；
4. 下载过程可轮询进度、可取消；失败在弹窗内红框提示原因，并在浏览器控制台与 `app.log` 留痕。

## 实现选型：Node 直接解析页面（不打包 yt-dlp）

- 评估过随包带 yt-dlp（Linux + Windows 两个平台可执行文件约 +40~50 MB，且当前网络下 GitHub 不可达、需额外处理 glibc/权限，抖音 extractor 仍需登录 Cookie）。最终没有引入外部二进制，fpk 体积基本不变。
- 抖音分享页 `https://www.iesdouyin.com/share/video/<aweme_id>/` 使用 iPhone 移动 UA + `Referer: https://www.douyin.com/` 可直接拿到内嵌 `window._ROUTER_DATA`，其中 `videoInfoRes.item_list[0]` 包含 `desc`/`author.nickname`/`video.duration`/`video.play_addr` 等，无需登录 Cookie。
- 短链通过 Node `fetch`（`redirect: 'manual'`）逐跳读取 `Location`，从 `share/video/<id>` 提取作品 ID；`sslocal://`、`snssdk://` 或跳回首页视为失效短链。
- 视频地址优先级：
  1. 页面里显式不带 `playwm` 的 `play_addr*` / `bit_rate[].play_addr`（干净地址）；
  2. 将 `playwm` 替换为 `play` 得到的无水印地址；
  3. 以上探测（`Range: bytes=0-0` 校验可用并取大小）均失败时，回退到原始带水印/有画面地址，并记录回退标记并提示用户。
- 真实 demo 实测：`https://v.douyin.com/SuaHf0xlStY/`（作品 ID `7720613558367684709`）用上述 UA/Referer 与 `play` 无水印地址成功解析并下载：标题「四上数学第五单元想要得满分，快来看这里！ #四年级数学 #四年级上册数学 #小学数学知识点 #四年级 #小学数学」，时长 353.4 秒（05:53），文件大小 31,953,936 字节，`ftypisom` 有效 MP4；无需 yt-dlp 或额外 Cookie。

## 接口与数据

- 新 IPC 通道（Web 端经 `/api/invoke`，Electron 直接 IPC，均需家长令牌）：
  - `video:admin-douyin-resolve` `{ token, text }` → `{ info: DouyinVideoInfo }`
  - `video:admin-douyin-start` `{ token, text, input: VideoInput }` → `{ jobId }`
  - `video:admin-douyin-progress` `{ token, jobId }` → `DouyinDownloadProgress`
  - `video:admin-douyin-cancel` `{ token, jobId }` → `{ canceled }`
- 核心模块 `electron/video/douyin.ts`：链接提取（`shared/douyin.ts`）、短链展开、分享页解析、候选地址探测、Job 管理（内存任务，完成后保留 15 分钟）、流式下载、魔数/大小校验（与上传共用 `validateVideoFileHeader` 与 `STUDY_VIDEO_MAX_MB` 上限）、入库与清理。
- `video` 表新增 `origin`（`local`/`douyin`，默认 `local`）与 `author` 列，`migrateUserColumns` 自动 `ALTER TABLE` 兼容旧库；`source_type` 仍为 `file`，删除/播放/统计逻辑不变，列表按 `origin` 显示「抖音」标签和作者。
- 下载临时文件位于 `videos/.tmp/<uuid>.part`，完成后由 `commitImportedVideo` 校验并移入 `videos/<uuid>.mp4`；取消/失败会删除临时文件，不会留下空视频记录。

## 错误提示

- 链接无效/无抖音链接、短链失效、作品不存在或已删除、需要登录或私密作品、图文作品、抖音返回安全验证页、网络超时、下载失败（HTTP 403/404）、视频过大、非 MP4 文件等均返回明确中文提示。
- 进度轮询失败会提示原因；取消后显示“已取消下载”，可重新点击「解析并下载」。

## 前端（VideoAdminView）

- 三来源页签：选择文件 / 抖音链接 / 引用 NAS 路径；抖音面板含分享文本输入框 + 「粘贴」按钮（剪贴板不可用时提示手动长按粘贴）、解析卡片（封面占位、标题、作者、时长、约大小、「已解析到视频」徽标、无水印/回退说明）、红色错误框。
- 输入/粘贴含抖音链接的文本后 600ms 自动解析；标题为空或仍是上次自动填入值时自动替换，用户手改后不覆盖。
- 下载中底部固定进度条（百分比或不确定进度）与「取消下载」按钮；按钮在解析/下载中禁用，避免重复提交。
- 浏览器控制台输出 `[video-admin]` / `[video-upload]` 链路日志，服务端 `app.log` 记录 `[douyin]` 与 `[api]` 通道日志。
- 桌面与手机（360/390 宽度）均按效果图适配：页签等宽、解析卡片封面 96px、弹窗底部进度与操作按钮固定可见。

## 限制

- 仅支持抖音**视频**作品，图文作品会明确提示不支持。
- 抖音页面结构/风控随时可能变化；若返回安全验证或登录页会提示稍后重试，不会伪造成功。
- 无水印地址依赖抖音 `playwm`→`play` 规则；若失效会自动回退到有画面版本并提示可能带水印。
- 下载在单个 HTTP/IPC 进程中运行，不跨重启持久化任务；长时间无响应可取消重试。
