<template>
  <div class="admin-page">
    <div class="admin-wrap">
      <header class="admin-top">
        <div class="brand">
          <img src="@/assets/logo.png" alt="正贤学习平台" class="logo" />
          <div class="brand-text">
            <strong>正贤学习平台</strong>
            <small>家长管理 · 视频管理</small>
          </div>
        </div>
        <div class="top-actions">
          <RouterLink to="/admin/questions" class="back-link">
            <i class="pi pi-database" />
            <span>题库管理</span>
          </RouterLink>
          <RouterLink to="/admin/ai" class="back-link">
            <i class="pi pi-sparkles" />
            <span>AI 设置</span>
          </RouterLink>
          <RouterLink to="/home" class="back-link">
            <i class="pi pi-arrow-left" />
            <span>返回学生端</span>
          </RouterLink>
        </div>
      </header>

      <div v-if="notice" class="notice" :class="notice.type">
        <span>{{ notice.text }}</span>
        <button type="button" class="notice-close" aria-label="关闭提示" @click="notice = null">
          <i class="pi pi-times" />
        </button>
      </div>

      <section v-if="!authChecked" class="login-card">
        <p class="muted">正在验证管理登录…</p>
      </section>

      <section v-else-if="!authed" class="login-card">
        <h2><i class="pi pi-lock" /> 家长管理</h2>
        <p class="login-desc">从任意页面的「家长管理」按钮进入，与学生账号分开。</p>
        <label class="field">
          <span>管理密码</span>
          <input
            v-model="password"
            type="password"
            class="input"
            placeholder="请输入管理密码"
            autocomplete="current-password"
            @keyup.enter="enter"
          />
        </label>
        <p v-if="loginError" class="form-error">{{ loginError }}</p>
        <button type="button" class="btn primary block" :disabled="loginLoading" @click="enter">
          {{ loginLoading ? '验证中…' : '进入家长端' }}
        </button>
        <p class="hint">默认密码 329216，可在家长端修改；连续输错 5 次会锁定 1 分钟。</p>
      </section>

      <template v-else>
        <section class="dir-bar">
          <div class="dir-info">
            <strong>视频根目录</strong>
            <template v-if="rootDirs.length > 0">
              <span v-for="dir in rootDirs" :key="dir" class="dir-chip" :title="dir">{{ dir }}</span>
            </template>
            <span v-else class="muted">未配置。按 根目录/年级/册次/学科/视频 组织后，可扫描自动收录。</span>
          </div>
          <div class="dir-actions">
            <button type="button" class="btn" @click="openSettings">
              <i class="pi pi-folder" />
              <span>目录设置</span>
            </button>
            <button type="button" class="btn" :disabled="scanning" @click="runScan(false)">
              <i class="pi pi-refresh" :class="{ 'pi-spin': scanning }" />
              <span>{{ scanning ? '扫描中…' : '扫描目录' }}</span>
            </button>
          </div>
          <div v-if="scanSummary" class="dir-summary">{{ scanSummary }}</div>
          <p v-if="scanError" class="form-error">{{ scanError }}</p>
          <details
            v-if="lastScan && (lastScan.errors.length > 0 || lastScan.ignored.length > 0)"
            class="scan-details"
          >
            <summary>
              查看扫描详情（忽略 {{ lastScan.ignored.length }} 项，错误 {{ lastScan.errors.length }} 项）
            </summary>
            <ul>
              <li v-for="(err, idx) in lastScan.errors" :key="`e-${idx}`" class="err-item">
                {{ err.rootDir }}：{{ err.message }}
              </li>
              <li v-for="(item, idx) in lastScan.ignored.slice(0, 200)" :key="`i-${idx}`" class="ignored-item">
                <code>{{ item.path }}</code> — {{ item.reason }}
              </li>
            </ul>
            <p v-if="lastScan.ignored.length > 200" class="hint">
              仅显示前 200 条忽略项，共 {{ lastScan.ignored.length }} 条。
            </p>
          </details>
        </section>

        <section class="admin-main">
          <div class="am-head">
            <h3><i class="pi pi-video" /> 视频管理</h3>
            <div class="am-actions">
              <button type="button" class="btn" @click="openPasswordDialog">修改密码</button>
              <button type="button" class="btn" @click="logout">退出登录</button>
              <button type="button" class="btn primary" @click="openUpload">
                <i class="pi pi-plus" />
                <span>上传视频</span>
              </button>
            </div>
          </div>

          <div class="filters">
            <label class="filter">
              <span>年级</span>
              <select v-model.number="filters.grade" class="select">
                <option value="">全部</option>
                <option v-for="g in 6" :key="g" :value="g">{{ gradeLabel(g) }}</option>
              </select>
            </label>
            <label class="filter">
              <span>册次</span>
              <select v-model="filters.term" class="select">
                <option value="">全部</option>
                <option value="first">上册</option>
                <option value="second">下册</option>
              </select>
            </label>
            <label class="filter">
              <span>学科</span>
              <select v-model.number="filters.subjectId" class="select">
                <option value="">全部</option>
                <option v-for="s in subjectOptions" :key="s.id" :value="s.id">{{ s.name }}</option>
              </select>
            </label>
            <label class="filter">
              <span>状态</span>
              <select v-model="filters.status" class="select">
                <option value="">全部</option>
                <option value="published">已上架</option>
                <option value="draft">已下架</option>
              </select>
            </label>
          </div>

          <p v-if="listError" class="form-error list-error">
            {{ listError }}
            <button type="button" class="lnk" @click="loadList">重试</button>
          </p>
          <div v-else-if="loadingList && items.length === 0" class="empty">加载中…</div>
          <div v-else-if="items.length === 0" class="empty">
            暂无视频，点击「上传视频」或配置视频根目录后扫描收录。
          </div>
          <template v-else>
            <div class="table-wrap">
              <table class="vt">
                <thead>
                  <tr>
                    <th>视频</th>
                    <th>年级 / 册次</th>
                    <th>学科</th>
                    <th>时长</th>
                    <th>状态</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in items" :key="item.id">
                    <td>
                      <div class="rowt">
                        <span class="mini" :class="`subj-${item.subjectId}`">
                          <i class="pi pi-play" />
                        </span>
                        <div class="rowt-text">
                          <div class="row-title">
                            <span class="rowt-name" :title="item.title">{{ item.title }}</span>
                            <span class="src-badge" :class="sourceKind(item)">{{ sourceLabel(item) }}</span>
                            <span v-if="item.missing" class="miss-badge">文件缺失</span>
                          </div>
                          <div class="row-sub" :title="fileSubtitle(item)">{{ fileSubtitle(item) }}</div>
                          <div class="row-path" :title="item.filePath || ''">
                            {{ item.filePath || '（无文件路径）' }}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td class="nowrap">{{ gradeLabel(item.grade) }} · {{ VIDEO_TERM_LABELS[item.term] }}</td>
                    <td><span class="tag" :class="`subj-${item.subjectId}`">{{ item.subjectName }}</span></td>
                    <td class="nowrap">{{ durationText(item.durationSec) }}</td>
                    <td><span class="pill" :class="statusClass(item)">{{ statusText(item) }}</span></td>
                    <td class="row-actions">
                      <button type="button" class="lnk" @click="openEdit(item)">编辑</button>
                      <button
                        type="button"
                        class="lnk"
                        :disabled="item.missing && item.status === 'draft'"
                        :title="item.missing && item.status === 'draft' ? '文件缺失，无法上架' : ''"
                        @click="toggleStatus(item)"
                      >
                        {{ item.status === 'published' ? '下架' : '上架' }}
                      </button>
                      <button type="button" class="lnk del" @click="onDelete(item)">
                        {{ confirmId === item.id ? '确认删除' : '删除' }}
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div class="cards">
              <article v-for="item in items" :key="item.id" class="mcard">
                <div class="mcard-head">
                  <span class="mini" :class="`subj-${item.subjectId}`"><i class="pi pi-play" /></span>
                  <div class="rowt-text">
                    <div class="row-title">
                      <span class="rowt-name" :title="item.title">{{ item.title }}</span>
                      <span class="src-badge" :class="sourceKind(item)">{{ sourceLabel(item) }}</span>
                      <span v-if="item.missing" class="miss-badge">文件缺失</span>
                    </div>
                    <div class="row-sub">{{ fileSubtitle(item) }}</div>
                    <div class="row-path" :title="item.filePath || ''">
                      {{ item.filePath || '（无文件路径）' }}
                    </div>
                  </div>
                </div>
                <div class="mcard-meta">
                  <span>{{ gradeLabel(item.grade) }} · {{ VIDEO_TERM_LABELS[item.term] }}</span>
                  <span class="tag" :class="`subj-${item.subjectId}`">{{ item.subjectName }}</span>
                  <span>{{ durationText(item.durationSec) }}</span>
                  <span class="pill" :class="statusClass(item)">{{ statusText(item) }}</span>
                </div>
                <div class="mcard-actions">
                  <button type="button" class="lnk" @click="openEdit(item)">编辑</button>
                  <button
                    type="button"
                    class="lnk"
                    :disabled="item.missing && item.status === 'draft'"
                    @click="toggleStatus(item)"
                  >
                    {{ item.status === 'published' ? '下架' : '上架' }}
                  </button>
                  <button type="button" class="lnk del" @click="onDelete(item)">
                    {{ confirmId === item.id ? '确认删除' : '删除' }}
                  </button>
                </div>
              </article>
            </div>
          </template>
          <p class="footnote">
            删除引用或目录同步的视频只删除记录与进度，不删除 NAS 上的原文件；上传文件类型的视频会同时删除本地文件。
          </p>
        </section>
      </template>
    </div>

    <Dialog
      v-model:visible="formVisible"
      modal
      :draggable="false"
      :header="editing ? '编辑视频' : '上传新视频'"
      :style="{ width: '600px' }"
      :dismissable-mask="!busy"
      :closable="!busy"
    >
      <div ref="formBodyRef" class="form-body">
        <div v-if="!editing" class="source-tabs">
          <button
            type="button"
            class="source-tab"
            :class="{ on: sourceMode === 'file' }"
            :disabled="busy"
            @click="selectSourceMode('file')"
          >
            选择文件
          </button>
          <button
            type="button"
            class="source-tab"
            :class="{ on: sourceMode === 'douyin' }"
            :disabled="busy"
            @click="selectSourceMode('douyin')"
          >
            <i class="pi pi-link" />
            抖音链接
          </button>
          <button
            type="button"
            class="source-tab"
            :class="{ on: sourceMode === 'path' }"
            :disabled="busy"
            @click="selectSourceMode('path')"
          >
            引用 NAS 路径
          </button>
        </div>
        <div v-if="editing" class="edit-path-box">
          <div class="path-line">
            <span class="path-label">当前文件路径</span>
            <span class="src-badge" :class="sourceKind(editing)">{{ sourceLabel(editing) }}</span>
            <span v-if="editing.missing" class="miss-badge">文件缺失</span>
          </div>
          <code class="path-code">{{ editing.filePath || '（无文件路径）' }}</code>
          <label class="field path-field">
            <span>{{ editing.sourceType === 'path' ? '修改引用路径（绝对路径）' : '移动/更改文件路径（绝对路径，包含文件名）' }}</span>
            <input
              v-model="relocatePath"
              class="input"
              type="text"
              :placeholder="editing.filePath || '/vol1/1000/videos/课程.mp4'"
            />
          </label>
          <p class="hint">
            <template v-if="editing.sourceType === 'path'">
              引用类型只更新记录中的路径，不移动 NAS 上的原文件；新路径必须已存在且为合法视频。
            </template>
            <template v-else>
              保存时把库内视频文件移动到新路径（同盘重命名，跨盘复制后删除原文件），目标已存在时会拒绝覆盖；目标目录不存在会自动创建；学习进度与播放不受影响。fpk 写入 /vol1 等目录需在 fnOS「应用设置 → 可访问文件」中授权。
            </template>
          </p>
        </div>

        <div v-if="sourceMode === 'file' && !editing" class="field">
          <span>视频文件</span>
          <div
            class="drop"
            :class="{ dragging: dragOver, 'has-file': selectedFile }"
            role="button"
            tabindex="0"
            @click="openFilePicker"
            @keyup.enter="openFilePicker"
            @keyup.space.prevent="openFilePicker"
            @dragover.prevent="dragOver = true"
            @dragleave.prevent="dragOver = false"
            @drop.prevent="onDrop"
          >
            <template v-if="selectedFile">
              <strong>{{ selectedFile.name }}</strong>
              <br />
              <span class="drop-sub">{{ formatVideoSize(selectedFile.size) }} · 点击可更换文件</span>
            </template>
            <template v-else>
              <strong>把视频拖到这里，或点击选择文件</strong>
              <br />
              <span class="drop-sub">支持 MP4、MOV、M4V、WebM，单个文件最大 {{ maxSizeText }}</span>
            </template>
            <button type="button" class="btn pick-btn" @click.stop="openFilePicker">
              {{ selectedFile ? '更换视频文件' : '选择视频文件' }}
            </button>
          </div>
          <input
            id="video-file-input"
            ref="fileInput"
            type="file"
            class="file-hidden"
            accept="video/*"
            @change="onFileChange"
          />
          <p v-if="selectedFormatNote" class="hint format-note">{{ selectedFormatNote }}</p>
          <p v-if="fileError" class="form-error" role="alert">{{ fileError }}</p>
        </div>

        <label v-if="sourceMode === 'path' && !editing" class="field">
          <span>视频文件绝对路径</span>
          <input
            v-model="form.path"
            class="input"
            type="text"
            placeholder="/vol1/1000/videos/xxx.mp4"
          />
          <small class="hint">
            只保存路径、不复制文件，播放时按 Range 直接读取；NAS 上需在 fnOS「应用设置 → 可访问文件」中为本应用授权对应目录。
          </small>
        </label>

        <div v-if="sourceMode === 'douyin' && !editing" class="douyin-panel">
          <div class="field">
            <span>粘贴抖音分享链接或分享文本</span>
            <div class="paste-box">
              <textarea
                v-model="douyinText"
                class="paste-input"
                rows="3"
                placeholder="例如：7.43 复制打开抖音，看看【数学王老师的作品】四年级上册期末总复习 https://v.douyin.com/xxxx/"
                @input="onDouyinInput"
              />
              <button type="button" class="paste-btn" :disabled="busy" @click="pasteFromClipboard">
                <i class="pi pi-clipboard" />
                粘贴
              </button>
            </div>
          </div>
          <p v-if="douyinText.trim() && !douyinLinkDetected" class="hint">
            未识别到抖音链接：请粘贴包含 v.douyin.com 短链或 douyin.com/video/... 的分享文本。
          </p>
          <p v-if="douyinHint" class="hint dy-hint">{{ douyinHint }}</p>
          <div v-if="douyinParsing" class="parse-row parsing">
            <div class="dy-cover"><i class="pi pi-spin pi-spinner" /></div>
            <div class="dy-meta">
              <div class="dy-title">正在解析抖音链接…</div>
              <div class="dy-sub">正在读取标题、作者与视频地址，请稍候</div>
            </div>
          </div>
          <div v-else-if="douyinInfo" class="parse-row">
            <div class="dy-cover"><i class="pi pi-play" /></div>
            <div class="dy-meta">
              <div class="dy-title">{{ douyinInfo.title }}</div>
              <div class="dy-meta-line">
                <span class="ok-badge"><i class="pi pi-check" /> 已解析到视频</span>
              </div>
              <div class="dy-sub">
                <template v-if="douyinInfo.author">作者：{{ douyinInfo.author }}</template>
                <template v-if="douyinInfo.author && douyinInfo.durationSec"> · </template>
                <template v-if="douyinInfo.durationSec">
                  时长 {{ formatVideoDuration(douyinInfo.durationSec) }}
                </template>
                <template v-if="douyinInfo.sizeBytes && (douyinInfo.author || douyinInfo.durationSec)">
                  ·
                </template>
                <template v-if="douyinInfo.sizeBytes">
                  约 {{ formatVideoSize(douyinInfo.sizeBytes) }}
                </template>
              </div>
              <div class="dy-sub dy-note">{{ douyinInfo.downloadNote }}</div>
            </div>
          </div>
          <p v-if="douyinError" class="form-error dy-error" role="alert">{{ douyinError }}</p>
        </div>

        <label class="field">
          <span>{{ sourceMode === 'douyin' && !editing ? '标题（已自动填入，可修改）' : '标题（必填）' }}</span>
          <input
            v-model="form.title"
            class="input"
            type="text"
            maxlength="80"
            placeholder="例如：万以内的加法和减法"
          />
        </label>
        <div class="form-grid">
          <label class="field">
            <span>年级</span>
            <select v-model.number="form.grade" class="select">
              <option v-for="g in 6" :key="g" :value="g">{{ gradeLabel(g) }}</option>
            </select>
          </label>
          <label class="field">
            <span>册次</span>
            <select v-model="form.term" class="select">
              <option value="first">上册</option>
              <option value="second">下册</option>
            </select>
          </label>
          <label class="field">
            <span>学科</span>
            <select v-model.number="form.subjectId" class="select">
              <option v-for="s in subjectOptions" :key="s.id" :value="s.id">{{ s.name }}</option>
            </select>
          </label>
          <label class="field">
            <span>排序（小的在前）</span>
            <input v-model.number="form.sort" class="input" type="number" min="-9999" max="9999" />
          </label>
        </div>
        <label class="field">
          <span>简介（可选）</span>
          <textarea
            v-model="form.description"
            class="textarea"
            rows="3"
            maxlength="500"
            placeholder="本课重点…"
          />
        </label>
      </div>
      <template #footer>
        <div class="dialog-foot">
          <div v-if="busy && uploadPhase" class="upbar">
            <div class="uprow">
              <span>{{ uploadPhase }}</span>
              <span v-if="uploadPercent >= 0">{{ uploadPercent }}%</span>
            </div>
            <div class="bar">
              <i
                :style="{ width: uploadPercent >= 0 ? `${uploadPercent}%` : '40%' }"
                :class="{ indeterminate: uploadPercent < 0 }"
              />
            </div>
          </div>
          <p v-if="formError" class="form-error footer-error" role="alert">{{ formError }}</p>
          <div class="dialog-actions">
            <button
              type="button"
              class="btn"
              :disabled="busy && !douyinJobId"
              @click="onFooterCancel"
            >
              {{ douyinJobId ? '取消下载' : '取消' }}
            </button>
            <button
              type="button"
              class="btn primary"
              :disabled="busy || (sourceMode === 'douyin' && !editing && douyinParsing)"
              @click="submitForm"
            >
              {{ primaryActionText }}
            </button>
          </div>
        </div>
      </template>
    </Dialog>

    <Dialog
      v-model:visible="settingsVisible"
      modal
      :draggable="false"
      header="视频根目录设置"
      :style="{ width: '560px' }"
    >
      <div class="form-body">
        <p class="hint">
          目录约定：根目录 / 年级 / 册次 / 学科 / 文件名.mp4|webm。年级支持 一年级、一、1、1年级；册次支持
          上册、上学期、上、第一学期 与 下册、下学期、下、第二学期；学科支持 语文、数学、英语（不区分大小写）。
        </p>
        <div v-for="(dir, idx) in settingsDirs" :key="idx" class="dir-row">
          <input
            v-model="settingsDirs[idx]"
            class="input"
            type="text"
            placeholder="/vol1/1000/videos"
          />
          <button type="button" class="btn danger" @click="settingsDirs.splice(idx, 1)">移除</button>
        </div>
        <button type="button" class="btn" @click="settingsDirs.push('')">
          <i class="pi pi-plus" />
          <span>添加根目录</span>
        </button>
        <p class="hint">
          保存后会立即扫描一次；视频根目录必须是绝对路径，并且 zxstudy 应用有读取权限（fnOS 需在「应用设置 →
          可访问文件」中授权）。
        </p>
        <p v-if="settingsError" class="form-error">{{ settingsError }}</p>
      </div>
      <template #footer>
        <button type="button" class="btn" @click="settingsVisible = false">取消</button>
        <button type="button" class="btn primary" :disabled="settingsSaving" @click="saveSettings">
          {{ settingsSaving ? '保存中…' : '保存并扫描' }}
        </button>
      </template>
    </Dialog>

    <Dialog
      v-model:visible="passwordVisible"
      modal
      :draggable="false"
      header="修改管理密码"
      :style="{ width: '420px' }"
    >
      <div class="form-body">
        <label class="field">
          <span>当前密码</span>
          <input v-model="passwordForm.oldPassword" class="input" type="password" autocomplete="current-password" />
        </label>
        <label class="field">
          <span>新密码（4-32 位，不含空格）</span>
          <input v-model="passwordForm.newPassword" class="input" type="password" autocomplete="new-password" />
        </label>
        <label class="field">
          <span>确认新密码</span>
          <input v-model="passwordForm.confirmPassword" class="input" type="password" autocomplete="new-password" />
        </label>
        <p v-if="passwordError" class="form-error">{{ passwordError }}</p>
      </div>
      <template #footer>
        <button type="button" class="btn" @click="passwordVisible = false">取消</button>
        <button type="button" class="btn primary" :disabled="passwordSaving" @click="submitPassword">
          {{ passwordSaving ? '保存中…' : '确认修改' }}
        </button>
      </template>
    </Dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import Dialog from 'primevue/dialog'
