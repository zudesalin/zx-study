<template>
  <div class="video-page">
    <div class="topbar">
      <div class="grades" role="tablist" aria-label="选择年级">
        <button
          v-for="g in 6"
          :key="g"
          type="button"
          class="grade-pill"
          :class="{ active: g === selectedGrade }"
          @click="selectedGrade = g"
        >
          {{ gradeLabel(g) }}
        </button>
      </div>
      <div v-if="auth.currentUser" class="who">
        <span class="who-name">{{ auth.currentUser.name }}</span>
        <span class="avatar" :class="{ 'is-emoji': auth.currentUser.avatar }">
          {{ auth.currentUser.avatar || auth.currentUser.name.slice(0, 1) }}
        </span>
      </div>
    </div>

    <div class="page-heading">
      <h1 class="heading">视频学习</h1>
      <small class="heading-meta">
        {{ gradeLabel(selectedGrade) }} · {{ VIDEO_TERM_LABELS[term] }} · 共 {{ videos.length }} 个视频
      </small>
    </div>

    <div class="seg" role="tablist" aria-label="选择册次">
      <button
        v-for="option in termOptions"
        :key="option.value"
        type="button"
        class="seg-item"
        :class="{ on: term === option.value }"
        @click="term = option.value"
      >
        {{ option.label }}
      </button>
    </div>

    <div class="chips" role="tablist" aria-label="选择学科">
      <button
        type="button"
        class="chip"
        :class="{ on: subjectId === null }"
        @click="subjectId = null"
      >
        全部
      </button>
      <button
        v-for="subject in subjects"
        :key="subject.id"
        type="button"
        class="chip"
        :class="{ on: subjectId === subject.id }"
        @click="subjectId = subject.id"
      >
        {{ subject.name }}
      </button>
    </div>

    <div v-if="loading" class="state-box">
      <i class="pi pi-spin pi-spinner" />
      <span>加载中…</span>
    </div>

    <div v-else-if="error" class="state-box error">
      <i class="pi pi-exclamation-circle" />
      <span>{{ error }}</span>
      <button type="button" class="btn-link" @click="load">重试</button>
    </div>

    <div v-else-if="videos.length === 0" class="state-box empty">
      <i class="pi pi-video" />
      <strong>这个学期还没有视频</strong>
      <span>请家长在「家长管理」中上传视频，或配置视频根目录后扫描收录。</span>
    </div>

    <div v-else class="vgrid">
      <RouterLink
        v-for="item in videos"
        :key="item.id"
        :to="`/videos/${item.id}`"
        class="vcard"
        :class="`subj-${item.subjectId}`"
      >
        <div class="thumb">
          <span v-if="item.completed" class="badge-done">已完成</span>
          <span class="playbtn" aria-hidden="true" />
          <span class="dur">{{ durationText(item.durationSec) }}</span>
        </div>
        <div class="vbody">
          <p class="vtitle" :title="item.title">{{ item.title }}</p>
          <div class="vmeta">
            <span class="tag">{{ item.subjectName }}</span>
            <span>{{ gradeLabel(item.grade) }}{{ VIDEO_TERM_LABELS[item.term] }}</span>
          </div>
          <div class="bar" aria-hidden="true">
            <i :style="{ width: `${progressPercent(item)}%` }" />
          </div>
          <div class="pstate" :class="{ ok: item.completed }">{{ stateText(item) }}</div>
        </div>
      </RouterLink>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { contentApi, videoApi } from '@/api'
import { useAuthStore } from '@/stores/auth.store'
import { formatVideoDuration, VIDEO_TERM_LABELS, type VideoSummary, type VideoTerm } from '@shared/video'

const GRADE_LABELS = ['一年级', '二年级', '三年级', '四年级', '五年级', '六年级']
const FALLBACK_SUBJECTS = [
  { id: 1, name: '语文' },
  { id: 2, name: '数学' },
  { id: 3, name: '英语' }
]

const auth = useAuthStore()

function defaultTerm(): VideoTerm {
  const month = new Date().getMonth() + 1
  return month >= 2 && month <= 8 ? 'second' : 'first'
}

