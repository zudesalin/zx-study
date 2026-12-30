<template>
  <div class="admin-page">
    <div class="admin-wrap">
      <header class="admin-top">
        <div class="brand">
          <img src="@/assets/logo.png" alt="正贤学习平台" class="logo" />
          <div class="brand-text">
            <strong>正贤学习平台</strong>
            <small>家长管理 · AI 设置</small>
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
          <RouterLink to="/admin/import" class="back-link">
            <i class="pi pi-upload" />
            <span>批量导入</span>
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
        <h2><i class="pi pi-lock" /> 家长管理 · AI 设置</h2>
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
        <section class="ai-grid">
          <aside class="panel profile-panel">
            <div class="spread">
              <h2 class="section-title"><i class="pi pi-sliders-h" /> 已保存配置</h2>
              <button type="button" class="btn small-btn" @click="startNew">
                <i class="pi pi-plus" /> 新建
              </button>
            </div>
            <p v-if="loadingConfig" class="muted small">加载中…</p>
            <p v-else-if="profiles.length === 0" class="muted small empty-tip">
              还没有配置。填写右侧 OpenAI 兼容接口并保存后，即可在题库管理中使用 AI 修改与 AI 出题。
            </p>
            <ul v-else class="profile-list">
              <li
                v-for="item in profiles"
                :key="item.id"
                class="profile-item"
                :class="{ selecting: item.id === editingId, active: item.isActive }"
                @click="selectProfile(item)"
              >
                <div class="profile-name">
                  <strong>{{ item.name }}</strong>
                  <span v-if="item.isActive" class="active-badge">当前</span>
                </div>
                <div class="profile-sub">{{ item.model }} · {{ item.baseUrl }}</div>
                <div class="profile-sub">Key：{{ item.apiKeyMasked || '已保存' }}</div>
                <div class="profile-actions">
                  <button
                    v-if="!item.isActive"
                    type="button"
                    class="lnk"
                    @click.stop="activate(item)"
                  >
                    设为当前
                  </button>
                  <button type="button" class="lnk danger" @click.stop="remove(item)">删除</button>
                </div>
              </li>
            </ul>
            <button type="button" class="btn block logout-btn" @click="logout">退出登录</button>
          </aside>

          <section class="panel form-panel">
            <div class="spread">
              <h2 class="section-title">{{ editingId ? '编辑配置' : '新增配置' }}</h2>
              <span class="muted small">{{ editingId ? '留空 API Key 表示保留已保存的 Key' : 'API Key 必填' }}</span>
            </div>
            <p class="bank-note ai-note">
              支持 DeepSeek、豆包（火山方舟）、OpenAI 以及其它兼容 <code>/chat/completions</code> 的接口。
              示例：DeepSeek Base URL 填 <code>https://api.deepseek.com</code>（模型如 <code>deepseek-chat</code>）；
              豆包填 <code>https://ark.cn-beijing.volces.com/api/v3</code>（模型填方舟接入点/模型名）；
              OpenAI 填 <code>https://api.openai.com/v1</code>（模型如 <code>gpt-4o-mini</code>）。
            </p>
            <p class="hint security-note">
              <i class="pi pi-shield" />
              API Key 只保存在本机用户库 <code>study-platform.db</code> 的 <code>app_setting</code> 表中，界面仅掩码显示，不写入日志、代码仓库或安装包。
            </p>

            <div class="form-grid">
              <label class="field">
                <span>配置名称</span>
                <input v-model="form.name" class="input" type="text" maxlength="60" placeholder="例如：DeepSeek 主力" />
              </label>
              <label class="field">
                <span>模型名（model）</span>
                <input v-model="form.model" class="input" type="text" maxlength="120" placeholder="例如：deepseek-chat" />
              </label>
            </div>
            <label class="field">
              <span>Base URL（OpenAI 兼容接口地址）</span>
              <input
                v-model="form.baseUrl"
                class="input"
                type="text"
                maxlength="500"
                placeholder="https://api.deepseek.com 或 https://api.openai.com/v1"
              />
            </label>
            <label class="field">
              <span>API Key</span>
              <input
                v-model="form.apiKey"
                class="input"
                type="password"
                maxlength="500"
                autocomplete="new-password"
                :placeholder="editingMaskedKey ? `已保存：${editingMaskedKey}（留空不修改）` : '请输入 API Key（仅保存在本机）'"
              />
            </label>
            <div class="form-grid grid-3">
              <label class="field">
                <span>温度 temperature（0-2）</span>
                <input v-model.number="form.temperature" class="input" type="number" min="0" max="2" step="0.1" />
              </label>
              <label class="field">
                <span>最大并发（1-8）</span>
                <input v-model.number="form.maxConcurrency" class="input" type="number" min="1" max="8" step="1" />
              </label>
              <label class="field">
                <span>超时（秒，5-600）</span>
                <input v-model.number="form.timeoutSec" class="input" type="number" min="5" max="600" step="5" />
              </label>
            </div>
            <p v-if="formError" class="form-error" role="alert">{{ formError }}</p>
            <p v-if="testResult" class="test-result" :class="testResult.ok ? 'ok' : 'bad'" role="status">
              <i :class="testResult.ok ? 'pi pi-check-circle' : 'pi pi-times-circle'" />
              {{ testResult.message }}
            </p>
            <div class="actions">
              <button type="button" class="btn" :disabled="testing || saving" @click="testConnection">
                <i class="pi" :class="testing ? 'pi-spin pi-spinner' : 'pi-bolt'" />
                <span>{{ testing ? '测试中…' : '测试连接' }}</span>
              </button>
              <button type="button" class="btn primary" :disabled="saving || testing" @click="save">
                <i class="pi pi-save" />
                <span>{{ saving ? '保存中…' : '保存配置' }}</span>
              </button>
              <button v-if="editingId" type="button" class="btn" @click="startNew">取消编辑</button>
            </div>
          </section>
        </section>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { aiApi, parentAdminApi, questionApi } from '@/api'
