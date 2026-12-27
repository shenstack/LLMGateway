<script setup lang="ts">
import { ref } from "vue";
import { useRouter } from "vue-router";
import { KeyRound } from "lucide-vue-next";
import { changePassword } from "../lib/auth";

const router = useRouter();
const oldPassword = ref("");
const newPassword = ref("");
const confirmPassword = ref("");
const error = ref<string | null>(null);
const pending = ref(false);

async function submit() {
  if (pending.value) return;
  if (newPassword.value.length < 8) {
    error.value = "新密码长度至少 8 位";
    return;
  }
  if (newPassword.value !== confirmPassword.value) {
    error.value = "两次输入的新密码不一致";
    return;
  }
  pending.value = true;
  error.value = null;
  try {
    await changePassword(oldPassword.value, newPassword.value);
    void router.replace("/");
  } catch (err) {
    error.value = err instanceof Error ? err.message : "修改密码失败";
    pending.value = false;
  }
}
</script>

<template>
  <div class="login-bg">
    <div class="login-card">
      <div class="login-head">
        <div class="key-box"><KeyRound :size="22" /></div>
        <div class="login-title-wrap">
          <h1 class="login-title">设置新密码</h1>
          <p class="login-sub">首次登录必须修改临时密码</p>
        </div>
      </div>

      <form class="login-form" @submit.prevent="submit">
        <div v-if="error" role="alert" class="login-error">{{ error }}</div>
        <label class="field">
          <span class="field-label">当前密码（临时密码）</span>
          <el-input v-model="oldPassword" type="password" autocomplete="current-password" required />
        </label>
        <label class="field">
          <span class="field-label">新密码（至少 8 位）</span>
          <el-input v-model="newPassword" type="password" autocomplete="new-password" required />
        </label>
        <label class="field">
          <span class="field-label">确认新密码</span>
          <el-input v-model="confirmPassword" type="password" autocomplete="new-password" required />
        </label>
        <el-button
          type="primary"
          native-type="submit"
          :loading="pending"
          :disabled="pending"
          class="login-btn"
        >
          保存并进入面板
        </el-button>
      </form>
    </div>
  </div>
</template>

<style scoped lang="scss">
.login-card {
  width: 100%;
  max-width: 384px;
  border-radius: 24px;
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
  margin-bottom: 24px;
}
.key-box {
  display: flex;
  height: 48px;
  width: 48px;
  align-items: center;
  justify-content: center;
  border-radius: 16px;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}
.login-title-wrap { text-align: center; }
.login-title {
  margin: 0;
  font-size: 18px;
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
  border-radius: 16px;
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
.login-btn { width: 100%; }
</style>
