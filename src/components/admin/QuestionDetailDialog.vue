<template>
  <Dialog
    v-model:visible="visible"
    modal
    :draggable="false"
    header="题目详情"
    :style="{ width: 'min(720px, 94vw)' }"
  >
    <div v-if="question" class="qd">
      <div class="qd-meta">
        <span class="chip">{{ subjectName }}</span>
        <span class="chip">{{ gradeLabel }}</span>
        <span class="chip">{{ typeLabel }}</span>
        <span class="chip">{{ difficultyLabel }}</span>
        <span class="chip origin" :class="question.origin">{{ originLabel }}</span>
        <span v-if="question.source" class="chip ghost">来源：{{ question.source }}</span>
        <span v-if="question.knowledgeName" class="chip ghost">知识点：{{ question.knowledgeName }}</span>
        <span class="chip ghost">分值：{{ question.score }}</span>
      </div>

      <section class="qd-block">
        <h4>题干</h4>
        <div class="qd-stem"><LatexText :text="displayStem" /></div>
      </section>

      <section v-if="optionsList.length > 0" class="qd-block">
        <h4>选项</h4>
        <ul class="qd-options">
          <li
            v-for="(option, index) in optionsList"
            :key="index"
            :class="{ correct: isCorrectOption(index) }"
          >
            <span class="opt-key">{{ optionKey(index) }}</span>
            <span class="opt-text"><LatexText :text="option" /></span>
            <span v-if="isCorrectOption(index)" class="opt-mark">正确答案</span>
          </li>
        </ul>
      </section>

      <section v-if="question.type === 'sorting' && sortingOptions.length > 0" class="qd-block">
        <h4>待排序选项</h4>
        <ul class="qd-options">
          <li v-for="(option, index) in sortingOptions" :key="index">
            <span class="opt-key">{{ index + 1 }}</span>
            <span class="opt-text"><LatexText :text="option" /></span>
          </li>
        </ul>
      </section>

      <section v-if="question.type === 'matching' && matchPairs.length > 0" class="qd-block">
        <h4>配对</h4>
        <ul class="qd-pairs">
          <li v-for="(pair, index) in matchPairs" :key="index">
            <span>{{ pair.left }}</span>
            <i class="pi pi-arrow-right" />
            <span>{{ pair.right }}</span>
          </li>
        </ul>
      </section>

      <section v-if="question.type === 'pinyin_word' && pinyinWords.length > 0" class="qd-block">
        <h4>看拼音写词语</h4>
        <div class="qd-words">
          <div v-for="(item, index) in pinyinWords" :key="index" class="qd-word">
            <div class="pinyin-row">
              <span v-for="(py, pyIndex) in item.pinyin" :key="pyIndex">{{ py }}</span>
            </div>
            <div class="char-row">
              <span v-for="(char, charIndex) in item.chars" :key="charIndex">{{ char }}</span>
            </div>
          </div>
        </div>
      </section>

      <section class="qd-block">
        <h4>答案</h4>
        <div class="qd-answer"><LatexText :text="answerText" /></div>
        <ul v-if="keywordList.length > 0" class="qd-keywords">
          <li v-for="keyword in keywordList" :key="keyword">{{ keyword }}</li>
        </ul>
      </section>

      <section class="qd-block">
        <h4>解析</h4>
        <div v-if="question.solution" class="qd-solution"><LatexText :text="question.solution" /></div>
        <p v-else class="qd-empty">暂无解析</p>
      </section>
    </div>
    <template #footer>
      <button type="button" class="btn" @click="visible = false">关闭</button>
      <button v-if="question" type="button" class="btn primary" @click="emit('edit', question)">
        <i class="pi pi-pencil" />
        <span>编辑</span>
      </button>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import Dialog from 'primevue/dialog'
import LatexText from '@/components/text/LatexText.vue'
import { DIFFICULTY_LABELS, GRADE_LABEL, QUESTION_TYPE_LABELS } from '@shared/constants'
import type { Question, Subject } from '@shared/types'

const props = defineProps<{
  question: Question | null
  subjects: Subject[]
}>()