const selectedGrade = ref(auth.currentUser?.grade ?? 1)
const term = ref<VideoTerm>(defaultTerm())
const subjectId = ref<number | null>(null)
const subjects = ref<Array<{ id: number; name: string }>>(FALLBACK_SUBJECTS)
const videos = ref<VideoSummary[]>([])
const loading = ref(true)
const error = ref('')

const termOptions: Array<{ value: VideoTerm; label: string }> = [
  { value: 'first', label: '上册' },
  { value: 'second', label: '下册' }
]

function gradeLabel(grade: number): string {
  return GRADE_LABELS[grade - 1] ?? `${grade} 年级`
}

function durationText(seconds: number | null): string {
  return seconds && seconds > 0 ? formatVideoDuration(seconds) : '--:--'
}

function progressPercent(item: VideoSummary): number {
  if (item.completed) return 100
  if (item.durationSec && item.durationSec > 0) {
    return Math.min(100, Math.max(0, Math.round((item.positionSec / item.durationSec) * 100)))
  }
  return 0
}

function stateText(item: VideoSummary): string {
  if (item.completed) return '已完成'
  if (item.positionSec > 1) return `继续观看 · 看到 ${formatVideoDuration(item.positionSec)}`
  return '未开始'
}

async function load(): Promise<void> {
  const user = auth.currentUser
  if (!user) {
    videos.value = []
    loading.value = false
    return
  }
  loading.value = true
  error.value = ''
  try {
    videos.value = await videoApi.list({
      userId: user.id,
      grade: selectedGrade.value,
      term: term.value,
      subjectId: subjectId.value ?? undefined
    })
  } catch (cause) {
    videos.value = []
    error.value = cause instanceof Error ? cause.message : '加载视频失败'
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  try {
    const list = await contentApi.subjects(selectedGrade.value)
    if (Array.isArray(list) && list.length > 0) {
      subjects.value = list.map((item) => ({ id: item.id, name: item.name }))
    }
  } catch {
    subjects.value = FALLBACK_SUBJECTS
  }
  await load()
})

watch([selectedGrade, term, subjectId], () => {
  void load()
})
</script>

<style scoped>
.video-page {
  padding: 20px 28px 28px;
  max-width: 1180px;
  margin: 0 auto;
  box-sizing: border-box;
  font-size: 13.5px;
}

.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 16px;
}

.grades {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.grade-pill {
  padding: 5px 11px;
  border-radius: 8px;
  font-size: 13px;
  color: var(--ink-soft);
  background: var(--bg-raised);
  border: 1px solid var(--line);
  cursor: pointer;
  min-height: 32px;
}

.grade-pill.active {
  background: var(--accent);
  color: var(--accent-contrast);
  border-color: var(--accent);
  font-weight: 600;
}

.who {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--ink-soft);
  flex-shrink: 0;
}

.avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--accent-soft);
  color: var(--accent);
  display: grid;
  place-items: center;
  font-size: 13px;
}

.avatar.is-emoji {
  font-size: 17px;
}

.page-heading {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.heading {
  font-size: 20px;
  font-weight: 700;
  margin: 0;
  color: var(--ink);
}

.heading-meta {
  font-size: 13px;
  color: var(--ink-faint);
}

.seg {
  display: inline-flex;
  background: var(--bg-sunken);
  padding: 4px;
  border-radius: 10px;
  gap: 4px;
  margin-bottom: 12px;
}

.seg-item {
  padding: 6px 20px;
  border-radius: 8px;
  font-size: 14px;
  color: var(--ink-soft);
  background: transparent;
  border: none;
  cursor: pointer;
  min-height: 34px;
}

.seg-item.on {
  background: var(--bg-raised);
  color: var(--accent);
  font-weight: 700;
  box-shadow: 0 1px 3px rgba(20, 40, 80, 0.12);
}

.chips {
  display: flex;
  gap: 8px;
  margin-bottom: 16px;
  flex-wrap: wrap;
}

.chip {
  padding: 5px 14px;
  border-radius: 999px;
  font-size: 13px;
  background: var(--bg-raised);
  border: 1px solid var(--line);
  color: var(--ink-soft);
  cursor: pointer;
  min-height: 32px;
}

.chip.on {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: var(--accent);
  font-weight: 600;
}

.vgrid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}

