<script setup lang="ts">
import Sidebar from "./Sidebar.vue";

defineProps<{ hasUpdate: boolean }>();
const emit = defineEmits<{ "check-update": [] }>();
</script>

<template>
  <div class="app-shell">
    <Sidebar :has-update="hasUpdate" @check-update="emit('check-update')" />
    <main class="app-main"><router-view /></main>
  </div>
</template>

<style scoped lang="scss">
.app-shell {
  display: flex;
  height: 100vh;
  background: var(--app-bg);
  transition: background-color 0.25s ease;
}
.app-sidebar {
  width: 264px;
  flex-shrink: 0;
}
.app-main {
  flex: 1;
  min-width: 0;
  overflow-y: auto;
}
</style>
