<script setup lang="ts">
import { onMounted, ref } from "vue";
import { Check, KeyRound, UserRound } from "lucide-vue-next";
import { webAdminFetch } from "../lib/web";

interface AdminProfile {
  username: string;
  must_change_password: boolean;
}

type FormMsg = { kind: "ok" | "err"; text: string } | null;

/**
 * Web 管理面板专属设置：修改登录用户名与密码。
 * 仅在 Web 运行时渲染（由 SettingsPage 按 isWebRuntime() 控制），桌面端不展示。
 */
const profile = ref<AdminProfile | null>(null);
const username = ref("");
const usernameMsg = ref<FormMsg>(null);
const usernamePending = ref(false);

const oldPassword = ref("");
const newPassword = ref("");
const confirmPassword = ref("");
const passwordMsg = ref<FormMsg>(null);
const passwordPending = ref(false);

onMounted(() => {
  webAdminFetch<AdminProfile>("/auth/check")
    .then((p) => {
      profile.value = p;
      username.value = p.username;
    })
    .catch(() => {});
});

async function submitUsername() {
  if (usernamePending.value) return;
  usernamePending.value = true;
  usernameMsg.value = null;
  try {
    const res = await webAdminFetch<{ ok: boolean; username: string }>("/auth/change-username", {
      method: "POST",
      body: { new_username: username.value.trim() },
    });
    if (profile.value) profile.value = { ...profile.value, username: res.username };
    usernameMsg.value = { kind: "ok", text: "用户名已更新。" };
  } catch (err) {
    usernameMsg.value = { kind: "err", text: err instanceof Error ? err.message : "修改用户名失败" };
  }
  usernamePending.value = false;
}

async function submitPassword() {
  if (passwordPending.value) return;
  if (newPassword.value.length < 8) {
    passwordMsg.value = { kind: "err", text: "新密码长度至少 8 位。" };
    return;
  }
  if (newPassword.value !== confirmPassword.value) {
    passwordMsg.value = { kind: "err", text: "两次输入的新密码不一致。" };
    return;
  }
  passwordPending.value = true;
  passwordMsg.value = null;
  try {
    await webAdminFetch<{ ok: boolean }>("/auth/change-password", {
      method: "POST",
      body: { old_password: oldPassword.value, new_password: newPassword.value },
    });
    oldPassword.value = "";
    newPassword.value = "";
    confirmPassword.value = "";
    passwordMsg.value = { kind: "ok", text: "密码已更新，当前会话保持有效。" };
  } catch (err) {
    passwordMsg.value = { kind: "err", text: err instanceof Error ? err.message : "修改密码失败" };
  }
  passwordPending.value = false;
}
</script>

<template>
  <div class="panel-settings">
    <div class="card-head">
      <div class="card-icon"><UserRound :size="18" /></div>
      <div>
        <h2 class="card-title">面板设置</h2>
        <p class="card-sub">Web 管理面板的登录账号与密码（仅 Web 版可见）</p>
      </div>
    </div>

    <!-- 修改用户名 -->
    <el-form label-position="top" @submit.prevent="submitUsername">
      <h3 class="section-title">登录用户名</h3>
      <div
        v-if="usernameMsg"
        class="form-msg"
        :class="usernameMsg.kind === 'ok' ? 'ok' : 'err'"
        role="alert"
      >
        {{ usernameMsg.text }}
      </div>
      <div class="username-row">
        <el-form-item label="用户名（2-32 个字符）" class="grow">
          <el-input
            v-model="username"
            type="text"
            autocomplete="username"
            minlength="2"
            maxlength="32"
            required
          />
        </el-form-item>
        <el-button
          type="primary"
          native-type="submit"
          :loading="usernamePending"
          :disabled="!profile || username.trim() === profile.username"
        >
          <Check v-if="!usernamePending" :size="16" />
          保存用户名
        </el-button>
      </div>
    </el-form>

    <div class="divider" />

    <!-- 修改密码 -->
    <el-form label-position="top" @submit.prevent="submitPassword">
      <h3 class="section-title"><KeyRound :size="14" /> 登录密码</h3>
      <div
        v-if="passwordMsg"
        class="form-msg"
        :class="passwordMsg.kind === 'ok' ? 'ok' : 'err'"
        role="alert"
      >
        {{ passwordMsg.text }}
      </div>
      <div class="password-row">
        <el-form-item label="当前密码">
          <el-input
            v-model="oldPassword"
            type="password"
            autocomplete="current-password"
            required
            show-password
          />
        </el-form-item>
        <el-form-item label="新密码（至少 8 位）">
          <el-input
            v-model="newPassword"
            type="password"
            autocomplete="new-password"
            minlength="8"
            required
            show-password
          />
        </el-form-item>
        <el-form-item label="确认新密码">
          <el-input
            v-model="confirmPassword"
            type="password"
            autocomplete="new-password"
            minlength="8"
            required
            show-password
          />
        </el-form-item>
      </div>
      <el-button type="primary" native-type="submit" :loading="passwordPending">
        <Check v-if="!passwordPending" :size="16" />
        保存密码
      </el-button>
    </el-form>
  </div>
</template>

<style scoped lang="scss">
.panel-settings {
  background: var(--app-surface);
  border-radius: 24px;
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 32px;
}
.card-head {
  display: flex;
  align-items: center;
  gap: 12px;
}
.card-icon {
  display: flex;
  border-radius: 16px;
  background: var(--el-fill-color-light);
  padding: 12px;
  color: var(--el-color-primary);
}
.card-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.card-sub {
  margin: 2px 0 0;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}
.section-title {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 12px;
  font-size: 13px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
}
.form-msg {
  border-radius: 16px;
  border: 1px solid;
  padding: 10px 16px;
  font-size: 13px;
  margin-bottom: 12px;
  &.ok {
    border-color: var(--el-color-success-light-5);
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
  }
  &.err {
    border-color: var(--el-color-danger-light-5);
    background: var(--el-color-danger-light-9);
    color: var(--el-color-danger);
  }
}
.username-row {
  display: flex;
  align-items: flex-end;
  gap: 12px;
  .grow { flex: 1; min-width: 0; }
}
.password-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
}
.divider {
  border-top: 1px solid var(--el-border-color-lighter);
}
</style>
