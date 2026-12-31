<template>
  <Dialog
    v-model:visible="visible"
    modal
    :draggable="false"
    :header="title"
    :style="{ width: 'min(780px, 95vw)' }"
    :dismissable-mask="false"
  >
    <div class="qform">
      <div v-if="editingBank" class="form-banner">
        <i class="pi pi-info-circle" />
        <span>
          这是内置题库原题。保存后会在家长用户库生成修改副本并优先显示；内置题库文件保持只读，升级不丢失。
        </span>
      </div>

      <div class="grid-4">
        <label class="field">
          <span>学科</span>
          <select v-model.number="form.subjectId" class="select" @change="onSubjectGradeChange">
            <option v-for="item in subjects" :key="item.id" :value="item.id">{{ item.name }}</option>
          </select>
        </label>
        <label class="field">
          <span>年级</span>
          <select v-model.number="form.grade" class="select" @change="onSubjectGradeChange">
            <option v-for="grade in 6" :key="grade" :value="grade">{{ GRADE_LABEL(grade) }}</option>
          </select>
        </label>
        <label class="field">
          <span>题型</span>
          <select v-model="form.type" class="select">
            <option v-for="item in typeOptions" :key="item" :value="item">
              {{ questionTypeLabel(item, subjectName) }}
            </option>
          </select>
        </label>
        <label class="field">
          <span>难度</span>
          <select v-model.number="form.difficulty" class="select">
            <option v-for="level in [1, 2, 3]" :key="level" :value="level">
              {{ DIFFICULTY_LABELS[level] }}
            </option>
          </select>
        </label>
      </div>

      <div class="grid-4">
        <label class="field">
          <span>来源（选填）</span>
          <input v-model="form.source" class="input" type="text" maxlength="60" placeholder="手动录入 / 批量导入" />
        </label>
        <label class="field">
          <span>分值</span>
          <input v-model="form.score" class="input" type="text" inputmode="decimal" />
        </label>
        <label class="field span-2">
          <span>知识点（选填）</span>
          <select v-model="form.knowledgeId" class="select" :disabled="!form.subjectId">
            <option :value="null">不指定</option>
            <option v-for="item in knowledgeOptions" :key="item.id" :value="item.id">
              {{ item.label }}
            </option>
          </select>
        </label>
      </div>

      <label class="field">
        <span>题干（必填，支持 $公式$）</span>
        <textarea v-model="form.stem" class="textarea" rows="3" placeholder="请输入题干" />
      </label>

      <section v-if="form.type === 'single' || form.type === 'multiple'" class="type-box">
        <div class="type-head">
          <strong>选项</strong>
          <button
            type="button"
            class="mini-btn"
            :disabled="form.choiceOptions.length >= 8"
            @click="form.choiceOptions.push('')"
          >
            + 添加选项
          </button>
        </div>
        <div v-for="(_, idx) in form.choiceOptions" :key="idx" class="opt-row">
          <span class="key">{{ optionKey(idx) }}</span>
          <input v-model="form.choiceOptions[idx]" class="input" :placeholder="`选项 ${optionKey(idx)}`" />
          <button
            v-if="form.choiceOptions.length > 2"
            type="button"
            class="mini-btn danger"
            @click="removeChoice(idx)"
          >
            移除
          </button>
        </div>
        <div class="type-head sub">
          <strong>正确答案（必填）</strong>
          <span class="hint">{{ form.type === 'single' ? '点击选择唯一答案' : '可多选' }}</span>
        </div>
        <div class="answer-pills">
          <button
            v-for="(_, idx) in form.choiceOptions"
            :key="idx"
            type="button"
            class="pill-btn"
            :class="{ on: isChoiceSelected(idx) }"
            @click="toggleChoiceAnswer(idx)"
          >
            {{ optionKey(idx) }}
          </button>
        </div>
      </section>

      <section v-else-if="form.type === 'judge'" class="type-box">
        <div class="type-head">
          <strong>正确答案（必填）</strong>
        </div>
        <div class="answer-pills">
          <button
            type="button"
            class="pill-btn"
            :class="{ on: form.judgeAnswer === 0 }"
            @click="form.judgeAnswer = 0"
          >
            正确
          </button>
          <button
            type="button"
            class="pill-btn"
            :class="{ on: form.judgeAnswer === 1 }"
            @click="form.judgeAnswer = 1"
          >
            错误
          </button>
        </div>
      </section>

      <section v-else-if="form.type === 'fill'" class="type-box">
        <div class="type-head">
          <strong>答案（必填）</strong>
          <button type="button" class="mini-btn" @click="form.fillAnswers.push('')">+ 添加空</button>
        </div>
        <p class="hint">每个空一个答案；同一个空有多个可接受写法时用 | 分隔，例如：春天|春季。</p>
        <div v-for="(_, idx) in form.fillAnswers" :key="idx" class="opt-row">
          <span class="key">空{{ idx + 1 }}</span>
          <input v-model="form.fillAnswers[idx]" class="input" placeholder="填写答案" />
          <button
            v-if="form.fillAnswers.length > 1"
            type="button"
            class="mini-btn danger"
            @click="form.fillAnswers.splice(idx, 1)"
          >
            移除
          </button>
        </div>
      </section>

      <section v-else-if="form.type === 'cloze'" class="type-box">
        <div class="type-head">
          <strong>答案（必填）</strong>
          <button type="button" class="mini-btn" @click="syncClozeFromStem">按题干空位同步</button>
        </div>
        <p class="hint">题干中用 <code>___{1}</code>、<code>___{2}</code> 表示第 1、2 个空；按空位顺序填写答案。</p>
        <div v-for="(_, idx) in form.clozeAnswers" :key="idx" class="opt-row">
          <span class="key">空{{ idx + 1 }}</span>
          <input v-model="form.clozeAnswers[idx]" class="input" placeholder="填写答案" />
          <button
            v-if="form.clozeAnswers.length > 1"
            type="button"
            class="mini-btn danger"
            @click="form.clozeAnswers.splice(idx, 1)"
          >
            移除
          </button>
        </div>
        <button type="button" class="mini-btn" @click="form.clozeAnswers.push('')">+ 添加空</button>
      </section>

      <section v-else-if="form.type === 'matching'" class="type-box">
        <p class="hint">左项与右项各填一列，再为每个左项选择对应的右项。</p>
        <div class="match-grid">
          <div>
            <div class="type-head">
              <strong>左项</strong>
              <button type="button" class="mini-btn" @click="addMatchLeft">+ 添加</button>
            </div>
            <div v-for="(_, idx) in form.matchLeft" :key="idx" class="opt-row">
              <span class="key">{{ idx + 1 }}</span>
              <input v-model="form.matchLeft[idx]" class="input" placeholder="左项内容" />
              <button
                v-if="form.matchLeft.length > 2"
                type="button"
                class="mini-btn danger"
                @click="removeMatchLeft(idx)"
              >
                移除
              </button>
            </div>
          </div>
          <div>
            <div class="type-head">
              <strong>右项</strong>
              <button type="button" class="mini-btn" @click="form.matchRight.push('')">+ 添加</button>
            </div>
            <div v-for="(_, idx) in form.matchRight" :key="idx" class="opt-row">
              <span class="key">{{ idx + 1 }}</span>
              <input v-model="form.matchRight[idx]" class="input" placeholder="右项内容" />
              <button
                v-if="form.matchRight.length > 2"
                type="button"
                class="mini-btn danger"
                @click="removeMatchRight(idx)"
              >
                移除
              </button>
            </div>
          </div>
        </div>
        <div class="type-head sub">
          <strong>正确配对（必填）</strong>
        </div>
        <div v-for="(left, idx) in form.matchLeft" :key="`pair-${idx}`" class="opt-row">
          <span class="pair-left">{{ left || `左项 ${idx + 1}` }}</span>
          <i class="pi pi-arrow-right" />
          <select v-model="form.matchAnswer[idx]" class="select">
            <option :value="null">请选择右项</option>
            <option v-for="(right, rIdx) in form.matchRight" :key="rIdx" :value="rIdx">
              {{ right || `右项 ${rIdx + 1}` }}
            </option>
          </select>
        </div>
      </section>

      <section v-else-if="form.type === 'sorting'" class="type-box">
        <div class="type-head">
          <strong>正确顺序（必填）</strong>
          <button type="button" class="mini-btn" @click="form.sortItems.push('')">+ 添加项</button>
        </div>
        <p class="hint">按正确顺序从上到下填写；练习时会自动打乱展示顺序。</p>
        <div v-for="(_, idx) in form.sortItems" :key="idx" class="opt-row">
          <span class="key">{{ idx + 1 }}</span>
          <input v-model="form.sortItems[idx]" class="input" placeholder="排序项" />
          <button
            v-if="form.sortItems.length > 2"
            type="button"
            class="mini-btn danger"
            @click="form.sortItems.splice(idx, 1)"
          >
            移除
          </button>
        </div>
      </section>

      <section v-else-if="form.type === 'calculation'" class="type-box">
        <div class="type-head">
          <strong>答案（必填）</strong>
        </div>
        <input v-model="form.calcAnswer" class="input" placeholder="填写计算结果，例如 42 或 3/4" />
        <p class="hint">纯数字按数值判分；也支持分数、百分数或文本答案。</p>
      </section>

      <section v-else-if="form.type === 'short_answer'" class="type-box">
        <div class="type-head">
          <strong>参考答案（必填）</strong>
        </div>
        <textarea v-model="form.shortReference" class="textarea" rows="3" placeholder="填写参考答案" />
        <label class="field mt">
          <span>判分关键词（选填，用逗号分隔）</span>
          <input v-model="form.shortKeywords" class="input" placeholder="例如：春天，花朵，生长" />
        </label>
        <p class="hint">关键词用于自动判分（命中 60% 及以上视为正确）；留空则由家长人工判分。</p>
      </section>

      <section v-else-if="form.type === 'pinyin_word'" class="type-box">
        <div class="type-head">
          <strong>词语与拼音（必填）</strong>
          <button type="button" class="mini-btn" @click="addPinyinWord">+ 添加词语</button>
        </div>
        <p class="hint">拼音按字填写并用空格分隔，数量与字数一致。例如「春天」→「chūn tiān」。</p>
        <div v-for="(_, idx) in form.pinyinWords" :key="idx" class="opt-row">
          <span class="key">{{ idx + 1 }}</span>
          <input v-model="form.pinyinWords[idx].word" class="input" placeholder="词语，如 春天" />
          <input v-model="form.pinyinWords[idx].pinyin" class="input" placeholder="拼音，如 chūn tiān" />
          <button
            v-if="form.pinyinWords.length > 1"
            type="button"
            class="mini-btn danger"
            @click="form.pinyinWords.splice(idx, 1)"
          >
            移除
          </button>
        </div>
      </section>

      <label class="field">
        <span>解析（选填，建议填写）</span>
        <textarea v-model="form.solution" class="textarea" rows="3" placeholder="解题思路或知识点说明" />
      </label>

      <p v-if="formError" class="form-error">{{ formError }}</p>
    </div>
    <template #footer>
      <button type="button" class="btn" :disabled="saving" @click="visible = false">取消</button>
      <button type="button" class="btn primary" :disabled="saving" @click="save">
        {{ saving ? '保存中…' : '保存' }}
      </button>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import Dialog from 'primevue/dialog'
