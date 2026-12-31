<template>
  <div class="admin-page">
    <div class="admin-wrap">
      <header class="admin-top">
        <div class="brand">
          <img src="@/assets/logo.png" alt="正贤学习平台" class="logo" />
          <div class="brand-text">
            <strong>正贤学习平台</strong>
            <small>家长管理 · 题库管理</small>
          </div>
        </div>
        <div class="top-actions">
          <RouterLink to="/full-exam-demo" class="back-link">
            <i class="pi pi-file" />
            <span>完整试卷示例</span>
          </RouterLink>
          <RouterLink to="/admin/videos" class="back-link">
            <i class="pi pi-video" />
            <span>视频管理</span>
          </RouterLink>
          <RouterLink to="/admin/import" class="back-link">
            <i class="pi pi-upload" />
            <span>批量导入</span>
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
        <h2><i class="pi pi-lock" /> 家长管理 · 题库管理</h2>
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
            <h3><i class="pi pi-database" /> 题库管理</h3>
            <div class="am-actions">
              <button type="button" class="btn" @click="openPasswordDialog">修改密码</button>
              <button type="button" class="btn" @click="logout">退出登录</button>
              <button type="button" class="btn primary" @click="openCreate">
                <i class="pi pi-plus" />
                <span>新增题目</span>
              </button>
            </div>
          </div>

          <div class="bank-note">
            <i class="pi pi-info-circle" />
            <span>
              内置题库保持只读；家长新增的题目与对内置题目的修改/删除均保存在用户库，升级不丢失。
            </span>
          </div>

          <div class="filters">
            <label class="filter">
              <span>学科</span>
              <select v-model.number="filters.subjectId" class="select" @change="applyFilters">
                <option value="">全部</option>
                <option v-for="s in subjects" :key="s.id" :value="s.id">{{ s.name }}</option>
              </select>
            </label>
            <label class="filter">
              <span>年级</span>
              <select v-model.number="filters.grade" class="select" @change="applyFilters">
                <option value="">全部</option>
                <option v-for="g in 6" :key="g" :value="g">{{ GRADE_LABEL(g) }}</option>
              </select>
            </label>
            <label class="filter">
              <span>题型</span>
              <select v-model="filters.type" class="select" @change="applyFilters">
                <option value="">全部</option>
                <option v-for="item in filterTypeOptions" :key="item" :value="item">
                  {{ questionTypeLabel(item, filterSubjectName) }}
                </option>
              </select>
            </label>
            <label class="filter">
              <span>来源</span>
              <select v-model="filters.origin" class="select" @change="applyFilters">
                <option value="">全部</option>
                <option value="bank">内置题库</option>
                <option value="user">家长新增</option>
                <option value="override">家长修改</option>
              </select>
            </label>
            <div class="filter filter-keyword">
              <input
                v-model="filters.keyword"
                class="input keyword-input"
                type="search"
                maxlength="100"
                placeholder="搜索题干 / 解析 / 来源"
                aria-label="关键词搜索"
                @keyup.enter="applyFilters"
              />
              <button type="button" class="btn" @click="applyFilters">
                <i class="pi pi-search" />
                <span>搜索</span>
              </button>
              <button type="button" class="btn" @click="resetFilters">重置</button>
            </div>
          </div>

          <div class="ai-toolbar">
            <div class="sel-info">
              <span class="sel-count">已选 <strong>{{ selectedIds.length }}</strong> 题</span>
              <button
                type="button"
                class="btn small-btn"
                :disabled="loadingList || items.length === 0"
                @click="togglePageSelection"
              >
                {{ pageAllSelected ? '取消本页全选' : '全选本页' }}
              </button>
              <button
                type="button"
                class="btn small-btn"
                :disabled="selectingByFilter || loadingList"
                @click="selectByFilter"
              >
                <i class="pi" :class="selectingByFilter ? 'pi-spin pi-spinner' : 'pi-filter'" />
                <span>按当前筛选全选（最多 100 题）</span>
              </button>
              <button
                type="button"
                class="btn small-btn"
                :disabled="selectedIds.length === 0"
                @click="clearSelection"
              >
                清空选择
              </button>
            </div>
            <div class="ai-actions">
              <button
                type="button"
                class="btn"
                :disabled="selectedIds.length === 0"
                @click="openAiModify"
              >
                <i class="pi pi-sparkles" />
                <span>AI 批量修改</span>
              </button>
              <button type="button" class="btn" @click="openAiGenerate">
                <i class="pi pi-plus-circle" />
                <span>{{ selectedIds.length > 0 ? 'AI 出题 / 同类加难' : 'AI 出题' }}</span>
              </button>
            </div>
          </div>

          <div class="list-bar">
            <span class="muted">
              共 {{ total }} 道题<span v-if="total > 0">，第 {{ page }} / {{ totalPages }} 页</span>
            </span>
            <div class="list-bar-right">
              <span v-if="loadingList" class="loading-inline">
                <i class="pi pi-spin pi-spinner" /> 加载中…
              </span>
              <label class="psize">
                每页
                <select v-model.number="pageSize" class="select" @change="applyFilters">
                  <option :value="10">10</option>
                  <option :value="20">20</option>
                  <option :value="50">50</option>
                </select>
                条
              </label>
            </div>
          </div>

          <div v-if="listError" class="list-error-box">
            <span>{{ listError }}</span>
            <button type="button" class="btn" @click="loadList">重试</button>
          </div>

          <div v-else-if="loadingList && items.length === 0" class="empty">加载中…</div>

          <div v-else-if="items.length === 0" class="empty">
            <template v-if="hasActiveFilter">
              <p class="empty-title">没有符合条件的题目</p>
              <p class="empty-sub">可以调整筛选条件或关键词后再试。</p>
              <button type="button" class="btn" @click="resetFilters">清除筛选条件</button>
            </template>
            <template v-else>
              <p class="empty-title">题库暂无题目</p>
              <p class="empty-sub">点击「新增题目」添加第一道题，保存后会自动进入练习与组卷。</p>
              <button type="button" class="btn primary" @click="openCreate">
                <i class="pi pi-plus" />
                <span>新增题目</span>
              </button>
            </template>
          </div>

          <template v-else>
            <div class="table-wrap" :class="{ dim: loadingList }">
              <table class="vt q-table">
                <thead>
                  <tr>
                    <th class="sel-col">
                      <input
                        type="checkbox"
                        :checked="pageAllSelected"
                        :disabled="items.length === 0"
                        aria-label="全选本页"
                        @change="togglePageSelection"
                      />
                    </th>
                    <th>题目</th>
                    <th>学科 / 年级</th>
                    <th>题型</th>
                    <th>难度</th>
                    <th>来源</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in items" :key="item.id" class="row-click" @click="openDetail(item)">
                    <td class="sel-col" @click.stop>
                      <input
                        type="checkbox"
                        :checked="isSelected(item.id)"
                        :aria-label="`选择题目 ${item.id}`"
                        @change="toggleSelect(item.id)"
                      />
                    </td>
                    <td>
                      <div class="q-cell">
                        <span class="q-stem" :title="item.stem">{{ stemSnippet(item.stem, 72) }}</span>
                        <span v-if="item.knowledgeName" class="q-sub">知识点：{{ item.knowledgeName }}</span>
                      </div>
                    </td>
                    <td class="nowrap">
                      <span class="tag" :class="`subj-${item.subjectId}`">{{ subjectName(item.subjectId) }}</span>
                      <span class="grade-text">{{ GRADE_LABEL(item.grade) }}</span>
                    </td>
                    <td class="nowrap">{{ QUESTION_TYPE_LABELS[item.type] }}</td>
                    <td class="nowrap">{{ difficultyLabel(item.difficulty) }}</td>
                    <td>
                      <span class="pill" :class="`origin-${item.origin ?? 'bank'}`">{{ originLabel(item) }}</span>
                      <span v-if="item.source" class="q-source" :title="item.source">{{ item.source }}</span>
                    </td>
                    <td class="row-actions" @click.stop>
                      <button type="button" class="lnk" @click="openDetail(item)">查看</button>
                      <button type="button" class="lnk" @click="openEdit(item)">编辑</button>
                      <button type="button" class="lnk del" @click="askDelete(item)">删除</button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div class="cards" :class="{ dim: loadingList }">
              <article v-for="item in items" :key="item.id" class="mcard" @click="openDetail(item)">
                <div class="mcard-top" @click.stop>
                  <label class="check-label">
                    <input
                      type="checkbox"
                      :checked="isSelected(item.id)"
                      :aria-label="`选择题目 ${item.id}`"
                      @change="toggleSelect(item.id)"
                    />
                    <span>选择此题</span>
                  </label>
                </div>
                <div class="mcard-stem">{{ stemSnippet(item.stem, 88) }}</div>
                <div v-if="item.knowledgeName" class="q-sub">知识点：{{ item.knowledgeName }}</div>
                <div class="mcard-meta">
                  <span class="tag" :class="`subj-${item.subjectId}`">{{ subjectName(item.subjectId) }}</span>
                  <span>{{ GRADE_LABEL(item.grade) }}</span>
                  <span>{{ QUESTION_TYPE_LABELS[item.type] }}</span>
                  <span>{{ difficultyLabel(item.difficulty) }}</span>
                  <span class="pill" :class="`origin-${item.origin ?? 'bank'}`">{{ originLabel(item) }}</span>
                </div>
                <div class="mcard-actions" @click.stop>
                  <button type="button" class="lnk" @click="openDetail(item)">查看</button>
                  <button type="button" class="lnk" @click="openEdit(item)">编辑</button>
                  <button type="button" class="lnk del" @click="askDelete(item)">删除</button>
                </div>
              </article>
            </div>

            <div v-if="totalPages > 1" class="pager">
              <button
                type="button"
                class="btn"
                :disabled="page <= 1 || loadingList"
                @click="goPage(page - 1)"
              >
                上一页
              </button>
              <span class="pager-info">第 {{ page }} / {{ totalPages }} 页 · 共 {{ total }} 题</span>
              <button
                type="button"
                class="btn"
                :disabled="page >= totalPages || loadingList"
                @click="goPage(page + 1)"
              >
                下一页
              </button>
            </div>
          </template>
        </section>
      </template>
    </div>

    <QuestionDetailDialog
      v-model:visible="detailVisible"
      :question="detailQuestion"
      :subjects="subjects"
      @edit="onDetailEdit"
    />

    <QuestionFormDialog
      v-model:visible="formVisible"
      :question="editingQuestion"
      :subjects="subjects"
      :token="token"
      :default-subject-id="filters.subjectId === '' ? null : filters.subjectId"
      :default-grade="filters.grade === '' ? null : filters.grade"
      @saved="onSaved"
    />

    <AiModifyDialog
      v-model:visible="aiModifyVisible"
      :token="token"
      :selected-ids="selectedIds"
      @applied="onAiApplied"
    />

    <AiGenerateDialog
      v-model:visible="aiGenerateVisible"
      :token="token"
      :subjects="subjects"
      :default-subject-id="filters.subjectId === '' ? null : filters.subjectId"
      :default-grade="filters.grade === '' ? null : filters.grade"
      :default-type="filters.type || null"
      :reference-ids="aiGenerateRefIds"
      @applied="onAiApplied"
    />

    <Dialog
      v-model:visible="deleteVisible"
      modal
      :draggable="false"
      header="确认删除题目"
      :style="{ width: 'min(460px, 94vw)' }"
    >
      <div v-if="deletingQuestion" class="del-body">
        <p class="del-stem">{{ stemSnippet(deletingQuestion.stem, 100) }}</p>
        <p v-if="deletingQuestion.origin === 'bank' || deletingQuestion.origin === 'override'" class="hint">
          这是内置题库题目（或基于内置题库的修改版）。删除后会从练习、组卷、错题和统计中隐藏；内置题库文件不会被修改。此操作不可恢复。
        </p>
        <p v-else class="hint">
          删除后该题目不再出现在练习、组卷、错题和统计中。此操作不可恢复。
        </p>
        <p v-if="deleteError" class="form-error">{{ deleteError }}</p>
      </div>
      <template #footer>
        <button type="button" class="btn" :disabled="deleting" @click="deleteVisible = false">取消</button>
        <button type="button" class="btn danger-solid" :disabled="deleting" @click="confirmDelete">
          {{ deleting ? '删除中…' : '确认删除' }}
        </button>
      </template>
    </Dialog>

    <Dialog
      v-model:visible="pwdVisible"
      modal
      :draggable="false"
      header="修改管理密码"
      :style="{ width: 'min(420px, 94vw)' }"
    >
      <div class="form-body">
        <label class="field">
          <span>当前密码</span>
          <input v-model="pwdOld" class="input" type="password" autocomplete="current-password" />
        </label>
        <label class="field">
          <span>新密码（4-32 位，不含空格）</span>
          <input v-model="pwdNew" class="input" type="password" autocomplete="new-password" />
        </label>
        <label class="field">
          <span>确认新密码</span>
          <input v-model="pwdConfirm" class="input" type="password" autocomplete="new-password" />
        </label>
        <p v-if="pwdError" class="form-error">{{ pwdError }}</p>
      </div>
      <template #footer>
        <button type="button" class="btn" @click="pwdVisible = false">取消</button>
        <button type="button" class="btn primary" :disabled="pwdSaving" @click="submitPassword">
          {{ pwdSaving ? '保存中…' : '确认修改' }}
        </button>
      </template>
    </Dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { RouterLink } from 'vue-router'
