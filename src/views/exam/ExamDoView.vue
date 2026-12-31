<template>
  <div class="page">
    <div v-if="loading" class="empty-state">
      <i class="pi pi-spin pi-spinner" />
      <div class="title">{{ t.common.status.loading }}</div>
    </div>

    <div v-else-if="loadError" class="paper-card empty-state">
      <i class="pi pi-exclamation-circle" />
      <div class="title">{{ t.common.status.error }}</div>
      <div class="hint">{{ loadError }}</div>
      <Button
        class="retry"
        :label="t.common.actions.retry"
        size="small"
        outlined
        @click="load"
      />
    </div>

    <template v-else-if="exam.session">
      <header class="paper-card exam-bar">
        <div class="bar-left">
          <div class="bar-title">
            <span class="muted">{{ t.exam.doTitle }}</span>
            <strong>{{ exam.session.paper.title }}</strong>
          </div>
          <div class="bar-progress">
            <ProgressBar :value="exam.progress" :show-value="false" />
          </div>
          <span class="progress-text num muted">{{ exam.answeredCount }} / {{ exam.total }}</span>
        </div>

        <div class="bar-center" :class="{ danger: exam.remainingSec < 60 }">
          <span class="clock-label">{{ t.exam.remaining }}</span>
          <span class="clock num">{{ formatClock(exam.remainingSec) }}</span>
        </div>

        <div class="bar-right">
          <div v-if="hasPaperLayout" class="mode-switch">
            <button
              type="button"
              class="mode-btn"
              :class="{ on: viewMode === 'full' }"
              @click="viewMode = 'full'"
            >
              整卷
            </button>
            <button
              type="button"
              class="mode-btn"
              :class="{ on: viewMode === 'single' }"
              @click="viewMode = 'single'"
            >
              单题
            </button>
          </div>
          <span v-if="exam.answeredCount < exam.total" class="unanswered-hint">
            {{ t.exam.unansweredHint(exam.total - exam.answeredCount) }}
          </span>
          <Button
            :label="t.exam.submit"
            icon="pi pi-send"
            severity="danger"
            size="small"
            @click="confirmVisible = true"
          />
        </div>
      </header>

      <div class="exam-body" :class="{ full: hasPaperLayout && viewMode === 'full' }">
        <section
          v-if="hasPaperLayout && viewMode === 'full'"
          class="paper-card paper-sheet"
        >
          <header class="paper-head">
            <div v-if="headerInfoFields.length > 0" class="paper-info">
              <span v-for="field in headerInfoFields" :key="field" class="info-item">
                {{ field }}：<i class="info-line" />
              </span>
            </div>
            <h1 class="paper-title">{{ meta?.header?.title || exam.session.paper.title }}</h1>
            <p v-if="meta?.header?.subtitle" class="paper-subtitle">
              {{ meta.header.subtitle }}
            </p>
            <div class="paper-meta">
              <span>{{ meta?.header?.durationText || `${exam.session.paper.duration ?? '—'} 分钟` }}</span>
              <span>{{ meta?.header?.totalScoreText || `满分 ${exam.session.paper.totalScore ?? '—'} 分` }}</span>
              <span v-if="meta?.header?.examDate">{{ meta.header.examDate }}</span>
            </div>
            <p v-if="meta?.header?.notice" class="paper-notice">{{ meta.header.notice }}</p>
          </header>

          <section
            v-for="section in meta?.sections ?? []"
            :key="section.title"
            class="paper-section"
          >
            <div class="paper-section-head">
              <h2 class="paper-section-title">{{ section.title }}</h2>
              <span v-if="section.instruction" class="paper-section-instruction">
                {{ section.instruction }}
              </span>
            </div>
            <article
              v-for="entry in sectionEntries(section)"
              :id="`paper-q-${entry.questionId}`"
              :key="entry.questionId"
              class="paper-question"
            >
              <div class="paper-q-head">
                <span class="paper-q-no num">第 {{ entry.sort }} 小题</span>
                <span class="paper-q-score num">{{ entry.score }} 分</span>
              </div>
              <QuestionRenderer
                :question="entry.question"
                :model-value="exam.answers[entry.questionId]"
                @update:model-value="(value) => onAnswerFor(entry.questionId, value)"
              />
            </article>
          </section>
        </section>

        <section v-else class="paper-card question-panel">
          <div v-if="currentSection" class="current-section">
            <strong>{{ currentSection.title }}</strong>
            <span v-if="currentSection.instruction" class="muted">
              {{ currentSection.instruction }}
            </span>
          </div>
          <div v-if="exam.currentQuestion" class="question-content">
            <div class="question-head">
              <span class="question-no num">
                {{ exam.currentIndex + 1 }} / {{ exam.total }}
              </span>
              <Tag
                :value="t.common.questionTypes[exam.currentQuestion.type]"
                severity="secondary"
              />
            </div>

            <QuestionRenderer
              :question="exam.currentQuestion"
              :model-value="exam.answers[exam.currentQuestion.id]"
              @update:model-value="onAnswer"
            />
          </div>

          <div v-else class="empty-state">
            <i class="pi pi-file" />
            <div class="title">{{ t.common.status.empty }}</div>
          </div>

          <footer class="question-foot spread">
            <Button
              :label="t.practice.prevQuestion"
              icon="pi pi-arrow-left"
              size="small"
              text
              :disabled="exam.currentIndex === 0"
              @click="exam.goTo(exam.currentIndex - 1)"
            />
            <Button
              :label="t.practice.nextQuestion"
              icon="pi pi-arrow-right"
              icon-pos="right"
              size="small"
              :disabled="exam.currentIndex >= exam.total - 1"
              @click="exam.goTo(exam.currentIndex + 1)"
            />
          </footer>
        </section>

        <aside class="paper-card answer-panel">
          <h2 class="section-title">{{ t.exam.questionCard }}</h2>

          <template v-if="hasPaperLayout">
            <div class="answer-sections">
              <div
                v-for="section in meta?.sections ?? []"
                :key="section.title"
                class="answer-group"
              >
                <div class="answer-group-title">{{ section.title }}</div>
                <div class="answer-grid">
                  <button
                    v-for="entry in sectionEntries(section)"
                    :key="entry.questionId"
                    type="button"
                    class="answer-cell num"
                    :class="{
                      answered: hasAnswer(exam.answers[entry.questionId]),
                      current:
                        viewMode === 'single' &&
                        entryIndex(entry.questionId) === exam.currentIndex
                    }"
                    @click="jumpTo(entry)"
                  >
                    {{ entry.sort }}
                  </button>
                </div>
              </div>
            </div>
          </template>

          <div v-else class="answer-grid">
            <button
              v-for="(entry, index) in exam.questions"
              :key="entry.questionId"
              type="button"
              class="answer-cell num"
              :class="{
                answered: hasAnswer(exam.answers[entry.questionId]),
                current: index === exam.currentIndex
              }"
              @click="exam.goTo(index)"
            >
              {{ index + 1 }}
            </button>
          </div>

          <div class="answer-legend">
            <span class="legend-item">
              <i class="legend-dot answered" />
              {{ t.exam.answered }}
            </span>
            <span class="legend-item">
              <i class="legend-dot" />
              {{ t.exam.unanswered }}
            </span>
          </div>
        </aside>
      </div>
    </template>

    <Dialog
      v-model:visible="confirmVisible"
      modal
      :header="t.exam.submitConfirmTitle"
      :style="{ width: '380px' }"
      :dismissable-mask="false"
      :draggable="false"
    >
      <p class="confirm-text">{{ t.exam.submitConfirm }}</p>
      <template #footer>
        <Button :label="t.common.actions.cancel" text @click="confirmVisible = false" />
        <Button
          :label="t.exam.submit"
          severity="danger"
          :loading="submitting"
          @click="submitExam"
        />
      </template>
    </Dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import ProgressBar from 'primevue/progressbar'
