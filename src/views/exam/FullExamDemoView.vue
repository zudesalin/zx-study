<template>
  <div class="demo-page">
    <header class="demo-top">
      <div class="demo-brand">
        <strong>正贤学习平台</strong>
        <small>家长端 · 内置完整试卷示例</small>
      </div>
      <div class="demo-actions">
        <RouterLink to="/admin/questions" class="demo-link">
          <i class="pi pi-database" />
          <span>题库管理</span>
        </RouterLink>
        <RouterLink to="/admin/import" class="demo-link">
          <i class="pi pi-upload" />
          <span>批量导入</span>
        </RouterLink>
        <button type="button" class="demo-btn primary" @click="openOnlineExam">
          <i class="pi pi-pencil" />
          <span>在线整卷作答</span>
        </button>
      </div>
    </header>

    <main class="demo-wrap">
      <p v-if="loginHint" class="demo-hint">
        <i class="pi pi-info-circle" />
        <span>请先用学生账号登录；登录后会进入「考试」列表，打开内置完整试卷即可整卷作答并自动判分。</span>
      </p>

      <section class="paper-sheet">
        <div class="paper-head">
          <div class="info-lines">
            <span v-for="field in seed.header.infoFields ?? []" :key="field" class="info-line">
              {{ field }}：________________
            </span>
          </div>
          <h1 class="paper-title">{{ seed.header.title }}</h1>
          <p v-if="seed.header.subtitle" class="paper-subtitle">{{ seed.header.subtitle }}</p>
          <div class="paper-meta">
            <span v-if="seed.header.durationText">{{ seed.header.durationText }}</span>
            <span v-if="seed.header.totalScoreText">{{ seed.header.totalScoreText }}</span>
            <span v-if="seed.header.examDate">{{ seed.header.examDate }}</span>
          </div>
          <p v-if="seed.header.notice" class="paper-notice">{{ seed.header.notice }}</p>
        </div>

        <section v-for="section in seed.sections" :key="section.title" class="paper-section">
          <div class="section-head">
            <h2 class="section-title">{{ section.title }}</h2>
            <p v-if="section.instruction" class="section-instruction">
              {{ section.instruction }}
            </p>
          </div>

          <article v-for="item in section.questions" :key="item.number" class="question-block">
            <div class="question-head">
              <span class="question-no">{{ item.number }}.</span>
              <span class="question-type">{{ t.common.questionTypes[item.type] }}</span>
              <span class="question-score">{{ item.score }} 分</span>
            </div>
            <div class="question-stem">
              <LatexText :text="item.stem" />
            </div>
            <ol v-if="item.options?.length" class="question-options">
              <li
                v-for="(option, index) in item.options"
                :key="index"
                :class="{ correct: isCorrectOption(item, index) }"
              >
                <span class="option-label">{{ optionLetters[index] }}</span>
                <span>{{ option }}</span>
              </li>
            </ol>
            <details class="question-answer">
              <summary>查看答案与解析</summary>
              <p><strong>答案：</strong>{{ formatAnswer(item.answer, item) }}</p>
              <p><strong>解析：</strong>{{ item.solution }}</p>
            </details>
          </article>
        </section>
      </section>
    </main>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import LatexText from '@/components/text/LatexText.vue'
import { useAuthStore } from '@/stores/auth.store'
import { t } from '@/i18n'
import { MATH_G4_FINAL_EXAM, type FullExamQuestionSeed } from '@shared/full-exam-sample'

const router = useRouter()
const auth = useAuthStore()
const seed = MATH_G4_FINAL_EXAM
const optionLetters = ['A', 'B', 'C', 'D', 'E', 'F']
const loginHint = ref(false)

function isCorrectOption(item: FullExamQuestionSeed, index: number): boolean {
  return (item.type === 'single' || item.type === 'judge') && item.answer === index
}

function formatAnswer(answer: FullExamQuestionSeed['answer'], item: FullExamQuestionSeed): string {
  if (typeof answer === 'number') {
    const map: Record<string, string> = { single: '选项', judge: '选项' }
    const options = item.options ?? []
    const text = typeof options[answer] === 'string' ? options[answer] : ''
    return `${map[item.type] ?? '选项'} ${optionLetters[answer] ?? answer}${text ? `：${text}` : ''}`
  }
  if (Array.isArray(answer)) return answer.map((entry) => String(entry)).join('、')
  if (answer && typeof answer === 'object') {
    const payload = answer as { reference?: unknown; keywords?: unknown }
    const reference = typeof payload.reference === 'string' ? payload.reference : ''
    const keywords = Array.isArray(payload.keywords)
      ? payload.keywords.map((entry) => String(entry)).filter(Boolean)
      : []
    const keywordText = keywords.length > 0 ? `\n（判分关键词：${keywords.join('；')}）` : ''
    return `${reference}${keywordText}`
  }
  return String(answer)
}