import Dialog from 'primevue/dialog'
import QuestionDetailDialog from '@/components/admin/QuestionDetailDialog.vue'
import QuestionFormDialog from '@/components/admin/QuestionFormDialog.vue'
import AiModifyDialog from '@/components/admin/AiModifyDialog.vue'
import AiGenerateDialog from '@/components/admin/AiGenerateDialog.vue'
import { contentApi, parentAdminApi, questionApi } from '@/api'
import {
  DIFFICULTY_LABELS,
  GRADE_LABEL,
  QUESTION_TYPE_LABELS,
  questionTypeLabel,
  typesForSubject
} from '@shared/constants'
import type { Question, QuestionFilter, QuestionOrigin, QuestionType, Subject } from '@shared/types'

const TOKEN_KEY = 'zxstudy.videoAdminToken'
const SUBJECT_FALLBACK: Record<number, string> = { 1: '语文', 2: '数学', 3: '英语' }
const ORIGIN_LABELS: Record<QuestionOrigin, string> = {
  bank: '内置题库',
  user: '家长新增',
  override: '家长修改'
}

function msg(error: unknown, fallback = '操作失败'): string {
  return error instanceof Error && error.message ? error.message : fallback
}

function stemSnippet(stem: string, max: number): string {
  const text = stem.replace(/\s+/g, ' ').trim()
  return text.length > max ? `${text.slice(0, max)}…` : text
}