import { isDesktop, uploadVideoFile, videoApi } from '@/api'
import {
  formatVideoSize,
  formatLimitText,
  readVideoDuration,
  resolveClientVideoExtension,
  validateClientVideoFile
} from '@/utils/video'
import {
  formatVideoDuration,
  VIDEO_TERM_LABELS,
  type VideoAdminConfig,
  type VideoAdminItem,
  type VideoAdminListFilter,
  type VideoInput,
  type VideoScanResult,
  type VideoSourceType,
  type VideoStatus,
  type VideoTerm
} from '@shared/video'
import { extractDouyinLink, type DouyinVideoInfo } from '@shared/douyin'

const TOKEN_KEY = 'zxstudy.videoAdminToken'
const GRADE_LABELS = ['一年级', '二年级', '三年级', '四年级', '五年级', '六年级']
const subjectOptions = [
  { id: 1, name: '语文' },
  { id: 2, name: '数学' },
  { id: 3, name: '英语' }
]

function msg(error: unknown, fallback = '操作失败'): string {
  return error instanceof Error && error.message ? error.message : fallback
}

function trace(step: string, detail?: unknown): void {
  const suffix =
    detail === undefined ? '' : ` ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`
  console.info(`[video-admin] ${step}${suffix}`)
}

function traceError(step: string, error: unknown): string {
  const message = msg(error, '未知错误')
  console.error(`[video-admin] ${step}：${message}`, error)
  return message
}