import type { AiConfigResponse, AiProfilePublic, AiTestResult } from '@shared/ai'

const TOKEN_KEY = 'zxstudy.videoAdminToken'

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

const profiles = ref<AiProfilePublic[]>([])
const activeId = ref<string | null>(null)
const loadingConfig = ref(false)
const editingId = ref<string | null>(null)
const saving = ref(false)
const testing = ref(false)
const formError = ref('')
const testResult = ref<AiTestResult | null>(null)

const form = reactive({
  name: '',
  baseUrl: '',
  apiKey: '',
  model: '',
  temperature: 0.3,
  maxConcurrency: 2,
  timeoutSec: 60
})

const editingProfile = computed(() => profiles.value.find((item) => item.id === editingId.value) ?? null)
const editingMaskedKey = computed(() => editingProfile.value?.apiKeyMasked ?? '')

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
  profiles.value = []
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
    pwdInput.value = ''
    authed.value = true
    authChecked.value = true
    await loadConfig()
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
  profiles.value = []
  editingId.value = null
  notice.value = null
}

function fillForm(item: AiProfilePublic | null): void {
  formError.value = ''
  testResult.value = null
  form.apiKey = ''
  if (!item) {
    form.name = ''
    form.baseUrl = ''
    form.model = ''
    form.temperature = 0.3
    form.maxConcurrency = 2
    form.timeoutSec = 60
    return
  }
  form.name = item.name
  form.baseUrl = item.baseUrl
  form.model = item.model
  form.temperature = item.temperature
  form.maxConcurrency = item.maxConcurrency
  form.timeoutSec = Math.round(item.timeoutMs / 1000)
}

function parseConfig(result: AiConfigResponse): void {
  profiles.value = result.profiles
  activeId.value = result.activeId
}