const token = ref(sessionStorage.getItem(TOKEN_KEY) ?? '')
const authed = ref(false)
const authChecked = ref(false)
const pwdInput = ref('')
const loginError = ref('')
const loginLoading = ref(false)

const subjects = ref<Subject[]>([])
const items = ref<Question[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(10)
const loadingList = ref(false)
const listError = ref('')
const filters = reactive<{
  subjectId: number | ''
  grade: number | ''
  type: QuestionType | ''
  origin: QuestionOrigin | ''
  keyword: string
}>({ subjectId: '', grade: '', type: '', origin: '', keyword: '' })

const filterSubjectName = computed(() => {
  if (filters.subjectId === '') return ''
  return (
    subjects.value.find((item) => item.id === filters.subjectId)?.name ??
    SUBJECT_FALLBACK[Number(filters.subjectId)] ??
    ''
  )
})
const filterTypeOptions = computed<QuestionType[]>(() => typesForSubject(filterSubjectName.value))

const detailVisible = ref(false)
const detailQuestion = ref<Question | null>(null)

const selectedIds = ref<number[]>([])
const selectingByFilter = ref(false)
const aiModifyVisible = ref(false)
const aiGenerateVisible = ref(false)
const aiGenerateRefIds = ref<number[]>([])

const pageAllSelected = computed(
  () => items.value.length > 0 && items.value.every((item) => selectedIds.value.includes(item.id))
)

function isSelected(id: number): boolean {
  return selectedIds.value.includes(id)
}

function toggleSelect(id: number): void {
  selectedIds.value = isSelected(id)
    ? selectedIds.value.filter((item) => item !== id)
    : [...selectedIds.value, id]
}

function togglePageSelection(): void {
  if (pageAllSelected.value) {
    const pageIds = new Set(items.value.map((item) => item.id))
    selectedIds.value = selectedIds.value.filter((id) => !pageIds.has(id))
  } else {
    selectedIds.value = Array.from(new Set([...selectedIds.value, ...items.value.map((item) => item.id)]))
  }
}

function clearSelection(): void {
  selectedIds.value = []
}

async function selectByFilter(): Promise<void> {
  if (selectingByFilter.value || !token.value) return
  selectingByFilter.value = true
  try {
    const result = await questionApi.ids(token.value, buildFilter(), 100)
    selectedIds.value = result.ids
    if (result.ids.length === 0) {
      setNotice('error', '当前筛选条件下没有题目')
    } else {
      const extra = result.total > result.ids.length ? `（共 ${result.total} 题，单次最多选择 100 题）` : ''
      setNotice('success', `已按当前筛选选择 ${result.ids.length} 题${extra}`)
    }
  } catch (error) {
    if (!handleAuthError(error)) setNotice('error', msg(error, '按筛选选择题目失败'))
  } finally {
    selectingByFilter.value = false
  }
}

function openAiModify(): void {
  if (selectedIds.value.length === 0) {
    setNotice('error', '请先勾选题目，或点击「按当前筛选全选」')
    return
  }
  aiModifyVisible.value = true
}

function openAiGenerate(): void {
  aiGenerateRefIds.value = [...selectedIds.value]
  aiGenerateVisible.value = true
}

function onAiApplied(): void {
  void loadList()
}

const formVisible = ref(false)
const formMode = ref<'create' | 'edit'>('create')
const editingQuestion = ref<Question | null>(null)

const deleteVisible = ref(false)
const deletingQuestion = ref<Question | null>(null)
const deleting = ref(false)
const deleteError = ref('')

const pwdVisible = ref(false)
const pwdOld = ref('')
const pwdNew = ref('')
const pwdConfirm = ref('')
const pwdError = ref('')
const pwdSaving = ref(false)

const notice = ref<{ type: 'success' | 'error'; text: string } | null>(null)
let noticeTimer: number | undefined

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value)))
const hasActiveFilter = computed(
  () =>
    filters.subjectId !== '' ||
    filters.grade !== '' ||
    filters.type !== '' ||
    filters.origin !== '' ||
    filters.keyword.trim() !== ''
)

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
  items.value = []
  total.value = 0
  listError.value = ''
  selectedIds.value = []
  aiModifyVisible.value = false
  aiGenerateVisible.value = false
  detailVisible.value = false
  formVisible.value = false
  setNotice('error', msg(error, '管理登录已失效，请重新输入管理密码'))
  return true
}

