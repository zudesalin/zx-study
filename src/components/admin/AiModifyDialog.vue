<template>
  <Dialog
    v-model:visible="visible"
    modal
    :draggable="false"
    header="AI 批量修改题目"
    :style="{ width: 'min(1040px, 96vw)' }"
    :dismissable-mask="!running && !applying"
    :closable="!running && !applying"
  >
    <div class="ai-modify">
      <p class="hint intro">
        已选择 <strong>{{ selectedIds.length }}</strong> 道题。AI 会分批发送（每次 {{ batchSize }} 题，控制 token 与超时）；结果先逐题预览，确认后才会写入用户库 override 副本，内置题库保持只读，未应用或失败不会改动原题。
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

      <div class="quick-row">
        <button
          v-for="option in AI_MODIFY_QUICK_OPTIONS"
          :key="option.value"
          type="button"
          class="quick-btn"
          :class="{ on: quickOption === option.value }"
          :disabled="running || applying"
          @click="toggleQuick(option.value)"
        >
          {{ option.label }}
        </button>
      </div>

      <label class="field">
        <span>补充修改要求（自然语言，可只选上方快捷选项）</span>
        <textarea
          v-model="instruction"
          class="textarea"
          rows="3"
          maxlength="2000"
          :disabled="running || applying"
          placeholder="例如：把题干改得更贴近生活情境，增加一步推理；数字换大一些；解析要写出每一步思路…"
        />
      </label>

      <div class="options-row">
        <label class="field small-field">
          <span>每批题量（1-10）</span>
          <select v-model.number="batchSize" class="select" :disabled="running || applying">
            <option :value="3">3 题/批（更稳）</option>
            <option :value="5">5 题/批（推荐）</option>
            <option :value="8">8 题/批</option>
            <option :value="10">10 题/批（token 较大）</option>
          </select>
        </label>
        <div class="run-actions">
          <button
            type="button"
            class="btn"
            :disabled="running || applying || results.length === 0"
            @click="resetResults"
          >
            清空结果
          </button>
          <button
            type="button"
            class="btn primary"
            :disabled="running || applying || selectedIds.length === 0 || (configLoaded && profiles.length === 0)"
            @click="runModify(selectedIds)"
          >
            <i class="pi" :class="running ? 'pi-spin pi-spinner' : 'pi-sparkles'" />
            <span>{{ running ? 'AI 处理中…' : results.length > 0 ? '重新生成' : '开始 AI 修改' }}</span>
          </button>
        </div>
      </div>

      <p v-if="errorMsg" class="error-banner" role="alert">
        <i class="pi pi-times-circle" />
        <span>{{ errorMsg }}</span>
        <button
          type="button"
          class="btn small-btn"
          :disabled="running || applying || lastRequestIds.length === 0"
          @click="runModify(lastRequestIds)"
        >
          重试
        </button>
      </p>
      <p v-if="applyMessage" class="success-banner" role="status">
        <i class="pi pi-check-circle" />
        <span>{{ applyMessage }}</span>
      </p>

      <div v-if="results.length > 0" class="results-head">
        <div class="stat-line">
          <strong>修改结果预览</strong>
          <span class="stat ok">成功 {{ okCount }}</span>
          <span v-if="failedCount > 0" class="stat bad">失败 {{ failedCount }}</span>
          <span v-if="appliedIds.length > 0" class="stat applied">已应用 {{ appliedIds.length }}</span>
        </div>
        <div class="result-tools">
          <button
            type="button"
            class="btn small-btn"
            :disabled="failedCount === 0 || running || applying"
            @click="runModify(failedResults.map((item) => item.id))"
          >
            重试失败项（{{ failedCount }}）
          </button>
          <label v-if="okCount > appliedIds.length" class="check-label">
            <input type="checkbox" :checked="allApproved" @change="toggleAllApproved" /> 全选可应用
          </label>
        </div>
      </div>

      <div v-if="results.length > 0" class="result-list">
        <article
          v-for="(item, index) in results"
          :key="item.id"
          class="result-card"
          :class="{ failed: !item.ok, applied: isApplied(item.id) }"
        >
          <header class="card-head">
            <div class="card-title">
              <span class="idx">#{{ index + 1 }}</span>
              <span class="qid">ID {{ item.id }}</span>
              <span v-if="item.original?.origin" class="origin-chip">{{ originLabel(item.original.origin) }}</span>
              <span v-if="!item.ok" class="fail-chip">失败</span>
              <span v-if="isApplied(item.id)" class="applied-chip">已应用</span>
            </div>
            <label v-if="item.ok && !isApplied(item.id)" class="check-label">
              <input
                type="checkbox"
                :checked="isApproved(item.id)"
                @change="toggleApproved(item.id)"
              />
              确认应用
            </label>
          </header>

          <div v-if="!item.ok" class="failed-body">
            <p class="item-error">{{ item.error || 'AI 修改失败' }}</p>
            <button
              type="button"
              class="btn small-btn"
              :disabled="running || applying"
              @click="runModify([item.id])"
            >
              重试此题
            </button>
          </div>

          <div v-else-if="item.modified" class="diff-grid">
            <section class="diff-col old">
              <h5>
                原题
                <small v-if="item.original">
                  {{ QUESTION_TYPE_LABELS[item.original.type] }} · {{ DIFFICULTY_LABELS[item.original.difficulty] ?? '中等' }}
                </small>
              </h5>
              <template v-if="item.original">
                <div class="diff-field">
                  <label>题干</label>
                  <div class="diff-text"><LatexText :text="item.original.stem" /></div>
                </div>
                <div v-if="optionLines(item.original.type, item.original.options).length > 0" class="diff-field">
                  <label>选项</label>
                  <div class="diff-text">
                    <div v-for="(line, lineIndex) in optionLines(item.original.type, item.original.options)" :key="lineIndex">
                      <LatexText :text="line" />
                    </div>
                  </div>
                </div>
                <div class="diff-field">
                  <label>答案</label>
                  <div class="diff-text"><LatexText :text="answerPreviewText(item.original)" /></div>
                </div>
                <div class="diff-field">
                  <label>解析</label>
                  <div class="diff-text"><LatexText :text="item.original.solution || '（无解析）'" /></div>
                </div>
              </template>
            </section>
            <section class="diff-col new">
              <h5>
                新题（AI）
                <small>{{ QUESTION_TYPE_LABELS[item.modified.type] }} · {{ DIFFICULTY_LABELS[item.modified.difficulty] ?? '中等' }}</small>
              </h5>
              <div class="diff-field">
                <label>题干</label>
                <div class="diff-text"><LatexText :text="item.modified.stem" /></div>
              </div>
              <div v-if="optionLines(item.modified.type, item.modified.options).length > 0" class="diff-field">
                <label>选项</label>
                <div class="diff-text">
                  <div v-for="(line, lineIndex) in optionLines(item.modified.type, item.modified.options)" :key="lineIndex">
                    <LatexText :text="line" />
                  </div>
                </div>
              </div>
              <div class="diff-field">
                <label>答案</label>
                <div class="diff-text"><LatexText :text="answerPreviewText(item.modified)" /></div>
              </div>
              <div class="diff-field">
                <label>解析</label>
                <div class="diff-text"><LatexText :text="item.modified.solution || ''" /></div>
              </div>
            </section>
          </div>
          <p v-if="applyErrors[item.id]" class="item-error">{{ applyErrors[item.id] }}</p>
        </article>
      </div>
    </div>

    <template #footer>
      <div class="footer-actions">
        <span v-if="!running && !applying && results.length > 0" class="muted small">
          已勾选 {{ selectedApplyIds.length }} 题待应用
        </span>
        <button type="button" class="btn" :disabled="running || applying" @click="visible = false">关闭</button>
        <button
          type="button"
          class="btn"
          :disabled="running || applying || allApplyIds.length === 0"
          @click="applyItems(allApplyIds)"
        >
          {{ applying ? '应用中…' : `全部应用（${allApplyIds.length}）` }}
        </button>
        <button
          type="button"
          class="btn primary"
          :disabled="running || applying || selectedApplyIds.length === 0"
          @click="applyItems(selectedApplyIds)"
        >
          {{ applying ? '应用中…' : `应用已勾选（${selectedApplyIds.length}）` }}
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
import { DIFFICULTY_LABELS, QUESTION_TYPE_LABELS } from '@shared/constants'
import {
  AI_MODIFY_QUICK_OPTIONS,
  type AiModifyItemResult,
  type AiProfilePublic
} from '@shared/ai'
import type { QuestionOrigin } from '@shared/types'
import { answerPreviewText, optionLines } from '@/utils/question-format'

