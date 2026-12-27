<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { settingsApi } from "./lib/api";
import { isTauriRuntime } from "./lib/runtime";
import { applyTheme } from "./lib/theme";
import ErrorBoundary from "./components/ErrorBoundary.vue";
import Layout from "./components/layout/Layout.vue";

// UpdateChecker 组件在共享组件任务（Task 10）迁移完成后接入：
// defineAsyncComponent(() => import("./components/UpdateChecker.vue"))
const showUpdater = ref(false);
const hasUpdate = ref(false);
let updateTimer: ReturnType<typeof setTimeout> | undefined;

onMounted(() => {
  settingsApi.get().then((settings) => {
    applyTheme(settings.ui_theme || "dark");
    document.documentElement.lang = settings.ui_language || "zh-CN";
  }).catch(() => {});

  // 启动 5 秒后静默检查更新（桌面专属，与 React 版一致）
  if (!isTauriRuntime()) return;
  updateTimer = setTimeout(() => {
    import("@tauri-apps/plugin-updater")
      .then(({ check }) => check())
      .then((update) => {
        if (update) {
          hasUpdate.value = true;
          showUpdater.value = true;
        }
      })
      .catch(() => { /* 网络问题/无 release 时静默忽略 */ });
  }, 5000);
});

onBeforeUnmount(() => clearTimeout(updateTimer));

function onCheckUpdate(): void {
  if (isTauriRuntime()) showUpdater.value = true;
}
</script>

<template>
  <ErrorBoundary>
    <Layout :has-update="hasUpdate" @check-update="onCheckUpdate">
      <router-view />
    </Layout>
  </ErrorBoundary>
</template>