function defaultTerm(): VideoTerm {
  const month = new Date().getMonth() + 1
  return month >= 2 && month <= 8 ? 'second' : 'first'
}

function gradeLabel(grade: number): string {
  return GRADE_LABELS[grade - 1] ?? `${grade} 年级`
}

function durationText(seconds: number | null): string {
  return seconds && seconds > 0 ? formatVideoDuration(seconds) : '--:--'
}

const token = ref(sessionStorage.getItem(TOKEN_KEY) ?? '')
const authed = ref(false)
const authChecked = ref(false)
const password = ref('')
const loginError = ref('')
const loginLoading = ref(false)
const config = ref<VideoAdminConfig | null>(null)

const items = ref<VideoAdminItem[]>([])
const loadingList = ref(false)
const listError = ref('')
const filters = reactive<{
  grade: number | ''
  term: VideoTerm | ''
  subjectId: number | ''
  status: VideoStatus | ''
}>({ grade: '', term: '', subjectId: '', status: '' })
const confirmId = ref<number | null>(null)

const rootDirs = ref<string[]>([])
const scanning = ref(false)
const scanError = ref('')
const lastScan = ref<VideoScanResult | null>(null)

const notice = ref<{ type: 'success' | 'error'; text: string } | null>(null)
let noticeTimer: number | undefined

const maxSizeText = computed(() => formatLimitText(config.value?.maxBytes ?? 2048 * 1024 * 1024))

const selectedFormatNote = computed(() => {
  const file = selectedFile.value
  if (!file) return ''
  const format = resolveClientVideoExtension(file)
  if (format === 'mov' || format === 'm4v') {
    return `已选择 ${format.toUpperCase()} 视频：能播放的设备会直接播放；若学生端提示无法播放（常见于 HEVC 编码），请在手机相册中导出为 MP4 后重新上传。`
  }
  return ''
})

const scanSummary = computed(() => {
  const result = lastScan.value
  if (!result) return ''
  const parts = [
    `新增 ${result.added}`,
    `更新 ${result.updated}`,
    `未变化 ${result.unchanged}`,
    `缺失下架 ${result.missing.length}`,
    `忽略 ${result.ignored.length}`
  ]
  if (result.errors.length > 0) parts.push(`错误 ${result.errors.length}`)
  const time = result.scannedAt ? new Date(result.scannedAt).toLocaleTimeString('zh-CN', { hour12: false }) : ''
  return `上次扫描（${time}）：${parts.join(' · ')}`
})

function setNotice(type: 'success' | 'error', text: string): void {
  notice.value = { type, text }
  if (noticeTimer) window.clearTimeout(noticeTimer)
  noticeTimer = window.setTimeout(() => {
    notice.value = null
  }, 8000)
}

function persistToken(value: string): void {
  token.value = value
  if (value) sessionStorage.setItem(TOKEN_KEY, value)
  else sessionStorage.removeItem(TOKEN_KEY)
}

function isAuthExpired(error: unknown): boolean {
  return /管理登录已失效/.test(msg(error, ''))
}

function handleAuthError(error: unknown): boolean {
  if (!isAuthExpired(error)) return false
  persistToken('')
  authed.value = false
  authChecked.value = true
  config.value = null
  items.value = []
  setNotice('error', msg(error, '管理登录已失效，请重新输入管理密码'))
  return true
}

function filterParams(): VideoAdminListFilter {
  const params: VideoAdminListFilter = {}
  if (filters.grade !== '') params.grade = Number(filters.grade)
  if (filters.term !== '') params.term = filters.term as VideoTerm
  if (filters.subjectId !== '') params.subjectId = Number(filters.subjectId)
  if (filters.status !== '') params.status = filters.status as VideoStatus
  return params
}