import Tag from 'primevue/tag'
import { useToast } from 'primevue/usetoast'
import QuestionRenderer from '@/components/question/QuestionRenderer.vue'
import { useAuthStore } from '@/stores/auth.store'
import { useExamStore } from '@/stores/exam.store'
import { t } from '@/i18n'
import type { PaperSection, SessionResult } from '@shared/types'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const exam = useExamStore()
const toast = useToast()

const recordId = Number(route.params.recordId)
const loading = ref(true)
const loadError = ref('')
const confirmVisible = ref(false)
const submitting = ref(false)
const finished = ref(false)
const viewMode = ref<'single' | 'full'>('single')

const meta = computed(() => exam.session?.paper.meta ?? null)
const hasPaperLayout = computed(() => Boolean(meta.value?.sections?.length))
const headerInfoFields = computed(() => meta.value?.header?.infoFields ?? [])
const currentSection = computed<PaperSection | null>(() => {
  const sections = meta.value?.sections
  if (!sections?.length) return null
  const current = exam.questions[exam.currentIndex]
  if (!current) return null
  return sections.find((item) => current.sort >= item.startSort && current.sort <= item.endSort) ?? null
})

function sectionEntries(section: PaperSection) {
  return exam.questions.filter(
    (entry) => entry.sort >= section.startSort && entry.sort <= section.endSort
  )
}