const visible = defineModel<boolean>('visible', { required: true })
const emit = defineEmits<{ edit: [question: Question] }>()

const ORIGIN_LABELS: Record<string, string> = {
  bank: '内置题库',
  user: '家长新增',
  override: '家长修改'
}

const subjectName = computed(
  () => props.subjects.find((item) => item.id === props.question?.subjectId)?.name ?? '—'
)
const gradeLabel = computed(() => (props.question ? GRADE_LABEL(props.question.grade) : ''))
const typeLabel = computed(() => (props.question ? QUESTION_TYPE_LABELS[props.question.type] : ''))
const difficultyLabel = computed(() =>
  props.question ? DIFFICULTY_LABELS[props.question.difficulty] : ''
)
const originLabel = computed(() => ORIGIN_LABELS[props.question?.origin ?? 'bank'] ?? '内置题库')

const displayStem = computed(() => {
  const stem = props.question?.stem ?? ''
  if (props.question?.type !== 'cloze') return stem
  return stem.replace(/___\{(\d+)\}/g, '（$1）______')
})

const optionsList = computed<string[]>(() => {
  const question = props.question
  if (!question) return []
  if (question.type === 'single' || question.type === 'multiple' || question.type === 'judge') {
    if (Array.isArray(question.options)) return question.options.map((item) => String(item))
    if (question.type === 'judge') return ['正确', '错误']
  }
  return []
})

function optionKey(index: number): string {
  return String.fromCharCode(65 + index)
}

function isCorrectOption(index: number): boolean {
  const question = props.question
  if (!question) return false
  if (question.type === 'single' || question.type === 'judge') return question.answer === index
  if (question.type === 'multiple' && Array.isArray(question.answer)) {
    return (question.answer as unknown[]).map(Number).includes(index)
  }
  return false
}

const sortingOptions = computed<string[]>(() => {
  const question = props.question
  if (!question || question.type !== 'sorting' || !Array.isArray(question.options)) return []
  return (question.options as unknown[]).map((item) => String(item))
})

const matchPairs = computed<Array<{ left: string; right: string }>>(() => {
  const question = props.question
  if (!question || question.type !== 'matching') return []
  const options = question.options as { left?: unknown; right?: unknown } | null
  const left = Array.isArray(options?.left) ? options!.left.map((item) => String(item)) : []
  const right = Array.isArray(options?.right) ? options!.right.map((item) => String(item)) : []
  const answer =
    question.answer && typeof question.answer === 'object' && !Array.isArray(question.answer)
      ? (question.answer as Record<string, unknown>)
      : {}
  return left.map((text, index) => ({
    left: text,
    right: String(answer[String(index)] ?? right[index] ?? '—')
  }))
})

const pinyinWords = computed<Array<{ pinyin: string[]; chars: string[] }>>(() => {
  const question = props.question
  if (!question || question.type !== 'pinyin_word') return []
  const options = question.options as { words?: unknown } | null
  if (!Array.isArray(options?.words)) return []
  return options!.words
    .filter((item): item is { pinyin?: unknown; chars?: unknown } => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      pinyin: Array.isArray(item.pinyin) ? item.pinyin.map((py) => String(py)) : [],
      chars: Array.isArray(item.chars) ? item.chars.map((ch) => String(ch)) : []
    }))
})

