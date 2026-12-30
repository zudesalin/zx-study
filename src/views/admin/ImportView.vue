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
          <RouterLink to="/admin/questions" class="back-link">
            <i class="pi pi-database" />
            <span>题库管理</span>
          </RouterLink>
          <RouterLink to="/admin/videos" class="back-link">
            <i class="pi pi-video" />
            <span>视频管理</span>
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
              <button type="button" class="btn primary full" @click="downloadTemplate">
                <i class="pi pi-download" />
                <span>{{ t.admin.templateDownload }}</span>
              </button>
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
                  <p class="muted small">{{ t.admin.dropHint }}</p>
                  <button type="button" class="btn" @click.stop="openPicker">
                    <i class="pi pi-folder-open" />
                    <span>选择文件</span>
                  </button>
                </div>

                <input
                  ref="fileInput"
                  type="file"
                  accept=".csv,.json"
                  class="file-input"
                  @change="onFileChange"
                />

                <div v-if="previewing" class="loading muted">
                  <i class="pi pi-spin pi-spinner" /> {{ t.common.status.loading }}
                </div>

                <div v-else-if="preview" class="preview">
                  <div class="spread preview-head">
                    <strong>{{ t.admin.previewTitle }}</strong>
                    <span class="muted small">{{ t.admin.previewCount(preview.total) }}</span>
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
                    :disabled="importing"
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
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { importApi, parentAdminApi, questionApi } from '@/api'
import { t } from '@/i18n'
import type { ImportPreview, ImportResult } from '@shared/types'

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
const fileName = ref('')
const rawText = ref('')
const preview = ref<ImportPreview | null>(null)
const result = ref<ImportResult | null>(null)
const previewing = ref(false)
const importing = ref(false)
const dragging = ref(false)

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
  if (!name.endsWith('.csv') && !name.endsWith('.json')) {
    fail(t.admin.dropHint)
    return
  }

  previewing.value = true
  preview.value = null
  result.value = null
  try {
    const raw = await file.text()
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
  openPicker()
}

function formatCell(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function downloadTemplate(): void {
  const blob = new Blob(['\ufeff' + t.admin.templateContent], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = t.admin.templateFileName
  link.click()
  URL.revokeObjectURL(url)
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
  grid-template-columns: 300px minmax(0, 1fr);
  gap: 16px;
  align-items: start;
  padding: 16px;
}

.panel {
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
  max-height: 260px;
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

@media (max-width: 1000px) {
  .import-grid {
    grid-template-columns: 1fr;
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

  .actions .btn {
    flex: 1;
  }
}
</style>