async function loadList(): Promise<void> {
  if (!token.value) return
  loadingList.value = true
  listError.value = ''
  try {
    items.value = await videoApi.adminList(token.value, filterParams())
    confirmId.value = null
  } catch (error) {
    if (!handleAuthError(error)) listError.value = msg(error, '加载视频列表失败')
  } finally {
    loadingList.value = false
  }
}

async function loadSettings(): Promise<void> {
  if (!token.value) return
  try {
    const result = await videoApi.adminGetSettings(token.value)
    rootDirs.value = result.rootDirs
  } catch (error) {
    if (!handleAuthError(error)) rootDirs.value = []
  }
}

async function enter(): Promise<void> {
  if (loginLoading.value) return
  if (!password.value) {
    loginError.value = '请输入管理密码'
    return
  }
  loginLoading.value = true
  loginError.value = ''
  try {
    const result = await videoApi.adminAuth(password.value)
    persistToken(result.token)
    try {
      config.value = await videoApi.adminConfig(result.token)
    } catch {
      config.value = {
        maxBytes: result.maxBytes,
        maxMb: result.maxMb,
        acceptExtensions: ['mp4', 'webm'],
        acceptMimeTypes: ['video/mp4', 'video/webm']
      }
    }
    authed.value = true
    authChecked.value = true
    password.value = ''
    await loadSettings()
    await loadList()
    if (rootDirs.value.length > 0) void runScan(true)
  } catch (error) {
    loginError.value = msg(error, '登录失败')
  } finally {
    loginLoading.value = false
  }
}

function logout(): void {
  const old = token.value
  if (old) void videoApi.adminLogout(old).catch(() => undefined)
  persistToken('')
  authed.value = false
  config.value = null
  items.value = []
  rootDirs.value = []
  lastScan.value = null
  scanError.value = ''
  notice.value = null
}

async function runScan(silent = false): Promise<void> {
  if (scanning.value || !token.value) return
  scanning.value = true
  scanError.value = ''
  try {
    const result = await videoApi.adminScan(token.value)
    lastScan.value = result
    await loadList()
    if (result.errors.length > 0) {
      scanError.value = result.errors.map((item) => `${item.rootDir}：${item.message}`).join('；')
    }
    if (!silent) {
      const parts = [
        `新增 ${result.added}`,
        `更新 ${result.updated}`,
        `未变化 ${result.unchanged}`,
        `缺失下架 ${result.missing.length}`,
        `忽略 ${result.ignored.length}`
      ]
      setNotice(result.errors.length > 0 ? 'error' : 'success', `扫描完成：${parts.join('，')}`)
    }
  } catch (error) {
    if (!handleAuthError(error)) {
      scanError.value = msg(error, '扫描视频目录失败')
      if (!silent) setNotice('error', scanError.value)
    }
  } finally {
    scanning.value = false
  }
}

function openSettings(): void {
  settingsDirs.value = rootDirs.value.length > 0 ? [...rootDirs.value] : ['']
  settingsError.value = ''
  settingsVisible.value = true
}

async function saveSettings(): Promise<void> {
  if (settingsSaving.value) return
  settingsSaving.value = true
  settingsError.value = ''
  try {
    const dirs = settingsDirs.value.map((dir) => dir.trim()).filter(Boolean)
    const result = await videoApi.adminSaveSettings(token.value, dirs)
    rootDirs.value = result.rootDirs
    settingsVisible.value = false
    setNotice('success', dirs.length > 0 ? '已保存视频根目录，正在扫描…' : '已清空视频根目录')
    await runScan(false)
  } catch (error) {
    if (!handleAuthError(error)) settingsError.value = msg(error, '保存视频根目录失败')
  } finally {
    settingsSaving.value = false
  }
}

// ---------- upload / edit dialog ----------
type SourceMode = 'file' | 'douyin' | 'path'
const formVisible = ref(false)
const formBodyRef = ref<HTMLDivElement | null>(null)
const editing = ref<VideoAdminItem | null>(null)
const sourceMode = ref<SourceMode>('file')
const relocatePath = ref('')
const fileInput = ref<HTMLInputElement | null>(null)
const selectedFile = ref<File | null>(null)
const fileError = ref('')
const dragOver = ref(false)
const busy = ref(false)
const uploadPercent = ref(0)
const uploadPhase = ref('')
const formError = ref('')

const douyinText = ref('')
const douyinInfo = ref<DouyinVideoInfo | null>(null)
const douyinParsing = ref(false)
const douyinError = ref('')
const douyinHint = ref('')
const douyinJobId = ref<string | null>(null)
let douyinSeq = 0
let douyinDebounceTimer: number | undefined
let douyinPollTimer: number | undefined
let lastAutoTitle = ''

const douyinLinkDetected = computed(() => Boolean(extractDouyinLink(douyinText.value)))

const primaryActionText = computed(() => {
  if (editing.value) return busy.value ? '处理中…' : '保存修改'
  if (sourceMode.value === 'path') return busy.value ? '处理中…' : '保存引用'
  if (sourceMode.value === 'douyin') {
    if (douyinJobId.value) {
      if (uploadPhase.value.includes('下载')) return '下载中…'
      if (uploadPhase.value.includes('保存')) return '保存中…'
      return '解析中…'
    }
    if (douyinParsing.value) return '解析中…'
    return '解析并下载'
  }
  return busy.value ? '处理中…' : '保存并上传'
})

const form = reactive<{
  title: string
  grade: number
  term: VideoTerm
  subjectId: number
  sort: number
  description: string
  path: string
}>({ title: '', grade: 1, term: 'first', subjectId: 1, sort: 0, description: '', path: '' })

function resetFormState(): void {
  pickSeq += 1
  douyinSeq += 1
  stopDouyinTimers()
  formError.value = ''
  fileError.value = ''
  uploadPercent.value = 0
  uploadPhase.value = ''
  dragOver.value = false
  selectedFile.value = null
  if (fileInput.value) fileInput.value.value = ''
  douyinText.value = ''
  douyinInfo.value = null
  douyinParsing.value = false
  douyinError.value = ''
  douyinHint.value = ''
  douyinJobId.value = null
  lastAutoTitle = ''
  relocatePath.value = ''
}

function openUpload(): void {
  editing.value = null
  sourceMode.value = 'file'
  resetFormState()
  form.title = ''
  form.grade = 1
  form.term = defaultTerm()
  form.subjectId = 1
  form.sort = 0
  form.description = ''
  form.path = ''
  formVisible.value = true
}

function openEdit(item: VideoAdminItem): void {
  editing.value = item
  sourceMode.value = item.sourceType === 'path' ? 'path' : 'file'
  resetFormState()
  form.title = item.title
  form.grade = item.grade
  form.term = item.term
  form.subjectId = item.subjectId
  form.sort = item.sort
  form.description = item.description ?? ''
  form.path = item.externalPath ?? ''
  relocatePath.value = item.filePath ?? ''
  formVisible.value = true
}

function selectSourceMode(mode: SourceMode): void {
  if (busy.value) return
  sourceMode.value = mode
  formError.value = ''
  if (mode === 'douyin' && douyinText.value.trim() && !douyinInfo.value && !douyinParsing.value) {
    onDouyinInput()
  }
}

function stopDouyinPolling(): void {
  if (douyinPollTimer !== undefined) {
    window.clearTimeout(douyinPollTimer)
    douyinPollTimer = undefined
  }
}

function stopDouyinTimers(): void {
  if (douyinDebounceTimer !== undefined) {
    window.clearTimeout(douyinDebounceTimer)
    douyinDebounceTimer = undefined
  }
  stopDouyinPolling()
}

function setDouyinError(message: string): void {
  douyinError.value = message
  if (message && formBodyRef.value) formBodyRef.value.scrollTop = 0
}

function onDouyinInput(): void {
  if (douyinDebounceTimer !== undefined) {
    window.clearTimeout(douyinDebounceTimer)
    douyinDebounceTimer = undefined
  }
  douyinError.value = ''
  douyinHint.value = ''
  douyinSeq += 1
  douyinParsing.value = false
  if (!extractDouyinLink(douyinText.value)) {
    douyinInfo.value = null
    return
  }
  douyinInfo.value = null
  douyinDebounceTimer = window.setTimeout(() => {
    douyinDebounceTimer = undefined
    void resolveDouyin(true)
  }, 600)
}

async function pasteFromClipboard(): Promise<void> {
  douyinError.value = ''
  douyinHint.value = ''
  try {
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
      throw new Error('当前浏览器不支持读取剪贴板')
    }
    const text = await navigator.clipboard.readText()
    if (!text || !text.trim()) {
      setDouyinError('剪贴板为空，请先复制抖音分享链接或分享文本')
      return
    }
    douyinText.value = text.trim()
    trace('已从剪贴板粘贴抖音分享文本')
    onDouyinInput()
  } catch (error) {
    traceError('读取剪贴板失败', error)
    setDouyinError('无法读取剪贴板，请长按输入框手动粘贴抖音分享链接或分享文本')
  }
}

