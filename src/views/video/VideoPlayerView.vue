<template>
  <div class="video-page">
    <button type="button" class="back" @click="goBack">
      <i class="pi pi-arrow-left" />
      <span>返回视频学习</span>
    </button>

    <div v-if="loading" class="state-box">
      <i class="pi pi-spin pi-spinner" />
      <span>加载中…</span>
    </div>

    <div v-else-if="error" class="state-box error">
      <i class="pi pi-exclamation-circle" />
      <span>{{ error }}</span>
      <button type="button" class="btn-link" @click="reload">重试</button>
    </div>

    <div v-else-if="info" class="player-cols">
      <div class="player-main">
        <div class="video-wrap">
          <video
            ref="videoEl"
            :key="info.video.id"
            class="player"
            :src="info.src"
            controls
            playsinline
            webkit-playsinline
            x5-playsinline="true"
            x5-video-player-type="h5-page"
            preload="metadata"
            @loadedmetadata="onLoadedMetadata"
            @timeupdate="onTimeUpdate"
            @pause="onPause"
            @ended="onEnded"
            @stalled="onStalled"
            @error="onVideoError"
          />
        </div>

        <h1 class="ptitle">{{ info.video.title }}</h1>
        <div class="pmeta">
          <span class="tag" :class="`subj-${info.video.subjectId}`">{{ info.video.subjectName }}</span>
          <span>{{ gradeLabel(info.video.grade) }}{{ VIDEO_TERM_LABELS[info.video.term] }}</span>
          <span>·</span>
          <span>{{ durationText(info.video.durationSec) }}</span>
        </div>

        <div v-if="playbackError" class="play-error-box" role="alert">
          <p class="play-error">{{ playbackError }}</p>
          <button type="button" class="btn-primary" @click="retryPlayback">重新加载视频</button>
        </div>

        <div v-if="resumeHint" class="resume">
          <span>{{ resumeHint }}</span>
          <button v-if="showContinue" type="button" class="btn-primary" @click="continuePlay">
            继续播放
          </button>
        </div>

        <p v-if="info.video.description" class="pdesc">{{ info.video.description }}</p>
      </div>

      <aside v-if="siblings.length > 0" class="side">
        <h4>{{ gradeLabel(info.video.grade) }}{{ VIDEO_TERM_LABELS[info.video.term] }} · {{ info.video.subjectName }}</h4>
        <button
          v-for="item in siblings"
          :key="item.id"
          type="button"
          class="sitem"
          :class="{ on: item.id === info.video.id }"
          @click="openSibling(item)"
        >
          <span class="mini" :class="`subj-${item.subjectId}`">
            <i class="pi pi-play" />
          </span>
          <span class="sinfo">
            <span class="st">{{ item.title }}</span>
            <span class="ss">{{ durationText(item.durationSec) }} · {{ siblingState(item) }}</span>
          </span>
        </button>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { videoApi } from '@/api'
import { useAuthStore } from '@/stores/auth.store'
import { resolvePlaybackSrc } from '@/utils/api-url'
import {
  describePlaybackError,
  mediaErrorCodeName,
  networkStateName,
  readyStateName,
  redactMediaUrl,
  type PlaybackProbe
} from '@/utils/video-playback'
import { formatVideoDuration, VIDEO_TERM_LABELS, type VideoPlayInfo, type VideoSummary } from '@shared/video'

const GRADE_LABELS = ['一年级', '二年级', '三年级', '四年级', '五年级', '六年级']

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const info = ref<VideoPlayInfo | null>(null)
const siblings = ref<VideoSummary[]>([])
const loading = ref(true)
const error = ref('')
const playbackError = ref('')
const videoEl = ref<HTMLVideoElement | null>(null)
const initialPosition = ref(0)
const initialCompleted = ref(false)
const resumeTarget = ref(0)
const resumed = ref(false)
const continued = ref(false)
let lastSaveAt = 0
let loadSeq = 0

function gradeLabel(grade: number): string {
  return GRADE_LABELS[grade - 1] ?? `${grade} 年级`
}

function durationText(seconds: number | null): string {
  return seconds && seconds > 0 ? formatVideoDuration(seconds) : '--:--'
}

function siblingState(item: VideoSummary): string {
  if (item.completed) return '已完成'
  if (item.positionSec > 1) {
    const duration = item.durationSec && item.durationSec > 0 ? item.durationSec : null
    return duration ? `看到 ${Math.min(100, Math.round((item.positionSec / duration) * 100))}%` : '继续观看'
  }
  return '未开始'
}

