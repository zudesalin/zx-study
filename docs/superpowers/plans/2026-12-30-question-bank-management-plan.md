# 题库管理实现计划

1. 共享层：`shared/constants.ts` 新增 `USER_QUESTION_ID_BASE` / `isUserQuestionId`；`shared/types.ts` 扩展 `Question.origin`、`QuestionFilter.origin`；新增 `shared/question-validate.ts`。
2. 校验与 IPC 定义：`shared/validators.ts` 增加严格题型校验与家长端 token schema；`shared/ipc.ts` 不变（复用题目与导入通道）。
3. 数据库：`electron/db/schema.ts` 增加 `user_question`、`bank_question_hidden`；新增 `electron/db/question-merge.ts`。
4. 仓储：重写 `question.repo.ts`（合并读取 + 用户库写入/覆盖/隐藏/软删）；替换各仓储中的 `bank.question` 读取点为合并子查询；修正自定义题 ID 判断；导入落用户库。
5. IPC：题目列表/创建/更新/删除、导入预览/提交接入 `requireAdminToken`。
6. 前端：新增共享管理员 API；新增家长端 `QuestionBankAdminView.vue`、`QuestionFormDialog.vue`、`QuestionDetailDialog.vue`；更新路由、侧栏、`ImportView.vue`；删除旧学生端题库管理组件。
7. 测试：新增 `scripts/question-tests.ts`、`scripts/question-http-tests.cjs`，加入 `test:questions`。
8. 验证：typecheck、lint、test、test:video、test:questions；浏览器多视口验证。
9. 发布：版本号 0.1.5，备份 0.1.4 fpk，构建 fpk，校验大小与 SHA256，提交。