import { contentApi, questionApi } from '@/api'
import {
  DIFFICULTY_LABELS,
  GRADE_LABEL,
  questionTypeLabel,
  typesForSubject,
  USER_QUESTION_ID_BASE
} from '@shared/constants'
import { validateQuestionContent } from '@shared/question-validate'
import type {
  KnowledgePoint,
  NewQuestion,
  Question,
  QuestionAnswer,
  QuestionType,
  Subject
} from '@shared/types'

interface PinyinWordItem {
  word: string
  pinyin: string
}

interface QuestionFormState {
  subjectId: number | null
  grade: number
  type: QuestionType
  difficulty: number
  source: string
  score: string
  knowledgeId: number | null
  stem: string
  solution: string
  choiceOptions: string[]
  choiceAnswer: number | null
  multiAnswer: number[]
  judgeAnswer: number | null
  fillAnswers: string[]
  clozeAnswers: string[]
  matchLeft: string[]
  matchRight: string[]
  matchAnswer: Array<number | null>
  sortItems: string[]
  calcAnswer: string
  shortReference: string
  shortKeywords: string
  pinyinWords: PinyinWordItem[]
}

const props = defineProps<{
  question: Question | null
  subjects: Subject[]
  token: string
  defaultSubjectId?: number | null
  defaultGrade?: number | null
}>()

