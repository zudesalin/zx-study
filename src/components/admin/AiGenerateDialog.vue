<template>
  <Dialog
    v-model:visible="visible"
    modal
    :draggable="false"
    header="AI 出题（生成更难的题）"
    :style="{ width: 'min(1000px, 96vw)' }"
    :dismissable-mask="!running && !applying"
    :closable="!running && !applying"
  >
    <div class="ai-generate">
      <p class="hint intro">
        按年级、学科、题型、数量与难度要求由 AI 生成带答案与解析的新题；结果先预览，确认后写入用户题表（内置题库保持只读），可立即用于练习、组卷与错题。
      </p>

      <div v-if="configLoaded && profiles.length === 0" class="config-tip">
        <i class="pi pi-exclamation-triangle" />
        <span>尚未配置 AI 接口。</span>
        <RouterLink to="/admin/ai" class="link" @click="visible = false">前往 AI 设置</RouterLink>
      </div>
      <div v-else-if="profiles.length > 0" class="profile-row">
        <label class="field profile-select">
          <span>使用 AI 配置</span>
          <select v-model="selectedProfileId" class="select" :disabled="running || applying">
            <option v-for="item in profiles" :key="item.id" :value="item.id">
              {{ item.name }}{{ item.isActive ? '（当前）' : '' }} · {{ item.model }}
            </option>
          </select>
        </label>
        <span class="muted small">接口地址：{{ activeProfile?.baseUrl }}</span>
      </div>

      <div class="form-grid grid-4">
        <label class="field">
          <span>年级</span>
          <select v-model.number="form.grade" class="select" :disabled="running || applying">
            <option v-for="g in 6" :key="g" :value="g">{{ GRADE_LABEL(g) }}</option>
          </select>
        </label>
        <label class="field">
          <span>学科</span>
          <select v-model.number="form.subjectId" class="select" :disabled="running || applying">
            <option v-for="s in subjects" :key="s.id" :value="s.id">{{ s.name }}</option>
          </select>
        </label>
        <label class="field">
          <span>册次</span>
          <select v-model="form.term" class="select" :disabled="running || applying">
            <option value="all">全册</option>
            <option value="first">上册</option>
            <option value="second">下册</option>
          </select>
        </label>
        <label class="field">
          <span>题型</span>
          <select v-model="form.type" class="select" :disabled="running || applying">
            <option v-for="item in typeOptions" :key="item" :value="item">
              {{ questionTypeLabel(item, subjectName) }}
            </option>
          </select>
        </label>
      </div>

      <div class="form-grid grid-4">
        <label class="field">
          <span>数量（1-10）</span>
          <input v-model.number="form.count" class="input" type="number" min="1" max="10" step="1" :disabled="running || applying" />
        </label>
        <label class="field">
          <span>难度</span>
          <select v-model="form.difficultyLevel" class="select" :disabled="running || applying">
            <option v-for="(label, key) in AI_DIFFICULTY_LABELS" :key="key" :value="key">
              {{ label }}
            </option>
          </select>
        </label>
        <label class="field span-2">
          <span>来源（可选，默认「AI 出题」）</span>
          <input v-model="form.source" class="input" type="text" maxlength="60" :disabled="running || applying" placeholder="AI 出题" />
        </label>
      </div>

      <label class="field">
        <span>知识点 / 主题要求（可选）</span>
        <textarea
          v-model="form.topic"
          class="textarea"
          rows="2"
          maxlength="300"
          :disabled="running || applying"
          placeholder="例如：四年级上册三位数乘两位数，结合生活购物情境；不超纲，重在灵活运用…"
        />
      </label>

      <div v-if="referenceIds.length > 0" class="reference-box">
        <label class="check-label">
          <input v-model="useReferences" type="checkbox" :disabled="running || applying" />
          <span>参考已选的 {{ referenceIds.length }} 道题，批量生成更难的同类题（不照抄原题，知识点相近但数字/情境/设问方式变化）</span>
        </label>
        <p class="muted small">
          {{ useReferences ? `将把前 ${Math.min(5, referenceIds.length)} 题作为参考发送给 AI，仅用于生成更难的同类新题。` : '不参考已选题目，按上方年级/学科/题型/主题自由出题。' }}
        </p>
      </div>

      <div class="run-row">
        <button
          type="button"
          class="btn"
          :disabled="running || applying || items.length === 0"
          @click="resetResults"
        >
          清空结果
        </button>
        <button
          type="button"
          class="btn primary"
          :disabled="running || applying || profiles.length === 0"
          @click="runGenerate"
        >
          <i class="pi" :class="running ? 'pi-spin pi-spinner' : 'pi-sparkles'" />
          <span>{{ running ? 'AI 生成中…' : items.length > 0 ? '重新生成' : '开始 AI 出题' }}</span>
        </button>
      </div>

      <p v-if="errorMsg" class="error-banner" role="alert">
        <i class="pi pi-times-circle" />
        <span>{{ errorMsg }}</span>
        <button type="button" class="btn small-btn" :disabled="running || applying" @click="runGenerate">
          重试
        </button>
      </p>
      <p v-if="message" class="success-banner" role="status">
        <i class="pi pi-check-circle" />
        <span>{{ message }}</span>
      </p>

      <template v-if="items.length > 0">
        <div class="results-head">
          <div class="stat-line">
            <strong>生成结果预览</strong>
            <span class="stat ok">可导入 {{ okCount }}</span>
            <span v-if="invalidCount > 0" class="stat bad">无效 {{ invalidCount }}</span>
            <span v-if="appliedIndices.length > 0" class="stat applied">已导入 {{ appliedIndices.length }}</span>
          </div>
          <label v-if="okCount > appliedIndices.length" class="check-label">
            <input type="checkbox" :checked="allApproved" @change="toggleAllApproved" /> 全选可导入
          </label>
        </div>

        <div class="result-list">
          <article
            v-for="(entry, index) in items"
            :key="index"
            class="result-card"
            :class="{ failed: !entry.ok, applied: isApplied(index) }"
          >
            <header class="card-head">
              <div class="card-title">
                <span class="idx">#{{ index + 1 }}</span>
                <span v-if="entry.ok && entry.item" class="qid">
                  {{ QUESTION_TYPE_LABELS[entry.item.type] }} · {{ DIFFICULTY_LABELS[entry.item.difficulty] ?? '中等' }}
                </span>
                <span v-if="!entry.ok" class="fail-chip">无效</span>
                <span v-if="isApplied(index)" class="applied-chip">已导入</span>
              </div>
              <div class="card-tools">
                <label v-if="entry.ok && !isApplied(index)" class="check-label">
                  <input type="checkbox" :checked="isApproved(index)" @change="toggleApproved(index)" /> 确认导入
                </label>
                <button
                  v-if="entry.ok && !isApplied(index)"
                  type="button"
                  class="btn small-btn"
                  :disabled="applying || running"
                  @click="applyItems([index])"
                >
                  导入此题
                </button>
              </div>
            </header>

            <p v-if="!entry.ok" class="item-error">{{ entry.error || 'AI 生成的题目不合法，未导入' }}</p>
            <div v-else-if="entry.item" class="question-preview">
              <div class="diff-field">
                <label>题干</label>
                <div class="diff-text"><LatexText :text="entry.item.stem" /></div>
              </div>
              <div v-if="optionLines(entry.item.type, entry.item.options).length > 0" class="diff-field">
                <label>选项 / 结构</label>
                <div class="diff-text">
                  <div v-for="(line, lineIndex) in optionLines(entry.item.type, entry.item.options)" :key="lineIndex">
                    <LatexText :text="line" />
                  </div>
                </div>
              </div>
              <div class="diff-field">
                <label>答案</label>
                <div class="diff-text"><LatexText :text="answerPreviewText(entry.item)" /></div>
              </div>
              <div class="diff-field">
                <label>解析</label>
                <div class="diff-text"><LatexText :text="entry.item.solution || ''" /></div>
              </div>
            </div>
            <p v-if="applyErrors[index]" class="item-error">{{ applyErrors[index] }}</p>
          </article>
        </div>
      </template>
    </div>

    <template #footer>
      <div class="footer-actions">
        <span v-if="!running && !applying && items.length > 0" class="muted small">
          已勾选 {{ selectedApplyIndices.length }} 题待导入
        </span>
        <button type="button" class="btn" :disabled="running || applying" @click="visible = false">关闭</button>
        <button
          type="button"
          class="btn"
          :disabled="running || applying || allApplyIndices.length === 0"
          @click="applyItems(allApplyIndices)"
        >
          {{ applying ? '导入中…' : `全部导入（${allApplyIndices.length}）` }}
        </button>
        <button
          type="button"
          class="btn primary"
          :disabled="running || applying || selectedApplyIndices.length === 0"
          @click="applyItems(selectedApplyIndices)"
        >
          {{ applying ? '导入中…' : `导入已勾选（${selectedApplyIndices.length}）` }}
        </button>
      </div>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import Dialog from 'primevue/dialog'
