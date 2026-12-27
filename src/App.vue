<script setup lang="ts">
import { defineAsyncComponent, onBeforeUnmount, onMounted, ref } from "vue";
import { settingsApi } from "./lib/api";
import { isTauriRuntime } from "./lib/runtime";
import { applyTheme } from "./lib/theme";
import ErrorBoundary from "./components/ErrorBoundary.vue";
import WebAdminGate from "./components/WebAdminGate.vue";
import Layout from "./components/layout/Layout.vue";

const UpdateChecker = defineAsyncComponent(() => import("./components/UpdateChecker.vue"));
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
    <WebAdminGate>
      <Layout :has-update="hasUpdate" @check-update="onCheckUpdate">
        <router-view />
      </Layout>
      <UpdateChecker
        v-if="isTauriRuntime() && showUpdater"
        @close="showUpdater = false"
        @update-started="hasUpdate = false"
      />
    </WebAdminGate>
  </ErrorBoundary>
</template>