const props = defineProps<{ token: string; selectedIds: number[] }>()
const visible = defineModel<boolean>('visible', { required: true })
const emit = defineEmits<{ applied: [] }>()

function msg(error: unknown, fallback = '操作失败'): string {
  return error instanceof Error && error.message ? error.message : fallback
}

function originLabel(origin: QuestionOrigin): string {
  const labels: Record<QuestionOrigin, string> = {
    bank: '内置题库',
    override: '家长修改',
    user: '家长新增'
  }
  return labels[origin] ?? '内置题库'
}

const profiles = ref<AiProfilePublic[]>([])
const configLoaded = ref(false)
const selectedProfileId = ref('')
const quickOption = ref('')
const instruction = ref('')
const batchSize = ref(5)
const running = ref(false)
const applying = ref(false)
const errorMsg = ref('')
const applyMessage = ref('')
const lastRequestIds = ref<number[]>([])
const results = ref<AiModifyItemResult[]>([])
const approvedIds = ref<number[]>([])
const appliedIds = ref<number[]>([])
const applyErrors = reactive<Record<number, string>>({})

const activeProfile = computed(
  () => profiles.value.find((item) => item.id === selectedProfileId.value) ?? null
)
const okResults = computed(() => results.value.filter((item) => item.ok && item.modified))
const failedResults = computed(() => results.value.filter((item) => !item.ok))
const okCount = computed(() => okResults.value.length)
const failedCount = computed(() => failedResults.value.length)
const applyableResults = computed(() =>
  okResults.value.filter((item) => !appliedIds.value.includes(item.id))
)
const allApplyIds = computed(() => applyableResults.value.map((item) => item.id))
const selectedApplyIds = computed(() =>
  applyableResults.value.filter((item) => approvedIds.value.includes(item.id)).map((item) => item.id)
)
const allApproved = computed(
  () =>
    applyableResults.value.length > 0 &&
    applyableResults.value.every((item) => approvedIds.value.includes(item.id))
)

