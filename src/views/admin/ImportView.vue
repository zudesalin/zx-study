<template>
  <div class="admin-page">
    <div class="admin-wrap">
      <header class="admin-top">
        <div class="brand">
          <img src="@/assets/logo.png" alt="正贤学习平台" class="logo" />
          <div class="brand-text">
            <strong>正贤学习平台</strong>
            <small>家长管理 · 批量导入</small>
          </div>
        </div>
        <div class="top-actions">
          <RouterLink to="/full-exam-demo" class="back-link">
            <i class="pi pi-file" />
            <span>完整试卷示例</span>
          </RouterLink>
          <RouterLink to="/admin/questions" class="back-link">
            <i class="pi pi-database" />
            <span>题库管理</span>
          </RouterLink>
          <RouterLink to="/admin/videos" class="back-link">
            <i class="pi pi-video" />
            <span>视频管理</span>
          </RouterLink>
          <RouterLink to="/admin/ai" class="back-link">
            <i class="pi pi-sparkles" />
            <span>AI 设置</span>
          </RouterLink>
          <RouterLink to="/home" class="back-link">
            <i class="pi pi-arrow-left" />
            <span>返回学生端</span>
          </RouterLink>
        </div>
      </header>

      <div v-if="notice" class="notice" :class="notice.type">
        <span>{{ notice.text }}</span>
        <button type="button" class="notice-close" aria-label="关闭提示" @click="notice = null">
          <i class="pi pi-times" />
        </button>
      </div>

      <section v-if="!authChecked" class="login-card">
        <p class="muted">正在验证管理登录…</p>
      </section>

      <section v-else-if="!authed" class="login-card">
        <h2><i class="pi pi-lock" /> 家长管理 · 批量导入</h2>
        <p class="login-desc">从任意页面的「家长管理」按钮进入，与学生账号分开。</p>
        <label class="field">
          <span>管理密码</span>
          <input
            v-model="pwdInput"
            type="password"
            class="input"
            placeholder="请输入管理密码"
            autocomplete="current-password"
            @keyup.enter="enter"
          />
        </label>
        <p v-if="loginError" class="form-error">{{ loginError }}</p>
        <button type="button" class="btn primary block" :disabled="loginLoading" @click="enter">
          {{ loginLoading ? '验证中…' : '进入家长端' }}
        </button>
        <p class="hint">默认密码 329216，可在家长端修改；连续输错 5 次会锁定 1 分钟。</p>
      </section>

      <template v-else>
        <section class="admin-main">
          <div class="am-head">
            <h3><i class="pi pi-upload" /> {{ t.admin.importTitle }}</h3>
            <div class="am-actions">
              <button type="button" class="btn" @click="logout">退出登录</button>
              <button type="button" class="btn primary" @click="router.push('/admin/questions')">
                <i class="pi pi-database" />
                <span>查看题库</span>
              </button>
            </div>
          </div>
          <p class="bank-note">{{ t.admin.importDesc }}</p>

          <div class="import-grid">
            <section class="panel">
              <h2 class="section-title">{{ t.admin.importFieldsTitle }}</h2>
              <ul class="field-list">
                <li v-for="field in t.admin.importFields" :key="field">{{ field }}</li>
              </ul>
              <h2 class="section-title">{{ t.admin.importTypesTitle }}</h2>
              <ul class="field-list type-list">
                <li v-for="item in t.admin.importTypeDocs" :key="item">{{ item }}</li>
              </ul>
              <p class="muted small">{{ t.admin.importRequiredNote }}</p>
              <div class="sample-catalog">
                <h2 class="section-title">示例清单（共 {{ sampleTotal }} 条 · 10 种题型全覆盖）</h2>
                <p class="muted small catalog-note">
                  含数学应用题（简答，列式计算 + 答语 + 关键词）与语文解答题；CSV / JSON / Word / 文本四种格式内容一致。
                </p>
                <div class="catalog-chips">
                  <button
                    v-for="chip in sampleChips"
                    :key="chip.key"
                    type="button"
                    class="catalog-chip"
                    :class="{ on: sampleSubject === chip.subject && sampleType === chip.typeKey }"
                    :title="`${chip.subject} · ${chip.displayType}：${chip.stem}`"
                    @click="selectSampleChip(chip)"
                  >
                    {{ chip.subject }}·{{ chip.displayType }}
                  </button>
                </div>
              </div>
              <div class="sample-actions">
                <button type="button" class="btn primary full" @click="downloadTemplate">
                  <i class="pi pi-download" />
                  <span>{{ t.admin.templateDownload }}（{{ sampleTotal }} 条）</span>
                </button>
                <button type="button" class="btn full" @click="downloadJsonExample">
                  <i class="pi pi-download" />
                  <span>下载 JSON 示例（{{ sampleTotal }} 条 · 10 种题型）</span>
                </button>
                <button type="button" class="btn full" @click="downloadDocxExample">
                  <i class="pi pi-download" />
                  <span>下载 Word 示例（{{ sampleTotal }} 条 · 10 种题型）</span>
                </button>
                <button type="button" class="btn full" @click="downloadTextExample">
                  <i class="pi pi-download" />
                  <span>下载文本示例（{{ sampleTotal }} 条 · 10 种题型）</span>
                </button>
              </div>
            </section>

            <section class="panel">
              <template v-if="result">
                <h2 class="section-title">{{ t.admin.importDone }}</h2>

                <div class="result-stats">
                  <div class="result-tile">
                    <span>{{ t.admin.importInserted }}</span>
                    <strong class="num">{{ result.inserted }}</strong>
                  </div>
                  <div class="result-tile">
                    <span>{{ t.admin.importSkipped }}</span>
                    <strong class="num">{{ result.skipped }}</strong>
                  </div>
                </div>

                <div class="result-errors">
                  <div class="muted small">{{ t.admin.importErrors }}</div>
                  <p v-if="result.errors.length === 0" class="all-clear">
                    <i class="pi pi-check-circle" /> {{ t.admin.noErrors }}
                  </p>
                  <ul v-else class="error-list">
                    <li v-for="(item, index) in result.errors" :key="index">{{ item }}</li>
                  </ul>
                </div>

                <div class="row actions">
                  <button type="button" class="btn" @click="reselect">
                    <i class="pi pi-refresh" />
                    <span>{{ t.admin.reselect }}</span>
                  </button>
                  <button type="button" class="btn primary" @click="router.push('/admin/questions')">
                    <i class="pi pi-list" />
                    <span>{{ t.admin.tabQuestions }}</span>
                  </button>
                </div>
              </template>

              <template v-else>
                <div class="sample-filter">
                  <div class="filter-line">
                    <label class="inline-field">
                      <span>按学科</span>
                      <select v-model="sampleSubject" class="select" @change="onSampleFilterChange">
                        <option value="">全部学科</option>
                        <option v-for="subject in sampleSubjectOptions" :key="subject" :value="subject">
                          {{ subject }}
                        </option>
                      </select>
                    </label>
                    <label class="inline-field">
                      <span>选择题型</span>
                      <select v-model="sampleType" class="select" @change="onSampleFilterChange">
                        <option value="">全部题型</option>
                        <option v-for="type in sampleTypeOptions" :key="type" :value="type">
                          {{ questionTypeLabel(type, sampleSubject) }}
                        </option>
                      </select>
                    </label>
                  </div>
                  <p class="hint sample-filter-hint">
                    示例共 {{ sampleTotal }} 条，覆盖全部 10 种题型（单选、多选、判断、填空、完形填空、连线、排序、计算、看拼音写词语、简答/应用题）。
                    当前筛选：{{ sampleFilterLabel }}，匹配 {{ filteredSampleItems.length }} 条；切换学科/题型会自动载入对应示例预览。
                  </p>
                </div>

                <div class="mode-tabs">
                  <button
                    type="button"
                    class="mode-tab"
                    :class="{ on: importMode === 'file' }"
                    @click="switchMode('file')"
                  >
                    文件导入（CSV/JSON/Word）
                  </button>
                  <button
                    type="button"
                    class="mode-tab"
                    :class="{ on: importMode === 'text' }"
                    @click="switchMode('text')"
                  >
                    粘贴文本导入
                  </button>
                </div>

                <template v-if="importMode === 'file'">
                  <div class="spread">
                    <h2 class="section-title">{{ t.admin.chooseFile }}</h2>
                    <span v-if="fileName" class="muted small file-name">{{ fileName }}</span>
                  </div>

                  <div
                    class="drop-zone"
                    :class="{ dragging }"
                    @click="openPicker"
                    @dragover.prevent="onDragOver"
                    @dragleave.prevent="onDragLeave"
                    @drop.prevent="onDrop"
                  >
                    <i class="pi pi-cloud-upload" />
                    <p class="drop-title">{{ t.admin.chooseFile }}</p>
                    <p class="muted small">支持 CSV、JSON 与 Word（.docx）文件；也可切换到「粘贴文本导入」</p>
                    <button type="button" class="btn" @click.stop="openPicker">
                      <i class="pi pi-folder-open" />
                      <span>选择文件</span>
                    </button>
                  </div>

                  <input
                    ref="fileInput"
                    type="file"
                    accept=".csv,.json,.docx"
                    class="file-input"
                    @change="onFileChange"
                  />

                  <div class="sample-quick">
                    <span class="muted small">一键载入示例（{{ filteredSampleItems.length }} 条）：</span>
                    <button
                      type="button"
                      class="btn small-btn"
                      :disabled="previewing || filteredSampleItems.length === 0"
                      @click="previewSample('csv')"
                    >
                      CSV 模板
                    </button>
                    <button
                      type="button"
                      class="btn small-btn"
                      :disabled="previewing || filteredSampleItems.length === 0"
                      @click="previewSample('json')"
                    >
                      JSON 示例
                    </button>
                    <button
                      type="button"
                      class="btn small-btn"
                      :disabled="previewing || filteredSampleItems.length === 0"
                      @click="previewSample('docx')"
                    >
                      Word 示例
                    </button>
                  </div>
                </template>

                <template v-else>
                  <div class="spread">
                    <h2 class="section-title">粘贴题目文本</h2>
                    <button
                      type="button"
                      class="btn small-btn"
                      :disabled="previewing || filteredSampleItems.length === 0"
                      @click="fillTextSample"
                    >
                      填入示例（{{ filteredSampleItems.length }} 条 · 10 种题型）
                    </button>
                  </div>
                  <p class="hint text-hint">
                    支持按题号（如「1.」「2、」）或空行切分多道题；每题需写题干、选项 A-D、答案、解析、年级、学科、题型、难度（学科/年级/题型/答案/解析必填，不再使用默认值）；支持全部 10 种题型，连线可写 左项：/右项：，简答可写 关键词：。
                  </p>
                  <textarea
                    v-model="textInput"
                    class="input text-area"
                    rows="12"
                    placeholder="1. 下面哪个数最大？&#10;A. 12&#10;B. 15&#10;C. 9&#10;D. 20&#10;答案：D&#10;解析：20 大于 15、12、9。&#10;年级：二年级&#10;学科：数学&#10;题型：单选"
                  />
                  <button
                    type="button"
                    class="btn primary full"
                    :disabled="previewing || !textInput.trim()"
                    @click="previewText"
                  >
                    <i class="pi pi-search" />
                    <span>{{ previewing ? '解析中…' : '预览文本题目' }}</span>
                  </button>
                </template>

                <div v-if="previewing" class="loading muted">
                  <i class="pi pi-spin pi-spinner" /> {{ t.common.status.loading }}
                </div>

                <div v-else-if="preview" class="preview">
                  <div class="spread preview-head">
                    <strong>{{ t.admin.previewTitle }}</strong>
                    <span class="muted small">{{ t.admin.previewCount(preview.total) }} · {{ sampleFilterLabel }}</span>
                  </div>

                  <div v-if="preview.valid !== undefined" class="preview-stats">
                    <span class="stat ok">可导入 {{ preview.valid }}</span>
                    <span v-if="preview.skipped" class="stat skip">重复跳过 {{ preview.skipped }}</span>
                    <span v-if="preview.invalid" class="stat bad">错误 {{ preview.invalid }}</span>
                  </div>

                  <div v-if="preview.errors && preview.errors.length" class="preview-errors">
                    <div class="muted small">以下条目存在问题，确认导入时不会入库：</div>
                    <ul class="error-list">
                      <li v-for="(item, index) in preview.errors" :key="index">{{ item }}</li>
                    </ul>
                  </div>

                  <div class="preview-section">
                    <span class="muted small">{{ t.admin.previewColumns }}</span>
                    <div class="tag-row">
                      <span v-for="column in preview.columns" :key="column" class="mini-tag">{{ column }}</span>
                    </div>
                  </div>

                  <div class="preview-scroll">
                    <table class="preview-table">
                      <thead>
                        <tr>
                          <th v-for="column in preview.columns" :key="column">{{ column }}</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr v-for="(item, index) in preview.preview" :key="index">
                          <td
                            v-for="column in preview.columns"
                            :key="column"
                            :title="formatCell(item[column])"
                          >
                            {{ formatCell(item[column]) }}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <button
                    type="button"
                    class="btn primary full confirm-btn"
                    :disabled="importing || (preview.valid !== undefined && preview.valid === 0)"
                    @click="confirmImport"
                  >
                    <i class="pi pi-check" />
                    <span>{{ importing ? t.admin.importing : t.admin.confirmImport }}</span>
                  </button>
                </div>

                <div v-else class="preview-empty muted small">
                  {{ t.admin.dropHint }}
                </div>
              </template>
            </section>
          </div>
        </section>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { importApi, parentAdminApi, questionApi } from '@/api'