const visible = defineModel<boolean>('visible', { required: true })
const emit = defineEmits<{ saved: [] }>()

const saving = ref(false)
const formError = ref('')
const knowledgeTree = ref<KnowledgePoint[]>([])

function emptyForm(): QuestionFormState {
  return {
    subjectId: props.defaultSubjectId ?? props.subjects[0]?.id ?? null,
    grade: props.defaultGrade ?? 1,
    type: 'single',
    difficulty: 2,
    source: '手动录入',
    score: '2',
    knowledgeId: null,
    stem: '',
    solution: '',
    choiceOptions: ['', '', '', ''],
    choiceAnswer: null,
    multiAnswer: [],
    judgeAnswer: null,
    fillAnswers: [''],
    clozeAnswers: [''],
    matchLeft: ['', ''],
    matchRight: ['', ''],
    matchAnswer: [null, null],
    sortItems: ['', ''],
    calcAnswer: '',
    shortReference: '',
    shortKeywords: '',
    pinyinWords: [{ word: '', pinyin: '' }]
  }
}

const form = reactive<QuestionFormState>(emptyForm())

const title = computed(() => {
  if (props.question) return '编辑题目'
  return '新增题目'
})

const editingBank = computed(() => {
  const question = props.question
  return Boolean(
    question && question.id < USER_QUESTION_ID_BASE && question.id < 1_000_000_000
  )
})

