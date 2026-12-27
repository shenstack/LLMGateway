<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { KeyRound, Loader2, Server } from "lucide-vue-next";
import {
  getWebAdminToken,
  invoke,
  isTauriRuntime,
  setWebAdminToken,
  WEB_UNAUTHORIZED_EVENT,
} from "../lib/runtime";
import { applyTheme } from "../lib/theme";

const authenticated = ref(isTauriRuntime());
const token = ref(getWebAdminToken());
const checking = ref(!isTauriRuntime() && Boolean(getWebAdminToken()));
const error = ref("");

async function verify(candidate: string) {
  checking.value = true;
  error.value = "";
  setWebAdminToken(candidate);
  try {
    await invoke("get_server_status");
    const settings = await invoke<{ ui_theme?: string; ui_language?: string }>("get_settings");
    applyTheme(settings.ui_theme || "dark");
    document.documentElement.lang = settings.ui_language || "zh-CN";
    authenticated.value = true;
  } catch (cause) {
    setWebAdminToken("");
    authenticated.value = false;
    error.value = cause instanceof Error ? cause.message : "管理员令牌验证失败";
  } finally {
    checking.value = false;
  }
}

function submit() {
  if (token.value.trim()) void verify(token.value);
}

const unauthorized = () => {
  setWebAdminToken("");
  authenticated.value = false;
  token.value = "";
  error.value = "登录已失效，请重新输入管理员令牌";
};

onMounted(() => {
  if (isTauriRuntime()) return;
  window.addEventListener(WEB_UNAUTHORIZED_EVENT, unauthorized);
  // 仅在挂载时校验一次持久化令牌
  if (token.value) void verify(token.value);
});

onBeforeUnmount(() => {
  window.removeEventListener(WEB_UNAUTHORIZED_EVENT, unauthorized);
});
</script>

<template>
  <slot v-if="isTauriRuntime() || authenticated" />
  <main v-else class="gate">
    <section class="gate-card">
      <div class="gate-head">
        <span class="gate-logo"><Server :size="23" /></span>
        <div>
          <h1 class="gate-title">WaLiAPI Web</h1>
          <p class="gate-sub">连接此 Linux 实例的管理后台</p>
        </div>
      </div>

      <form class="gate-form" @submit.prevent="submit">
        <label class="gate-field">
          <span class="gate-label">管理员令牌</span>
          <span class="gate-input-wrap">
            <KeyRound class="gate-input-icon" :size="17" />
            <input
              v-model="token"
              autofocus
              type="password"
              autocomplete="current-password"
              placeholder="WALIAPI_ADMIN_TOKEN"
              class="gate-input"
            />
          </span>
        </label>
        <p v-if="error" class="gate-error">{{ error }}</p>
        <button type="submit" class="gate-submit" :disabled="checking || !token.trim()">
          <Loader2 v-if="checking" :size="17" class="spin" />
          {{ checking ? "正在验证" : "进入管理后台" }}
        </button>
      </form>

      <p class="gate-tip">
        令牌仅保存在当前标签页会话中。生产环境请同时通过 HTTPS 或可信反向代理访问。
      </p>
    </section>
  </main>
</template>

<style scoped lang="scss">
.gate {
  display: flex;
  min-height: 100vh;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--app-bg);
}
.gate-card {
  width: 100%;
  max-width: 28rem;
  background: var(--app-surface);
  border-radius: 28px;
  padding: 32px;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08);
}
.gate-head {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 28px;
}
.gate-logo {
  height: 48px;
  width: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 16px;
  background: var(--el-color-primary);
  color: #fff;
  box-shadow: 0 12px 24px rgba(47, 111, 237, 0.24);
}
.gate-title {
  margin: 0;
  font-size: 24px;
  font-weight: 700;
  letter-spacing: -0.03em;
  color: var(--el-text-color-primary);
}
.gate-sub {
  margin: 4px 0 0;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.gate-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.gate-label {
  display: block;
  margin-bottom: 8px;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-regular);
}
.gate-input-wrap {
  position: relative;
  display: block;
}
.gate-input-icon {
  position: absolute;
  left: 14px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--el-text-color-placeholder);
}
.gate-input {
  height: 48px;
  width: 100%;
  border-radius: 16px;
  border: 1px solid var(--el-border-color);
  background: var(--app-surface);
  padding: 0 16px 0 44px;
  font-size: 14px;
  color: var(--el-text-color-primary);
  outline: none;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
  &:focus {
    border-color: var(--el-color-primary);
    box-shadow: 0 0 0 2px var(--el-color-primary-light-8);
  }
}
.gate-error {
  border-radius: 12px;
  background: var(--el-color-danger-light-9);
  padding: 8px 12px;
  font-size: 14px;
  color: var(--el-color-danger);
  margin: 0;
}
.gate-submit {
  display: flex;
  height: 48px;
  width: 100%;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: none;
  border-radius: 16px;
  background: var(--el-color-primary);
  color: #fff;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.2s ease;
  &:hover:not(:disabled) {
    background: var(--el-color-primary-dark-2);
  }
  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}
.spin {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  to { transform: rotate(360deg); }
}
.gate-tip {
  margin: 20px 0 0;
  font-size: 12px;
  line-height: 20px;
  color: var(--el-text-color-placeholder);
}
</style>
