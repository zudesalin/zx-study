<template>
  <div class="question-body">
    <p v-if="words.length === 0" class="hint">该题缺少词语与拼音信息。</p>
    <div v-else class="word-list">
      <div v-for="(word, wordIndex) in words" :key="wordIndex" class="word-item">
        <div class="word-pinyin">
          <span v-for="(py, pyIndex) in word.pinyin" :key="pyIndex">{{ py }}</span>
        </div>
        <div class="word-chars">
          <InputText
            v-for="(_, charIndex) in word.chars"
            :key="charIndex"
            class="char-input"
            :class="wordState(wordIndex)"
            :model-value="charValues(wordIndex)[charIndex] ?? ''"
            :disabled="readonly"
            :aria-label="`第 ${wordIndex + 1} 个词第 ${charIndex + 1} 个字`"
            @update:model-value="
              (value: string | undefined) => setChar(wordIndex, charIndex, value)
            "
          />
        </div>
      </div>
    </div>

    <div
      v-if="showCorrect && correctAnswers.length > 0"
      class="result-bar"
      :class="isCorrect ? 'is-correct' : 'is-wrong'"
    >
      <span class="result-mark">{{ isCorrect ? t.practice.correctMark : t.practice.wrongMark }}</span>
      <span v-if="!isCorrect" class="result-answer">
        {{ t.practice.correctAnswer }} {{ correctAnswers.join('、') }}
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import InputText from 'primevue/inputtext'
import { t } from '@/i18n'
import type { Question } from '@shared/types'

interface PinyinWordItem {
  pinyin: string[]
  chars: string[]
}

const props = defineProps<{
  question: Question
  modelValue: unknown
  readonly?: boolean
  showCorrect?: boolean
  correctAnswer?: unknown
}>()

const emit = defineEmits<{ 'update:modelValue': [value: unknown] }>()

const words = computed<PinyinWordItem[]>(() => {
  const options = props.question.options
  if (!options || typeof options !== 'object' || Array.isArray(options)) return []
  const raw = (options as { words?: unknown }).words
  if (!Array.isArray(raw)) return []
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      pinyin: Array.isArray(item.pinyin) ? item.pinyin.map((py) => String(py)) : [],
      chars: Array.isArray(item.chars) ? item.chars.map((ch) => String(ch)) : []
    }))
    .filter((item) => item.chars.length > 0)
})

const answers = computed<string[]>(() => {
  if (!Array.isArray(props.modelValue)) return []
  return (props.modelValue as unknown[]).map((item) => String(item ?? ''))
})

const correctAnswers = computed<string[]>(() => {
  const value = props.correctAnswer ?? props.question.answer
  if (Array.isArray(value)) return (value as unknown[]).map((item) => String(item))
  if (value === null || value === undefined || value === '') return []
  return [String(value)]
})

function normalizeWord(value: string | undefined): string {
  return String(value ?? '').trim()
}

function matchesExpected(expected: string, actual: string | undefined): boolean {
  const value = normalizeWord(actual)
  if (!value) return false
  return expected
    .split(/[|｜]/)
    .some((candidate) => normalizeWord(candidate) === value)
}

const isCorrect = computed<boolean>(() => {
  const expected = correctAnswers.value
  if (expected.length === 0) return false
  return expected.every((item, index) => matchesExpected(item, answers.value[index]))
})

function charValues(wordIndex: number): string[] {
  const length = words.value[wordIndex]?.chars.length ?? 0
  const chars = Array.from(answers.value[wordIndex] ?? '')
  return Array.from({ length }, (_, index) => chars[index] ?? '')
}

function wordState(wordIndex: number): 'correct' | 'wrong' | '' {
  if (props.showCorrect !== true) return ''
  const expected = correctAnswers.value[wordIndex]
  if (expected === undefined) return ''
  return matchesExpected(expected, answers.value[wordIndex]) ? 'correct' : 'wrong'
}

function setChar(wordIndex: number, charIndex: number, value: string | undefined): void {
  if (props.readonly) return
  const wordLength = words.value[wordIndex]?.chars.length ?? 0
  const next = words.value.map((_, index) => answers.value[index] ?? '')
  const currentChars = Array.from(next[wordIndex] ?? '')
  const incoming = Array.from(value ?? '')
  if (incoming.length > 1) {
    incoming.forEach((char, offset) => {
      const target = charIndex + offset
      if (target >= 0 && target < wordLength) currentChars[target] = char
    })
  } else {
    currentChars[charIndex] = value ?? ''
  }
  next[wordIndex] = Array.from(
    { length: wordLength },
    (_, index) => currentChars[index] ?? ''
  ).join('')
  emit('update:modelValue', next)
}
</script>

<style scoped>
.question-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.hint {
  margin: 0;
  color: var(--ink-faint);
  font-size: 12.5px;
  line-height: 1.6;
}

.word-list {
  display: flex;
  flex-wrap: wrap;
  gap: 18px;
}

.word-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.word-pinyin {
  display: flex;
  gap: 4px;
}

.word-pinyin span {
  width: 44px;
  text-align: center;
  font-size: 12.5px;
  color: var(--ink-soft);
  line-height: 1.6;
}

.word-chars {
  display: flex;
  gap: 4px;
}

.char-input {
  width: 44px;
  height: 46px;
  padding: 0;
  text-align: center;
  font-size: 20px;
  line-height: 44px;
  border-radius: 6px;
}

.char-input.correct {
  border-color: var(--success);
  background: var(--success-soft);
}

.char-input.wrong {
  border-color: var(--danger);
  background: var(--danger-soft);
}

.result-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-radius: 8px;
  background: var(--success-soft);
  color: var(--success);
  font-size: 13px;
}

.result-bar.is-wrong {
  background: var(--danger-soft);
  color: var(--danger);
}

.result-mark {
  font-weight: 600;
}
</style>