async function resolveDouyin(showError = true): Promise<boolean> {
  const text = douyinText.value.trim()
  if (!text) {
    if (showError) setDouyinError('请粘贴抖音分享链接或分享文本')
    return false
  }
  if (!extractDouyinLink(text)) {
    if (showError) {
      setDouyinError('未识别到抖音链接：请粘贴包含 v.douyin.com 或 douyin.com/video/... 的分享文本')
    }
    return false
  }
  const seq = ++douyinSeq
  douyinParsing.value = true
  douyinError.value = ''
  douyinHint.value = ''
  trace('开始解析抖音链接')
  try {
    const result = await videoApi.douyinResolve(token.value, text)
    if (seq !== douyinSeq) return false
    douyinInfo.value = result.info
    const autoTitle = result.info.title.slice(0, 80)
    if ((!form.title.trim() || form.title === lastAutoTitle) && autoTitle) {
      form.title = autoTitle
      lastAutoTitle = autoTitle
    }
    trace('抖音解析成功', {
      awemeId: result.info.awemeId,
      title: result.info.title,
      author: result.info.author,
      watermarkFree: result.info.watermarkFree
    })
    return true
  } catch (error) {
    if (seq !== douyinSeq) return false
    douyinInfo.value = null
    const message = traceError('抖音解析失败', error)
    if (handleAuthError(error)) {
      formVisible.value = false
      return false
    }
    if (showError) setDouyinError(message)
    return false
  } finally {
    if (seq === douyinSeq) douyinParsing.value = false
  }
}

function startDouyinPolling(jobId: string): void {
  stopDouyinPolling()
  const poll = async (): Promise<void> => {
    if (douyinJobId.value !== jobId) return
    try {
      const progress = await videoApi.douyinProgress(token.value, jobId)
      if (douyinJobId.value !== jobId) return
      if (progress.status === 'resolving') {
        uploadPhase.value = '正在解析抖音链接…'
        uploadPercent.value = -1
      } else if (progress.status === 'downloading') {
        const name = form.title.trim() || '抖音视频'
        uploadPhase.value = `正在下载：${name}.mp4`
        if (progress.totalBytes && progress.totalBytes > 0) {
          uploadPercent.value =
            progress.percent ??
            Math.min(99, Math.floor((progress.downloadedBytes / progress.totalBytes) * 100))
        } else {
          uploadPercent.value = -1
        }
      } else if (progress.status === 'finishing') {
        uploadPhase.value = '正在保存到视频库…'
        uploadPercent.value = 99
      } else if (progress.status === 'done') {
        stopDouyinPolling()
        douyinJobId.value = null
        busy.value = false
        uploadPhase.value = ''
        uploadPercent.value = 0
        formVisible.value = false
        setNotice('success', '已通过抖音链接保存视频')
        trace('抖音下载完成', progress.video ? { id: progress.video.id, title: progress.video.title } : undefined)
        await loadList()
        return
      } else if (progress.status === 'error') {
        stopDouyinPolling()
        douyinJobId.value = null
        busy.value = false
        uploadPhase.value = ''
        uploadPercent.value = 0
        const message = progress.message || '下载失败，请稍后重试'
        traceError('抖音下载失败', new Error(message))
        setDouyinError(message)
        return
      } else if (progress.status === 'canceled') {
        stopDouyinPolling()
        douyinJobId.value = null
        busy.value = false
        uploadPhase.value = ''
        uploadPercent.value = 0
        douyinHint.value = '已取消下载'
        return
      }
      douyinPollTimer = window.setTimeout(() => {
        void poll()
      }, 450)
    } catch (error) {
      if (douyinJobId.value !== jobId) return
      stopDouyinPolling()
      douyinJobId.value = null
      busy.value = false
      uploadPhase.value = ''
      uploadPercent.value = 0
      traceError('获取抖音下载进度失败', error)
      if (handleAuthError(error)) {
        formVisible.value = false
        return
      }
      setDouyinError(msg(error, '获取下载进度失败'))
    }
  }
  void poll()
}

async function cancelDouyin(): Promise<void> {
  const jobId = douyinJobId.value
  stopDouyinPolling()
  douyinJobId.value = null
  busy.value = false
  uploadPhase.value = ''
  uploadPercent.value = 0
  douyinError.value = ''
  douyinHint.value = '已取消下载'
  trace('取消抖音下载', { jobId })
  if (token.value && jobId) {
    try {
      await videoApi.douyinCancel(token.value, jobId)
      trace('抖音下载已取消', { jobId })
    } catch (error) {
      traceError('取消抖音下载失败', error)
    }
  }
}

function onFooterCancel(): void {
  if (douyinJobId.value) {
    void cancelDouyin()
    return
  }
  if (busy.value) return
  formVisible.value = false
}

async function submitDouyin(): Promise<void> {
  if (douyinDebounceTimer !== undefined) {
    window.clearTimeout(douyinDebounceTimer)
    douyinDebounceTimer = undefined
  }
  const text = douyinText.value.trim()
  if (!text) {
    const message = '请粘贴抖音分享链接或分享文本'
    traceError('抖音表单校验失败', new Error(message))
    setDouyinError(message)
    return
  }
  if (!extractDouyinLink(text)) {
    const message = '未识别到抖音链接：请粘贴包含 v.douyin.com 或 douyin.com/video/... 的分享文本'
    traceError('抖音表单校验失败', new Error(message))
    setDouyinError(message)
    return
  }
  busy.value = true
  uploadPhase.value = '正在解析抖音链接…'
  uploadPercent.value = -1
  try {
    if (!douyinInfo.value || douyinParsing.value) {
      const ok = await resolveDouyin(true)
      if (!ok) {
        busy.value = false
        uploadPhase.value = ''
        uploadPercent.value = 0
        return
      }
    }
    const title = form.title.trim()
    if (!title) {
      busy.value = false
      uploadPhase.value = ''
      uploadPercent.value = 0
      failValidation('请填写视频标题')
      return
    }
    const input: VideoInput = {
      title,
      subjectId: Number(form.subjectId),
      grade: Number(form.grade),
      term: form.term,
      sort: Number.isFinite(Number(form.sort)) ? Math.trunc(Number(form.sort)) : 0,
      description: form.description.trim() || null
    }
    uploadPhase.value = '正在启动下载任务…'
    const started = await videoApi.douyinStart(token.value, text, input)
    douyinJobId.value = started.jobId
    douyinError.value = ''
    douyinHint.value = ''
    trace('抖音下载任务已开始', { jobId: started.jobId, title })
    uploadPhase.value = '正在解析并下载…'
    startDouyinPolling(started.jobId)
  } catch (error) {
    busy.value = false
    uploadPhase.value = ''
    uploadPercent.value = 0
    traceError('启动抖音下载失败', error)
    if (handleAuthError(error)) {
      formVisible.value = false
      return
    }
    setDouyinError(msg(error, '启动下载失败'))
  }
}

let pickSeq = 0

function openFilePicker(): void {
  const input = fileInput.value
  if (!input) {
    formError.value = '无法打开文件选择器，请关闭弹窗后重试'
    traceError('打开文件选择器失败', new Error('file input 不存在'))
    return
  }
  // 选择前清空值，保证再次选择同一个文件也能触发 change
  input.value = ''
  trace('点击选择视频文件', { page: window.location.pathname })
  try {
    input.click()
  } catch (error) {
    const message = traceError('打开文件选择器失败', error)
    fileError.value = `无法打开文件选择器：${message}`
    formError.value = fileError.value
  }
}

async function pickFile(file: File | null): Promise<void> {
  const seq = ++pickSeq
  fileError.value = ''
  formError.value = ''
  if (!file) {
    selectedFile.value = null
    const message = '未获取到视频文件，请重新选择；若手机无法选择相册视频，请先导出为 MP4。'
    fileError.value = message
    formError.value = message
    traceError('文件选择器未返回文件', new Error(message))
    return
  }
  trace('已选择文件', { name: file.name, size: file.size, type: file.type })
  if (!config.value) {
    selectedFile.value = null
    fileError.value = '上传配置尚未加载，请重新登录后再试'
    formError.value = fileError.value
    traceError('选择文件失败', new Error(fileError.value))
    return
  }
  try {
    const format = await validateClientVideoFile(file, config.value.maxBytes)
    if (seq !== pickSeq) return
    selectedFile.value = file
    const autoTitle = file.name.replace(/\.[^.]+$/, '').trim()
    if (!form.title.trim() && autoTitle) form.title = autoTitle
    trace('文件校验通过', { name: file.name, format, maxBytes: config.value.maxBytes })
  } catch (error) {
    if (seq !== pickSeq) return
    selectedFile.value = null
    fileError.value = traceError('文件校验失败', error)
    formError.value = fileError.value
  }
}