import { t } from '@/i18n'
import { questionTypeLabel, typesForSubject, TYPES_BY_SUBJECT } from '@shared/constants'
import type { ImportPreview, ImportResult, QuestionType } from '@shared/types'
import {
  IMPORT_CSV_FILENAME,
  IMPORT_DOCX_FILENAME,
  IMPORT_JSON_FILENAME,
  IMPORT_JSON_SAMPLE,
  IMPORT_SAMPLE_COUNT,
  IMPORT_TEXT_SAMPLE,
  buildImportCsvSample,
  buildImportDocxBytes,
  buildImportTextSample,
  bytesToBase64,
  filterImportSamples,
  importSampleTypeKey
} from '@shared/import-samples'

const TOKEN_KEY = 'zxstudy.videoAdminToken'

const router = useRouter()

function msg(error: unknown, fallback = '操作失败'): string {
  return error instanceof Error && error.message ? error.message : fallback
}

const token = ref(sessionStorage.getItem(TOKEN_KEY) ?? '')
const authed = ref(false)
const authChecked = ref(false)
const pwdInput = ref('')
const loginError = ref('')
const loginLoading = ref(false)

const notice = ref<{ type: 'success' | 'error'; text: string } | null>(null)
let noticeTimer: number | undefined

const fileInput = ref<HTMLInputElement | null>(null)
const importMode = ref<'file' | 'text'>('file')
const textInput = ref('')
const fileName = ref('')
const rawText = ref('')
const preview = ref<ImportPreview | null>(null)
const result = ref<ImportResult | null>(null)
const previewing = ref(false)
const importing = ref(false)
const dragging = ref(false)

