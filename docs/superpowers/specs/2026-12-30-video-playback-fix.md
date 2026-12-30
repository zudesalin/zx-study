# 学生端视频播放失败修复（0.1.10）

日期：2026-12-30

## 背景

0.1.9 中家长端通过抖音链接成功下载了 `videos/51196812-....mp4`（ffprobe：H.264 High / yuv420p 1280x720 + AAC LC，moov 在前，31,953,936 字节，时长 353.4s），`study-platform.db` 中 `mime_type=video/mp4`；在 NAS 通过 unix socket 直接请求 `api/video/2/stream?t=...` 的 GET/Range/HEAD 均正常（206/200、Content-Range/Content-Type 正确）。但学生端播放页报错「当前设备不支持该视频格式或编码（MOV/HEVC 常见）」。

## 定位与修复

1. **播放地址解析（主因）**
   - 服务端 `video:play` 返回相对地址 `api/video/<id>/stream?t=...`；播放页直接把该字符串绑定到 `<video :src>`。当飞牛网关 iframe 的文档路径是 `/app/zxstudy`（无尾斜杠）或其它带目录前缀的路径时，相对地址会被解析成 `/app/api/video/...`（缺少 `/app/zxstudy` 前缀），网关返回 404/HTML，`<video>` 触发 `MEDIA_ERR_SRC_NOT_SUPPORTED`（code 4），旧逻辑把它误判为 MOV/HEVC 编码问题。
   - 新增 `resolvePlaybackSrc(rawSrc, pathname)`（`src/utils/api-url.ts`）：带协议地址（`http(s):`/`zxvideo:`/`blob:`）原样保留，其余通过 `resolveApiPath` 按 `window.location.pathname` 解析，兼容 `/app/zxstudy`、`/app/zxstudy/`、`/app/zxstudy/index.html` 与根路径 `/`，并保留查询串里的播放令牌。
2. **准确错误提示与日志**
   - 新增 `src/utils/video-playback.ts`：按 MediaError code/message、`networkState`、`readyState` 以及失败后对播放地址的 HEAD/GET Range 探测结果（HTTP 状态、Content-Type、Accept-Ranges、Content-Length）生成提示：
     - 403/401 → 播放凭证无效或已过期，提示点击「重新加载视频」重新获取播放地址；
     - 404/410 → 视频不存在或文件缺失；
     - 200 但 Content-Type 非 `video/*`（如 `text/html` 网关登录页）→ 播放地址返回的不是视频，可能被网关拦截；
     - `MEDIA_ERR_NETWORK`/探测失败 → 网络加载失败；
     - `MEDIA_ERR_DECODE` → 解码失败（才提示文件损坏或 HEVC 等编码不支持）；
     - `MEDIA_ERR_SRC_NOT_SUPPORTED` 且地址正常返回 `video/*` → 才提示格式/编码不受支持。
   - 播放页错误框提供「重新加载视频」按钮（重新调用 `video:play` 获取新令牌）。
   - 浏览器控制台输出 `[video-player]` 日志：开始加载（含原始/解析后地址与页面路径，令牌打码）、元数据加载（时长/分辨率/readyState/networkState）、播放地址探测结果、`播放失败`（MediaError code/name/message、networkState、readyState）与 `播放失败诊断`。
3. **服务端流式日志**
   - `server/index.ts` 新增 `[video-stream]` 日志：每个播放令牌首次请求记录 id、方法、Range、状态码、MIME、UA；无效令牌、下架/缺失、416 等异常始终记录，便于在 `app.log` 核对网关是否把 Range/令牌正确转发。
4. **iOS / 飞牛内嵌页兼容**
   - `<video>` 保留 `controls playsinline webkit-playsinline`，补充 `x5-playsinline="true"`、`x5-video-player-type="h5-page"`；服务端继续返回 `Accept-Ranges: bytes`、206 `Content-Range`、`HEAD` 200、`Content-Type: video/mp4` 且文件 moov 位于 mdat 前，适合 iOS Safari 边下边播。
5. **源文件编码确认**
   - 抖音下载文件为 H.264 High/yuv420p + AAC LC，Chrome 与 iOS 均原生支持，无需转码；用户此前上传的「四上期末总复习」为 H.264 High 1080p + HE-AACv2，视频解码正常，HE-AACv2 在 iOS/Safari 支持，个别 Android WebView/旧版 Chrome 对 HE-AACv2 音频支持有限，如仅音频异常建议转 AAC LC 或 MP4 后重传（本次播放失败提示已按真实错误原因区分，不会误报编码）。

## 验证

- 单元测试：`resolvePlaybackSrc` 各路径场景、`describePlaybackError` 的 403/404/HTML/网络/解码/中止等分支；HTTP 测试校验 206/HEAD/Range 及 `[video-stream]` 日志。
- 浏览器验证（Chrome + 真实 H.264 High yuv420p + AAC MP4，CDP 拦截模拟网关 Range/HEAD）：
  - 文档路径为 `/app/zxstudy`（无尾斜杠）与 `/app/zxstudy/` 均请求 `/app/zxstudy/api/video/2/stream?t=...`，未出现 `/app/api/...` 错误请求；
  - `<video>` 成功加载元数据（duration≈3s、640x360）并实际播放推进；
  - 403 过期令牌提示准确、点击「重新加载视频」获取新令牌后成功播放；
  - 网关返回 HTML 200 时提示「不是视频」，403/404/网络失败均给出对应中文原因，不再误报 MOV/HEVC。