.vcard {
  --subject-color: #52525b;
  display: block;
  background: var(--bg-raised);
  border: 1px solid var(--line);
  border-radius: 14px;
  overflow: hidden;
  box-shadow: 0 4px 14px rgba(30, 50, 90, 0.05);
  text-decoration: none;
  color: inherit;
  transition: transform 0.12s ease, box-shadow 0.12s ease;
}

.vcard:hover {
  transform: translateY(-2px);
  box-shadow: 0 10px 22px rgba(30, 50, 90, 0.1);
}

.vcard.subj-1,
.tag.subj-1 {
  --subject-color: #b0432a;
}

.vcard.subj-2,
.tag.subj-2 {
  --subject-color: #1f6f5c;
}

.vcard.subj-3,
.tag.subj-3 {
  --subject-color: #2f5d8a;
}

.thumb {
  position: relative;
  aspect-ratio: 16 / 9;
  display: grid;
  place-items: center;
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--subject-color) 26%, var(--bg-raised)),
    color-mix(in srgb, var(--subject-color) 8%, var(--bg-raised))
  );
}

.playbtn {
  width: 42px;
  height: 42px;
  border-radius: 50%;
  background: rgba(15, 23, 42, 0.62);
  display: grid;
  place-items: center;
}

.playbtn::after {
  content: '';
  border-style: solid;
  border-width: 8px 0 8px 13px;
  border-color: transparent transparent transparent #fff;
  margin-left: 3px;
}

.dur {
  position: absolute;
  right: 8px;
  bottom: 8px;
  background: rgba(15, 23, 42, 0.72);
  color: #fff;
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 5px;
}

.badge-done {
  position: absolute;
  left: 8px;
  top: 8px;
  background: #16a34a;
  color: #fff;
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 6px;
}

.vbody {
  padding: 10px 12px 12px;
}

.vtitle {
  font-size: 14px;
  font-weight: 600;
  margin: 0 0 6px;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.vmeta {
  font-size: 12px;
  color: var(--ink-soft);
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
  flex-wrap: wrap;
}

.tag {
  --subject-color: #52525b;
  font-size: 11px;
  padding: 1px 7px;
  border-radius: 5px;
  background: color-mix(in srgb, var(--subject-color) 14%, var(--bg-raised));
  color: var(--subject-color);
  font-weight: 600;
}

.bar {
  height: 5px;
  border-radius: 999px;
  background: var(--line);
  overflow: hidden;
}

.bar i {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: var(--accent);
  transition: width 0.2s ease;
}

.pstate {
  font-size: 11px;
  color: var(--ink-soft);
  margin-top: 5px;
}

.pstate.ok {
  color: var(--success);
  font-weight: 600;
}

.state-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 56px 16px;
  color: var(--ink-soft);
  background: var(--bg-raised);
  border: 1px solid var(--line);
  border-radius: 14px;
  text-align: center;
}

.state-box i {
  font-size: 28px;
  color: var(--ink-faint);
}

.state-box.error i {
  color: var(--danger);
}

.btn-link {
  border: none;
  background: transparent;
  color: var(--accent);
  cursor: pointer;
  font-size: 13px;
  text-decoration: underline;
  min-height: 32px;
}

@media (max-width: 980px) {
  .vgrid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 1023px) {
  .video-page {
    padding: 16px 18px 22px;
  }
}

@media (max-width: 639px) {
  .video-page {
    padding: 12px 12px 16px;
  }

  .topbar {
    align-items: flex-start;
    gap: 8px;
  }

  .grades {
    flex-wrap: nowrap;
    overflow-x: auto;
    padding-bottom: 4px;
    max-width: 100%;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
  }

  .grades::-webkit-scrollbar {
    display: none;
  }

  .grade-pill {
    flex: none;
    padding: 5px 10px;
    font-size: 12px;
    min-height: 36px;
  }

  .who-name {
    display: none;
  }

  .heading {
    font-size: 18px;
  }

  .seg {
    display: flex;
    width: 100%;
    box-sizing: border-box;
  }

  .seg-item {
    flex: 1;
    padding: 7px 0;
    min-height: 40px;
  }

  .chip {
    min-height: 38px;
  }

  .vgrid {
    grid-template-columns: 1fr;
    gap: 12px;
  }

  .vtitle {
    white-space: normal;
    font-size: 13.5px;
  }
}
</style>