function subjectName(id: number): string {
  return subjects.value.find((item) => item.id === id)?.name ?? SUBJECT_FALLBACK[id] ?? '学科'
}

function originLabel(item: Question): string {
  return ORIGIN_LABELS[item.origin ?? 'bank'] ?? '内置题库'
}

function difficultyLabel(level: number): string {
  return DIFFICULTY_LABELS[level] ?? '中等'
}

function buildFilter(): QuestionFilter {
  const filter: QuestionFilter = { page: page.value, pageSize: pageSize.value }
  if (filters.subjectId !== '') filter.subjectId = Number(filters.subjectId)
  if (filters.grade !== '') filter.grade = Number(filters.grade)
  if (filters.type !== '') filter.types = [filters.type]
  if (filters.origin !== '') filter.origin = filters.origin
  const keyword = filters.keyword.trim()
  if (keyword) filter.keyword = keyword
  return filter
}

async function loadList(): Promise<void> {
  if (!token.value) return
  loadingList.value = true
  listError.value = ''
  try {
    const result = await questionApi.page(token.value, buildFilter())
    items.value = result.items
    total.value = result.total
    if (result.items.length === 0 && page.value > 1 && result.total > 0) {
      page.value = Math.max(1, Math.ceil(result.total / pageSize.value))
      loadingList.value = false
      await loadList()
      return
    }
  } catch (error) {
    if (!handleAuthError(error)) listError.value = msg(error, '加载题目列表失败')
  } finally {
    loadingList.value = false
  }
}

