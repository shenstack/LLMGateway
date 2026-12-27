<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { settingsApi } from "@app/lib/api";
import { WEB_UNAUTHORIZED_EVENT } from "@app/lib/runtime";
import { applyTheme } from "@app/lib/theme";
import ErrorBoundary from "@app/components/ErrorBoundary.vue";
import { clearToken } from "./lib/auth";

const router = useRouter();
const route = useRoute();
// 初始导航（含会话校验）完成前显示「正在验证会话…」（对齐原版 RequireAuth loading 态）。
const ready = ref(false);

/**
 * 会话过期统一处理（FIX-14）：任何管理 API 返回 401 时 runtime 层广播
 * 未授权事件，这里统一清除本地凭证并跳转登录页——此前事件无人监听，
 * 会话过期后每个操作各自报错，用户要手动刷新才发现需要重新登录。
 * 已在登录/改密页时跳过，避免登录失败误触发跳转。
 */
function onUnauthorized() {
  if (route.path === "/login" || route.path === "/change-password") return;
  clearToken();
  void router.replace("/login");
}

onMounted(() => {
  window.addEventListener(WEB_UNAUTHORIZED_EVENT, onUnauthorized);

  settingsApi
    .get()
    .then((settings) => {
      applyTheme(settings.ui_theme || "dark");
      document.documentElement.lang = settings.ui_language || "zh-CN";
    })
    .catch(() => {});

  void router.isReady().then(() => {
    ready.value = true;
  });
});

onBeforeUnmount(() => {
  window.removeEventListener(WEB_UNAUTHORIZED_EVENT, onUnauthorized);
});
</script>

<template>
  <ErrorBoundary>
    <div v-if="!ready" class="session-checking">正在验证会话…</div>
    <router-view v-else />
  </ErrorBoundary>
</template>

<style scoped lang="scss">
.session-checking {
  display: flex;
  height: 100vh;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
</style>