const resumeHint = computed<string>(() => {
  if (!info.value) return ''
  if (initialCompleted.value || info.value.video.completed) return '已看完，可重新观看'
  if (initialPosition.value > 5) {
    return `上次看到 ${formatVideoDuration(initialPosition.value)}，点击继续播放`
  }
  return '从头开始学习'
})

const showContinue = computed<boolean>(
  () =>
    resumeTarget.value > 5 &&
    !initialCompleted.value &&
    !info.value?.video.completed &&
    !continued.value
)

async function load(videoId: number): Promise<void> {
  const seq = ++loadSeq
  const user = auth.currentUser
  if (!user) {
    loading.value = false
    error.value = '请先选择账号'
    return
  }
  loading.value = true
  error.value = ''
  playbackError.value = ''
  info.value = null
  siblings.value = []
  resumed.value = false
  continued.value = false
  lastSaveAt = 0
  try {
    const result = await videoApi.play(user.id, videoId)
    if (seq !== loadSeq) return
    const resolvedSrc = resolvePlaybackSrc(result.src, window.location.pathname)
    info.value = { ...result, src: resolvedSrc }
    console.info(
      `[video-player] 开始加载视频 ${JSON.stringify({
        videoId,
        pagePath: window.location.pathname,
        rawSrc: redactMediaUrl(result.src),
        resolvedSrc: redactMediaUrl(resolvedSrc),
        title: result.video.title
      })}`
    )
    initialPosition.value = result.video.positionSec
    initialCompleted.value = result.video.completed
    resumeTarget.value = result.video.completed ? 0 : Math.floor(result.video.positionSec)
    try {
      siblings.value = await videoApi.list({
        userId: user.id,
        grade: result.video.grade,
        term: result.video.term,
        subjectId: result.video.subjectId
      })
    } catch {
      siblings.value = []
    }
  } catch (cause) {
    if (seq !== loadSeq) return
    console.error('[video-player] 获取播放信息失败', cause)
    error.value = cause instanceof Error ? cause.message : '加载视频失败'
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

function reload(): void {
  const id = Number(route.params.id)
  if (Number.isInteger(id) && id > 0) void load(id)
}

function retryPlayback(): void {
  playbackError.value = ''
  reload()
}

function goBack(): void {
  void router.push('/videos')
}

function onLoadedMetadata(): void {
  const el = videoEl.value
  if (!el) return
  console.info(
    `[video-player] 视频元数据已加载 ${JSON.stringify({
      videoId: info.value?.video.id ?? null,
      src: redactMediaUrl(el.currentSrc || info.value?.src || ''),
      duration: Number.isFinite(el.duration) ? el.duration : null,
      videoWidth: el.videoWidth,
      videoHeight: el.videoHeight,
      readyState: readyStateName(el.readyState),
      networkState: networkStateName(el.networkState)
    })}`
  )
  if (!info.value || resumed.value) return
  if (resumeTarget.value > 5 && !initialCompleted.value) {
    const duration = el.duration
    if (!Number.isFinite(duration) || resumeTarget.value < duration - 5) {
      try {
        el.currentTime = resumeTarget.value
      } catch {
        // 某些浏览器在元数据未就绪时不允许设置进度，忽略
      }
      resumed.value = true
    }
  }
}

async function reportProgress(options: { ended?: boolean } = {}): Promise<void> {
  const current = info.value
  const el = videoEl.value
  const user = auth.currentUser
  if (!current || !el || !user) return
  const duration =
    Number.isFinite(el.duration) && el.duration > 0 ? el.duration : (current.video.durationSec ?? null)
  let position = el.currentTime
  if (options.ended && duration) position = duration
  if (!Number.isFinite(position) || position < 0) return
  try {
    const result = await videoApi.saveProgress({
      userId: user.id,
      videoId: current.video.id,
      positionSec: Math.round(position * 10) / 10,
      durationSec: duration ?? null
    })
    current.video.positionSec = result.positionSec
    current.video.completed = result.completed
    if (result.durationSec) current.video.durationSec = result.durationSec
    const sibling = siblings.value.find((item) => item.id === current.video.id)
    if (sibling) {
      sibling.positionSec = result.positionSec
      sibling.completed = result.completed
      if (result.durationSec) sibling.durationSec = result.durationSec
    }
  } catch {
    // 进度保存失败不打断播放
  }
}

function onTimeUpdate(): void {
  const el = videoEl.value
  if (!el || el.paused || el.ended) return
  const now = Date.now()
  if (now - lastSaveAt >= 5000) {
    lastSaveAt = now
    void reportProgress()
  }
}

function onPause(): void {
  const el = videoEl.value
  if (el && !el.ended) void reportProgress()
}

function onEnded(): void {
  if (info.value) info.value.video.completed = true
  continued.value = false
  void reportProgress({ ended: true })
}

async function probePlaybackSource(rawSrc: string): Promise<PlaybackProbe | null> {
  let target: URL
  try {
    target = new URL(rawSrc, window.location.href)
  } catch {
    return null
  }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') return null
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 5000)
  try {
    let response = await fetch(target.toString(), {
      method: 'HEAD',
      cache: 'no-store',
      signal: controller.signal
    })
    if (response.status === 405 || response.status === 501) {
      response = await fetch(target.toString(), {
        method: 'GET',
        headers: { Range: 'bytes=0-1' },
        cache: 'no-store',
        signal: controller.signal
      })
      void response.body?.cancel().catch(() => undefined)
    }
    const probe: PlaybackProbe = {
      status: response.status,
      statusText: response.statusText,
      contentType: response.headers.get('content-type') || '',
      contentLength: response.headers.get('content-length'),
      acceptRanges: response.headers.get('accept-ranges')
    }
    console.info(
      `[video-player] 播放地址探测 ${JSON.stringify({
        src: redactMediaUrl(target.toString()),
        ...probe
      })}`
    )
    return probe
  } catch (cause) {
    const detail =
      cause instanceof Error
        ? cause.name === 'AbortError'
          ? '请求超时（5 秒）'
          : cause.message
        : String(cause)
    console.warn(
      `[video-player] 播放地址探测失败 ${JSON.stringify({
        src: redactMediaUrl(target.toString()),
        error: detail
      })}`
    )
    return { status: null, contentType: '', error: `播放地址请求失败：${detail}` }
  } finally {
    window.clearTimeout(timer)
  }
}

function onStalled(): void {
  const el = videoEl.value
  if (!el) return
  console.warn(
    `[video-player] 视频加载停滞 ${JSON.stringify({
      videoId: info.value?.video.id ?? null,
      src: redactMediaUrl(el.currentSrc || info.value?.src || ''),
      networkState: networkStateName(el.networkState),
      readyState: readyStateName(el.readyState),
      currentTime: el.currentTime
    })}`
  )
}

function onVideoError(): void {
  const el = videoEl.value
  const current = info.value
  const mediaError = el?.error ?? null
  const code = mediaError && typeof mediaError.code === 'number' ? mediaError.code : null
  const message = mediaError?.message || ''
  const networkState = el ? el.networkState : null
  const readyState = el ? el.readyState : null
  const rawSrc = current?.src || el?.currentSrc || ''
  const diagnostic = {
    videoId: current?.video.id ?? null,
    src: redactMediaUrl(el?.currentSrc || rawSrc),
    pagePath: window.location.pathname,
    code,
    codeName: mediaErrorCodeName(code),
    message,
    networkState,
    networkStateName: networkStateName(networkState),
    readyState,
    readyStateName: readyStateName(readyState),
    currentTime: el?.currentTime ?? null
  }
  console.error(`[video-player] 播放失败 ${JSON.stringify(diagnostic)}`)
  playbackError.value = describePlaybackError({ code, message, networkState, readyState })
  const attempt = loadSeq
  void probePlaybackSource(rawSrc).then((probe) => {
    if (attempt !== loadSeq) return
    console.error(`[video-player] 播放失败诊断 ${JSON.stringify({ ...diagnostic, probe })}`)
    playbackError.value = describePlaybackError({
      code,
      message,
      networkState,
      readyState,
      probe
    })
  })
}

function continuePlay(): void {
  const el = videoEl.value
  if (!el) return
  if (resumeTarget.value > 0) {
    try {
      el.currentTime = resumeTarget.value
    } catch {
      // 忽略
    }
  }
  continued.value = true
  const played = el.play()
  if (played && typeof played.catch === 'function') {
    played.catch(() => {
      // 浏览器可能要求用户再次点击，保留下方原生控件即可
    })
  }
}

function openSibling(item: VideoSummary): void {
  if (!info.value || item.id === info.value.video.id) return
  void reportProgress()
  void router.push(`/videos/${item.id}`)
}

function onVisibilityChange(): void {
  if (document.hidden) void reportProgress()
}

function onPageHide(): void {
  void reportProgress()
}

watch(
  () => route.params.id,
  (value) => {
    const id = Number(value)
    if (Number.isInteger(id) && id > 0) {
      void load(id)
    } else {
      error.value = '视频编号不合法'
      loading.value = false
    }
  },
  { immediate: true }
)

onMounted(() => {
  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('pagehide', onPageHide)
})

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibilityChange)
  window.removeEventListener('pagehide', onPageHide)
  void reportProgress()
})
</script>