async function loadSubjects(): Promise<void> {
  try {
    const list = await contentApi.subjects()
    subjects.value = Array.isArray(list) ? list : []
  } catch {
    subjects.value = []
  }
}

function applyFilters(): void {
  if (filters.type !== '' && !filterTypeOptions.value.includes(filters.type)) {
    filters.type = ''
  }
  page.value = 1
  selectedIds.value = []
  if (authed.value) void loadList()
}

function resetFilters(): void {
  filters.subjectId = ''
  filters.grade = ''
  filters.type = ''
  filters.origin = ''
  filters.keyword = ''
  applyFilters()
}

function goPage(target: number): void {
  if (target < 1 || target > totalPages.value || loadingList.value) return
  page.value = target
  void loadList()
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
    const result = await parentAdminApi.auth(pwdInput.value)
    persistToken(result.token)
    authed.value = true
    authChecked.value = true
    pwdInput.value = ''
    page.value = 1
    await loadList()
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
  items.value = []
  total.value = 0
  listError.value = ''
  selectedIds.value = []
  detailVisible.value = false
  aiModifyVisible.value = false
  aiGenerateVisible.value = false

  formVisible.value = false
  deleteVisible.value = false
  notice.value = null
}

function openDetail(item: Question): void {
  detailQuestion.value = item
  detailVisible.value = true
}