function onFileChange(event: Event): void {
  const input = event.target as HTMLInputElement
  const files = input.files
  const file = files && files.length > 0 ? files[0] : null
  trace('文件选择 change 事件', {
    count: files?.length ?? 0,
    name: file?.name ?? '',
    size: file?.size ?? 0,
    type: file?.type ?? ''
  })
  if (!file) {
    selectedFile.value = null
    const message =
      '未获取到视频文件，请重新点击“选择视频文件”。iPhone 可在相册中先点“存储为文件”或导出为 MP4 后再选择。'
    fileError.value = message
    formError.value = message
    traceError('文件选择为空', new Error(message))
    return
  }
  void pickFile(file)
}

function onDrop(event: DragEvent): void {
  dragOver.value = false
  const file = event.dataTransfer?.files?.[0] ?? null
  if (sourceMode.value === 'file' && !editing.value) void pickFile(file)
}

function failValidation(message: string): void {
  formError.value = message
  traceError('表单校验失败', new Error(message))
}

async function submitForm(): Promise<void> {
  if (busy.value) {
    trace('忽略重复提交（正在处理中）')
    return
  }
  formError.value = ''
  trace('提交表单', {
    editing: Boolean(editing.value),
    sourceMode: sourceMode.value,
    title: form.title,
    grade: form.grade,
    term: form.term,
    subjectId: form.subjectId,
    sort: form.sort,
    hasFile: Boolean(selectedFile.value),
    fileName: selectedFile.value?.name ?? '',
    fileSize: selectedFile.value?.size ?? 0,
    douyinText: sourceMode.value === 'douyin' ? douyinText.value.slice(0, 120) : '',
    douyinParsed: Boolean(douyinInfo.value)
  })
  if (!editing.value && sourceMode.value === 'douyin') {
    await submitDouyin()
    return
  }
  const title = form.title.trim()
  if (!title) {
    failValidation('请填写视频标题')
    return
  }
  if (sourceMode.value === 'path' && !form.path.trim()) {
    failValidation('请填写视频文件的绝对路径')
    return
  }
  if (!editing.value && sourceMode.value === 'file' && !selectedFile.value) {
    failValidation(fileError.value || '请选择视频文件')
    return
  }
  const input: VideoInput = {
    title,
    subjectId: Number(form.subjectId),
    grade: Number(form.grade),
    term: form.term,
    sort: Number.isFinite(Number(form.sort)) ? Math.trunc(Number(form.sort)) : 0,
    description: form.description.trim() || null
  }
  busy.value = true
  let createdId: number | null = null
  try {
    if (editing.value) {
      const targetPath = relocatePath.value.trim()
      const currentPath = editing.value.filePath || ''
      let moved = false
      if (targetPath && targetPath !== currentPath) {
        uploadPhase.value = '正在移动/更新文件路径…'
        await videoApi.adminRelocate(token.value, editing.value.id, targetPath)
        moved = true
        trace('视频文件路径已更新', {
          id: editing.value.id,
          from: currentPath,
          to: targetPath
        })
      }
      await videoApi.adminUpdate(token.value, editing.value.id, input)
      formVisible.value = false
      setNotice('success', moved ? '已保存修改并更新文件路径' : '已保存修改')
      await loadList()
      return
    }

    if (sourceMode.value === 'path') {
      uploadPhase.value = '正在校验引用路径…'
      const created = await videoApi.adminCreate(token.value, input)
      createdId = created.id
      await videoApi.adminReference(token.value, createdId, form.path.trim())
      formVisible.value = false
      setNotice('success', '已添加引用的视频')
      await loadList()
      return
    }

    const file = selectedFile.value
    if (!file) throw new Error(fileError.value || '请选择视频文件')
    const cfg = config.value
    if (!cfg) throw new Error('上传配置尚未加载，请重新登录后再试')
    uploadPhase.value = '正在检查视频文件…'
    await validateClientVideoFile(file, cfg.maxBytes)
    trace('校验通过，准备创建视频记录')
    uploadPhase.value = '正在创建视频记录…'
    const created = await videoApi.adminCreate(token.value, input)
    createdId = created.id
    trace('视频记录已创建', { id: createdId, title: created.title })
    // 时长读取与上传并行，避免手机浏览器读取元数据较慢时迟迟没有上传进度
    const durationPromise = readVideoDuration(file)
    uploadPercent.value = 0
    uploadPhase.value = '正在上传…'
    if (isDesktop && typeof window.studyAPI?.getPathForFile === 'function') {
      const filePath = window.studyAPI.getPathForFile(file)
      if (!filePath) throw new Error('无法读取所选文件的本地路径，请重新选择')
      uploadPercent.value = -1
      uploadPhase.value = '正在导入视频文件…'
      await videoApi.adminImport(token.value, createdId, filePath)
    } else {
      await uploadVideoFile({
        videoId: createdId,
        file,
        token: token.value,
        onProgress: (percent) => {
          uploadPercent.value = percent
        }
      })
    }
    trace('视频文件上传完成', { id: createdId })
    uploadPhase.value = '正在保存视频信息…'
    const duration = await durationPromise
    await videoApi.adminFinalize(token.value, createdId, duration)
    trace('视频信息保存完成', { id: createdId, durationSec: duration })
    formVisible.value = false
    setNotice('success', '视频已上传')
    await loadList()
  } catch (error) {
    traceError('上传流程失败', error)
    if (createdId !== null) {
      try {
        await videoApi.adminDelete(token.value, createdId)
        trace('已清理失败的上传记录', { id: createdId })
      } catch (cleanupError) {
        // 清理失败时保留下方提示
        traceError('清理上传记录失败', cleanupError)
      }
    }
    if (handleAuthError(error)) {
      formVisible.value = false
      return
    }
    formError.value = msg(error, '保存失败')
  } finally {
    busy.value = false
    uploadPhase.value = ''
    uploadPercent.value = 0
  }
}

type VideoSourceKind = 'upload' | 'douyin' | 'reference' | 'scan'

function sourceKind(item: VideoAdminItem): VideoSourceKind {
  if (item.origin === 'douyin') return 'douyin'
  if (item.origin === 'scan') return 'scan'
  if (item.origin === 'reference' || item.sourceType === 'path') return 'reference'
  return 'upload'
}

function sourceLabel(item: VideoAdminItem): string {
  const labels: Record<VideoSourceKind, string> = {
    upload: '上传',
    douyin: '抖音',
    reference: '引用',
    scan: '目录'
  }
  return labels[sourceKind(item)]
}

function fileSubtitle(item: VideoAdminItem): string {
  const size = item.sizeBytes > 0 ? formatVideoSize(item.sizeBytes) : '0 MB'
  if (item.origin === 'douyin') {
    return `${size}${item.author ? ` · ${item.author}` : ''}`
  }
  if (item.sourceType === 'path') {
    return `${item.originalName || '引用文件'} · ${size}`
  }
  return `${item.originalName || '未上传文件'} · ${size}`
}

function statusClass(item: VideoAdminItem): string {
  if (item.missing) return 'missing'
  return item.status === 'published' ? 'ok' : 'off'
}

function statusText(item: VideoAdminItem): string {
  if (item.missing) return '文件缺失'
  return item.status === 'published' ? '已上架' : '已下架'
}

async function toggleStatus(item: VideoAdminItem): Promise<void> {
  const next: VideoStatus = item.status === 'published' ? 'draft' : 'published'
  try {
    await videoApi.adminSetStatus(token.value, item.id, next)
    await loadList()
  } catch (error) {
    if (!handleAuthError(error)) setNotice('error', msg(error, '更新状态失败'))
  }
}

async function onDelete(item: VideoAdminItem): Promise<void> {
  if (confirmId.value !== item.id) {
    confirmId.value = item.id
    return
  }
  confirmId.value = null
  try {
    const result = await videoApi.adminDelete(token.value, item.id)
    setNotice(
      'success',
      result.sourceType === 'path' ? '已删除记录（外部原文件保留）' : '已删除视频及本地文件'
    )
    await loadList()
  } catch (error) {
    if (!handleAuthError(error)) setNotice('error', msg(error, '删除失败'))
  }
}

// ---------- settings dialog ----------
const settingsVisible = ref(false)
const settingsDirs = ref<string[]>([''])
const settingsError = ref('')
const settingsSaving = ref(false)

// ---------- password dialog ----------
const passwordVisible = ref(false)
const passwordForm = reactive({ oldPassword: '', newPassword: '', confirmPassword: '' })
const passwordError = ref('')
const passwordSaving = ref(false)

function openPasswordDialog(): void {
  passwordForm.oldPassword = ''
  passwordForm.newPassword = ''
  passwordForm.confirmPassword = ''
  passwordError.value = ''
  passwordVisible.value = true
}

