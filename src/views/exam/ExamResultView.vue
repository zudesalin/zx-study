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

    <template v-else-if="result">
      <header class="page-head">
        <div>
          <p class="page-eyebrow">{{ t.nav.exam }}</p>
          <h1 class="page-title">{{ t.exam.resultTitle }}</h1>
          <p class="page-desc">{{ result.title }}</p>
        </div>
      </header>

      <div v-if="result.meta?.header" class="paper-card paper-result-head">
        <h2 class="paper-result-title">
          {{ result.meta.header.title || result.title }}
        </h2>
        <p v-if="result.meta.header.subtitle" class="paper-result-subtitle">
          {{ result.meta.header.subtitle }}
        </p>
        <div class="paper-result-meta">
          <span v-if="result.meta.header.durationText">{{ result.meta.header.durationText }}</span>
          <span v-if="result.meta.header.totalScoreText">{{ result.meta.header.totalScoreText }}</span>
          <span v-if="result.meta.header.examDate">{{ result.meta.header.examDate }}</span>
          <span v-if="result.meta.questionCount">
            共 {{ result.meta.questionCount }} 题（{{ result.meta.itemCount }} 小题）
          </span>
        </div>
        <p v-if="result.meta.header.notice" class="paper-result-notice">
          {{ result.meta.header.notice }}
        </p>
      </div>

      <ResultSummaryCard :result="result" show-score />

      <section class="review">
        <div class="spread review-head">
          <h2 class="section-title">{{ t.practice.reviewTitle }}</h2>
          <span class="muted review-count">
            {{ result.questionCount }} {{ t.common.units.question }}
          </span>
        </div>

        <template v-if="reviewSections.length">
          <div v-for="section in reviewSections" :key="section.title" class="review-section">
            <div class="review-section-head">
              <div>
                <h3 class="review-section-title">{{ section.title }}</h3>
                <p v-if="section.instruction" class="muted review-section-instruction">
                  {{ section.instruction }}
                </p>
              </div>
              <span class="review-section-score num">
                {{ section.earned }} / {{ section.total }} {{ t.common.units.score }}
              </span>
            </div>

            <article
              v-for="item in section.items"
              :key="item.question.id"
              class="paper-card review-item"
            >
              <header class="review-top">
                <span class="question-no num">{{ item.order }}</span>
                <Tag
                  :value="t.common.questionTypes[item.question.type]"
                  severity="secondary"
                />
                <Tag
                  :value="statusLabel(item.isCorrect)"
                  :severity="statusSeverity(item.isCorrect)"
                />
                <span class="muted item-score num">
                  {{ item.score }} / {{ item.question.score }} {{ t.common.units.score }}
                </span>
              </header>

              <QuestionRenderer
                :question="item.question"
                :model-value="item.userAnswer"
                readonly
                show-correct
                :correct-answer="item.question.answer"
              />

              <div class="answer-blocks">
                <div class="answer-block">
                  <span class="block-label">{{ t.practice.yourAnswer }}</span>
                  <div class="block-text">
                    <LatexText :text="formatAnswer(item.userAnswer, item.question)" />
                  </div>
                </div>
                <div class="answer-block">
                  <span class="block-label">{{ t.practice.correctAnswer }}</span>
                  <div class="block-text correct">
                    <LatexText :text="formatAnswer(item.question.answer, item.question)" />
                  </div>
                </div>
                <div v-if="item.question.solution" class="answer-block">
                  <span class="block-label">{{ t.practice.solution }}</span>
                  <div class="block-text">
                    <LatexText :text="item.question.solution" />
                  </div>
                </div>
              </div>
            </article>
          </div>
        </template>

        <article
          v-for="(item, index) in flatItems"
          :key="item.question.id"
          class="paper-card review-item"
        >
          <header class="review-top">
            <span class="question-no num">{{ index + 1 }}</span>
            <Tag
              :value="t.common.questionTypes[item.question.type]"
              severity="secondary"
            />
            <Tag
              :value="statusLabel(item.isCorrect)"
              :severity="statusSeverity(item.isCorrect)"
            />
            <span class="muted item-score num">
              {{ item.score }} {{ t.common.units.score }}
            </span>
          </header>

          <QuestionRenderer
            :question="item.question"
            :model-value="item.userAnswer"
            readonly
            show-correct
            :correct-answer="item.question.answer"
          />

          <div class="answer-blocks">
            <div class="answer-block">
              <span class="block-label">{{ t.practice.yourAnswer }}</span>
              <div class="block-text">
                <LatexText :text="formatAnswer(item.userAnswer, item.question)" />
              </div>
            </div>
            <div class="answer-block">
              <span class="block-label">{{ t.practice.correctAnswer }}</span>
              <div class="block-text correct">
                <LatexText :text="formatAnswer(item.question.answer, item.question)" />
              </div>
            </div>
            <div v-if="item.question.solution" class="answer-block">
              <span class="block-label">{{ t.practice.solution }}</span>
              <div class="block-text">
                <LatexText :text="item.question.solution" />
              </div>
            </div>
          </div>
        </article>
      </section>

      <footer class="result-actions">
        <Button
          :label="t.practice.again"
          icon="pi pi-refresh"
          @click="router.push('/exam')"
        />
        <Button
          :label="t.practice.reviewWrong"
          icon="pi pi-bookmark"
          outlined
          @click="router.push('/wrongbook')"
        />
        <Button
          :label="t.practice.backHome"
          icon="pi pi-home"
          text
          @click="router.push('/home')"
        />
      </footer>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Button from 'primevue/button'
