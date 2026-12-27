<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import {
  Check, CircleAlert, Copy, ExternalLink, Loader2, RefreshCw, X,
} from "lucide-vue-next";
import { authApi } from "../../lib/api";
import { isTauriRuntime } from "../../lib/runtime";
import type {
  AuthLoginMethod,
  AuthLoginSessionStatus,
  AuthMutationResult,
  AuthProviderInfo,
  DeviceVerification,
} from "../../types";

const codexSteps = ["准备本地回调", "打开浏览器授权", "等待授权回调", "交换令牌", "保存账号", "同步模型"];
const kimiSteps = ["申请设备授权", "打开 Kimi 授权页", "等待确认", "交换令牌", "保存账号", "同步模型"];
const geminiSteps = ["准备本地回调", "打开 Antigravity 授权", "等待授权回调", "交换令牌", "保存账号", "同步模型"];
const grokSteps = ["申请设备授权", "打开 Grok 授权页", "等待确认", "交换令牌", "保存账号", "同步模型"];
const workbuddySteps = ["准备 WorkBuddy 登录", "打开 WorkBuddy 授权页", "在浏览器确认登录", "获取账号与模型"];
const qoderSteps = ["准备 Qoder 登录", "打开 Qoder 授权页", "在浏览器确认登录", "交换令牌", "保存账号", "同步模型"];
const codexDeviceSteps = ["申请设备授权", "打开 OpenAI 授权页", "等待确认", "交换令牌", "保存账号", "同步模型"];

function stepIndex(status: AuthLoginSessionStatus): number {
  switch (status.step) {
    case "preparing":
      return 0;
    case "authorizing":
      return 1;
    case "waiting":
      return 2;
    case "exchanging":
      return 3;
    case "saving":
      return 4;
    case "syncing":
      return 5;
    default:
      return 0;
  }
}

const props = defineProps<{
  provider: AuthProviderInfo;
  replaceAccountId?: string;
}>();

const emit = defineEmits<{
  close: [];
  completed: [result: AuthMutationResult];
}>();

const state = ref<"idle" | "running" | "done" | "error">("idle");
const currentStep = ref(-1);
const error = ref<string | null>(null);
const sessionId = ref<string | null>(null);
const verification = ref<DeviceVerification | null>(null);
const copied = ref(false);

const needsChoice = computed(() => props.provider.loginMethods.length > 1);
const loginMethod = ref<AuthLoginMethod | null>(
  needsChoice.value ? null : (props.provider.loginMethods[0] ?? "device_code"),
);
const isDevice = computed(() => loginMethod.value === "device_code");
const steps = computed(() =>
  isDevice.value
    ? props.provider.id === "kimi"
      ? kimiSteps
      : props.provider.id === "grok"
        ? grokSteps
        : props.provider.id === "workbuddy"
          ? workbuddySteps
          : props.provider.id === "qoder"
            ? qoderSteps
            : codexDeviceSteps
    : props.provider.id === "gemini"
      ? geminiSteps
      : codexSteps,
);
const isDesktop = isTauriRuntime();

// 轮询登录会话状态（350ms）；watch 驱动，卸载时清理定时器
let pollTimer: ReturnType<typeof setInterval> | undefined;

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = undefined;
  }
}

function applyStatus(status: AuthLoginSessionStatus) {
  currentStep.value = stepIndex(status);
  verification.value = status.verification;
  if (status.state === "succeeded" && status.result) {
    state.value = "done";
    verification.value = null;
    emit("completed", status.result);
  } else if (status.state === "cancelled") {
    state.value = "idle";
    sessionId.value = null;
    currentStep.value = -1;
    verification.value = null;
    error.value = status.error ?? "登录已取消，可以重新开始。";
  } else if (status.state === "failed") {
    state.value = "error";
    sessionId.value = null;
    verification.value = null;
    error.value = status.error ?? "登录未完成，请重试。";
  }
}