const JSON_EXAMPLE = IMPORT_JSON_SAMPLE

const sampleTotal = IMPORT_SAMPLE_COUNT
const sampleSubjectOptions = Object.keys(TYPES_BY_SUBJECT)
const sampleSubject = ref('')
const sampleType = ref<QuestionType | ''>('')
const lastFileKind = ref<'csv' | 'json' | 'docx'>('csv')

const sampleTypeOptions = computed<QuestionType[]>(() =>
  typesForSubject(sampleSubject.value || undefined)
)

const filteredSampleItems = computed(() =>
  filterImportSamples({ subject: sampleSubject.value, type: sampleType.value || undefined })
)

const sampleFilterLabel = computed(() => {
  const subject = sampleSubject.value || '全部学科'
  const type = sampleType.value ? questionTypeLabel(sampleType.value, sampleSubject.value) : '全部题型'
  return `${subject} · ${type}`
})

const sampleChips = IMPORT_JSON_SAMPLE.map((item, index) => {
  const typeKey = importSampleTypeKey(item)
  return {
    key: `${index}-${item.subject}-${typeKey}`,
    subject: item.subject,
    typeKey,
    displayType: typeKey === 'short_answer' && item.type === '应用题' ? '应用题（简答）' : item.type,
    stem: item.stem
  }
})

