<p align="center">
  <img src="https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/banner.png" alt="正贤学习平台" width="100%" />
</p>

<h1 align="center">正贤学习平台</h1>

<p align="center">
  面向小学 1-6 年级的本地桌面学习平台<br />
  语文 · 数学 · 英语　|　练习 · 考试 · 错题本 · 线下组卷 · 激励玩法
</p>

<p align="center">
  Windows 10/11 · Electron 44 · Vue 3.5 · TypeScript · MIT
</p>

## 项目简介

正贤学习平台是一款完全离线运行的小学学习桌面软件。题库、练习记录、错题本和打印数据都保存在本机，不依赖账号体系，也不会上传任何学习数据。

主要面向家庭场景：一台电脑可以创建多个孩子账号，各自拥有独立的练习、考试、错题与统计；同时提供线下打印组卷，方便生成纸质练习卷、口算题卡、字帖和英语书写纸。

## 界面截图

<p align="center">
  <img src="https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/screens/19-two-column-pdf.png" alt="双栏试卷 PDF 预览" width="100%" />
</p>

<p align="center"><sub>双栏试卷 PDF 预览 · 真实分页与打印效果</sub></p>

> 如果图片未显示，可直接浏览 [截图目录](https://github.com/132465798a/zx-study/tree/main/docs/images/screens)。

## 下载安装

Windows 安装包见 [Releases](https://github.com/132465798a/zx-study/releases/latest)。

- 支持系统：Windows 10 / 11 x64
- 安装包已内置题库、英语发音库与本地识别模型
- 首次启动为空白账号列表，请点击「新建账号」创建使用者
- 默认主题：浅色 + 墨黑，可在右上角切换深浅色与强调色

## 功能特性

- **日常练习**：按学科、年级、题型、难度、知识点抽题，支持随机、错题优先、按知识点三种组卷方式。
- **模拟考试**：内置 1-6 年级语文、数学、英语基础检测卷，限时作答、自动判分、逐题回顾。
- **错题本**：答错自动收录，支持按学科/年级/掌握状态筛选、查看解析、标记已掌握、错题复仇（按学科组卷，答对可回补成长值）。
- **线下组卷**：生成可打印试卷，支持 A4/A3/B4/8K、单双栏、答案页、答题卡、得分表、密封线、页码、卷首说明、作文格、竖式区、作图区、附加题、答案评分标准等版式。
- **手动组卷**：空白卷编辑器，可从题库挑题或调用生成器，实时预览并直接打印/导出 PDF。
- **文字练习**：生成田字格、米字格、回宫格和拼音田字格字帖，支持范字、描红与空格练习。
- **口算题卡**：按年级、题量、数值范围和加减乘除运算生成整页口算题。
- **英语书写**：生成单词、句子、整句抄写与听写纸，支持四线三格排版。
- **汉字学习**：拼音、部首、笔画数、结构、笔顺动画、组词与成语。
- **英语听力**：听音选词、听音辨义、听写填空、句子听力、跟读评分。
- **学习统计**：答题量、正确率、学习时长、学科分布、近 14 天趋势、练习与考试记录，以及成长曲线与学习日历。
- **成长激励**：成长值账本与等级、连续学习天数、练习连击倍率、每日一题、6 项成就徽章，练习与考试结果页实时结算。
- **玩法中心**：目标设定、闯关地图、限时挑战、家庭挑战赛、试卷作品集、接力答题 6 个玩法，全部基于现有题库与答题记录。
- **题库管理**：本地题库检索、新增、编辑、删除，支持 CSV/JSON 批量导入。

## 成长与玩法

- **成长值**：答对、连续学习、每日一题、接力对局都会记入成长值账本，按累计值划分启蒙 / 勤学 / 精进 / 博学 / 卓越五个等级。
- **连击**：一次练习内连续答对 3 / 5 / 10 题，单题成长值分别按 ×1.2 / ×1.5 / ×2 结算。
- **每日一题**：每天一题，答对 +5 成长值，答错可看解析。
- **成就徽章**：百题斩、满分王、七日不辍、错题清零、勤学之星、稳如老狗。
- **玩法中心**：
  - **目标设定**：给自己定本周题量或正确率目标，进度实时汇总。
  - **闯关地图**：按知识点生成关卡，每关 10 题，正确率 80% 解锁下一关。
  - **限时挑战**：60 秒答题，答对 +1、答错 −1，记录个人最佳。
  - **家庭挑战赛**：同一份卷子快照，家人先后作答，按答对数与用时排名。
  - **试卷作品集**：保存 PDF 或打印成功后自动收录，可回看与删除。
  - **接力答题**：单鼠标交接，两人轮流一人一题，回合倒计时、答完统一公布。

## 界面预览

### 核心流程

| 账号选择 | 首页 |
|---|---|
| ![](https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/screens/01-user-gate.png) | ![](https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/screens/02-home.png) |

| 练习设置 | 练习答题 |
|---|---|
| ![](https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/screens/04-practice-setup.png) | ![](https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/screens/05-practice.png) |

| 练习结果 | 错题本 |
|---|---|
| ![](https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/screens/06-practice-result.png) | ![](https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/screens/10-wrongbook.png) |

| 模拟考试 | 考试答题 |
|---|---|
| ![](https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/screens/07-exam-list.png) | ![](https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/screens/08-exam.png) |

| 考试结果 | 学习统计 |
|---|---|
| ![](https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/screens/09-exam-result.png) | ![](https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/screens/11-stats.png) |

### 线下学习

| 自由组卷 | 打印设置 |
|---|---|
| ![](https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/screens/03-offline.png) | ![](https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/screens/17-print-settings.png) |

| 试卷预览 | 手动组卷 |
|---|---|
| ![](https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/screens/18-print-preview.png) | ![](https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/screens/16-paper-editor.png) |

| 文字练习 | 口算题卡 |
|---|---|
| ![](https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/screens/20-text-practice.png) | ![](https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/screens/21-oral-card.png) |

| 英语书写 | 英语书写纸预览 |
|---|---|
| ![](https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/screens/22-english-writing.png) | ![](https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/screens/23-english-writing-preview.png) |

| 字帖预览 | 双栏试卷 |
|---|---|
| ![](https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/screens/24-text-practice-preview.png) | ![](https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/screens/19-two-column-pdf.png) |

### 学习工具

| 汉字学习 | 英语听力 |
|---|---|
| ![](https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/screens/12-character.png) | ![](https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/screens/13-english.png) |

| 题库管理 | 批量导入 |
|---|---|
| ![](https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/screens/14-question-admin.png) | ![](https://cdn.jsdelivr.net/gh/132465798a/zx-study@main/docs/images/screens/15-import.png) |

## 技术栈

| 层 | 技术 |
|---|---|
| 桌面容器 | Electron 44 |
| 前端 | Vue 3.5、TypeScript、Pinia、Vue Router |
| UI | PrimeVue 4、PrimeIcons、KaTeX |
| 构建 | electron-vite、Vite 6、electron-builder |
| 数据 | better-sqlite3（题库库 + 用户库分离） |
| 语音 | sherpa-onnx（本地英语识别）、Edge TTS / 系统语音 |
| 打印 | Electron `printToPDF` + 自定义 HTML 排版 |

## 快速开始

### 环境要求

- Windows 10 / 11
- Node.js 22 及以上（开发环境使用 Node 24 / npm 11 验证）
- npm 10 及以上

### 克隆与启动

```powershell
git clone https://github.com/132465798a/zx-study.git
cd zx-study
npm install
npm run dev
```

首次启动会创建本地用户库。应用不预置账号，请点击「新建账号」创建第一个使用者。

### 构建

```powershell
# 编译主进程、preload 与渲染进程
npm run build

# 自动构建并预览生产版本
npm run start

# 生成 Windows 安装包，输出到 dist/
npm run dist
```

`npm run dist` 会确保题库、英语发音库和本地识别模型齐全，再执行 electron-builder 打包。

### 飞牛 fnOS（Web 版）

同一套代码可以以 Web 服务方式运行在飞牛 fnOS 上，电脑、iPad、手机的浏览器都能访问：

```powershell
# 本机以 Web 模式启动（默认端口 3867），浏览器打开 http://localhost:3867/
npm run build
npm run server:build
node scripts/run-electron-node.cjs out-server/server.cjs

# 生成可手动安装的 fpk 本地调试包（不签名，仅 x86_64），输出 dist-fpk/zxstudy.fpk
# Windows 上自动使用 WSL 里的 Linux 版 fnpack 打包，并规范化权限/换行；需要 Python 3
npm run fpk:build
```

- 本机启动时可通过环境变量调整路径：`STUDY_DATA_DIR`（数据目录，默认 `.data-web`）、`STUDY_RESOURCES_DIR`（题库与音频资源，默认 `build`）、`STUDY_APP_ROOT`（默认当前目录）、`STUDY_RENDERER_DIR`（默认 `out/renderer`）、`STUDY_PORT`（默认 `3867`）、`STUDY_HOST`（默认 `0.0.0.0`）；使用统一网关时可通过 `STUDY_SOCKET`（或 `SOCKET_PATH`）监听 Unix Socket，`STUDY_GATEWAY_PREFIX`（或 `GATEWAY_PREFIX`）指定路径前缀（默认 `/app/zxstudy`）。
- fpk 构建脚本会自动下载 Linux x64 原生依赖（`better-sqlite3` Node 22 预编译包、`sherpa-onnx-linux-x64`）与 `fnpack 1.3.4`；已构建过前后端时可加 `--skip-build` 跳过重复构建；也可用 `FNPACK_BIN` 指定已有的 fnpack 路径。Windows 上用 `FNPACK_USE_WSL=0` 可退回 Windows 版 fnpack（随后仍会执行规范化脚本）。
- 打包完成后由 `scripts/fix-fnos-fpk.py` 重写归档：`cmd/*` 与目录设为 0755、其余文件 0644、manifest 转 LF 并写入 `app.tgz` 的 md5 `checksum`；可单独用 `python scripts/fix-fnos-fpk.py --check dist-fpk/zxstudy.fpk` 校验。Linux 版 fnpack 打出的包保留构建用户属主（与参考 mys 包一致）。
- 安装包依赖 fnOS 的 `nodejs_v22` 应用，桌面入口 `zxstudy.main` 为 `type=iframe`，通过飞牛统一网关 `/app/zxstudy` 访问（不占用固定端口），服务监听 `${TRIM_APPDEST}/app.sock`；在飞牛桌面点击图标即可打开。用户数据保存在应用运行数据目录（`TRIM_PKGVAR`），日志为其中的 `app.log`。
- 更新安装包后需在应用中心重新手动安装新版本或卸载旧版本后重装，再点桌面图标验证入口。
- Web 模式下页面已适配 iPad 与手机的横竖屏和触控操作，手机端以学习主流程为主；题库管理、导入、手动组卷与打印设置建议在电脑或横屏下使用。
- Web 模式打印降级为浏览器打印 / 另存为 PDF，不提供服务端 PDF 生成与批量导出目录。
- fpk 产物为未签名的本地调试包，仅支持 x86_64；正式分发前需在飞牛 fnOS 设备上安装验证并签名。

### 视频学习与家长管理

- 学生端侧栏（手机为底部导航 + 抽屉）有「视频学习」入口，侧栏底部和首屏账号页底部有「🔒 家长管理」按钮；家长管理为独立路由 `#/admin/videos`，与学生账号分开。默认管理密码 `329216`，登录后可在家长端修改；连续输错 5 次锁定 1 分钟，管理令牌 30 分钟滑动过期。
- 视频元数据与学习进度保存在用户库 `study-platform.db`（`video`、`video_progress`、`app_setting` 表），不写入 `bank.db`；视频文件默认存放在数据目录的 `videos/`：桌面端为 `%APPDATA%\正贤学习平台\videos`（Electron `userData`），Web/fpk 端为 `TRIM_PKGVAR/videos`，不随 fpk 打包，升级不覆盖。
- 支持 MP4（H.264/AAC）、MOV、M4V（iPhone 相册常见）与 WebM，单个文件默认上限 2GB（可用环境变量 `STUDY_VIDEO_MAX_MB` 调整），客户端与服务端都校验大小、扩展名与文件魔数。
- 视频有四种来源：① 上传本地文件（复制进 `videos/`）；② 引用绝对路径（只保存路径，播放时按 Range 直接读取，桌面与 Web/fpk 都支持）；③ 目录自动收录（见下）；④ 粘贴抖音分享链接或分享文本（自动解析标题/作者/时长并下载无水印 MP4 到 `videos/`，支持 `v.douyin.com` 短链与 `douyin.com/video/...`，失败时在弹窗内给出中文原因；仅支持视频作品，图文会提示不支持）。删除上传文件或抖音下载类型的视频会同时删除本地文件；删除引用或目录同步的视频只删除元数据与进度，不会删除外部原文件。家长端列表显示每个视频的来源（上传/抖音/引用/目录）与实际文件绝对路径；编辑弹窗可移动/更改路径（库内文件同盘重命名、跨盘复制后删除原文件，引用类型直接修改 `external_path`），保留学习进度；写入 `/vol1` 等目录时需在 fnOS「应用设置 → 可访问文件」授权。
- **视频根目录约定与自动收录**：家长端「目录设置」可配置一个或多个视频根目录（绝对路径），按以下层级组织：
  ```text
  <根目录>/<年级>/<册次>/<学科>/<文件名>.mp4|webm
  ```
  年级支持 `一年级`、`一`、`1`、`1年级`（二至六年级同理）；册次支持 `上册`、`上学期`、`上`、`第一学期` 与 `下册`、`下学期`、`下`、`第二学期`；学科支持 `语文`、`数学`、`英语`（支持常见英文别名，不区分大小写）。文件名可加 `01_` 这类数字前缀作为排序，显示标题会自动剥离前缀；未加前缀时按文件名排序，标题为去掉扩展名的文件名。点击「扫描目录」或进入家长端时自动扫描：同一路径不会重复创建，已有记录会刷新位置/大小；无法归属层级、格式不支持、文件名与魔数不符的文件会在扫描详情里列出原因；已收录文件被删除时标记「文件缺失」并自动下架。
- **fnOS 文件访问授权**：fpk 以 `run-as=package` 的 `zxstudy` 用户运行，引用或扫描 `/vol1/...` 等 NAS 路径前，需要先在 fnOS 中为该应用开启「应用设置 → 可访问文件」授权对应目录（或文件夹权限）。未授权或路径不存在时，服务端会返回明确的中文提示；扫描错误与忽略项可在家长端「查看扫描详情」中查看。
- 学生端按「当前孩子年级（可切换）→ 上册/下册 → 学科（全部/语文/数学/英语）」浏览已上架视频，卡片显示进度与完成状态；播放页使用原生 `<video controls playsinline>`，每 5 秒及暂停/结束/切后台时保存进度，观看达到 90%（或距结尾 5 秒内）记为已完成；同一服务端账号在不同设备上共享进度。

### AI 设置与题目助手

- 家长端新增 `#/admin/ai`「AI 设置」页（复用家长管理默认密码与登录令牌），可配置多套 OpenAI 兼容接口（Base URL、API Key、模型名、temperature、最大并发、超时），支持测试连接并显示成功/失败原因。支持 DeepSeek（如 `https://api.deepseek.com`、`deepseek-chat`）、豆包/火山方舟（如 `https://ark.cn-beijing.volces.com/api/v3`）与 OpenAI（如 `https://api.openai.com/v1`）等兼容 `/chat/completions` 的服务。
- API Key 仅保存在本机 `study-platform.db` 的 `app_setting` 表，界面只显示掩码（如 `sk-••••1234`），编辑时留空表示保留原 Key；不写入日志、代码仓库或 fpk 安装包。
- 题库管理支持勾选或「按当前筛选全选（最多 100 题）」，通过「AI 批量修改」输入自然语言或快捷选项（提高难度/降低难度/换成更难的综合题/补充并改写解析/统一格式），按每批 3-10 题分批请求；结果先逐题预览原题→新题 diff，可逐题/全部应用或重试失败项；应用后写入用户库 override 副本（bank.db 只读），练习、组卷、错题与统计立即生效；失败不会修改原数据。
- 「AI 出题」可按年级/册次/学科/题型/数量/难度（基础/提高/培优/竞赛思维）与知识点生成带答案与解析的新题，也可勾选已有题作为参考「针对内置题库加难」批量生成更难的同类题；生成结果先预览，有效题确认后写入用户题表，缺答案/缺解析/重复题会被标为无效不可导入。

### 常用脚本

| 命令 | 说明 |
|---|---|
| `npm run dev` | 开发模式启动 |
| `npm run dev:debug` | 开发模式并开放 9222 调试端口 |
| `npm run start` | 预览生产构建（自动构建并启动） |
| `npm run build` | 生产构建 |
| `npm run server:build` | 构建 Web 服务端（`out-server/server.cjs`） |
| `npm run fpk:build` | 构建飞牛 fnOS fpk 安装包（`dist-fpk/zxstudy.fpk`） |
| `npm run dist` | 打包 Windows NSIS 安装包 |
| `npm run typecheck` | 前端 + 主进程类型检查 |
| `npm run lint` | ESLint 检查 |
| `npm run format` | 使用 Prettier 格式化代码 |
| `npm test` | 题库与词库健康检查 |
| `npm run test:video` | 视频模块核心、抖音链接与 HTTP 集成测试（含上传、MOV/M4V、Range 播放、路径引用、目录扫描、路径移动） |
| `npm run test:questions` | 题库单元与 HTTP 集成测试（含粘贴文本/CSV/JSON/Word 导入、预览错误行与解析必填） |
| `npm run test:douyin` | 抖音链接/短链解析、分享页解析、mock 下载进度/取消/失败与入库测试 |
| `npm run test:ai` | AI 配置/掩码/测试连接、批量修改预览与失败不落库、AI 出题入库（mock OpenAI 兼容服务） |
| `npm run audio:build` | 重新生成英语词表发音库 |
| `npm run asr:fetch` | 下载本地英语识别模型 |
| `npm run rebuild` | 重建 better-sqlite3 原生模块 |
| `npm run seed:difficulty` | 重新划分题库难度（维护者） |

## 数据与资源

- `build/bank.db`：随仓库提供的题库，约 74,000 题，覆盖 1-6 年级语文、数学、英语。
- `build/audio/`：英语词表发音库，供离线听力使用。
- `build/asr/`：本地英语识别模型，不在仓库中；首次运行 `npm run dev` 时自动下载（约 45MB）。
- 用户数据保存在 `%APPDATA%\正贤学习平台`，包括用户、练习、考试、错题、模板与设置。仓库不包含任何用户数据。

## 目录结构

```text
正贤学习平台/
├─ electron/           # 主进程、数据库、生成器、打印服务
│  ├─ db/              # schema、仓储、导入器、题目生成器
│  └─ print/           # 组卷、排版、答案、PDF 输出
├─ server/             # Web 服务入口（静态托管 + /api/invoke + Web 打印）
├─ fpk/                # 飞牛 fnOS 应用包模板（manifest、生命周期脚本、入口配置）
├─ shared/             # 主进程与渲染进程共享的类型、常量、校验
├─ src/                # Vue 渲染进程
│  ├─ views/           # 首页、练习、考试、错题、统计、玩法、打印、管理
│  ├─ components/      # 布局、题目渲染、打印组件
│  ├─ stores/          # Pinia 状态
│  └─ i18n/            # 中文文案
├─ scripts/            # 题库构建、ASR 下载、检查脚本
├─ build/              # 题库、音频、图标等构建资产
└─ docs/images/        # README 图片
```

## 隐私说明

- 全部数据存储在本机 SQLite，不包含云同步、埋点或遥测。
- 应用不会上传用户、练习、考试或错题数据。
- 字源解释与语音识别模型可能访问外部资源，仅用于功能补充。

## 许可证

本项目采用 [MIT License](LICENSE)。

> 题库内容来自公开数据集与内置生成器，仅供学习交流使用；相关内容的版权归原作者所有。

## Star History

<a href="https://star-history.com/#132465798a/zx-study&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=132465798a/zx-study&type=Date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=132465798a/zx-study&type=Date" />
    <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=132465798a/zx-study&type=Date" width="100%" />
  </picture>
</a>
