<template>
  <nav class="bottom-nav" aria-label="移动端底部导航">
    <RouterLink to="/home" class="bn" :class="{ on: route.path === '/home' }">
      <i class="pi pi-home" />
      <span>首页</span>
    </RouterLink>
    <RouterLink to="/videos" class="bn" :class="{ on: route.path.startsWith('/videos') }">
      <i class="pi pi-play" />
      <span>视频学习</span>
    </RouterLink>
    <RouterLink to="/play" class="bn" :class="{ on: route.path.startsWith('/play') }">
      <i class="pi pi-trophy" />
      <span>玩法</span>
    </RouterLink>
    <button type="button" class="bn" @click="emit('open-menu')">
      <i class="pi pi-bars" />
      <span>更多</span>
    </button>
  </nav>
</template>

<script setup lang="ts">
import { useRoute } from 'vue-router'
import { RouterLink } from 'vue-router'

const emit = defineEmits<{ (event: 'open-menu'): void }>()
const route = useRoute()
</script>

<style scoped>
.bottom-nav {
  display: none;
}

@media (max-width: 639px) {
  .bottom-nav {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 50;
    display: flex;
    justify-content: space-around;
    padding: 6px 0 calc(6px + env(safe-area-inset-bottom));
    background: var(--bg-raised);
    border-top: 1px solid var(--line);
  }

  .bn {
    flex: 1;
    min-height: 44px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    border: none;
    background: transparent;
    color: var(--ink-soft);
    font-size: 11px;
    text-decoration: none;
    cursor: pointer;
    padding: 4px 0;
  }

  .bn i {
    font-size: 16px;
  }

  .bn.on {
    color: var(--accent);
    font-weight: 600;
  }
}
</style>