const knowledgeOptions = computed(() => flattenKnowledge(knowledgeTree.value))

const subjectName = computed(
  () => props.subjects.find((item) => item.id === form.subjectId)?.name ?? ''
)
const subjectTypes = computed<QuestionType[]>(() => typesForSubject(subjectName.value))
// 编辑历史题目时保留其原有题型，新增/切换学科时只列出该学科可用题型
const typeOptions = computed<QuestionType[]>(() =>
  subjectTypes.value.includes(form.type) ? subjectTypes.value : [form.type, ...subjectTypes.value]
)

function ensureTypeForSubject(): void {
  const allowed = subjectTypes.value
  if (!allowed.includes(form.type)) form.type = allowed[0] ?? 'single'
}

function flattenKnowledge(list: KnowledgePoint[], depth = 0): Array<{ id: number; label: string }> {
  return list.flatMap((item) => [
    { id: item.id, label: `${'　'.repeat(depth)}${item.name}` },
    ...(item.children ? flattenKnowledge(item.children, depth + 1) : [])
  ])
}

function optionKey(index: number): string {
  return String.fromCharCode(65 + index)
}

function placeholderCount(stem: string): number {
  const pattern = /___\{(\d+)\}/g
  let max = 0
  let count = 0
  for (let match = pattern.exec(stem); match !== null; match = pattern.exec(stem)) {
    count += 1
    const index = Number(match[1])
    if (Number.isInteger(index) && index > max) max = index
  }
  return count > 0 ? max : 0
}

function padChoiceOptions(list: string[]): string[] {
  const result = list.length > 0 ? [...list] : []
  while (result.length < 4) result.push('')
  return result
}