async function loadConfig(): Promise<void> {
  loadingConfig.value = true
  try {
    const result = await aiApi.config(token.value)
    parseConfig(result)
    const current = profiles.value.find((item) => item.id === editingId.value) ??
      profiles.value.find((item) => item.id === result.activeId) ??
      profiles.value[0] ??
      null
    if (current) {
      editingId.value = current.id
      fillForm(current)
    } else {
      editingId.value = null
      fillForm(null)
    }
  } catch (error) {
    if (!handleAuthError(error)) setNotice('error', msg(error, '加载 AI 配置失败'))
  } finally {
    loadingConfig.value = false
  }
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
    await loadConfig()
  } catch (error) {
    if (isAuthExpired(error)) {
      persistToken('')
      authed.value = false
      authChecked.value = true
    } else {
      authed.value = true
      authChecked.value = true
      await loadConfig()
    }
  }
}

function startNew(): void {
  editingId.value = null
  fillForm(null)
}

function selectProfile(item: AiProfilePublic): void {
  editingId.value = item.id
  fillForm(item)
}

async function activate(item: AiProfilePublic): Promise<void> {
  try {
    parseConfig(await aiApi.activateProfile(token.value, item.id))
    setNotice('success', `已切换当前 AI 配置：${item.name}`)
  } catch (error) {
    if (!handleAuthError(error)) setNotice('error', msg(error, '切换失败'))
  }
}

async function remove(item: AiProfilePublic): Promise<void> {
  try {
    const result = await aiApi.deleteProfile(token.value, item.id)
    parseConfig(result)
    if (editingId.value === item.id) {
      const next = profiles.value.find((p) => p.id === result.activeId) ?? profiles.value[0] ?? null
      editingId.value = next?.id ?? null
      fillForm(next)
    }
    setNotice('success', `已删除配置：${item.name}`)
  } catch (error) {
    if (!handleAuthError(error)) setNotice('error', msg(error, '删除失败'))
  }
}

function validateForm(requireKey: boolean): boolean {
  formError.value = ''
  if (!form.name.trim()) {
    formError.value = '请填写配置名称'
    return false
  }
  if (!/^https?:\/\//i.test(form.baseUrl.trim())) {
    formError.value = 'Base URL 应以 http:// 或 https:// 开头'
    return false
  }
  if (!form.model.trim()) {
    formError.value = '请填写模型名'
    return false
  }
  if (requireKey && !form.apiKey.trim() && !editingId.value) {
    formError.value = '请填写 API Key'
    return false
  }
  const temperature = Number(form.temperature)
  if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
    formError.value = 'temperature 应在 0 到 2 之间'
    return false
  }
  const concurrency = Number(form.maxConcurrency)
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 8) {
    formError.value = '最大并发应为 1-8 的整数'
    return false
  }
  const timeout = Number(form.timeoutSec)
  if (!Number.isFinite(timeout) || timeout < 5 || timeout > 600) {
    formError.value = '超时应为 5-600 秒'
    return false
  }
  return true
}

function buildDraft(): Record<string, unknown> {
  return {
    id: editingId.value || undefined,
    baseUrl: form.baseUrl.trim(),
    apiKey: form.apiKey.trim() || undefined,
    model: form.model.trim(),
    temperature: Number(form.temperature),
    maxConcurrency: Number(form.maxConcurrency),
    timeoutMs: Math.round(Number(form.timeoutSec) * 1000)
  }
}

async function testConnection(): Promise<void> {
  if (testing.value) return
  testResult.value = null
  if (!validateForm(false)) return
  if (!form.apiKey.trim() && !editingId.value) {
    formError.value = '请填写 API Key'
    return
  }
  testing.value = true
  try {
    testResult.value = await aiApi.test(token.value, {
      profileId: editingId.value || undefined,
      draft: buildDraft()
    })
  } catch (error) {
    if (handleAuthError(error)) return
    testResult.value = { ok: false, message: msg(error, '连接测试失败') }
  } finally {
    testing.value = false
  }
}

