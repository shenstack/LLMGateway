<script setup lang="ts">
import { ref } from "vue";
import { useRouter } from "vue-router";
import { Lock, User } from "lucide-vue-next";
import { login } from "../lib/auth";

const router = useRouter();
const username = ref("admin");
const password = ref("");
const error = ref<string | null>(null);
const pending = ref(false);

async function submit() {
  if (pending.value) return;
  pending.value = true;
  error.value = null;
  try {
    const result = await login(username.value.trim(), password.value);
    void router.replace(result.must_change_password ? "/change-password" : "/");
  } catch (err) {
    error.value = err instanceof Error ? err.message : "登录失败";
    pending.value = false;
  }
}
</script>

<template>
  <div class="login-bg">
    <div class="login-card">
      <div class="login-head">
        <div class="logo-box">
          <img src="/logo.png" alt="WaLiAPI" class="logo-img" />
        </div>
        <div class="login-title-wrap">
          <h1 class="login-title">WaLiAPI</h1>
          <p class="login-sub">Web 管理面板登录</p>
        </div>
      </div>

      <form class="login-form" @submit.prevent="submit">
        <div v-if="error" role="alert" class="login-error">{{ error }}</div>
        <label class="field">
          <span class="field-label">用户名</span>
          <el-input v-model="username" autocomplete="username" required>
            <template #prefix><User :size="15" class="field-icon" /></template>
          </el-input>
        </label>
        <label class="field">
          <span class="field-label">密码</span>
          <el-input v-model="password" type="password" autocomplete="current-password" required>
            <template #prefix><Lock :size="15" class="field-icon" /></template>
          </el-input>
        </label>
        <el-button
          type="primary"
          native-type="submit"
          :loading="pending"
          :disabled="pending"
          class="login-btn"
        >
          登录
        </el-button>
      </form>

      <p class="login-foot">
        首次部署请使用容器日志或 /data/INITIAL_PASSWORD 中的临时密码，<br />
        登录后系统会强制修改密码。
      </p>
    </div>
  </div>
</template>

<style scoped lang="scss">
.login-card {
  width: 100%;
  max-width: 384px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 32px;
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.08);
}
.login-head {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  margin-bottom: 32px;
}
.logo-box {
  display: flex;
  height: 56px;
  width: 56px;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-radius: 12px;
  background: var(--app-surface);
  box-shadow: 0 8px 16px rgba(47, 111, 237, 0.18);
}
.logo-img {
  height: 100%;
  width: 100%;
  object-fit: cover;
}
.login-title-wrap { text-align: center; }
.login-title {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--el-text-color-primary);
}
.login-sub {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.login-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.login-error {
  border-radius: 12px;
  border: 1px solid var(--el-color-danger-light-5);
  background: var(--el-color-danger-light-9);
  padding: 12px 16px;
  font-size: 14px;
  color: var(--el-color-danger);
}
.field { display: block; }
.field-label {
  display: block;
  margin-bottom: 6px;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
}
.field-icon { color: var(--el-text-color-placeholder); }
.login-btn { width: 100%; }
.login-foot {
  margin: 24px 0 0;
  text-align: center;
  font-size: 11px;
  line-height: 20px;
  color: var(--el-text-color-placeholder);
}
</style>