function resetForm(question: Question | null): void {
  formError.value = ''
  const base = emptyForm()
  if (!question) {
    Object.assign(form, base)
    void loadKnowledge()
    return
  }

  const answer = question.answer
  Object.assign(form, base, {
    subjectId: question.subjectId,
    grade: question.grade,
    type: question.type,
    difficulty: question.difficulty,
    source: question.source ?? '手动录入',
    score: String(question.score ?? 2),
    knowledgeId: question.knowledgeId,
    stem: question.stem,
    solution: question.solution ?? ''
  })

  if (question.type === 'single' || question.type === 'multiple') {
    const options = Array.isArray(question.options)
      ? question.options.map((item) => String(item))
      : []
    form.choiceOptions = padChoiceOptions(options)
    if (question.type === 'single') {
      form.choiceAnswer = typeof answer === 'number' ? answer : null
    } else {
      form.multiAnswer = Array.isArray(answer) ? answer.map(Number).filter((n) => Number.isInteger(n)) : []
    }
  } else if (question.type === 'judge') {
    form.judgeAnswer = typeof answer === 'number' ? answer : answer === '0' ? 0 : answer === '1' ? 1 : null
  } else if (question.type === 'fill') {
    const list = Array.isArray(answer) ? answer.map((item) => String(item)) : []
    form.fillAnswers = list.length > 0 ? list : ['']
  } else if (question.type === 'cloze') {
    const list = Array.isArray(answer) ? answer.map((item) => String(item)) : []
    const count = Math.max(placeholderCount(question.stem), list.length, 1)
    form.clozeAnswers = Array.from({ length: count }, (_, index) => list[index] ?? '')
  } else if (question.type === 'matching') {
    const options = question.options as { left?: unknown; right?: unknown } | null
    const left = Array.isArray(options?.left) ? options!.left.map((item) => String(item)) : []
    const right = Array.isArray(options?.right) ? options!.right.map((item) => String(item)) : []
    while (left.length < 2) left.push('')
    while (right.length < 2) right.push('')
    form.matchLeft = left
    form.matchRight = right
    const answerMap =
      answer && typeof answer === 'object' && !Array.isArray(answer)
        ? (answer as Record<string, unknown>)
        : {}
    form.matchAnswer = left.map((_, index) => {
      const matched = answerMap[String(index)]
      const found = right.indexOf(String(matched ?? ''))
      return found >= 0 ? found : null
    })
  } else if (question.type === 'sorting') {
    const list = Array.isArray(answer) ? answer.map((item) => String(item)) : []
    const fallback = Array.isArray(question.options)
      ? question.options.map((item) => String(item))
      : []
    const items = list.length > 0 ? list : fallback
    while (items.length < 2) items.push('')
    form.sortItems = items
  } else if (question.type === 'calculation') {
    form.calcAnswer = answer === null || answer === undefined ? '' : String(answer)
  } else if (question.type === 'short_answer') {
    if (answer && typeof answer === 'object' && !Array.isArray(answer)) {
      const payload = answer as { reference?: unknown; keywords?: unknown }
      form.shortReference = String(payload.reference ?? '')
      form.shortKeywords = Array.isArray(payload.keywords)
        ? payload.keywords.map((item) => String(item)).join('，')
        : ''
    }
  } else if (question.type === 'pinyin_word') {
    const options = question.options as { words?: unknown } | null
    if (Array.isArray(options?.words) && options!.words.length > 0) {
      form.pinyinWords = options!.words.map((item) => {
        const record = (item ?? {}) as { pinyin?: unknown; chars?: unknown }
        const chars = Array.isArray(record.chars) ? record.chars.map((ch) => String(ch)).join('') : ''
        const pinyin = Array.isArray(record.pinyin) ? record.pinyin.map((py) => String(py)).join(' ') : ''
        return { word: chars, pinyin }
      })
    } else if (Array.isArray(answer) && answer.length > 0) {
      form.pinyinWords = answer.map((item) => ({ word: String(item), pinyin: '' }))
    }
  }
  void loadKnowledge()
}

watch(visible, (value) => {
  if (!value) return
  resetForm(props.question)
})

async function loadKnowledge(): Promise<void> {
  if (!form.subjectId) {
    knowledgeTree.value = []
    return
  }
  try {
    knowledgeTree.value = await contentApi.knowledge(form.subjectId, form.grade)
  } catch {
    knowledgeTree.value = []
  }
}

function onSubjectGradeChange(): void {
  ensureTypeForSubject()
  form.knowledgeId = null
  void loadKnowledge()
}

function isChoiceSelected(index: number): boolean {
  if (form.type === 'single') return form.choiceAnswer === index
  return form.multiAnswer.includes(index)
}

function toggleChoiceAnswer(index: number): void {
  if (form.type === 'single') {
    form.choiceAnswer = index
    return
  }
  const exists = form.multiAnswer.includes(index)
  form.multiAnswer = exists
    ? form.multiAnswer.filter((item) => item !== index)
    : [...form.multiAnswer, index].sort((a, b) => a - b)
}

function removeChoice(index: number): void {
  if (form.choiceOptions.length <= 2) return
  form.choiceOptions.splice(index, 1)
  if (form.choiceAnswer !== null) {
    if (form.choiceAnswer === index) form.choiceAnswer = null
    else if (form.choiceAnswer > index) form.choiceAnswer -= 1
  }
  form.multiAnswer = form.multiAnswer
    .filter((item) => item !== index)
    .map((item) => (item > index ? item - 1 : item))
}

function syncClozeFromStem(): void {
  const count = Math.max(placeholderCount(form.stem), 1)
  const next = Array.from({ length: count }, (_, index) => form.clozeAnswers[index] ?? '')
  form.clozeAnswers = next
}

function addMatchLeft(): void {
  form.matchLeft.push('')
  form.matchAnswer.push(null)
}