async function submitPassword(): Promise<void> {
  if (passwordSaving.value) return
  passwordError.value = ''
  if (!passwordForm.oldPassword) {
    passwordError.value = '请输入当前密码'
    return
  }
  if (passwordForm.newPassword.length < 4 || passwordForm.newPassword.length > 32) {
    passwordError.value = '新密码长度应为 4-32 位'
    return
  }
  if (/\s/.test(passwordForm.newPassword)) {
    passwordError.value = '新密码不能包含空格'
    return
  }
  if (passwordForm.newPassword !== passwordForm.confirmPassword) {
    passwordError.value = '两次输入的新密码不一致'
    return
  }
  passwordSaving.value = true
  try {
    const result = await videoApi.adminChangePassword(
      token.value,
      passwordForm.oldPassword,
      passwordForm.newPassword
    )
    persistToken(result.token)
    passwordVisible.value = false
    setNotice('success', '管理密码已修改')
  } catch (error) {
    if (!handleAuthError(error)) passwordError.value = msg(error, '修改密码失败')
  } finally {
    passwordSaving.value = false
  }
}

watch(
  () => ({ ...filters }),
  () => {
    if (authed.value) void loadList()
  }
)

watch(formVisible, (visible) => {
  if (!visible) {
    if (douyinDebounceTimer !== undefined) {
      window.clearTimeout(douyinDebounceTimer)
      douyinDebounceTimer = undefined
    }
  }
})

async function bootstrap(): Promise<void> {
  const saved = token.value
  if (!saved) {
    authChecked.value = true
    return
  }
  try {
    config.value = await videoApi.adminConfig(saved)
    authed.value = true
    authChecked.value = true
    await loadSettings()
    await loadList()
    if (rootDirs.value.length > 0) void runScan(true)
  } catch (error) {
    persistToken('')
    authed.value = false
    authChecked.value = true
    config.value = null
    if (isAuthExpired(error)) setNotice('error', '管理登录已失效，请重新输入管理密码')
  }
}

onMounted(() => {
  void bootstrap()
})

onBeforeUnmount(() => {
  stopDouyinTimers()
  if (noticeTimer) window.clearTimeout(noticeTimer)
})
</script>

<style scoped>
.admin-page {
  height: 100vh;
  height: 100dvh;
  overflow-y: auto;
  background: var(--bg);
  color: var(--ink);
  padding: calc(20px + env(safe-area-inset-top)) 20px calc(36px + env(safe-area-inset-bottom));
  box-sizing: border-box;
  font-size: 13.5px;
}

.admin-wrap {
  max-width: 1180px;
  margin: 0 auto;
}

.admin-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
  flex-wrap: wrap;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
}

.logo {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  object-fit: contain;
}

.brand-text {
  display: flex;
  flex-direction: column;
  line-height: 1.3;
}

.brand-text strong {
  font-size: 15px;
}

.brand-text small {
  font-size: 11.5px;
  color: var(--ink-faint);
}

.top-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.back-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid var(--line);
  color: var(--ink-soft);
  text-decoration: none;
  font-size: 13px;
  background: var(--bg-raised);
}

.back-link:hover {
  color: var(--accent);
  border-color: var(--accent);
}

.notice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border-radius: 10px;
  margin-bottom: 14px;
  font-size: 13px;
  line-height: 1.6;
  word-break: break-word;
}

.notice.success {
  background: var(--success-soft);
  color: var(--success);
}

.notice.error {
  background: var(--danger-soft);
  color: var(--danger);
}

.notice-close {
  border: none;
  background: transparent;
  color: inherit;
  cursor: pointer;
  min-width: 32px;
  min-height: 32px;
  display: grid;
  place-items: center;
  flex-shrink: 0;
}

.login-card {
  max-width: 420px;
  margin: 40px auto 0;
  background: var(--bg-raised);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 22px;
  box-shadow: 0 8px 24px rgba(20, 30, 60, 0.06);
}