function openCreate(): void {
  editingQuestion.value = null
  formMode.value = 'create'
  formVisible.value = true
}

function openEdit(item: Question): void {
  editingQuestion.value = item
  formMode.value = 'edit'
  formVisible.value = true
}

function onDetailEdit(item: Question): void {
  detailVisible.value = false
  openEdit(item)
}

async function onSaved(): Promise<void> {
  const wasCreate = formMode.value === 'create'
  setNotice('success', wasCreate ? '题目已新增，可在练习与组卷中使用' : '题目已保存')
  if (wasCreate) page.value = 1
  await loadList()
}

function askDelete(item: Question): void {
  deletingQuestion.value = item
  deleteError.value = ''
  deleteVisible.value = true
}

async function confirmDelete(): Promise<void> {
  if (!deletingQuestion.value || deleting.value) return
  deleting.value = true
  deleteError.value = ''
  try {
    await questionApi.remove(token.value, deletingQuestion.value.id)
    deleteVisible.value = false
    deletingQuestion.value = null
    setNotice('success', '题目已删除')
    await loadList()
  } catch (error) {
    if (!handleAuthError(error)) deleteError.value = msg(error, '删除题目失败')
  } finally {
    deleting.value = false
  }
}

function openPasswordDialog(): void {
  pwdOld.value = ''
  pwdNew.value = ''
  pwdConfirm.value = ''
  pwdError.value = ''
  pwdVisible.value = true
}

async function submitPassword(): Promise<void> {
  if (pwdSaving.value) return
  pwdError.value = ''
  if (!pwdOld.value) {
    pwdError.value = '请输入当前密码'
    return
  }
  if (pwdNew.value.length < 4 || pwdNew.value.length > 32) {
    pwdError.value = '新密码长度应为 4-32 位'
    return
  }
  if (/\s/.test(pwdNew.value)) {
    pwdError.value = '新密码不能包含空格'
    return
  }
  if (pwdNew.value !== pwdConfirm.value) {
    pwdError.value = '两次输入的新密码不一致'
    return
  }
  pwdSaving.value = true
  try {
    const result = await parentAdminApi.changePassword(token.value, pwdOld.value, pwdNew.value)
    persistToken(result.token)
    pwdVisible.value = false
    setNotice('success', '管理密码已修改')
  } catch (error) {
    if (!handleAuthError(error)) pwdError.value = msg(error, '修改密码失败')
  } finally {
    pwdSaving.value = false
  }
}