function removeMatchLeft(index: number): void {
  if (form.matchLeft.length <= 2) return
  form.matchLeft.splice(index, 1)
  form.matchAnswer.splice(index, 1)
}

function removeMatchRight(index: number): void {
  if (form.matchRight.length <= 2) return
  form.matchRight.splice(index, 1)
  form.matchAnswer = form.matchAnswer.map((value) => {
    if (value === null || value === undefined) return null
    if (value === index) return null
    return value > index ? value - 1 : value
  })
}

function addPinyinWord(): void {
  form.pinyinWords.push({ word: '', pinyin: '' })
}

function buildInput(): { input?: NewQuestion; error?: string } {
  if (!form.subjectId) return { error: '请选择学科' }
  const stem = form.stem.trim()
  if (!stem) return { error: '请填写题干' }

  const type = form.type
  let options: unknown = null
  let answer: QuestionAnswer | undefined

  if (type === 'single' || type === 'multiple') {
    const mapping = new Map<number, number>()
    const list: string[] = []
    form.choiceOptions.forEach((raw, index) => {
      const text = raw.trim()
      if (text) {
        mapping.set(index, list.length)
        list.push(text)
      }
    })
    options = list
    if (type === 'single') {
      if (form.choiceAnswer === null) return { error: '请选择正确的单选答案' }
      const mapped = mapping.get(form.choiceAnswer)
      if (mapped === undefined) return { error: '正确答案不能是空选项' }
      answer = mapped
    } else {
      if (form.multiAnswer.length === 0) return { error: '请至少选择一个正确答案' }
      const mapped: number[] = []
      for (const index of form.multiAnswer) {
        const target = mapping.get(index)
        if (target === undefined) return { error: '正确答案不能是空选项' }
        mapped.push(target)
      }
      answer = mapped.sort((a, b) => a - b)
    }
  } else if (type === 'judge') {
    options = ['正确', '错误']
    if (form.judgeAnswer === null) return { error: '请选择判断答案' }
    answer = form.judgeAnswer
  } else if (type === 'fill') {
    answer = form.fillAnswers.map((item) => item.trim()).filter(Boolean)
    if (answer.length === 0) return { error: '请填写答案' }
  } else if (type === 'cloze') {
    answer = form.clozeAnswers.map((item) => item.trim()).filter(Boolean)
    if (answer.length === 0) return { error: '请填写答案' }
  } else if (type === 'matching') {
    const left = form.matchLeft.map((item) => item.trim())
    const right = form.matchRight.map((item) => item.trim())
    options = { left, right }
    if (left.some((item) => !item)) return { error: '连线题左项不能为空' }
    if (right.some((item) => !item)) return { error: '连线题右项不能为空' }
    const map: Record<string, string> = {}
    for (let index = 0; index < left.length; index += 1) {
      const target = form.matchAnswer[index]
      if (target === null || target === undefined || target < 0 || target >= right.length) {
        return { error: `请为第 ${index + 1} 个左项选择对应右项` }
      }
      map[String(index)] = right[target]
    }
    answer = map
  } else if (type === 'sorting') {
    const items = form.sortItems.map((item) => item.trim()).filter(Boolean)
    if (items.length < 2) return { error: '排序题至少需要两个排序项' }
    options = [...items.slice(1), items[0]]
    answer = items
  } else if (type === 'calculation') {
    const text = form.calcAnswer.trim()
    if (!text) return { error: '请填写计算题答案' }
    answer = /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : text
  } else if (type === 'short_answer') {
    const reference = form.shortReference.trim()
    if (!reference) return { error: '请填写参考答案' }
    const keywords = form.shortKeywords
      .split(/[,，、;；]+/)
      .map((item) => item.trim())
      .filter(Boolean)
    answer = { reference, keywords }
  } else if (type === 'pinyin_word') {
    const words: Array<{ pinyin: string[]; chars: string[] }> = []
    const answerWords: string[] = []
    for (let index = 0; index < form.pinyinWords.length; index += 1) {
      const word = form.pinyinWords[index].word.trim()
      if (!word) return { error: `请填写第 ${index + 1} 个词语` }
      const chars = word.split('')
      const pinyin = form.pinyinWords[index].pinyin.trim().split(/\s+/).filter(Boolean)
      if (pinyin.length !== chars.length) {
        return { error: `「${word}」需要 ${chars.length} 个拼音（每个字一个，空格分隔）` }
      }
      words.push({ pinyin, chars })
      answerWords.push(word)
    }
    options = { words }
    answer = answerWords
  }

  if (answer === undefined) return { error: '请填写答案' }
  const contentError = validateQuestionContent({ type, stem, options, answer })
  if (contentError) return { error: contentError }

  const score = Number(form.score)
  const input: NewQuestion = {
    subjectId: form.subjectId,
    grade: form.grade,
    knowledgeId: form.knowledgeId,
    type,
    difficulty: form.difficulty,
    stem,
    options,
    answer,
    solution: form.solution.trim() || null,
    score: Number.isFinite(score) && score > 0 ? score : 2,
    source: form.source.trim() || '手动录入'
  }
  return { input }
}