async function poll() {
  if (!sessionId.value) return;
  try {
    applyStatus(await authApi.loginStatus(sessionId.value));
  } catch {
    stopPolling();
    state.value = "error";
    sessionId.value = null;
    verification.value = null;
    error.value = "无法查询登录状态，请重新开始登录。";
  }
}

watch([sessionId, state], () => {
  stopPolling();
  if (sessionId.value && state.value === "running") {
    void poll();
    pollTimer = setInterval(() => void poll(), 350);
  }
}, { immediate: true });

onBeforeUnmount(stopPolling);

async function login() {
  state.value = "running";
  currentStep.value = 0;
  error.value = null;
  try {
    if (!loginMethod.value) return;
    const session = await authApi.loginStart(props.provider.id, props.replaceAccountId, loginMethod.value);
    sessionId.value = session.sessionId;
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "无法启动登录，请重试。";
    state.value = "error";
    error.value = message;
  }
}

async function cancel() {
  const activeSession = sessionId.value;
  // Return to a retryable state immediately; the server tombstone prevents a
  // late callback from persisting credentials after this request.
  state.value = "idle";
  sessionId.value = null;
  currentStep.value = -1;
  verification.value = null;
  error.value = "登录已取消，可以重新开始。";
  if (activeSession) {
    try {
      const status = await authApi.loginCancel(activeSession);
      // Once the commit gate has opened, cancellation cannot honestly claim
      // that no account will be written. Resume status tracking instead.
      if (status.state === "saving" || status.state === "syncing") {
        sessionId.value = activeSession;
        state.value = "running";
        error.value = "账号正在保存，无法安全取消；请等待当前操作完成。";
      }
    } catch {
      error.value = "取消请求未确认，请稍后重新打开登录窗口。";
    }
  }
}

async function copyUserCode() {
  if (!verification.value) return;
  try {
    await navigator.clipboard.writeText(verification.value.userCode);
    copied.value = true;
    setTimeout(() => (copied.value = false), 1500);
  } catch {
    /* clipboard unavailable */
  }
}

function reopenBrowser() {
  if (verification.value) {
    window.open(verification.value.url, "_blank", "noopener,noreferrer");
  }
}

function onHeaderClose() {
  if (state.value === "running") void cancel();
  else emit("close");
}
</script>