import Tag from 'primevue/tag'
import LatexText from '@/components/text/LatexText.vue'
import QuestionRenderer from '@/components/question/QuestionRenderer.vue'
import ResultSummaryCard from '@/components/result/ResultSummaryCard.vue'
import { examApi } from '@/api'
import { useAuthStore } from '@/stores/auth.store'
import { t } from '@/i18n'
import type { ResultItem, SessionResult } from '@shared/types'

type TagSeverity = 'success' | 'danger' | 'warn'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const recordId = Number(route.params.recordId)
const result = ref<SessionResult | null>(null)
const loading = ref(true)
const loadError = ref('')

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : t.common.status.error
}

function statusLabel(value: boolean | null): string {
  if (value === true) return t.practice.correct
  if (value === false) return t.practice.wrong
  return t.practice.pending
}

function statusSeverity(value: boolean | null): TagSeverity {
  if (value === true) return 'success'
  if (value === false) return 'danger'
  return 'warn'
}

interface ReviewSection {
  title: string
  instruction?: string
  items: ResultItem[]
  earned: number
  total: number
}

const reviewSections = computed<ReviewSection[]>(() => {
  const data = result.value
  const sections = data?.meta?.sections ?? []
  if (!data || sections.length === 0) return []
  return sections
    .map((section) => {
      const items = data.items
        .filter((item) => item.order >= section.startSort && item.order <= section.endSort)
        .sort((a, b) => a.order - b.order)
      return {
        title: section.title,
        instruction: section.instruction,
        items,
        earned: Math.round(items.reduce((sum, item) => sum + (item.score ?? 0), 0) * 100) / 100,
        total: Math.round(items.reduce((sum, item) => sum + (item.question.score ?? 0), 0) * 100) / 100
      }
    })
    .filter((section) => section.items.length > 0)
})

const flatItems = computed<ResultItem[]>(() =>
  reviewSections.value.length > 0 ? [] : (result.value?.items ?? [])
)

function formatAnswer(value: unknown, question: ResultItem['question']): string {
  const optionText = (index: number): string => {
    const options = Array.isArray(question.options) ? question.options : []
    return typeof options[index] === 'string' ? options[index] : String(index)
  }
  if (value === null || value === undefined || value === '') return t.practice.noAnswer
  if (typeof value === 'number') return optionText(value)
  if (Array.isArray(value)) {
    if (value.length === 0) return t.practice.noAnswer
    return value
      .map((entry) => {
        if (typeof entry === 'number') return optionText(entry)
        return typeof entry === 'object' && entry !== null
          ? (JSON.stringify(entry) ?? String(entry))
          : String(entry)
      })
      .join('、')
  }
  if (typeof value === 'object') {
    const payload = value as { reference?: unknown; keywords?: unknown }
    const reference = typeof payload.reference === 'string' ? payload.reference : ''
    const keywords = Array.isArray(payload.keywords)
      ? payload.keywords.map((item) => String(item)).filter(Boolean)
      : []
    if (reference || keywords.length > 0) {
      const keywordText = keywords.length > 0 ? `（判分关键词：${keywords.join('；')}）` : ''
      return `${reference || (JSON.stringify(value) ?? '')}${keywordText}`
    }
    return JSON.stringify(value) ?? String(value)
  }
  return String(value)
}