function openOnlineExam(): void {
  if (auth.isLoggedIn) {
    router.push('/exam')
    return
  }
  loginHint.value = true
  router.push({ path: '/', query: { redirect: '/exam' } })
}
</script>

<style scoped>
.demo-page {
  min-height: 100vh;
  background: var(--bg-sunken, #f5f6f8);
  color: var(--ink, #1f2329);
  padding-bottom: 48px;
}

.demo-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  padding: 14px 28px;
  background: var(--bg, #fff);
  border-bottom: 1px solid var(--line, #e4e7ee);
}

.demo-brand {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.demo-brand strong {
  font-size: 15px;
}

.demo-brand small {
  font-size: 12px;
  color: var(--ink-faint, #7a8394);
}

.demo-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.demo-link {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 7px 12px;
  border-radius: 8px;
  border: 1px solid var(--line, #e4e7ee);
  font-size: 13px;
  color: var(--ink-soft, #4b5464);
  text-decoration: none;
}

.demo-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border-radius: 8px;
  border: 1px solid var(--line, #e4e7ee);
  background: var(--bg, #fff);
  font-size: 13px;
  cursor: pointer;
}

.demo-btn.primary {
  background: var(--accent, #3c6df0);
  border-color: var(--accent, #3c6df0);
  color: #fff;
}

.demo-wrap {
  max-width: 920px;
  margin: 22px auto 0;
  padding: 0 18px;
}

.demo-hint {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 14px;
  padding: 10px 14px;
  border-radius: 8px;
  background: #eef4ff;
  color: #2b56c9;
  font-size: 13px;
}

.paper-sheet {
  background: var(--bg, #fff);
  border: 1px solid var(--line, #e4e7ee);
  border-radius: 12px;
  padding: 28px 30px;
}

.paper-head {
  text-align: center;
  padding-bottom: 18px;
  border-bottom: 1px dashed var(--line, #e4e7ee);
}

.info-lines {
  display: flex;
  justify-content: center;
  gap: 22px;
  flex-wrap: wrap;
  font-size: 13px;
  color: var(--ink-soft, #4b5464);
  margin-bottom: 14px;
}

.paper-title {
  margin: 0;
  font-size: 22px;
  letter-spacing: 0.03em;
}

.paper-subtitle {
  margin: 6px 0 0;
  font-size: 15px;
  color: var(--ink-soft, #4b5464);
}

.paper-meta {
  display: flex;
  justify-content: center;
  gap: 18px;
  flex-wrap: wrap;
  margin-top: 10px;
  font-size: 13px;
  color: var(--ink-faint, #7a8394);
}

.paper-notice {
  margin: 12px auto 0;
  max-width: 700px;
  padding: 9px 14px;
  border-radius: 8px;
  background: var(--bg-sunken, #f5f6f8);
  font-size: 12.5px;
  line-height: 1.7;
  color: var(--ink-soft, #4b5464);
  text-align: left;
}

.paper-section {
  padding-top: 22px;
}

.section-head {
  margin-bottom: 12px;
}

.section-title {
  margin: 0;
  font-size: 17px;
}

.section-instruction {
  margin: 5px 0 0;
  font-size: 13px;
  color: var(--ink-faint, #7a8394);
}

.question-block {
  padding: 14px 0 12px;
  border-top: 1px solid var(--line, #e4e7ee);
}

.question-head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  color: var(--ink-faint, #7a8394);
  margin-bottom: 6px;
}

.question-no {
  font-weight: 700;
  color: var(--ink, #1f2329);
  font-size: 14px;
}

.question-type {
  padding: 1px 8px;
  border-radius: 6px;
  background: var(--accent-soft, #eaf0ff);
  color: var(--ink-soft, #4b5464);
}

.question-score {
  margin-left: auto;
}

.question-stem {
  font-size: 15px;
  line-height: 1.9;
  white-space: pre-wrap;
}

.question-options {
  list-style: none;
  margin: 8px 0 0;
  padding: 0;
  display: grid;
  gap: 5px;
  font-size: 14px;
  line-height: 1.7;
}

.question-options li {
  display: flex;
  gap: 8px;
  padding: 3px 8px;
  border-radius: 6px;
}

.question-options li.correct {
  background: #e9f8ef;
  color: #18794e;
}

.option-label {
  font-weight: 700;
  flex-shrink: 0;
}

.question-answer {
  margin-top: 10px;
  font-size: 13px;
  color: var(--ink-soft, #4b5464);
}

.question-answer summary {
  cursor: pointer;
  color: var(--accent, #3c6df0);
  font-size: 12.5px;
  user-select: none;
}

.question-answer p {
  margin: 7px 0 0;
  line-height: 1.8;
  white-space: pre-wrap;
}
</style>