<template>
  <Teleport to="body">
    <div class="mask" role="dialog" aria-modal="true" aria-label="登录账号">
      <div class="panel">
        <div class="head">
          <div>
            <h2 class="title">登录 {{ provider.displayName }} 账号</h2>
            <p class="sub">
              {{ isDevice ? "设备码授权 · 浏览器确认 · 消耗订阅额度" : provider.id === "gemini" ? "Antigravity OAuth · 本机回调 · 消耗订阅额度" : "浏览器 OAuth 授权 · PKCE · 消耗订阅额度" }}
            </p>
          </div>
          <button
            type="button"
            class="close-btn"
            :disabled="state === 'running' && !isDevice"
            aria-label="关闭登录弹窗"
            @click="onHeaderClose"
          >
            <X :size="18" />
          </button>
        </div>

        <!-- 登录方式选择（多方式提供商） -->
        <div v-if="needsChoice && !loginMethod" class="choice">
          <p class="choice-title">选择登录方式</p>
          <button
            type="button"
            :disabled="!isDesktop"
            class="choice-btn"
            @click="loginMethod = 'browser_callback'"
          >
            <span class="choice-name">浏览器 OAuth</span>
            <span class="choice-desc">{{ isDesktop ? "通过本机 localhost 回调完成授权" : "仅桌面端支持 localhost 回调" }}</span>
          </button>
          <button type="button" class="choice-btn" @click="loginMethod = 'device_code'">
            <span class="choice-name">设备代码授权（Device Code）</span>
            <span class="choice-desc">在任意设备打开授权页并输入一次性代码，适用于 Web / Docker</span>
          </button>
          <p v-if="provider.id === 'codex'" class="choice-tip">
            首次使用前，请登录 ChatGPT Web，依次进入“设置 → 账户 → 安全与登录”，打开“为 Codex 启用设备代码授权”。
          </p>
        </div>

        <template v-if="loginMethod">
          <!-- 步骤列表 -->
          <ol class="steps" aria-label="登录步骤">
            <li
              v-for="(step, index) in steps"
              :key="step"
              class="step"
            >
              <span
                class="step-dot"
                :class="{ done: state === 'done' || index < currentStep, active: state === 'running' && index === currentStep }"
              >
                <Check v-if="state === 'done' || index < currentStep" :size="14" />
                <Loader2 v-else-if="state === 'running' && index === currentStep" :size="14" class="spin" />
                <template v-else>{{ index + 1 }}</template>
              </span>
              <span :class="state === 'running' && index === currentStep ? 'step-active' : 'step-idle'">{{ step }}</span>
            </li>
          </ol>

          <!-- 设备码验证信息 -->
          <div
            v-if="isDevice && verification && state === 'running' && provider.id !== 'workbuddy' && provider.id !== 'qoder'"
            class="verify-box"
          >
            <div class="verify-code-row">
              <div>
                <p class="verify-label">授权码（请勿发送给他人）</p>
                <p class="verify-code">{{ verification.userCode }}</p>
              </div>
              <button type="button" class="verify-btn" @click="copyUserCode">
                <Check v-if="copied" :size="14" />
                <Copy v-else :size="14" />{{ copied ? "已复制" : "复制授权码" }}
              </button>
            </div>
            <div class="verify-url-row">
              <p class="verify-label">授权地址</p>
              <p class="verify-url">{{ verification.url }}</p>
            </div>
            <button type="button" class="verify-btn wide" @click="reopenBrowser">
              <RefreshCw :size="14" />重新打开授权页
            </button>
            <p v-if="verification.expiresAt" class="verify-expire">
              授权码有效期至 {{ new Date(verification.expiresAt).toLocaleString("zh-CN") }}
            </p>
          </div>

          <!-- workbuddy / qoder 无授权码，仅授权地址 -->
          <div
            v-if="isDevice && verification && state === 'running' && (provider.id === 'workbuddy' || provider.id === 'qoder')"
            class="verify-box"
          >
            <div class="verify-url-row">
              <p class="verify-label">授权地址</p>
              <p class="verify-url">{{ verification.url }}</p>
            </div>
            <p class="verify-hint">
              {{ provider.id === "qoder"
                ? "点击授权地址在浏览器完成 Qoder 登录；完成后本页会自动继续。"
                : "登录成功后请先停留在 WorkBuddy 成功页；若它跳到桌面端，点“重新打开授权页”再完成一次。" }}
            </p>
            <button type="button" class="verify-btn wide" @click="reopenBrowser">
              <RefreshCw :size="14" />重新打开授权页
            </button>
          </div>

          <p v-if="state === 'running' && !isDevice" class="browser-tip">
            <ExternalLink :size="15" />已在浏览器打开授权页，请完成授权；回调后应用会继续交换令牌和保存账号
          </p>
          <p v-if="error" class="error" role="alert"><CircleAlert :size="15" />{{ error }}</p>
          <p v-if="state === 'done'" class="done-tip">账号已保存。{{ currentStep === 5 ? "模型同步已完成。" : "" }}</p>
        </template>

        <p v-if="error && isDevice && provider.id === 'codex'" class="codex-hint">
          请登录 ChatGPT Web，进入“设置 → 账户 → 安全与登录”，确认已打开“为 Codex 启用设备代码授权”。Workspace 用户可能还需联系管理员开启权限；也可改用 auth.json 导入。
        </p>

        <div class="actions">
          <el-button v-if="state === 'running'" @click="cancel">取消登录</el-button>
          <el-button v-else-if="state !== 'done'" @click="emit('close')">取消</el-button>
          <el-button v-if="state === 'done'" type="primary" @click="emit('close')">完成</el-button>
          <el-button
            v-else
            type="primary"
            :disabled="state === 'running' || !loginMethod"
            @click="login"
          >
            {{ state === "running" ? "登录中…" : "开始登录" }}
          </el-button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.mask {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(0, 0, 0, 0.35);
}
.panel {
  width: 100%;
  max-width: 512px;
  border-radius: 24px;
  background: var(--app-surface);
  padding: 24px;
  box-shadow: 0 25px 50px rgba(0, 0, 0, 0.25);
}
.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
}
.title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.sub {
  margin: 4px 0 0;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.close-btn {
  display: flex;
  border: none;
  background: none;
  border-radius: 8px;
  padding: 4px;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  &:hover:not(:disabled) { background: var(--el-fill-color); }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
}

.choice {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 20px;
}
.choice-title {
  margin: 0;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.choice-btn {
  width: 100%;
  border-radius: 12px;
  border: 1px solid var(--el-border-color);
  background: transparent;
  padding: 16px;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s ease;
  &:hover:not(:disabled) { background: var(--el-fill-color-light); }
  &:disabled { cursor: not-allowed; opacity: 0.55; }
}
.choice-name {
  display: block;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.choice-desc {
  display: block;
  margin-top: 4px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.choice-tip {
  margin: 0;
  border-radius: 12px;
  background: var(--el-color-primary-light-9);
  padding: 10px 12px;
  font-size: 12px;
  line-height: 20px;
  color: var(--el-color-primary);
}

.steps {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 20px 0 0;
  padding: 0;
  list-style: none;
}
.step {
  display: flex;
  align-items: center;
  gap: 12px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-light);
  padding: 10px 12px;
  font-size: 14px;
}
.step-dot {
  display: flex;
  height: 24px;
  width: 24px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  background: var(--app-surface);
  color: var(--el-text-color-secondary);
  &.done {
    background: var(--el-color-success);
    color: #fff;
  }
  &.active {
    background: var(--el-color-primary);
    color: #fff;
  }
}
.step-active {
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.step-idle { color: var(--el-text-color-secondary); }

.verify-box {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 16px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-light);
  padding: 16px;
}
.verify-code-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.verify-label {
  margin: 0;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
}
.verify-code {
  margin: 4px 0 0;
  font-family: ui-monospace, monospace;
  font-size: 24px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: var(--el-text-color-primary);
}
.verify-url-row { display: flex; flex-direction: column; gap: 6px; }
.verify-url {
  margin: 0;
  word-break: break-all;
  font-family: ui-monospace, monospace;
  font-size: 12px;
  color: var(--el-color-primary);
}
.verify-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  border: 1px solid var(--el-border-color);
  border-radius: 8px;
  background: transparent;
  padding: 8px 8px;
  font-size: 12px;
  cursor: pointer;
  color: var(--el-text-color-regular);
  transition: background-color 0.15s ease;
  &:hover { background: var(--el-fill-color-light); }
  &.wide { width: 100%; }
}
.verify-expire {
  margin: 0;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}
.verify-hint {
  margin: 0;
  font-size: 12px;
  line-height: 20px;
  color: var(--el-text-color-secondary);
}

.browser-tip {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 16px 0 0;
  border-radius: 12px;
  background: var(--el-color-primary-light-9);
  padding: 10px 12px;
  font-size: 14px;
  color: var(--el-color-primary);
}
.error {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 16px 0 0;
  border-radius: 12px;
  background: var(--el-color-danger-light-9);
  padding: 10px 12px;
  font-size: 14px;
  color: var(--el-color-danger);
}
.done-tip {
  margin: 16px 0 0;
  border-radius: 12px;
  background: var(--el-color-success-light-9);
  padding: 10px 12px;
  font-size: 14px;
  color: var(--el-color-success);
}
.codex-hint {
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 20px;
  color: var(--el-text-color-secondary);
}
.actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 24px;
}

.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