function isApproved(id: number): boolean {
  return approvedIds.value.includes(id)
}

function isApplied(id: number): boolean {
  return appliedIds.value.includes(id)
}

function toggleQuick(value: string): void {
  quickOption.value = quickOption.value === value ? '' : value
}

function toggleApproved(id: number): void {
  approvedIds.value = isApproved(id)
    ? approvedIds.value.filter((item) => item !== id)
    : [...approvedIds.value, id]
}

function toggleAllApproved(): void {
  if (allApproved.value) approvedIds.value = []
  else approvedIds.value = applyableResults.value.map((item) => item.id)
}

function resetResults(): void {
  results.value = []
  approvedIds.value = []
  appliedIds.value = []
  for (const key of Object.keys(applyErrors)) delete applyErrors[Number(key)]
  errorMsg.value = ''
  applyMessage.value = ''
  lastRequestIds.value = []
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
  void loadConfig()
})

async function runModify(ids: number[]): Promise<void> {
  if (running.value || applying.value) return
  const targetIds = Array.from(new Set(ids)).filter((id) => Number.isInteger(id) && id > 0)
  if (targetIds.length === 0) return
  if (!quickOption.value && !instruction.value.trim()) {
    errorMsg.value = '请输入修改要求，或选择上方的快捷选项'
    return
  }
  errorMsg.value = ''
  applyMessage.value = ''
  running.value = true
  lastRequestIds.value = targetIds
  try {
    const response = await aiApi.modifyQuestions(props.token, {
      ids: targetIds,
      instruction: instruction.value.trim(),
      quickOption: quickOption.value || undefined,
      batchSize: batchSize.value,
      profileId: selectedProfileId.value || undefined
    })
    const targetSet = new Set(targetIds)
    const existingMap = new Map(results.value.map((item) => [item.id, item]))
    for (const item of response.results) {
      existingMap.set(item.id, item)
      delete applyErrors[item.id]
      if (item.ok && !appliedIds.value.includes(item.id) && !approvedIds.value.includes(item.id)) {
        approvedIds.value = [...approvedIds.value, item.id]
      }
    }
    const merged: AiModifyItemResult[] = []
    const seen = new Set<number>()
    for (const item of results.value) {
      const next = existingMap.get(item.id)
      if (targetSet.has(item.id) && next) {
        if (!seen.has(item.id)) {
          merged.push(next)
          seen.add(item.id)
        }
      } else if (!seen.has(item.id)) {
        merged.push(item)
        seen.add(item.id)
      }
    }
    for (const item of response.results) {
      if (!seen.has(item.id)) {
        merged.push(item)
        seen.add(item.id)
      }
    }
    results.value = merged
    const ok = response.results.filter((item) => item.ok).length
    applyMessage.value = `AI 已返回 ${response.results.length} 题结果（成功 ${ok}，失败 ${response.results.length - ok}，分 ${response.batchCount} 批），请预览后确认应用`
  } catch (error) {
    errorMsg.value = msg(error, 'AI 批量修改失败，原题未被修改，可点击重试')
  } finally {
    running.value = false
  }
}