let previewSeq = 0
let pendingFilterReload = false

async function runPreview(request: () => Promise<ImportPreview>, onSuccess: (parsed: ImportPreview) => void): Promise<void> {
  const seq = ++previewSeq
  previewing.value = true
  preview.value = null
  result.value = null
  try {
    const parsed = await request()
    if (seq !== previewSeq) return
    onSuccess(parsed)
  } catch (error) {
    if (seq !== previewSeq) return
    rawText.value = ''
    fileName.value = ''
    if (!handleAuthError(error)) fail(msg(error, t.common.status.error))
  } finally {
    if (seq === previewSeq) {
      previewing.value = false
      if (pendingFilterReload) {
        pendingFilterReload = false
        onSampleFilterChange()
      }
    }
  }
}

function onSampleFilterChange(): void {
  if (!sampleSubject.value) {
    sampleType.value = ''
  } else if (sampleType.value && !sampleTypeOptions.value.includes(sampleType.value)) {
    sampleType.value = ''
  }
  if (filteredSampleItems.value.length === 0) {
    pendingFilterReload = false
    previewSeq += 1
    previewing.value = false
    preview.value = null
    result.value = null
    return
  }
  if (previewing.value) {
    pendingFilterReload = true
    return
  }
  pendingFilterReload = false
  if (importMode.value === 'text') {
    textInput.value = buildImportTextSample(filteredSampleItems.value)
    void previewText()
  } else {
    void previewSample(lastFileKind.value)
  }
}