function entryIndex(questionId: number): number {
  return exam.questions.findIndex((entry) => entry.questionId === questionId)
}

function jumpTo(entry: { questionId: number }): void {
  const index = entryIndex(entry.questionId)
  if (index < 0) return
  exam.goTo(index)
  if (viewMode.value === 'full') {
    document
      .getElementById(`paper-q-${entry.questionId}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
}

function onAnswerFor(questionId: number, value: unknown): void {
  void exam.saveAnswer(questionId, value)
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : t.common.status.error
}

function formatClock(total: number): string {
  const safe = Math.max(0, total)
  const minutes = Math.floor(safe / 60)
  const seconds = safe % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function hasAnswer(value: unknown): boolean {
  return value !== null && value !== undefined && value !== ''
}

function onAnswer(value: unknown): void {
  const question = exam.currentQuestion
  if (!question) return
  void exam.saveAnswer(question.id, value)
}

function settleQuery(result: SessionResult): Record<string, string> {
  const query: Record<string, string> = {}
  if (result.growthGained !== undefined) query.gained = String(result.growthGained)
  if (result.unlockedAchievements?.length) query.unlocked = result.unlockedAchievements.join(',')
  return query
}

async function onTimeUp(): Promise<void> {
  if (finished.value || submitting.value) return
  submitting.value = true
  try {
    const submitted = await exam.submit()
    finished.value = true
    toast.add({
      severity: 'info',
      summary: t.exam.timeUp,
      detail: t.exam.autoSubmit,
      life: 4000
    })
    await router.replace({ path: `/exam/${recordId}/result`, query: settleQuery(submitted) })
  } catch (error) {
    toast.add({
      severity: 'error',
      summary: t.common.status.error,
      detail: errorText(error),
      life: 4000
    })
  } finally {
    submitting.value = false
  }
}

async function submitExam(): Promise<void> {
  if (submitting.value) return
  submitting.value = true
  try {
    const submitted = await exam.submit()
    finished.value = true
    confirmVisible.value = false
    await router.replace({ path: `/exam/${recordId}/result`, query: settleQuery(submitted) })
  } catch (error) {
    toast.add({
      severity: 'error',
      summary: t.common.status.error,
      detail: errorText(error),
      life: 4000
    })
  } finally {
    submitting.value = false
  }
}

async function load(): Promise<void> {
  if (!auth.currentUser || !Number.isFinite(recordId)) {
    loading.value = false
    loadError.value = t.common.status.error
    return
  }
  loading.value = true
  loadError.value = ''
  try {
    const session = await exam.load(auth.currentUser.id, recordId)
    if (session.record.status !== 'doing') {
      finished.value = true
      await router.replace(`/exam/${recordId}/result`)
      return
    }
    viewMode.value = session.paper.meta?.sections?.length ? 'full' : 'single'
    exam.startTimer(onTimeUp)
  } catch (error) {
    loadError.value = errorText(error)
  } finally {
    loading.value = false
  }
}

onMounted(load)
onBeforeUnmount(() => exam.clearTimer())

onBeforeRouteLeave(() => {
  if (finished.value) return true
  return window.confirm(t.exam.leaveConfirm)
})
</script>

<style scoped>
.exam-bar {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  gap: 24px;
  padding: 12px 18px;
  margin-bottom: 18px;
  background: var(--bg-sunken);
}

.bar-left {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 1;
  min-width: 0;
}

.bar-title {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.bar-title .muted {
  font-size: 11px;
  letter-spacing: 0.08em;
}

.bar-title strong {
  font-family: var(--font-display);
  font-size: 15px;
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bar-progress {
  width: 130px;
  flex-shrink: 0;
}

.bar-progress :deep(.p-progressbar) {
  height: 6px;
  border-radius: 999px;
  background: var(--bg);
}

.bar-progress :deep(.p-progressbar-value) {
  background: var(--accent);
}

.progress-text {
  font-size: 12px;
  flex-shrink: 0;
}

.bar-center {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  min-width: 92px;
}

.clock-label {
  font-size: 11px;
  color: var(--ink-faint);
  letter-spacing: 0.06em;
}

.clock {
  font-size: 25px;
  line-height: 1.1;
  color: var(--accent);
  font-variant-numeric: tabular-nums;
}

.bar-center.danger .clock {
  color: var(--danger);
}

.bar-right {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  flex: 1;
}

.unanswered-hint {
  font-size: 12px;
  color: var(--ink-soft);
  white-space: nowrap;
}

.exam-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 250px;
  gap: 18px;
  align-items: start;
}

.question-panel {
  padding: 22px 26px 16px;
  min-height: 420px;
  display: flex;
  flex-direction: column;
}

.question-content {
  flex: 1;
}

.question-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 16px;
}

.question-no {
  font-size: 13px;
  color: var(--ink-faint);
  letter-spacing: 0.06em;
}

.question-foot {
  margin-top: 20px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
}

.answer-panel {
  position: sticky;
  top: 86px;
  padding: 18px 18px 16px;
}

.answer-panel .section-title {
  margin-bottom: 14px;
}

.answer-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
}

.answer-cell {
  aspect-ratio: 1;
  border-radius: var(--radius);
  border: 1px solid var(--line-strong);
  background: transparent;
  color: var(--ink-soft);
  font-size: 13px;
  cursor: pointer;
  transition: background 0.1s ease, border-color 0.1s ease, color 0.1s ease;
}

.answer-cell:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.answer-cell.answered {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-contrast);
}

.answer-cell.current {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.answer-legend {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
}

.legend-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  color: var(--ink-faint);
}

.legend-dot {
  width: 10px;
  height: 10px;
  border-radius: 3px;
  border: 1px solid var(--line-strong);
}

.legend-dot.answered {
  background: var(--accent);
  border-color: var(--accent);
}

.mode-switch {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 3px;
  border-radius: 9px;
  background: var(--bg);
  border: 1px solid var(--line);
}

.mode-btn {
  border: none;
  background: transparent;
  color: var(--ink-soft);
  font-family: inherit;
  font-size: 12px;
  padding: 4px 10px;
  border-radius: 7px;
  cursor: pointer;
}

.mode-btn.on {
  background: var(--accent);
  color: var(--accent-contrast);
  font-weight: 600;
}

.paper-sheet {
  padding: 28px 34px 32px;
  background: var(--bg-raised);
}

.paper-head {
  text-align: center;
  padding-bottom: 18px;
  margin-bottom: 20px;
  border-bottom: 1px solid var(--line);
}

.paper-info {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px 26px;
  margin-bottom: 14px;
  font-size: 13px;
  color: var(--ink-soft);
}

.info-item {
  display: inline-flex;
  align-items: flex-end;
  gap: 4px;
}

.info-line {
  display: inline-block;
  width: 84px;
  height: 1px;
  border-bottom: 1px solid var(--ink-faint);
}

.paper-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 22px;
  line-height: 1.5;
  color: var(--ink);
}

.paper-subtitle {
  margin: 4px 0 0;
  font-size: 14px;
  color: var(--ink-soft);
}

.paper-meta {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px 20px;
  margin-top: 10px;
  font-size: 13px;
  color: var(--ink-soft);
}

.paper-notice {
  margin: 10px 0 0;
  font-size: 12px;
  color: var(--ink-faint);
  line-height: 1.7;
}

.paper-section + .paper-section {
  margin-top: 26px;
}

.paper-section-head {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 6px 12px;
  padding-bottom: 8px;
  margin-bottom: 6px;
  border-bottom: 1px solid var(--line);
}

.paper-section-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 16px;
  color: var(--ink);
}

.paper-section-instruction {
  font-size: 12px;
  color: var(--ink-faint);
}

.paper-question {
  padding: 16px 0;
  border-bottom: 1px dashed var(--line);
  scroll-margin-top: 90px;
}

.paper-question:last-child {
  border-bottom: none;
}

.paper-q-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
  font-size: 12px;
  color: var(--ink-faint);
}

.paper-q-score {
  color: var(--accent);
}

.current-section {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin-bottom: 14px;
  padding: 8px 12px;
  border-radius: 8px;
  background: var(--bg-sunken);
  font-size: 13px;
}

.current-section strong {
  color: var(--ink);
}

.answer-sections {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: calc(100vh - 230px);
  overflow-y: auto;
  padding-right: 2px;
}

.answer-group-title {
  margin-bottom: 6px;
  font-size: 11.5px;
  color: var(--ink-faint);
  line-height: 1.5;
}

.answer-sections .answer-grid {
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 6px;
}

.answer-sections .answer-cell {
  font-size: 12px;
  aspect-ratio: auto;
  min-height: 30px;
  padding: 2px;
}

.exam-body.full {
  grid-template-columns: minmax(0, 1fr) 230px;
}

.confirm-text {
  margin: 0;
  font-size: 13px;
  line-height: 1.8;
  color: var(--ink-soft);
}

.retry {
  margin-top: 14px;
}

@media (max-width: 960px) {
  .exam-bar {
    flex-wrap: wrap;
    gap: 10px 18px;
  }
  .bar-left {
    flex-basis: 100%;
  }
  .bar-right {
    flex: 0;
  }
  .exam-body,
  .exam-body.full {
    grid-template-columns: 1fr;
  }
  .answer-panel {
    position: static;
  }
}

@media (max-width: 640px) {
  .exam-bar {
    padding: 10px 12px;
    gap: 8px 12px;
  }
  .bar-progress {
    width: 90px;
  }
  .bar-center {
    min-width: 0;
    align-items: flex-start;
  }
  .clock {
    font-size: 20px;
  }
  .bar-right {
    flex: 1;
    flex-wrap: wrap;
    justify-content: flex-end;
  }
  .question-panel {
    padding: 16px 14px 12px;
    min-height: 0;
  }
  .paper-sheet {
    padding: 18px 14px 20px;
  }
  .paper-title {
    font-size: 18px;
  }
  .answer-sections {
    max-height: none;
  }
  .answer-panel {
    padding: 14px;
  }
}
</style>