const answerText = computed(() => {
  const question = props.question
  if (!question) return ''
  const answer = question.answer
  switch (question.type) {
    case 'single':
    case 'judge': {
      const index = Number(answer)
      const option = optionsList.value[index]
      if (question.type === 'judge') return option ?? (index === 0 ? '正确' : '错误')
      return option ? `${optionKey(index)}. ${option}` : String(answer)
    }
    case 'multiple': {
      if (!Array.isArray(answer)) return String(answer)
      return (answer as unknown[])
        .map((item) => {
          const index = Number(item)
          const option = optionsList.value[index]
          return option ? `${optionKey(index)}. ${option}` : String(item)
        })
        .join('；')
    }
    case 'fill': {
      if (!Array.isArray(answer)) return String(answer)
      const list = answer.map((item) => String(item))
      return list.length > 1 ? list.map((item, index) => `第${index + 1}空：${item}`).join('；') : (list[0] ?? '')
    }
    case 'cloze': {
      if (!Array.isArray(answer)) return String(answer)
      return answer.map((item, index) => `第${index + 1}空：${String(item)}`).join('；')
    }
    case 'matching':
      return matchPairs.value.map((pair) => `${pair.left} → ${pair.right}`).join('；')
    case 'sorting':
      return Array.isArray(answer) ? answer.map((item) => String(item)).join(' → ') : String(answer)
    case 'short_answer': {
      if (answer && typeof answer === 'object' && !Array.isArray(answer)) {
        return String((answer as { reference?: unknown }).reference ?? '')
      }
      return String(answer)
    }
    case 'calculation':
      return String(answer)
    case 'pinyin_word':
      return Array.isArray(answer) ? answer.map((item) => String(item)).join('、') : String(answer)
    default:
      return String(answer)
  }
})

const keywordList = computed<string[]>(() => {
  const question = props.question
  if (!question || question.type !== 'short_answer') return []
  const answer = question.answer
  if (answer && typeof answer === 'object' && !Array.isArray(answer)) {
    const keywords = (answer as { keywords?: unknown }).keywords
    if (Array.isArray(keywords)) return keywords.map((item) => String(item)).filter(Boolean)
  }
  return []
})
</script>

<style scoped>
.qd {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.qd-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.chip {
  display: inline-flex;
  align-items: center;
  padding: 2px 9px;
  border-radius: 999px;
  background: var(--bg-sunken);
  border: 1px solid var(--line);
  color: var(--ink-soft);
  font-size: 12px;
  line-height: 1.8;
}

.chip.origin.user {
  background: var(--success-soft);
  border-color: transparent;
  color: var(--success);
}

.chip.origin.override {
  background: var(--accent-soft);
  border-color: transparent;
  color: var(--accent);
}

.chip.ghost {
  background: transparent;
  color: var(--ink-faint);
}

.qd-block h4 {
  margin: 0 0 6px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--ink-faint);
}

.qd-stem,
.qd-answer,
.qd-solution {
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--bg-sunken);
  border: 1px solid var(--line);
  font-size: 14px;
  line-height: 1.85;
  color: var(--ink);
  word-break: break-word;
}

.qd-answer {
  background: var(--success-soft);
  border-color: transparent;
  color: var(--ink);
}

.qd-empty {
  margin: 0;
  font-size: 13px;
  color: var(--ink-faint);
}

.qd-options {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.qd-options li {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid var(--line);
  font-size: 13.5px;
  line-height: 1.7;
}

.qd-options li.correct {
  border-color: color-mix(in srgb, var(--success) 45%, var(--line));
  background: var(--success-soft);
}

.opt-key {
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--bg-raised);
  border: 1px solid var(--line);
  font-size: 11.5px;
  font-weight: 600;
}

.opt-text {
  flex: 1;
  min-width: 0;
}

.opt-mark {
  flex-shrink: 0;
  font-size: 11.5px;
  color: var(--success);
  white-space: nowrap;
}

.qd-pairs {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.qd-pairs li {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 9px;
  border: 1px solid var(--line);
  background: var(--bg-raised);
  font-size: 13px;
}

.qd-pairs i {
  font-size: 11px;
  color: var(--ink-faint);
}

.qd-words {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.qd-word {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--bg-raised);
}

.pinyin-row,
.char-row {
  display: flex;
  gap: 2px;
  font-size: 12px;
  color: var(--ink-soft);
}

.char-row span {
  width: 22px;
  height: 22px;
  display: grid;
  place-items: center;
  border: 1px solid var(--line-strong);
  border-radius: 4px;
  font-size: 15px;
  color: var(--ink);
}

.qd-keywords {
  list-style: none;
  margin: 8px 0 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.qd-keywords li {
  padding: 2px 8px;
  border-radius: 6px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 12px;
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

.btn:hover {
  color: var(--accent);
  border-color: var(--accent);
}

.btn.primary {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-contrast);
  font-weight: 600;
}
</style>