import LatexText from '@/components/text/LatexText.vue'
import { aiApi, questionApi } from '@/api'
import {
  DIFFICULTY_LABELS,
  GRADE_LABEL,
  QUESTION_TYPE_LABELS,
  questionTypeLabel,
  typesForSubject
} from '@shared/constants'
import {
  AI_DIFFICULTY_LABELS,
  type AiGenerateItemResult,
  type AiProfilePublic
} from '@shared/ai'
import type { QuestionType, Subject } from '@shared/types'
import { answerPreviewText, optionLines } from '@/utils/question-format'

const props = defineProps<{
  token: string
  subjects: Subject[]
  defaultSubjectId?: number | null
  defaultGrade?: number | null
  defaultType?: QuestionType | null
  referenceIds?: number[]
}>()
const visible = defineModel<boolean>('visible', { required: true })
const emit = defineEmits<{ applied: [] }>()

function msg(error: unknown, fallback = '操作失败'): string {
  return error instanceof Error && error.message ? error.message : fallback
}

const profiles = ref<AiProfilePublic[]>([])
const configLoaded = ref(false)
const selectedProfileId = ref('')
const useReferences = ref(false)
const running = ref(false)
const applying = ref(false)
const errorMsg = ref('')
const message = ref('')
const items = ref<AiGenerateItemResult[]>([])
const approvedIndices = ref<number[]>([])
const appliedIndices = ref<number[]>([])
const applyErrors = reactive<Record<number, string>>({})

