<script setup lang="ts">
import Sidebar from "./Sidebar.vue";

defineProps<{ hasUpdate: boolean }>();
const emit = defineEmits<{ "check-update": [] }>();
</script>

<template>
  <div class="app-shell">
    <Sidebar :has-update="hasUpdate" @check-update="emit('check-update')" />
    <main class="app-main">
      <div class="app-scroll" data-wali-scroll>
        <router-view />
      </div>
    </main>
  </div>
</template>

<style scoped lang="scss">
.app-shell {
  display: flex;
  height: 100vh;
  overflow: hidden;
  background: transparent;
  color: var(--el-text-color-primary);
}
.app-main {
  flex: 1;
  min-width: 0;
  overflow: hidden;
}
.app-scroll {
  height: 100%;
  overflow-y: auto;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.02), transparent);
}
</style>