function selectSampleChip(chip: { subject: string; typeKey: QuestionType }): void {
  sampleSubject.value = chip.subject
  sampleType.value = chip.typeKey
  onSampleFilterChange()
}

function switchMode(mode: 'file' | 'text'): void {
  if (importMode.value === mode) return
  importMode.value = mode
  previewSeq += 1
  pendingFilterReload = false
  preview.value = null
  result.value = null
  rawText.value = ''
  fileName.value = ''
  previewing.value = false
}

async function fillTextSample(): Promise<void> {
  textInput.value = buildImportTextSample(filteredSampleItems.value)
  await previewText()
}

async function previewText(): Promise<void> {
  if (previewing.value) return
  const text = textInput.value.trim()
  if (!text) {
    fail('请先粘贴题目文本')
    return
  }
  await runPreview(
    () => importApi.preview(token.value, text, '粘贴文本.txt'),
    (parsed) => {
      rawText.value = text
      fileName.value = '粘贴文本.txt'
      preview.value = parsed
    }
  )
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

function downloadJsonExample(): void {
  const blob = new Blob([JSON.stringify(JSON_EXAMPLE, null, 2)], {
    type: 'application/json;charset=utf-8'
  })
  triggerDownload(blob, IMPORT_JSON_FILENAME)
}

function downloadDocxExample(): void {
  const bytes = buildImportDocxBytes()
  const blob = new Blob([bytes.slice().buffer], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  })
  triggerDownload(blob, IMPORT_DOCX_FILENAME)
}

function downloadTextExample(): void {
  const blob = new Blob([IMPORT_TEXT_SAMPLE], { type: 'text/plain;charset=utf-8' })
  triggerDownload(blob, '题库导入示例.txt')
}

async function previewSample(kind: 'csv' | 'json' | 'docx'): Promise<void> {
  if (previewing.value) return
  lastFileKind.value = kind
  const items = filteredSampleItems.value
  if (items.length === 0) {
    fail('当前筛选没有匹配的示例，请切换学科或题型')
    return
  }
  let raw = ''
  let name = ''
  if (kind === 'csv') {
    raw = buildImportCsvSample(items)
    name = IMPORT_CSV_FILENAME
  } else if (kind === 'json') {
    raw = JSON.stringify(items, null, 2)
    name = IMPORT_JSON_FILENAME
  } else {
    raw = bytesToBase64(buildImportDocxBytes(buildImportTextSample(items)))
    name = IMPORT_DOCX_FILENAME
  }
  await runPreview(
    () => importApi.preview(token.value, raw, name),
    (parsed) => {
      rawText.value = raw
      fileName.value = name
      preview.value = parsed
    }
  )
}

function setNotice(type: 'success' | 'error', text: string): void {
  notice.value = { type, text }
  if (noticeTimer) window.clearTimeout(noticeTimer)
  noticeTimer = window.setTimeout(() => {
    notice.value = null
  }, 8000)
}

function persistToken(value: string): void {
  token.value = value
  if (value) sessionStorage.setItem(TOKEN_KEY, value)
  else sessionStorage.removeItem(TOKEN_KEY)
}

function isAuthExpired(error: unknown): boolean {
  return /管理登录已失效/.test(msg(error, ''))
}

function handleAuthError(error: unknown): boolean {
  if (!isAuthExpired(error)) return false
  persistToken('')
  authed.value = false
  authChecked.value = true
  preview.value = null
  result.value = null
  setNotice('error', msg(error, '管理登录已失效，请重新输入管理密码'))
  return true
}

async function enter(): Promise<void> {
  if (loginLoading.value) return
  if (!pwdInput.value) {
    loginError.value = '请输入管理密码'
    return
  }
  loginLoading.value = true
  loginError.value = ''
  try {
    const auth = await parentAdminApi.auth(pwdInput.value)
    persistToken(auth.token)
    authed.value = true
    authChecked.value = true
    pwdInput.value = ''
  } catch (error) {
    loginError.value = msg(error, '登录失败')
  } finally {
    loginLoading.value = false
  }
}

function logout(): void {
  const old = token.value
  if (old) void parentAdminApi.logout(old).catch(() => undefined)
  persistToken('')
  authed.value = false
  authChecked.value = true
  preview.value = null
  result.value = null
  notice.value = null
}