.login-card h2 {
  margin: 0 0 6px;
  font-size: 18px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.login-desc {
  margin: 0 0 16px;
  font-size: 13px;
  color: var(--ink-soft);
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

.btn.danger {
  color: var(--danger);
  border-color: color-mix(in srgb, var(--danger) 40%, var(--line));
}

.btn.block {
  width: 100%;
  min-height: 40px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-bottom: 12px;
  min-width: 0;
}

.field > span {
  font-size: 12px;
  color: var(--ink-soft);
}

.input,
.select,
.textarea {
  width: 100%;
  box-sizing: border-box;
  min-height: 38px;
  border: 1px solid var(--line-strong);
  border-radius: 9px;
  padding: 0 12px;
  font-size: 14px;
  background: var(--bg-raised);
  color: var(--ink);
  font-family: inherit;
}

.textarea {
  padding: 8px 12px;
  resize: vertical;
  min-height: 72px;
}

.input:focus,
.select:focus,
.textarea:focus {
  outline: none;
  border-color: var(--accent);
}

.hint {
  font-size: 12px;
  color: var(--ink-soft);
  margin: 6px 0 0;
  line-height: 1.65;
}

.form-error {
  margin: 8px 0 0;
  font-size: 12.5px;
  color: var(--danger);
  line-height: 1.6;
  word-break: break-word;
}

.muted {
  color: var(--ink-faint);
}

.dir-bar {
  background: var(--bg-raised);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 12px 16px;
  margin-bottom: 14px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.dir-info {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  flex: 1;
  min-width: 220px;
  font-size: 12.5px;
}

.dir-chip {
  display: inline-block;
  max-width: 320px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 2px 8px;
  border-radius: 6px;
  background: var(--accent-soft);
  color: var(--accent);
  font-family: ui-monospace, Consolas, monospace;
  font-size: 12px;
}

.dir-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.dir-summary {
  width: 100%;
  font-size: 12px;
  color: var(--ink-soft);
}

.dir-bar .form-error {
  width: 100%;
  margin-top: 0;
}

.scan-details {
  width: 100%;
  font-size: 12px;
  color: var(--ink-soft);
}

.scan-details summary {
  cursor: pointer;
  min-height: 28px;
  display: flex;
  align-items: center;
}

.scan-details ul {
  margin: 8px 0 0;
  padding-left: 18px;
  max-height: 220px;
  overflow-y: auto;
  line-height: 1.7;
}

.scan-details code {
  word-break: break-all;
  font-size: 11.5px;
}

.err-item {
  color: var(--danger);
}

.admin-main {
  background: var(--bg-raised);
  border: 1px solid var(--line);
  border-radius: 14px;
  overflow: hidden;
}

.am-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--line);
  flex-wrap: wrap;
}

.am-head h3 {
  margin: 0;
  font-size: 16px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.am-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.filters {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  padding: 12px 16px;
  border-bottom: 1px solid var(--line);
}

.filter {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--ink-soft);
}

.filter .select {
  width: auto;
  min-width: 92px;
  min-height: 32px;
  height: 32px;
  padding: 0 8px;
  font-size: 12px;
  border-radius: 8px;
}

.table-wrap {
  width: 100%;
  overflow-x: auto;
}

.vt {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

.vt th {
  text-align: left;
  font-weight: 600;
  color: var(--ink-soft);
  font-size: 12px;
  padding: 10px 16px;
  background: color-mix(in srgb, var(--bg) 60%, var(--bg-raised));
  border-bottom: 1px solid var(--line);
  white-space: nowrap;
}

.vt td {
  padding: 10px 16px;
  border-bottom: 1px solid var(--line);
  vertical-align: middle;
}

.vt tr:last-child td {
  border-bottom: none;
}

.nowrap {
  white-space: nowrap;
}

.rowt {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 200px;
}

.mini {
  --subject-color: #52525b;
  width: 64px;
  aspect-ratio: 16 / 9;
  border-radius: 6px;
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
  font-size: 12px;
  opacity: 0.8;
}

.rowt-text {
  min-width: 0;
  flex: 1;
}

.row-title {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.rowt-name {
  font-weight: 600;
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 300px;
}

.row-sub {
  font-size: 11.5px;
  color: var(--ink-faint);
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 340px;
}

.src-badge,
.miss-badge {
  font-size: 10.5px;
  padding: 1px 6px;
  border-radius: 5px;
  white-space: nowrap;
  flex: none;
}

.src-badge.upload {
  background: var(--success-soft);
  color: var(--success);
}

.src-badge.douyin {
  background: #111827;
  color: #fff;
}

.src-badge.reference {
  background: var(--accent-soft);
  color: var(--accent);
}

.src-badge.scan {
  background: #ede9fe;
  color: #6d28d9;
}

.row-path {
  margin-top: 3px;
  font-size: 11px;
  line-height: 1.45;
  color: var(--ink-faint);
  word-break: break-all;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.edit-path-box {
  border: 1px solid var(--line);
  background: var(--bg-sunken);
  border-radius: 10px;
  padding: 10px 12px;
  margin-bottom: 14px;
}

.path-line {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 5px;
}

.path-label {
  font-size: 12px;
  color: var(--ink-soft);
  font-weight: 600;
}

.path-code {
  display: block;
  font-size: 12px;
  line-height: 1.55;
  color: var(--ink);
  word-break: break-all;
  background: var(--bg-raised);
  border: 1px solid var(--line);
  border-radius: 7px;
  padding: 6px 8px;
  margin-bottom: 10px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.path-field {
  margin-bottom: 6px;
}

.edit-path-box .hint {
  margin: 0;
  line-height: 1.6;
}

.miss-badge {
  background: var(--danger-soft);
  color: var(--danger);
}

.tag {
  --subject-color: #52525b;
  font-size: 11px;
  padding: 1px 7px;
  border-radius: 5px;
  background: color-mix(in srgb, var(--subject-color) 14%, var(--bg-raised));
  color: var(--subject-color);
  font-weight: 600;
  white-space: nowrap;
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

.pill {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  display: inline-block;
  white-space: nowrap;
}

.pill.ok {
  background: var(--success-soft);
  color: var(--success);
}

.pill.off {
  background: color-mix(in srgb, var(--bg) 70%, var(--bg-raised));
  color: var(--ink-soft);
}

.pill.missing {
  background: var(--danger-soft);
  color: var(--danger);
}

.row-actions {
  white-space: nowrap;
}

.lnk {
  border: none;
  background: transparent;
  color: var(--accent);
  font-size: 12.5px;
  margin-right: 10px;
  cursor: pointer;
  padding: 4px 0;
  min-height: 30px;
}

.lnk:last-child {
  margin-right: 0;
}

.lnk.del {
  color: var(--danger);
}

.lnk:disabled {
  color: var(--ink-faint);
  cursor: not-allowed;
}

.cards {
  display: none;
}

.empty {
  padding: 42px 16px;
  text-align: center;
  color: var(--ink-soft);
}

.list-error {
  padding: 12px 16px;
  margin: 0;
}

.footnote {
  margin: 0;
  padding: 12px 16px;
  border-top: 1px solid var(--line);
  font-size: 11.5px;
  color: var(--ink-faint);
  line-height: 1.7;
}

.form-body {
  max-height: calc(100dvh - 220px);
  overflow-y: auto;
  padding-right: 2px;
}

.source-tabs {
  display: flex;
  width: 100%;
  background: var(--bg-sunken);
  padding: 4px;
  border-radius: 10px;
  gap: 4px;
  margin-bottom: 14px;
  box-sizing: border-box;
}

.source-tab {
  flex: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  border: none;
  background: transparent;
  padding: 6px 8px;
  border-radius: 8px;
  font-size: 13px;
  color: var(--ink-soft);
  cursor: pointer;
  min-height: 34px;
  white-space: nowrap;
}

.source-tab:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.source-tab.on {
  background: var(--bg-raised);
  color: var(--accent);
  font-weight: 600;
  box-shadow: 0 1px 3px rgba(20, 40, 80, 0.12);
}

.drop {
  border: 1.5px dashed var(--line-strong);
  border-radius: 10px;
  padding: 16px;
  text-align: center;
  font-size: 13px;
  color: var(--ink-soft);
  background: color-mix(in srgb, var(--accent) 4%, var(--bg-raised));
  cursor: pointer;
  line-height: 1.7;
  min-height: 72px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  box-sizing: border-box;
}

.pick-btn {
  margin-top: 10px;
  align-self: center;
}

.drop strong {
  color: var(--accent);
  word-break: break-all;
}

.drop.dragging {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.drop.has-file strong {
  color: var(--ink);
}

.drop-sub {
  font-size: 12px;
  color: var(--ink-faint);
}

/*
 * 视觉隐藏但仍参与渲染的 file input（不用 display:none）：
 * iOS Safari 对 display:none 的 input.click() 兼容性差，飞牛手机端 WebView 又不响应透明覆盖 input 的点击，
 * 因此由可见按钮/虚线区域调用 input.click()，input 自身保持可被浏览器激活。
 */
.file-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  border: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  clip-path: inset(50%);
  white-space: nowrap;
  opacity: 0;
  pointer-events: none;
}

.format-note {
  color: var(--ink-soft);
  line-height: 1.6;
}

.douyin-panel {
  margin-bottom: 2px;
}

.paste-box {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  border: 1px solid var(--line-strong);
  border-radius: 9px;
  padding: 8px 10px;
  background: var(--bg-raised);
}

.paste-box:focus-within {
  border-color: var(--accent);
}

.paste-input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  color: var(--ink);
  font-family: inherit;
  font-size: 14px;
  line-height: 1.55;
  resize: vertical;
  min-height: 56px;
  padding: 0;
}

.paste-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 32px;
  padding: 4px 10px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--accent) 28%, var(--line));
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 12px;
  cursor: pointer;
}

.paste-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.parse-row {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 12px;
  background: var(--bg-raised);
  margin-bottom: 12px;
}

.dy-cover {
  width: 150px;
  flex: none;
  aspect-ratio: 16 / 9;
  border-radius: 9px;
  background: linear-gradient(135deg, #ff8fb3, #ffd6e5 70%);
  display: grid;
  place-items: center;
  color: #fff;
  font-size: 16px;
}

.parse-row.parsing .dy-cover {
  background: color-mix(in srgb, var(--accent) 12%, var(--bg-raised));
  color: var(--accent);
}

.dy-meta {
  min-width: 0;
  flex: 1;
}

.dy-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--ink);
  margin-bottom: 4px;
  word-break: break-word;
}

.dy-meta-line {
  margin-bottom: 3px;
}

.dy-sub {
  font-size: 12px;
  color: var(--ink-soft);
  line-height: 1.65;
  word-break: break-word;
}

.ok-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--success);
  background: var(--success-soft);
  padding: 2px 8px;
  border-radius: 6px;
  font-weight: 600;
}

.dy-error {
  margin: 0 0 12px;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--danger-soft);
}

.dy-hint {
  color: var(--ink-soft);
}

.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.dir-row {
  display: flex;
  gap: 8px;
  margin-bottom: 8px;
}

.dir-row .input {
  flex: 1;
}

.upbar {
  margin-top: 0;
}

.dialog-foot {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.footer-error {
  margin: 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--danger-soft);
  color: var(--danger);
}

.uprow {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: var(--ink-soft);
  margin-bottom: 4px;
  gap: 10px;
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
  transition: width 0.15s ease;
}

.bar i.indeterminate {
  animation: indeterminate 1.2s ease-in-out infinite;
}

@keyframes indeterminate {
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(220%);
  }
}

@media (max-width: 760px) {
  .admin-page {
    padding: calc(14px + env(safe-area-inset-top)) 12px calc(24px + env(safe-area-inset-bottom));
  }

  .login-card {
    margin-top: 16px;
    padding: 18px;
  }

  .am-head {
    padding: 12px;
  }

  .am-actions {
    width: 100%;
  }

  .am-actions .btn {
    flex: 1;
    padding: 6px 8px;
  }

  .filters {
    padding: 10px 12px;
    gap: 6px;
  }

  .filter {
    flex: 1 1 44%;
  }

  .filter .select {
    flex: 1;
    min-width: 0;
  }

  .table-wrap {
    display: none;
  }

  .cards {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px;
  }

  .mcard {
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 10px;
    background: var(--bg-raised);
  }

  .mcard-head {
    display: flex;
    gap: 10px;
    align-items: flex-start;
  }

  .mcard-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 8px;
    font-size: 12px;
    color: var(--ink-soft);
  }

  .mcard-actions {
    display: flex;
    justify-content: flex-end;
    gap: 4px;
    margin-top: 6px;
    border-top: 1px solid var(--line);
    padding-top: 6px;
  }

  .mcard-actions .lnk {
    min-height: 40px;
    padding: 8px 10px;
    margin-right: 0;
    font-size: 13px;
  }

  .dir-bar {
    padding: 10px 12px;
  }

  .dir-chip {
    max-width: 100%;
  }

  .dir-actions {
    width: 100%;
  }

  .dir-actions .btn {
    flex: 1;
  }

  .form-grid {
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }

  .rowt-name {
    max-width: 180px;
    white-space: normal;
  }

  .row-sub {
    max-width: 200px;
  }

  .form-body {
    max-height: calc(100dvh - 300px);
  }

  .source-tab {
    font-size: 12px;
    padding: 6px 4px;
  }

  .paste-input {
    font-size: 13px;
  }

  .parse-row {
    padding: 10px;
    gap: 10px;
  }

  .dy-cover {
    width: 96px;
  }

  .dy-title {
    font-size: 13px;
  }

  .dy-sub {
    font-size: 11.5px;
  }

  .dialog-actions .btn {
    flex: 1;
    min-height: 42px;
  }
}
</style>