async function bootstrap(): Promise<void> {
  const saved = token.value
  if (!saved) {
    authChecked.value = true
    return
  }
  loadingList.value = true
  listError.value = ''
  try {
    const result = await questionApi.page(saved, buildFilter())
    authed.value = true
    authChecked.value = true
    items.value = result.items
    total.value = result.total
  } catch (error) {
    if (isAuthExpired(error)) {
      persistToken('')
      authed.value = false
      authChecked.value = true
      setNotice('error', '管理登录已失效，请重新输入管理密码')
    } else {
      authed.value = true
      authChecked.value = true
      listError.value = msg(error, '加载题目列表失败')
    }
  } finally {
    loadingList.value = false
  }
}

onMounted(() => {
  void loadSubjects()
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

.btn.danger-solid {
  background: var(--danger);
  border-color: var(--danger);
  color: #fff;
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

.input,
.select,
.textarea {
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

.input:focus,
.select:focus,
.textarea:focus {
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
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 9px 16px;
  font-size: 12px;
  line-height: 1.65;
  color: var(--ink-soft);
  background: var(--accent-soft);
}

.bank-note i {
  margin-top: 3px;
  color: var(--accent);
}

.filters {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  padding: 12px 16px;
  border-bottom: 1px solid var(--line);
}

.filter {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--ink-soft);
}

.filter .select {
  width: auto;
  min-width: 92px;
  min-height: 32px;
  height: 32px;
  padding: 0 8px;
  font-size: 12px;
  border-radius: 8px;
}

.filter-keyword {
  flex: 1 1 280px;
  min-width: 220px;
}

.keyword-input {
  flex: 1;
  min-width: 120px;
  min-height: 32px;
  height: 32px;
  padding: 0 10px;
  font-size: 12px;
  border-radius: 8px;
}

.filter-keyword .btn {
  min-height: 32px;
  padding: 4px 10px;
  font-size: 12px;
}

.ai-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 10px 16px;
  border-bottom: 1px solid var(--line);
  background: color-mix(in srgb, var(--accent) 4%, var(--bg-raised));
}

.sel-info,
.ai-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.sel-count {
  font-size: 12.5px;
  color: var(--ink-soft);
}

.btn.small-btn {
  min-height: 32px;
  padding: 4px 10px;
  font-size: 12px;
}

.sel-col {
  width: 36px;
  text-align: center;
}

.sel-col input {
  width: 16px;
  height: 16px;
  cursor: pointer;
}

.mcard-top {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 2px;
}

.check-label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--ink-soft);
  cursor: pointer;
}

.list-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 10px 16px;
  border-bottom: 1px solid var(--line);
  font-size: 12px;
}

.list-bar-right {
  display: flex;
  align-items: center;
  gap: 12px;
}

.loading-inline {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--accent);
}

.psize {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--ink-soft);
}

.psize .select {
  width: auto;
  min-height: 30px;
  height: 30px;
  padding: 0 6px;
  font-size: 12px;
  border-radius: 7px;
}

.list-error-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin: 12px 16px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--danger-soft);
  color: var(--danger);
  font-size: 12.5px;
  line-height: 1.6;
}

.table-wrap {
  width: 100%;
  overflow-x: auto;
}

.table-wrap.dim,
.cards.dim {
  opacity: 0.55;
  transition: opacity 0.12s ease;
}

.vt {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

.vt th {
  text-align: left;
  font-weight: 600;
  color: var(--ink-soft);
  font-size: 12px;
  padding: 10px 16px;
  background: color-mix(in srgb, var(--bg) 60%, var(--bg-raised));
  border-bottom: 1px solid var(--line);
  white-space: nowrap;
}

.vt td {
  padding: 10px 16px;
  border-bottom: 1px solid var(--line);
  vertical-align: middle;
}

.vt tr:last-child td {
  border-bottom: none;
}

.q-table .row-click {
  cursor: pointer;
}

.q-table .row-click:hover {
  background: color-mix(in srgb, var(--accent) 5%, var(--bg-raised));
}

.q-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 220px;
  max-width: 460px;
}