async function bootstrap(): Promise<void> {
  const saved = token.value
  if (!saved) {
    authChecked.value = true
    return
  }
  try {
    await questionApi.page(saved, { page: 1, pageSize: 1 })
    authed.value = true
    authChecked.value = true
  } catch (error) {
    if (isAuthExpired(error)) {
      persistToken('')
      authed.value = false
      authChecked.value = true
      setNotice('error', '管理登录已失效，请重新输入管理密码')
    } else {
      authed.value = true
      authChecked.value = true
    }
  }
}

function fail(detail: string): void {
  setNotice('error', detail)
}

function openPicker(): void {
  fileInput.value?.click()
}

function onDragOver(): void {
  dragging.value = true
}

function onDragLeave(): void {
  dragging.value = false
}

function onDrop(event: DragEvent): void {
  dragging.value = false
  const file = event.dataTransfer?.files?.[0]
  if (file) void handleFile(file)
}

async function onFileChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) await handleFile(file)
}

async function handleFile(file: File): Promise<void> {
  const name = file.name.toLowerCase()
  const isDocx = name.endsWith('.docx')
  if (!name.endsWith('.csv') && !name.endsWith('.json') && !isDocx) {
    fail('仅支持 CSV、JSON 或 Word（.docx）文件')
    return
  }

  previewing.value = true
  preview.value = null
  result.value = null
  try {
    const raw = isDocx ? bytesToBase64(new Uint8Array(await file.arrayBuffer())) : await file.text()
    const parsed = await importApi.preview(token.value, raw, file.name)
    rawText.value = raw
    fileName.value = file.name
    preview.value = parsed
  } catch (error) {
    rawText.value = ''
    fileName.value = ''
    if (!handleAuthError(error)) fail(msg(error, t.common.status.error))
  } finally {
    previewing.value = false
  }
}

async function confirmImport(): Promise<void> {
  if (!rawText.value || !fileName.value || importing.value) return
  importing.value = true
  try {
    result.value = await importApi.commit(token.value, rawText.value, fileName.value)
    setNotice('success', `${t.admin.importDone}：新增 ${result.value.inserted}，跳过 ${result.value.skipped}`)
  } catch (error) {
    if (!handleAuthError(error)) fail(msg(error, t.common.status.error))
  } finally {
    importing.value = false
  }
}

function reselect(): void {
  result.value = null
  preview.value = null
  rawText.value = ''
  fileName.value = ''
  if (importMode.value === 'text') return
  openPicker()
}

function formatCell(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function downloadTemplate(): void {
  const blob = new Blob(['\ufeff' + t.admin.templateContent], { type: 'text/csv;charset=utf-8' })
  triggerDownload(blob, t.admin.templateFileName)
}

onMounted(() => {
  void bootstrap()
})

onBeforeUnmount(() => {
  if (noticeTimer) window.clearTimeout(noticeTimer)
})
</script>

<style scoped>
.admin-page {
  height: 100vh;
  height: 100dvh;
  overflow-y: auto;
  background: var(--bg);
  color: var(--ink);
  padding: calc(20px + env(safe-area-inset-top)) 20px calc(36px + env(safe-area-inset-bottom));
  box-sizing: border-box;
  font-size: 13.5px;
}

.admin-wrap {
  max-width: 1180px;
  margin: 0 auto;
}

.admin-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
  flex-wrap: wrap;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
}

.logo {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  object-fit: contain;
}

.brand-text {
  display: flex;
  flex-direction: column;
  line-height: 1.3;
}

.brand-text strong {
  font-size: 15px;
}

.brand-text small {
  font-size: 11.5px;
  color: var(--ink-faint);
}

.top-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.back-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid var(--line);
  color: var(--ink-soft);
  text-decoration: none;
  font-size: 13px;
  background: var(--bg-raised);
}

.back-link:hover {
  color: var(--accent);
  border-color: var(--accent);
}

.notice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border-radius: 10px;
  margin-bottom: 14px;
  font-size: 13px;
  line-height: 1.6;
  word-break: break-word;
}

.notice.success {
  background: var(--success-soft);
  color: var(--success);
}

.notice.error {
  background: var(--danger-soft);
  color: var(--danger);
}

.notice-close {
  border: none;
  background: transparent;
  color: inherit;
  cursor: pointer;
  min-width: 32px;
  min-height: 32px;
  display: grid;
  place-items: center;
  flex-shrink: 0;
}

.login-card {
  max-width: 420px;
  margin: 40px auto 0;
  background: var(--bg-raised);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 22px;
  box-shadow: 0 8px 24px rgba(20, 30, 60, 0.06);
}