<style scoped>
.video-page {
  padding: 18px 28px 28px;
  max-width: 1180px;
  margin: 0 auto;
  box-sizing: border-box;
  font-size: 13.5px;
}

.back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: none;
  background: transparent;
  color: var(--ink-soft);
  font-size: 13px;
  cursor: pointer;
  padding: 6px 2px;
  margin-bottom: 10px;
  min-height: 36px;
}

.back:hover {
  color: var(--accent);
}

.player-cols {
  display: grid;
  grid-template-columns: 1.65fr 1fr;
  gap: 20px;
  align-items: start;
}

.player-main {
  min-width: 0;
}

.video-wrap {
  border-radius: 14px;
  overflow: hidden;
  background: #000;
  aspect-ratio: 16 / 9;
}

.player {
  display: block;
  width: 100%;
  height: 100%;
  background: #000;
}

.ptitle {
  font-size: 18px;
  font-weight: 700;
  margin: 14px 0 6px;
  color: var(--ink);
  line-height: 1.35;
}

.pmeta {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 13px;
  color: var(--ink-soft);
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

.tag.subj-1 {
  --subject-color: #b0432a;
}

.tag.subj-2 {
  --subject-color: #1f6f5c;
}

.tag.subj-3 {
  --subject-color: #2f5d8a;
}

.play-error-box {
  margin: 10px 0 0;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--danger) 28%, transparent);
  background: var(--danger-soft);
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.play-error {
  margin: 0;
  flex: 1;
  min-width: 200px;
  color: var(--danger);
  font-size: 12.5px;
  line-height: 1.65;
}