const form = reactive<{
  subjectId: number
  grade: number
  term: 'first' | 'second' | 'all'
  type: QuestionType
  count: number
  difficultyLevel: 'basic' | 'improve' | 'excellent' | 'competition'
  topic: string
  source: string
}>({
  subjectId: 1,
  grade: 1,
  term: 'all',
  type: 'single',
  count: 3,
  difficultyLevel: 'improve',
  topic: '',
  source: 'AI 出题'
})

const referenceIds = computed(() => props.referenceIds ?? [])
const subjectName = computed(
  () => props.subjects.find((item) => item.id === form.subjectId)?.name ?? ''
)
const typeOptions = computed<QuestionType[]>(() => typesForSubject(subjectName.value))

function ensureTypeForSubject(): void {
  const allowed = typeOptions.value
  if (!allowed.includes(form.type)) form.type = allowed[0] ?? 'single'
}

watch(
  () => form.subjectId,
  () => {
    if (visible.value) ensureTypeForSubject()
  }
)
const activeProfile = computed(
  () => profiles.value.find((item) => item.id === selectedProfileId.value) ?? null
)
const okCount = computed(() => items.value.filter((entry) => entry.ok && entry.item).length)
const invalidCount = computed(() => items.value.length - okCount.value)
const applyableIndices = computed(() =>
  items.value
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry, index }) => entry.ok && entry.item && !appliedIndices.value.includes(index))
    .map(({ index }) => index)
)
const allApplyIndices = computed(() => applyableIndices.value)
const selectedApplyIndices = computed(() =>
  applyableIndices.value.filter((index) => approvedIndices.value.includes(index))
)
const allApproved = computed(
  () =>
    applyableIndices.value.length > 0 &&
    applyableIndices.value.every((index) => approvedIndices.value.includes(index))
)

function isApproved(index: number): boolean {
  return approvedIndices.value.includes(index)
}

function isApplied(index: number): boolean {
  return appliedIndices.value.includes(index)
}

function toggleApproved(index: number): void {
  approvedIndices.value = isApproved(index)
    ? approvedIndices.value.filter((item) => item !== index)
    : [...approvedIndices.value, index]
}

function toggleAllApproved(): void {
  if (allApproved.value) approvedIndices.value = []
  else approvedIndices.value = [...applyableIndices.value]
}

function resetResults(): void {
  items.value = []
  approvedIndices.value = []
  appliedIndices.value = []
  errorMsg.value = ''
  message.value = ''
}