.login-card h2 {
  margin: 0 0 6px;
  font-size: 18px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.login-desc {
  margin: 0 0 16px;
  font-size: 13px;
  color: var(--ink-soft);
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 36px;
  padding: 6px 14px;
  border-radius: 9px;
  font-size: 13px;
  border: 1px solid var(--line-strong);
  background: var(--bg-raised);
  color: var(--ink-soft);
  cursor: pointer;
  white-space: nowrap;
}

.btn:hover:not(:disabled) {
  color: var(--accent);
  border-color: var(--accent);
}

.btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.btn.primary {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-contrast);
  font-weight: 600;
}

.btn.block {
  width: 100%;
  min-height: 40px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-bottom: 12px;
  min-width: 0;
}

.field > span {
  font-size: 12px;
  color: var(--ink-soft);
}

.input {
  width: 100%;
  box-sizing: border-box;
  min-height: 38px;
  border: 1px solid var(--line-strong);
  border-radius: 9px;
  padding: 0 12px;
  font-size: 14px;
  background: var(--bg-raised);
  color: var(--ink);
  font-family: inherit;
}

.input:focus {
  outline: none;
  border-color: var(--accent);
}

.hint {
  font-size: 12px;
  color: var(--ink-soft);
  margin: 6px 0 0;
  line-height: 1.65;
}

.form-error {
  margin: 8px 0 0;
  font-size: 12.5px;
  color: var(--danger);
  line-height: 1.6;
  word-break: break-word;
}

.muted {
  color: var(--ink-faint);
}

.small {
  font-size: 12px;
}

.admin-main {
  background: var(--bg-raised);
  border: 1px solid var(--line);
  border-radius: 14px;
  overflow: hidden;
}

.am-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--line);
  flex-wrap: wrap;
}

.am-head h3 {
  margin: 0;
  font-size: 16px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.am-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.bank-note {
  margin: 0;
  padding: 9px 16px;
  font-size: 12px;
  line-height: 1.65;
  color: var(--ink-soft);
  background: var(--accent-soft);
}

.import-grid {
  display: grid;
  grid-template-columns: 360px minmax(0, 1fr);
  gap: 16px;
  align-items: start;
  padding: 16px;
}

.panel {
  min-width: 0;
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--bg-raised);
}

.section-title {
  margin: 0 0 8px;
  font-size: 14px;
}

.field-list {
  margin: 10px 0 12px;
  padding-left: 16px;
  font-size: 12.5px;
  line-height: 1.9;
  color: var(--ink-soft);
}

.field-list li {
  margin-bottom: 2px;
  word-break: break-word;
}

.type-list {
  margin-top: 4px;
}

.sample-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 10px;
}

.sample-quick {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}

.full {
  width: 100%;
}

.file-name {
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.spread {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.drop-zone {
  margin-top: 10px;
  padding: 20px 18px;
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius);
  background: var(--bg-sunken);
  text-align: center;
  cursor: pointer;
  transition: border-color 0.1s ease, background 0.1s ease;
}

.drop-zone:hover,
.drop-zone.dragging {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.drop-zone > i {
  font-size: 28px;
  color: var(--ink-faint);
}

.drop-title {
  margin: 8px 0 2px;
  font-family: var(--font-display);
  font-size: 15px;
  color: var(--ink);
}

.drop-zone p {
  margin: 4px 0 8px;
}

.file-input {
  display: none;
}

.loading {
  padding: 32px 12px;
  text-align: center;
  font-size: 13px;
}

.preview {
  margin-top: 16px;
}

.preview-head {
  padding-bottom: 10px;
  border-bottom: 1px solid var(--line);
}

.preview-section {
  margin-top: 12px;
}

.tag-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.mini-tag {
  font-size: 11px;
  padding: 1px 7px;
  border-radius: 5px;
  background: var(--bg-sunken);
  color: var(--ink-soft);
}

.preview-scroll {
  margin-top: 12px;
  max-height: 360px;
  overflow: auto;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
}

.preview-table {
  width: 100%;
  min-width: 560px;
  border-collapse: collapse;
  font-size: 12.5px;
}

.preview-table th {
  position: sticky;
  top: 0;
  z-index: 1;
  padding: 8px 10px;
  text-align: left;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ink-faint);
  background: var(--bg-raised);
  border-bottom: 1px solid var(--line);
  white-space: nowrap;
}

.preview-table td {
  max-width: 220px;
  padding: 8px 10px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  border-bottom: 1px solid var(--line);
}

.preview-table tr:last-child td {
  border-bottom: none;
}

.confirm-btn {
  margin-top: 12px;
}

.preview-empty {
  margin-top: 18px;
  padding: 18px;
  text-align: center;
  border-radius: var(--radius);
  line-height: 1.7;
}

.result-stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-top: 14px;
}

