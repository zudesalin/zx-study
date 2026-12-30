<template>
  <div class="shell app-shell" :class="{ 'is-drawer-open': drawerOpen }">
    <AppSidebar class="app-sidebar" @switch-user="switchUser" />
    <div v-if="drawerOpen" class="drawer-backdrop" @click="drawerOpen = false" />
    <div class="main">
      <AppTitleBar @toggle-menu="drawerOpen = !drawerOpen" />
      <main ref="contentEl" class="content">
        <router-view v-slot="{ Component }">
          <div :key="route.fullPath" class="view-host">
            <component :is="Component" />
          </div>
        </router-view>
      </main>
    </div>
    <PrintDialog />
    <MobileBottomNav @open-menu="drawerOpen = true" />
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppSidebar from './AppSidebar.vue'
import AppTitleBar from './AppTitleBar.vue'
import MobileBottomNav from './MobileBottomNav.vue'
import PrintDialog from '@/components/print/PrintDialog.vue'
import { useAuthStore } from '@/stores/auth.store'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

// 窄屏（iPad 竖屏、手机）下侧边栏收进抽屉，由标题栏按钮开合
const drawerOpen = ref(false)
const contentEl = ref<HTMLElement | null>(null)

watch(
  () => route.fullPath,
  () => {
    drawerOpen.value = false
    contentEl.value?.scrollTo({ top: 0 })
  }
)

function onResize(): void {
  if (window.innerWidth >= 1024 && drawerOpen.value) drawerOpen.value = false
}

function switchUser(): void {
  drawerOpen.value = false
  auth.logout()
  router.push('/')
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && drawerOpen.value) {
    drawerOpen.value = false
    return
  }
  if (!event.altKey) return
  const map: Record<string, string> = {
    '1': '/home',
    '2': '/practice/setup',
    '3': '/exam',
    '4': '/wrongbook'
  }
  const target = map[event.key]
  if (target) {
    event.preventDefault()
    router.push(target)
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('resize', onResize)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('resize', onResize)
})
</script>

<style scoped>
.shell {
  display: flex;
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
}

.main {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.content {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
}

.view-host {
  min-height: 100%;
  box-sizing: border-box;
  animation: view-in 0.1s ease both;
}

@keyframes view-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@media (max-width: 639px) {
  .content {
    padding-bottom: calc(58px + env(safe-area-inset-bottom));
  }
}
</style>