async function applyItems(ids: number[]): Promise<void> {
  if (applying.value || running.value) return
  const targetIds = Array.from(new Set(ids)).filter((id) => {
    if (appliedIds.value.includes(id)) return false
    const result = results.value.find((item) => item.id === id)
    return Boolean(result?.ok && result.modified)
  })
  if (targetIds.length === 0) return
  applying.value = true
  errorMsg.value = ''
  applyMessage.value = ''
  let success = 0
  let failed = 0
  try {
    for (const id of targetIds) {
      const result = results.value.find((item) => item.id === id)
      if (!result?.modified) continue
      delete applyErrors[id]
      try {
        await questionApi.update(props.token, id, result.modified)
        appliedIds.value = [...new Set([...appliedIds.value, id])]
        approvedIds.value = approvedIds.value.filter((item) => item !== id)
        success += 1
      } catch (error) {
        failed += 1
        applyErrors[id] = `应用失败：${msg(error, '保存失败')}`
      }
    }
    applyMessage.value =
      failed > 0 ? `已应用 ${success} 题，失败 ${failed} 题（失败题目原数据未被修改）` : `已成功应用 ${success} 题，题库/练习/组卷立即生效`
    if (success > 0) emit('applied')
  } finally {
    applying.value = false
  }
}

</script>

<style scoped>
.ai-modify {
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

.intro {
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
}

.field > span {
  font-size: 12px;
  color: var(--ink-soft);
}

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

.select {
  min-height: 38px;
  padding: 0 10px;
}

.textarea {
  resize: vertical;
  line-height: 1.6;
}

.quick-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.quick-btn {
  border: 1px solid var(--line-strong);
  background: var(--bg-raised);
  color: var(--ink-soft);
  border-radius: 999px;
  padding: 6px 12px;
  font-size: 12.5px;
  cursor: pointer;
}

.quick-btn.on {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-contrast);
  font-weight: 600;
}

.quick-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.options-row {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.small-field {
  min-width: 200px;
}

.run-actions {
  display: flex;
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

.result-tools {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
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
  max-height: 52vh;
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

.idx {
  font-weight: 700;
  color: var(--ink);
}

.qid {
  color: var(--ink-soft);
}

.origin-chip,
.fail-chip,
.applied-chip {
  font-size: 10.5px;
  padding: 1px 6px;
  border-radius: 5px;
}

.origin-chip {
  background: var(--bg-sunken);
  color: var(--ink-soft);
}

.fail-chip {
  background: var(--danger-soft);
  color: var(--danger);
}

.applied-chip {
  background: var(--success-soft);
  color: var(--success);
}

.failed-body {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.item-error {
  margin: 0;
  color: var(--danger);
  font-size: 12.5px;
  line-height: 1.6;
  word-break: break-word;
}

.diff-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 10px;
}

.diff-col {
  border-radius: 9px;
  padding: 8px 10px;
  min-width: 0;
}

.diff-col.old {
  background: var(--bg-sunken);
}

.diff-col.new {
  background: color-mix(in srgb, var(--accent) 6%, var(--bg-raised));
  border: 1px solid color-mix(in srgb, var(--accent) 24%, var(--line));
}

.diff-col h5 {
  margin: 0 0 6px;
  font-size: 12.5px;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.diff-col h5 small {
  font-weight: 400;
  color: var(--ink-faint);
  font-size: 11px;
}

.diff-field {
  margin-bottom: 6px;
}

.diff-field:last-child {
  margin-bottom: 0;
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
  .diff-grid {
    grid-template-columns: 1fr;
  }

  .result-list {
    max-height: none;
  }

  .run-actions {
    width: 100%;
  }

  .run-actions .btn {
    flex: 1;
  }

  .footer-actions .btn {
    flex: 1;
    min-height: 40px;
  }
}
</style>