async function save(): Promise<void> {
  if (saving.value) return
  if (!validateForm(true)) return
  saving.value = true
  try {
    const saved = await aiApi.saveProfile(token.value, {
      id: editingId.value || undefined,
      name: form.name.trim(),
      baseUrl: form.baseUrl.trim(),
      apiKey: form.apiKey.trim() || undefined,
      model: form.model.trim(),
      temperature: Number(form.temperature),
      maxConcurrency: Number(form.maxConcurrency),
      timeoutMs: Math.round(Number(form.timeoutSec) * 1000)
    })
    editingId.value = saved.id
    await loadConfig()
    setNotice('success', `配置已保存：${saved.name}`)
  } catch (error) {
    if (handleAuthError(error)) return
    formError.value = msg(error, '保存失败')
  } finally {
    saving.value = false
  }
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
}

.login-card {
  max-width: 420px;
  margin: 40px auto 0;
  background: var(--bg-raised);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 22px;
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

.ai-grid {
  display: grid;
  grid-template-columns: 320px minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}

.panel {
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--bg-raised);
}

.section-title {
  margin: 0;
  font-size: 15px;
  display: flex;
  align-items: center;
  gap: 6px;
}

.spread {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.profile-panel .section-title {
  margin-bottom: 10px;
}

.profile-list {
  list-style: none;
  margin: 12px 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.profile-item {
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 10px;
  cursor: pointer;
  background: var(--bg-raised);
}

.profile-item.selecting {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.profile-name {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13.5px;
}

.active-badge {
  font-size: 10.5px;
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--success-soft);
  color: var(--success);
}

.profile-sub {
  margin-top: 3px;
  font-size: 11.5px;
  color: var(--ink-soft);
  word-break: break-all;
  line-height: 1.5;
}

.profile-actions {
  display: flex;
  gap: 8px;
  margin-top: 4px;
}

.lnk {
  border: none;
  background: transparent;
  color: var(--accent);
  cursor: pointer;
  font-size: 12px;
  padding: 4px 0;
}

.lnk.danger {
  color: var(--danger);
}

.empty-tip {
  line-height: 1.7;
  margin: 8px 0 12px;
}

.logout-btn {
  margin-top: 10px;
}

.ai-note {
  margin: 12px 0 8px;
  padding: 9px 12px;
  border-radius: 9px;
  background: var(--accent-soft);
  color: var(--ink-soft);
  font-size: 12px;
  line-height: 1.75;
}

.ai-note code,
.security-note code {
  background: var(--bg-sunken);
  padding: 0 4px;
  border-radius: 4px;
}

.security-note {
  margin: 0 0 14px;
  color: var(--ink-soft);
  line-height: 1.7;
}

.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.form-grid.grid-3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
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

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 38px;
  padding: 6px 16px;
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
}

.btn.small-btn {
  min-height: 32px;
  padding: 4px 10px;
  font-size: 12px;
}

.actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 6px;
}

.form-error {
  margin: 4px 0 8px;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--danger-soft);
  color: var(--danger);
  font-size: 12.5px;
  line-height: 1.6;
}

.test-result {
  margin: 6px 0 8px;
  padding: 8px 10px;
  border-radius: 8px;
  font-size: 12.5px;
  line-height: 1.6;
  display: flex;
  align-items: flex-start;
  gap: 6px;
  word-break: break-word;
}

.test-result.ok {
  background: var(--success-soft);
  color: var(--success);
}

.test-result.bad {
  background: var(--danger-soft);
  color: var(--danger);
}

.hint {
  font-size: 12px;
  color: var(--ink-soft);
  line-height: 1.65;
  margin: 6px 0 0;
}

.muted {
  color: var(--ink-faint);
}

.small {
  font-size: 12px;
}

@media (max-width: 900px) {
  .ai-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 760px) {
  .admin-page {
    padding: calc(14px + env(safe-area-inset-top)) 12px calc(24px + env(safe-area-inset-bottom));
  }

  .form-grid,
  .form-grid.grid-3 {
    grid-template-columns: 1fr;
    gap: 0;
  }

  .actions .btn {
    flex: 1;
  }
}
</style>