.resume {
  margin-top: 12px;
  background: var(--accent-soft);
  border: 1px solid color-mix(in srgb, var(--accent) 24%, transparent);
  border-radius: 10px;
  padding: 10px 12px;
  font-size: 13px;
  color: var(--ink);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.btn-primary {
  border: none;
  background: var(--accent);
  color: var(--accent-contrast);
  padding: 7px 14px;
  border-radius: 8px;
  font-size: 13px;
  cursor: pointer;
  min-height: 36px;
  font-weight: 600;
}

.pdesc {
  margin-top: 12px;
  font-size: 13px;
  color: var(--ink-soft);
  line-height: 1.7;
  white-space: pre-wrap;
}

.side {
  background: var(--bg-raised);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 14px;
  min-width: 0;
}

.side h4 {
  margin: 0 0 10px;
  font-size: 14px;
  color: var(--ink);
}

.sitem {
  display: flex;
  gap: 10px;
  padding: 8px;
  border-radius: 10px;
  align-items: center;
  width: 100%;
  border: none;
  background: transparent;
  text-align: left;
  cursor: pointer;
  color: inherit;
}

.sitem:hover {
  background: var(--accent-soft);
}

.sitem.on {
  background: var(--accent-soft);
}

.mini {
  --subject-color: #52525b;
  width: 76px;
  aspect-ratio: 16 / 9;
  border-radius: 7px;
  flex: none;
  display: grid;
  place-items: center;
  color: color-mix(in srgb, var(--subject-color) 70%, var(--ink));
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--subject-color) 26%, var(--bg-raised)),
    color-mix(in srgb, var(--subject-color) 8%, var(--bg-raised))
  );
}

.mini.subj-1 {
  --subject-color: #b0432a;
}

.mini.subj-2 {
  --subject-color: #1f6f5c;
}

.mini.subj-3 {
  --subject-color: #2f5d8a;
}

.mini i {
  font-size: 13px;
  opacity: 0.8;
}

.sinfo {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.st {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.35;
  color: var(--ink);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.ss {
  font-size: 11px;
  color: var(--ink-soft);
  margin-top: 2px;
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
  .player-cols {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 1023px) {
  .video-page {
    padding: 14px 18px 22px;
  }
}

@media (max-width: 639px) {
  .video-page {
    padding: 10px 12px 18px;
  }

  .video-wrap {
    border-radius: 10px;
  }

  .ptitle {
    font-size: 16px;
    margin-top: 12px;
  }

  .side {
    padding: 12px;
  }
}
</style>