function messageOf(error: unknown): string {
  return error instanceof Error && error.message ? error.message : '保存失败'
}

async function save(): Promise<void> {
  if (saving.value) return
  formError.value = ''
  const { input, error } = buildInput()
  if (!input) {
    formError.value = error ?? '请检查题目内容'
    return
  }
  saving.value = true
  try {
    if (props.question) {
      await questionApi.update(props.token, props.question.id, input)
    } else {
      await questionApi.create(props.token, input)
    }
    visible.value = false
    emit('saved')
  } catch (err) {
    formError.value = messageOf(err)
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.qform {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: 70vh;
  overflow-y: auto;
  padding-right: 2px;
}

.form-banner {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 9px 12px;
  border-radius: 9px;
  background: var(--accent-soft);
  color: var(--ink-soft);
  font-size: 12.5px;
  line-height: 1.7;
}

.form-banner i {
  margin-top: 3px;
  color: var(--accent);
}

.grid-4 {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px 12px;
}

.span-2 {
  grid-column: span 2;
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

.field.mt {
  margin-top: 8px;
}

.input,
.select,
.textarea {
  width: 100%;
  box-sizing: border-box;
  min-height: 38px;
  border: 1px solid var(--line-strong);
  border-radius: 9px;
  padding: 0 10px;
  font-size: 13.5px;
  background: var(--bg-raised);
  color: var(--ink);
  font-family: inherit;
}

.textarea {
  padding: 8px 10px;
  resize: vertical;
  min-height: 72px;
  line-height: 1.7;
}

.input:focus,
.select:focus,
.textarea:focus {
  outline: none;
  border-color: var(--accent);
}

.type-box {
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--bg-sunken);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.type-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12.5px;
  color: var(--ink-soft);
}

.type-head.sub {
  margin-top: 4px;
}

.opt-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.key {
  flex-shrink: 0;
  min-width: 30px;
  text-align: center;
  font-size: 12px;
  color: var(--ink-faint);
}

.pair-left {
  flex: 0 0 140px;
  font-size: 13px;
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.opt-row > i {
  color: var(--ink-faint);
  font-size: 12px;
  flex-shrink: 0;
}

.answer-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.pill-btn {
  min-width: 42px;
  min-height: 34px;
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid var(--line-strong);
  background: var(--bg-raised);
  color: var(--ink-soft);
  font-size: 13px;
  cursor: pointer;
}

.pill-btn.on {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--accent-contrast);
  font-weight: 600;
}

.mini-btn {
  min-height: 30px;
  padding: 3px 10px;
  border-radius: 7px;
  border: 1px solid var(--line-strong);
  background: var(--bg-raised);
  color: var(--ink-soft);
  font-size: 12px;
  cursor: pointer;
  white-space: nowrap;
}

.mini-btn:hover:not(:disabled) {
  color: var(--accent);
  border-color: var(--accent);
}

.mini-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.mini-btn.danger {
  color: var(--danger);
}

.match-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.hint {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--ink-faint);
}

.hint code {
  padding: 1px 4px;
  border-radius: 4px;
  background: var(--bg-raised);
  font-size: 11.5px;
}

.form-error {
  margin: 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--danger-soft);
  color: var(--danger);
  font-size: 12.5px;
  line-height: 1.6;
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

@media (max-width: 720px) {
  .grid-4 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .span-2 {
    grid-column: 1 / -1;
  }

  .match-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .pair-left {
    flex-basis: 92px;
  }

  .opt-row {
    flex-wrap: wrap;
  }
}
</style>