.result-tile {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 12px 16px;
  border-radius: var(--radius);
  background: var(--bg-sunken);
  font-size: 12.5px;
  color: var(--ink-soft);
}

.result-tile strong {
  font-size: 24px;
  color: var(--accent);
}

.result-errors {
  margin-top: 16px;
}

.all-clear {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 8px 0 0;
  font-size: 12.5px;
  color: var(--success);
}

.error-list {
  margin: 8px 0 0;
  padding-left: 18px;
  max-height: 180px;
  overflow: auto;
  font-size: 12.5px;
  line-height: 1.75;
  color: var(--danger);
}

.actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 20px;
}

.template-btn {
  margin-top: 8px;
}

.mode-tabs {
  display: flex;
  gap: 4px;
  padding: 4px;
  background: var(--bg-sunken);
  border-radius: 10px;
  margin-bottom: 12px;
}

.mode-tab {
  flex: 1;
  border: none;
  background: transparent;
  border-radius: 8px;
  min-height: 36px;
  padding: 6px 8px;
  font-size: 13px;
  color: var(--ink-soft);
  cursor: pointer;
  white-space: normal;
  line-height: 1.35;
}

.mode-tab.on {
  background: var(--bg-raised);
  color: var(--accent);
  font-weight: 600;
  box-shadow: 0 1px 3px rgba(20, 40, 80, 0.12);
}

.small-btn {
  min-height: 32px;
  padding: 4px 10px;
  font-size: 12px;
}

.text-hint {
  margin: 0 0 8px;
}

.text-area {
  width: 100%;
  box-sizing: border-box;
  min-height: 220px;
  padding: 10px 12px;
  line-height: 1.65;
  font-size: 13px;
  resize: vertical;
  font-family: inherit;
  margin-bottom: 10px;
}

.preview-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

.stat {
  font-size: 12px;
  padding: 2px 9px;
  border-radius: 999px;
}

.stat.ok {
  background: var(--success-soft);
  color: var(--success);
}

.stat.skip {
  background: var(--bg-sunken);
  color: var(--ink-soft);
}

.stat.bad {
  background: var(--danger-soft);
  color: var(--danger);
}

.preview-errors {
  margin-top: 10px;
}

.sample-catalog {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
}

.catalog-note {
  margin: 0 0 8px;
  line-height: 1.6;
}

.catalog-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.catalog-chip {
  border: 1px solid var(--line-strong);
  background: var(--bg-raised);
  color: var(--ink-soft);
  border-radius: 999px;
  padding: 3px 9px;
  font-size: 11.5px;
  line-height: 1.5;
  cursor: pointer;
  max-width: 100%;
}

.catalog-chip:hover,
.catalog-chip.on {
  border-color: var(--accent);
  color: var(--accent);
  background: var(--accent-soft);
}

.sample-filter {
  margin-bottom: 12px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--bg-sunken);
}

.filter-line {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.inline-field {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  color: var(--ink-soft);
  min-width: 0;
  flex: 1 1 180px;
}

.inline-field > span {
  white-space: nowrap;
}

.inline-field .select {
  flex: 1;
  min-width: 0;
  min-height: 32px;
  border: 1px solid var(--line-strong);
  border-radius: 8px;
  padding: 0 8px;
  font-size: 13px;
  background: var(--bg-raised);
  color: var(--ink);
  font-family: inherit;
}

.inline-field .select:focus {
  outline: none;
  border-color: var(--accent);
}

.sample-filter-hint {
  margin: 8px 0 0;
}

@media (max-width: 1000px) {
  .import-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 760px) {
  .admin-page {
    padding: calc(14px + env(safe-area-inset-top)) 12px calc(24px + env(safe-area-inset-bottom));
  }

  .login-card {
    margin-top: 16px;
    padding: 18px;
  }

  .am-head {
    padding: 12px;
  }

  .am-actions {
    width: 100%;
  }

  .am-actions .btn {
    flex: 1;
    padding: 6px 8px;
  }

  .bank-note {
    padding: 9px 12px;
  }

  .import-grid {
    padding: 12px;
    gap: 12px;
  }

  .panel {
    padding: 12px;
  }

  .sample-actions .btn {
    white-space: normal;
    line-height: 1.4;
    padding: 7px 10px;
  }

  .spread {
    flex-wrap: wrap;
  }

  .actions .btn {
    flex: 1;
  }
}
</style>