function applySettle(data: SessionResult): SessionResult {
  const raw = route.query.gained
  if (raw !== undefined) {
    const gained = Number(raw)
    if (Number.isFinite(gained)) data.growthGained = gained
  }
  const unlocked = String(route.query.unlocked ?? '')
  if (unlocked) data.unlockedAchievements = unlocked.split(',').filter(Boolean)
  return data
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
    result.value = applySettle(await examApi.result(auth.currentUser.id, recordId))
  } catch (error) {
    loadError.value = errorText(error)
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.score-card {
  display: flex;
  align-items: center;
  gap: 28px;
  padding: 24px 28px;
}

.score-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-right: 28px;
  border-right: 1px solid var(--line);
  flex-shrink: 0;
}

.score-label {
  font-size: 11.5px;
  letter-spacing: 0.12em;
  color: var(--ink-faint);
}

.score-value {
  display: flex;
  align-items: baseline;
  gap: 6px;
  color: var(--accent);
}

.score-value strong {
  font-family: var(--font-num);
  font-size: 48px;
  line-height: 1;
  font-weight: 700;
}

.score-value span {
  font-size: 16px;
  color: var(--ink-faint);
}

.score-unit {
  font-size: 11.5px;
}

.score-stats {
  flex: 1;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
}

.score-stats .stat-tile {
  box-shadow: none;
  background: var(--bg-sunken);
}

.score-stats .value small {
  font-size: 12px;
  color: var(--ink-faint);
  margin-left: 3px;
}

.review {
  margin-top: 26px;
}

.paper-result-head {
  padding: 22px 26px;
  margin-bottom: 16px;
}

.paper-result-title {
  margin: 0;
  font-size: 20px;
  letter-spacing: 0.02em;
}

.paper-result-subtitle {
  margin: 6px 0 0;
  font-size: 13.5px;
  color: var(--ink-soft);
}

.paper-result-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
  margin-top: 12px;
  font-size: 12.5px;
  color: var(--ink-faint);
}

.paper-result-notice {
  margin: 12px 0 0;
  padding: 9px 12px;
  border-radius: var(--radius-sm);
  background: var(--bg-sunken);
  font-size: 12.5px;
  line-height: 1.7;
  color: var(--ink-soft);
}

.review-section {
  margin-bottom: 22px;
}

.review-section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 10px;
  padding: 0 2px;
}

.review-section-title {
  margin: 0;
  font-size: 16px;
  letter-spacing: 0.02em;
}

.review-section-instruction {
  margin: 4px 0 0;
  font-size: 12.5px;
}

.review-section-score {
  flex-shrink: 0;
  font-size: 13px;
  color: var(--accent);
  padding-top: 2px;
}

.review-head {
  margin-bottom: 12px;
}

.review-count {
  font-size: 12px;
}

.review-item {
  padding: 20px 24px;
  margin-bottom: 14px;
}

.review-top {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
}

.question-no {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 12.5px;
  display: grid;
  place-items: center;
  flex-shrink: 0;
}

.item-score {
  margin-left: auto;
  font-size: 12px;
}

.answer-blocks {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid var(--line);
}

.answer-block {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.block-label {
  font-size: 11.5px;
  letter-spacing: 0.06em;
  color: var(--ink-faint);
}

.block-text {
  font-size: 13px;
  line-height: 1.75;
  color: var(--ink-soft);
  background: var(--bg-sunken);
  border-radius: var(--radius-sm);
  padding: 9px 12px;
  overflow-wrap: anywhere;
}

.block-text.correct {
  color: var(--success);
  background: var(--success-soft);
}

.result-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  margin-top: 28px;
  padding-top: 20px;
  border-top: 1px solid var(--line);
}

.retry {
  margin-top: 14px;
}

@media (max-width: 900px) {
  .score-card {
    flex-direction: column;
    align-items: stretch;
    gap: 18px;
  }
  .score-main {
    border-right: none;
    border-bottom: 1px solid var(--line);
    padding: 0 0 16px;
    align-items: flex-start;
  }
  .answer-blocks {
    grid-template-columns: 1fr;
  }
}
</style>
