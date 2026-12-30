# AI 设置、批量修改题目与 AI 出题设计（0.1.12）

日期：2026-12-30

## 目标

家长端可配置 OpenAI 兼容接口（多套配置），并用 AI 批量修改题库题目或生成更难的题目；改动只写用户库（override/user），`bank.db` 保持只读，不把 API Key 写入日志、仓库或 fpk。

## AI 设置

- 路由 `#/admin/ai`（`AiSettingsView.vue`），复用家长管理默认密码 `329216` 与 `sessionStorage` 登录令牌；视频管理/题库管理/批量导入页顶部均有「AI 设置」入口。
- 配置模型：`{ id, name, baseUrl, apiKey, model, temperature, maxConcurrency, timeoutMs }`，支持保存多套、设为当前、编辑（API Key 留空保留原值）、删除、测试连接。
- 存储：`app_setting` 表 `ai_profiles`（JSON）与 `ai_active_profile_id`；仅保存在本机 `study-platform.db`，不进入 `bank.db`、仓库或 fpk。
- API Key 安全：接口只返回 `apiKeyMasked`（前 3 后 4，中间 `••••`）与 `hasApiKey`，永不返回原文；界面输入框 `type=password`，保存后清空；日志 `[ai]` 只输出模型、URL、耗时、状态与掩码 Key，不输出 Authorization/请求头/API Key。
- Base URL 兼容：支持填基础地址（自动补 `/v1/chat/completions`，或对 `/v3`、`/v4` 等版本路径补 `/chat/completions`）与完整 `/chat/completions` 地址。示例：DeepSeek `https://api.deepseek.com` + `deepseek-chat`；豆包 `https://ark.cn-beijing.volces.com/api/v3` + 方舟模型/接入点；OpenAI `https://api.openai.com/v1` + `gpt-4o-mini`。
- 测试连接：使用已保存配置或未保存草稿调用 `/chat/completions`，返回成功/耗时/模型或明确中文错误（401/403 鉴权失败、404 地址不存在、429 限流/额度不足、400/422 参数错误、5xx 服务不可用、超时、网络连接失败、非 JSON 响应、返回为空）。
- 请求默认超时 60s（5-600s 可调）、最大并发 2（1-8 可调）、temperature 默认 0.3（0-2 可调）。

## AI 批量修改

- 题库管理新增复选框（当前页全选）与「按当前筛选全选（最多 100 题）」（`question:admin-ids`，返回筛选命中 id 与总数）。
- 弹窗支持 5 个快捷选项（提高难度/降低难度/换成更难的综合题/补充并改写解析/统一格式）+ 自然语言补充要求 + 每批题量 3/5/8/10（默认 5，后端限制 1-10），按批向 AI 发送，并发受 `maxConcurrency` 限制；单次最多修改 100 题。
- 提示词要求严格 JSON `{items:[{id,type,difficulty,stem,options,answer,solution}]}`，并附带涉及题型的答案格式说明；后端逐题校验答案格式、`normalizeQuestionOptions` 与 `validateQuestionContent`，必须带解析。
- 预览：返回 `original`（原题快照）与 `modified`（NewQuestion，`source='AI 修改'`），前端逐题显示原题→新题 diff（题型/难度、题干、选项、答案、解析）及错误原因；任何失败（超时、429、5xx、JSON 不规范、缺解析、漏题）仅标记该题/该批失败，不修改数据库；支持「重试失败项」「重试此题」。
- 应用：前端逐题调用现有 `question:update`；内置题生成 override 副本（仅用户库），用户题直接更新；`bank.db` 字节不变。应用后题目立即出现在题库筛选、练习抽题、组卷与统计中（沿用 0.1.5 的合并读取与 override 机制）。

## AI 出题

- 弹窗参数：年级、学科、册次（全册/上册/下册）、题型（10 种）、数量（1-10）、难度（基础巩固/提高/培优/竞赛思维）、知识点/主题要求、来源（默认 AI 出题）、AI 配置选择。
- 「针对内置题库加难」：若在题库管理勾选了题目，弹窗默认勾选「参考已选的 N 道题，批量生成更难的同类题」，最多取前 5 题原文（题干/选项/答案/解析）作为参考提示，要求同知识点同题型但数字/情境/设问变化并更难。
- 生成要求：严格 JSON `{items:[{type,difficulty,stem,options,answer,solution,score}]}`，数量匹配；后端强制使用所选题型、学科、年级，校验答案格式与解析必填；缺答案/缺解析/格式不合法标为无效项不可选；与内置/用户题重复（fingerprint）也标为无效；预览阶段不写库。
- 应用：确认后逐题调用 `question:create` 写入用户题表（ID ≥ 2e9，origin=user），失败项显示原因且不入库；可用于练习、组卷、错题与统计。

## 后端模块与 IPC

- `electron/ai/config.ts`：配置读写、掩码、草稿/当前配置解析、校验。
- `electron/ai/client.ts`：OpenAI 兼容 `/chat/completions` 调用、超时/HTTP 错误映射、JSON 提取（容忍代码块与前后说明）。
- `electron/ai/service.ts`：批量修改分批与并发、AI 出题、答案归一化与内容校验、重复检测、测试连接、安全日志。
- 新通道：`ai:profiles`、`ai:profile-save`、`ai:profile-delete`、`ai:profile-activate`、`ai:test`、`question:admin-ids`、`question:ai-modify`、`question:ai-generate`（全部需家长令牌，Web 端经 `/api/invoke`，Electron 直接 IPC）。
- `question.repo.ts` 新增 `findDuplicateQuestion`（AI/导入复用）与 `listQuestionIds`。

## 限制

- 真实外部 AI 调用的效果依赖所配置模型与网络；本机实测使用 mock OpenAI 兼容服务，真实调用方式与 `curl` 调用 `/chat/completions` 相同（填写 Base URL/API Key/模型后点「测试连接」即可验证）。
- 一次 AI 批量修改最多 100 题、单批最多 10 题；返回缺题/格式错误的题目不会被应用。
- AI 生成的答案格式受提示词约束与后端校验，极少数题型（连线/看拼音写词语/排序等）若模型格式不符会标为无效项，不会写入。
- 未实现多选批量删除（可选需求）与流式输出；长任务采用一次性等待 + 失败重试。