.q-stem {
  color: var(--ink);
  line-height: 1.55;
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.q-sub {
  font-size: 11.5px;
  color: var(--ink-faint);
}

.q-source {
  display: inline-block;
  margin-left: 6px;
  max-width: 110px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: middle;
  font-size: 11.5px;
  color: var(--ink-faint);
}

.grade-text {
  margin-left: 6px;
  font-size: 12px;
  color: var(--ink-soft);
}

.nowrap {
  white-space: nowrap;
}

.tag {
  --subject-color: #52525b;
  font-size: 11px;
  padding: 1px 7px;
  border-radius: 5px;
  background: color-mix(in srgb, var(--subject-color) 14%, var(--bg-raised));
  color: var(--subject-color);
  font-weight: 600;
  white-space: nowrap;
}

.tag.subj-1 {
  --subject-color: #b0432a;
}

.tag.subj-2 {
  --subject-color: #1f6f5c;
}

.tag.subj-3 {
  --subject-color: #2f5d8a;
}

.pill {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  display: inline-block;
  white-space: nowrap;
}

.pill.origin-bank {
  background: color-mix(in srgb, var(--bg) 70%, var(--bg-raised));
  color: var(--ink-soft);
}

.pill.origin-user {
  background: var(--success-soft);
  color: var(--success);
}

.pill.origin-override {
  background: var(--accent-soft);
  color: var(--accent);
}

.row-actions {
  white-space: nowrap;
}

.lnk {
  border: none;
  background: transparent;
  color: var(--accent);
  font-size: 12.5px;
  margin-right: 10px;
  cursor: pointer;
  padding: 4px 0;
  min-height: 30px;
}

.lnk:last-child {
  margin-right: 0;
}

.lnk.del {
  color: var(--danger);
}

.cards {
  display: none;
}

.empty {
  padding: 42px 16px;
  text-align: center;
  color: var(--ink-soft);
}

.empty-title {
  margin: 0 0 4px;
  font-size: 14px;
  color: var(--ink);
}

.empty-sub {
  margin: 0 0 14px;
  font-size: 12.5px;
  color: var(--ink-faint);
}

.pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 12px 16px;
  border-top: 1px solid var(--line);
}

.pager-info {
  font-size: 12.5px;
  color: var(--ink-soft);
}

.del-body {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.del-stem {
  margin: 0;
  padding: 10px 12px;
  border-radius: 9px;
  background: var(--bg-sunken);
  border: 1px solid var(--line);
  font-size: 13px;
  line-height: 1.7;
  color: var(--ink);
  word-break: break-word;
}

.form-body {
  max-height: calc(100dvh - 220px);
  overflow-y: auto;
  padding-right: 2px;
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

  .filters {
    padding: 10px 12px;
    gap: 6px;
  }

  .filter {
    flex: 1 1 44%;
  }

  .filter .select {
    flex: 1;
    min-width: 0;
  }

  .filter-keyword {
    flex: 1 1 100%;
    min-width: 0;
  }

  .ai-toolbar {
    padding: 10px 12px;
  }

  .sel-info,
  .ai-actions {
    width: 100%;
  }

  .sel-info .btn,
  .ai-actions .btn {
    flex: 1;
  }

  .list-bar {
    padding: 10px 12px;
  }

  .list-error-box {
    margin: 10px 12px;
  }

  .table-wrap {
    display: none;
  }

  .cards {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px;
  }

  .mcard {
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 10px;
    background: var(--bg-raised);
    cursor: pointer;
  }

  .mcard-stem {
    font-size: 13.5px;
    line-height: 1.6;
    color: var(--ink);
    overflow: hidden;
    text-overflow: ellipsis;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
  }

  .mcard-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 8px;
    font-size: 12px;
    color: var(--ink-soft);
  }

  .mcard-actions {
    display: flex;
    justify-content: flex-end;
    gap: 4px;
    margin-top: 8px;
    border-top: 1px solid var(--line);
    padding-top: 6px;
  }

  .mcard-actions .lnk {
    min-height: 40px;
    padding: 8px 10px;
    margin-right: 0;
    font-size: 13px;
  }

  .pager {
    padding: 10px 12px;
    gap: 8px;
  }

  .pager-info {
    font-size: 12px;
  }
}
</style>