function resetForm(): void {
  const firstSubject = props.subjects[0]?.id ?? 1
  form.subjectId =
    props.defaultSubjectId && props.subjects.some((item) => item.id === props.defaultSubjectId)
      ? props.defaultSubjectId
      : firstSubject
  form.grade = props.defaultGrade && props.defaultGrade >= 1 && props.defaultGrade <= 6 ? props.defaultGrade : 1
  form.term = 'all'
  form.type = props.defaultType ?? 'single'
  ensureTypeForSubject()
  form.count = 3
  form.difficultyLevel = 'improve'
  form.topic = ''
  form.source = 'AI 出题'
  useReferences.value = referenceIds.value.length > 0
}

async function loadConfig(): Promise<void> {
  configLoaded.value = false
  try {
    const config = await aiApi.config(props.token)
    profiles.value = config.profiles
    selectedProfileId.value =
      config.activeId && config.profiles.some((item) => item.id === config.activeId)
        ? config.activeId
        : config.profiles[0]?.id ?? ''
  } catch (error) {
    errorMsg.value = msg(error, '加载 AI 配置失败')
  } finally {
    configLoaded.value = true
  }
}

watch(visible, (show) => {
  if (!show) return
  resetResults()
  resetForm()
  void loadConfig()
})

function validate(): boolean {
  errorMsg.value = ''
  if (!form.subjectId) {
    errorMsg.value = '请选择学科'
    return false
  }
  if (!Number.isInteger(form.grade) || form.grade < 1 || form.grade > 6) {
    errorMsg.value = '年级不合法'
    return false
  }
  if (!Number.isInteger(form.count) || form.count < 1 || form.count > 10) {
    errorMsg.value = '生成数量应为 1-10 的整数'
    return false
  }
  return true
}

async function runGenerate(): Promise<void> {
  if (running.value || applying.value) return
  if (!validate()) return
  running.value = true
  resetResults()
  try {
    const response = await aiApi.generateQuestions(props.token, {
      subjectId: form.subjectId,
      grade: form.grade,
      term: form.term,
      type: form.type,
      count: form.count,
      difficultyLevel: form.difficultyLevel,
      topic: form.topic.trim() || undefined,
      referenceIds:
        useReferences.value && referenceIds.value.length > 0
          ? referenceIds.value.slice(0, 10)
          : undefined,
      source: form.source.trim() || 'AI 出题',
      profileId: selectedProfileId.value || undefined
    })
    items.value = response.items
    approvedIndices.value = response.items
      .map((entry, index) => (entry.ok && entry.item ? index : -1))
      .filter((index) => index >= 0)
    if (response.items.length === 0) {
      errorMsg.value = 'AI 没有返回有效题目，请重试或调整要求'
    } else {
      message.value = `AI 生成了 ${response.items.length} 题（有效 ${okCount.value} 题），请预览后确认导入`
    }
  } catch (error) {
    errorMsg.value = msg(error, 'AI 出题失败，未写入题库，请重试')
  } finally {
    running.value = false
  }
}

async function applyItems(indices: number[]): Promise<void> {
  if (applying.value || running.value) return
  const targets = Array.from(new Set(indices)).filter((index) => {
    if (appliedIndices.value.includes(index)) return false
    const entry = items.value[index]
    return Boolean(entry && entry.ok && entry.item)
  })
  if (targets.length === 0) return
  applying.value = true
  errorMsg.value = ''
  message.value = ''
  let success = 0
  let failed = 0
  try {
    for (const index of targets) {
      const entry = items.value[index]
      if (!entry?.item) continue
      delete applyErrors[index]
      try {
        await questionApi.create(props.token, entry.item)
        appliedIndices.value = [...new Set([...appliedIndices.value, index])]
        approvedIndices.value = approvedIndices.value.filter((item) => item !== index)
        success += 1
      } catch (error) {
        failed += 1
        applyErrors[index] = `导入失败：${msg(error, '保存失败')}`
      }
    }
    message.value =
      failed > 0
        ? `已导入 ${success} 题，失败 ${failed} 题（失败题目未写入题库）`
        : `已导入 ${success} 题到用户题库，可用于练习与组卷`
    if (success > 0) emit('applied')
  } finally {
    applying.value = false
  }
}
</script>

