# 题库管理（家长端）设计

日期：2026-12-30
需求：item 135「继续做题库的需求」——家长端查看现有题库、筛选/搜索、查看详情、新增/编辑/删除题目，新增与修改持久化且不随题库升级丢失，学生端不暴露题库管理。

## 背景与约束

- `bank.db` 随安装包分发，版本变化时由 `ensureBankFile()` 整文件覆盖，不能承载用户改动。
- `study-platform.db` 是用户库，永不随包分发，`initDb()` 每次启动执行 `USER_SCHEMA`（`CREATE TABLE IF NOT EXISTS`），适合存放用户题目与隐藏标记。
- 题目 ID 已有一段自定义生成题：`CUSTOM_QUESTION_ID_BASE = 1_000_000_000`（`custom_question.id`）。
- 需要合并读取的入口：题目分页/抽取/统计、练习（含错题专练）、考试模板与自动组卷、错题本、学科统计、每日一题、关卡、打印抽题。

## 方案

### 1. 用户题表（study-platform.db）

```sql
CREATE TABLE IF NOT EXISTS user_question (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  source_bank_id INTEGER UNIQUE,          -- 非空：对 bank 原题的修改副本（copy-on-write）
  subject_id     INTEGER NOT NULL,
  stage          TEXT NOT NULL,
  grade          INTEGER NOT NULL,
  knowledge_id   INTEGER,
  type           TEXT NOT NULL,
  difficulty     INTEGER NOT NULL DEFAULT 2,
  stem           TEXT NOT NULL,
  options        TEXT,
  answer         TEXT NOT NULL,
  solution       TEXT,
  score          REAL NOT NULL DEFAULT 2,
  source         TEXT,
  fingerprint    TEXT NOT NULL,
  created_at     TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at     TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  deleted_at     TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_question_fingerprint
  ON user_question(fingerprint) WHERE source_bank_id IS NULL AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_user_question_lookup
  ON user_question(subject_id, grade, type, difficulty);

CREATE TABLE IF NOT EXISTS bank_question_hidden (
  bank_id   INTEGER PRIMARY KEY,
  hidden_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
```

- 家长新增题：写入 `user_question`（`source_bank_id` 为空），对外 ID = `USER_QUESTION_ID_BASE + id`，`USER_QUESTION_ID_BASE = 2_000_000_000`（大于自定义题段）。
- 家长修改内置题：不写 `bank.db`，写入/更新 `user_question` 的覆盖行（`source_bank_id = 原题 id`），对外仍沿用原题 id。`wrong_book`、`answer_record` 等历史引用无需迁移即可读到修改后的内容。
- 家长删除内置题：写入 `bank_question_hidden`，不改 `bank.db`；删除用户题：软删除（`deleted_at`），已有练习会话仍可按 ID 取到内容。
- 所有用户表变更都在 `study-platform.db`，升级覆盖 `bank.db` 不受影响；`TRIM_PKGVAR` 保留用户目录，fpk 升级后数据仍在。

### 2. 合并读取

新模块 `electron/db/question-merge.ts` 导出 `EFFECTIVE_QUESTION_SQL`：`bank.question`（叠加 override、排除 hidden）与 `user_question`（未删除、非 override、ID 偏移到 2e9 段）的 `UNION ALL`，并带 `origin`（`bank` / `override` / `user`）和 `fingerprint`。所有原本 `FROM/JOIN bank.question q` 的读取点改为 `FROM/JOIN (EFFECTIVE_QUESTION_SQL) q`，从而一次覆盖题库列表、随机抽题、组卷、练习、考试、错题、统计、每日一题、关卡、打印。

### 3. 校验

`shared/question-validate.ts` 提供各题型内容校验（10 种题型：单选/多选/判断/填空/完形/连线/排序/计算/看拼音写词语/简答），答案必填、格式与选项/题干匹配；`questionInputSchema` 与前端表单共用同一套规则。服务端写入前再次校验。

### 4. 家长端入口与鉴权

- 复用视频模块的家长管理鉴权：默认密码 329216，`authenticateAdmin` / `requireAdminToken`，sessionStorage 共用同一 token key，登录一次即可在「视频管理 / 题库管理 / 批量导入」间切换。
- 新增公开路由 `/admin/questions`（`QuestionBankAdminView.vue`）与 `/admin/import`（`ImportView.vue`，补 token）；从 `/admin/videos` 可互相跳转。
- 学生端侧栏移除「管理」分组及其路由；旧 `QuestionManageView`、`QuestionEditorDialog`、`QuestionFilterBar` 删除。
- 所有题库写操作与列表查询 IPC 要求 `token` 并通过 `requireAdminToken`。

### 5. 页面

- 筛选：年级、学科、题型、来源（内置题库/家长新增/家长修改）+ 关键词搜索；分页列表。
- 列表操作：查看详情（题干、选项、答案、解析，KaTeX 公式渲染、连线/排序/看拼音写词语等专用展示）、编辑、删除确认。
- 新增/编辑表单覆盖 10 种题型：公共字段（学科、年级、题型、难度、来源、分值、知识点、题干、解析）+ 按题型切换的选项/答案编辑器；前端与服务端校验一致，答案必填，解析可选并提示建议填写。
- 响应式：桌面表格 + 手机卡片列表，表单/弹窗自适应，含加载、空状态、错误提示。

## 测试

- 单元（`scripts/question-tests.ts`）：校验规则；用户题 CRUD、编辑覆盖、删除隐藏、软删除；`bank.db` 文件字节不变；跨 `bank.db` 版本覆盖（升级）后用户题与覆盖仍生效；新增题进入随机抽题/练习/错题/统计/每日一题；ID 段不冲突。
- HTTP 集成（`scripts/question-http-tests.cjs`）：经 `out-server/server.cjs` 验证鉴权（无 token/错误 token 400）、列表筛选搜索、详情、创建、更新、删除、新增题出现在练习创建结果中。
- 浏览器多视口：桌面/平板/手机验证登录、筛选、搜索、新增、查看、编辑、删除，以及学生端不暴露入口。
- `npm run typecheck`、`npm run lint`、`npm test`、`npm run test:video`、`npm run test:questions` 通过。

## 交付

- 版本 0.1.5；备份 0.1.4 的 `dist-fpk/zxstudy.fpk`；重新打包并报告路径/大小/SHA256。