<style scoped>
.ai-generate {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.hint {
  font-size: 12.5px;
  line-height: 1.7;
  color: var(--ink-soft);
  margin: 0;
}

.config-tip {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 9px 12px;
  border-radius: 9px;
  background: var(--danger-soft);
  color: var(--danger);
  font-size: 12.5px;
}

.link {
  color: var(--accent);
  text-decoration: underline;
}

.profile-row {
  display: flex;
  align-items: flex-end;
  gap: 12px;
  flex-wrap: wrap;
}

.profile-select {
  margin-bottom: 0;
  min-width: 240px;
  flex: 1 1 260px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
  margin-bottom: 0;
}

.field > span {
  font-size: 12px;
  color: var(--ink-soft);
}

.form-grid {
  display: grid;
  gap: 10px;
}

.form-grid.grid-4 {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.span-2 {
  grid-column: span 2;
}

.input,
.select,
.textarea {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid var(--line-strong);
  border-radius: 9px;
  padding: 8px 10px;
  font-size: 13px;
  background: var(--bg-raised);
  color: var(--ink);
  font-family: inherit;
}

.input,
.select {
  min-height: 38px;
  padding: 0 10px;
}

.textarea {
  resize: vertical;
  line-height: 1.6;
}

.reference-box {
  border: 1px solid var(--line);
  background: var(--bg-sunken);
  border-radius: 9px;
  padding: 9px 12px;
}

.reference-box p {
  margin: 5px 0 0;
  line-height: 1.6;
}

.run-row {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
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
  opacity: 0.55;
  cursor: not-allowed;
}

.btn.primary {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-contrast);
  font-weight: 600;
}

.btn.small-btn {
  min-height: 30px;
  padding: 4px 10px;
  font-size: 12px;
}

.error-banner,
.success-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin: 0;
  padding: 8px 10px;
  border-radius: 8px;
  font-size: 12.5px;
  line-height: 1.6;
}

.error-banner {
  background: var(--danger-soft);
  color: var(--danger);
}

.success-banner {
  background: var(--success-soft);
  color: var(--success);
}

.results-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 4px;
}

.stat-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 13px;
}

.stat {
  font-size: 11.5px;
  padding: 2px 8px;
  border-radius: 999px;
}

.stat.ok {
  background: var(--success-soft);
  color: var(--success);
}

.stat.bad {
  background: var(--danger-soft);
  color: var(--danger);
}

.stat.applied {
  background: var(--accent-soft);
  color: var(--accent);
}

.check-label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12.5px;
  color: var(--ink-soft);
  cursor: pointer;
}

.result-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 48vh;
  overflow-y: auto;
  padding-right: 2px;
}

.result-card {
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 10px 12px;
  background: var(--bg-raised);
}

.result-card.failed {
  border-color: color-mix(in srgb, var(--danger) 35%, var(--line));
}

.result-card.applied {
  border-color: color-mix(in srgb, var(--success) 35%, var(--line));
}

.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}

.card-title {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 12.5px;
}

.card-tools {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.idx {
  font-weight: 700;
}

.qid {
  color: var(--ink-soft);
}

.fail-chip,
.applied-chip {
  font-size: 10.5px;
  padding: 1px 6px;
  border-radius: 5px;
}

.fail-chip {
  background: var(--danger-soft);
  color: var(--danger);
}

.applied-chip {
  background: var(--success-soft);
  color: var(--success);
}

.item-error {
  margin: 0;
  color: var(--danger);
  font-size: 12.5px;
  line-height: 1.6;
  word-break: break-word;
}

.question-preview {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px 14px;
}

.diff-field > label {
  display: block;
  font-size: 11px;
  color: var(--ink-faint);
  margin-bottom: 2px;
}

.diff-text {
  font-size: 12.5px;
  line-height: 1.65;
  color: var(--ink);
  word-break: break-word;
}

.footer-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
}

.muted {
  color: var(--ink-faint);
}

.small {
  font-size: 12px;
}

@media (max-width: 760px) {
  .form-grid.grid-4 {
    grid-template-columns: 1fr 1fr;
  }

  .span-2 {
    grid-column: span 2;
  }

  .question-preview {
    grid-template-columns: 1fr;
  }

  .result-list {
    max-height: none;
  }

  .run-row .btn {
    flex: 1;
  }

  .footer-actions .btn {
    flex: 1;
    min-height: 40px;
  }
}
</style>
