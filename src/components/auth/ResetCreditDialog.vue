<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { AlertCircle, Check, ExternalLink, Info, Loader2, X } from "lucide-vue-next";
import type {
  AuthAccount, AuthResetCredit, AuthResetCreditsSnapshot, AuthResetOperationResult,
} from "../../types";
import OpenAIIcon from "./OpenAIIcon.vue";
import ResetCreditIcon from "./ResetCreditIcon.vue";

type Step = "select" | "success" | "error";
type OperationStatus = "idle" | "pending" | "unknown" | "completed" | "failed";

const props = defineProps<{
  account: AuthAccount;
  listCredits: (id: string) => Promise<AuthResetCreditsSnapshot>;
  consumeCredit: (id: string, creditId: string, operationId: string) => Promise<AuthResetOperationResult>;
}>();

const emit = defineEmits<{
  close: [];
  completed: [];
}>();

const step = ref<Step>("select");
const snapshot = ref<AuthResetCreditsSnapshot | null>(null);
const selectedId = ref<string | null>(null);
const result = ref<AuthResetOperationResult | null>(null);
const loading = ref(true);
const consuming = ref(false);
const operationId = ref<string | null>(null);
const operationStatus = ref<OperationStatus>("idle");
const error = ref<string | null>(null);
const errorStage = ref<"list" | "consume" | null>(null);
const dialogEl = ref<HTMLElement | null>(null);
const submitLocked = { locked: false };

function createOperationId() {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === "function") return cryptoApi.randomUUID();

  // Tauri/WebView 老版本可能没有 randomUUID，但后端要求 UUID 格式。
  const bytes = new Uint8Array(16);
  if (typeof cryptoApi?.getRandomValues === "function") {
    cryptoApi.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function creditTime(value: string | null) {
  if (!value) return "未提供";
  const numeric = Number(value);
  const date = new Date(Number.isFinite(numeric) && /^\d+$/.test(value) ? numeric * 1000 : value);
  return Number.isNaN(date.getTime()) ? "未知" : date.toLocaleString("zh-CN", { hour12: false });
}

function availableCredit(credit: AuthResetCredit) {
  if (credit.status.toLowerCase() !== "available" || credit.resetType !== "codex_rate_limits") return false;
  if (!credit.expiresAt) return true;
  const numeric = Number(credit.expiresAt);
  const timestamp = Number.isFinite(numeric) && /^\d+$/.test(credit.expiresAt) ? numeric * 1000 : Date.parse(credit.expiresAt);
  return Number.isFinite(timestamp) && timestamp > Date.now();
}

function outcomeText(code: string | null) {
  if (code === "nothing_to_reset") return "当前账号没有可重置的额度窗口。";
  if (code === "no_credit") return "这张重置卡已不可用，请查看官方用量页。";
  if (code === "already_redeemed") return "该重置卡已经使用过，额度状态已重新读取。";
  return "重置卡消费没有完成，请打开官方用量页核对。";
}

// 加载重置卡列表
let loadDisposed = false;
loading.value = true;
props
  .listCredits(props.account.id)
  .then((value) => {
    if (!loadDisposed) {
      snapshot.value = value;
      selectedId.value = value.credits.find(availableCredit)?.id ?? null;
    }
  })
  .catch((reason) => {
    if (!loadDisposed) {
      errorStage.value = "list";
      error.value = typeof reason === "string" ? reason : "重置卡查询失败，请打开官方用量页核对。";
      step.value = "error";
    }
  })
  .finally(() => {
    if (!loadDisposed) loading.value = false;
  });

// 焦点管理：挂载聚焦弹窗、卸载恢复；Tab 循环陷阱 + ESC 关闭
let previousFocus: HTMLElement | null = null;

function onKeyDown(event: KeyboardEvent) {
  if (event.key === "Escape" && !consuming.value) close();
  if (event.key !== "Tab") return;
  const focusables = dialogEl.value?.querySelectorAll<HTMLElement>("button:not([disabled]), a[href]");
  if (!focusables?.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

onMounted(() => {
  previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  dialogEl.value?.focus();
  window.addEventListener("keydown", onKeyDown);
});
onBeforeUnmount(() => {
  loadDisposed = true;
  window.removeEventListener("keydown", onKeyDown);
  previousFocus?.focus();
});

const credits = computed(() => snapshot.value?.credits ?? []);
const availableCredits = computed(() => credits.value.filter(availableCredit));
const selected = computed(() => availableCredits.value.find((credit) => credit.id === selectedId.value) ?? null);
const accountName = computed(() => props.account.email || props.account.label || props.account.account_id);

function close() {
  if (!consuming.value) emit("close");
}

async function confirm() {
  if (!selected.value || submitLocked.locked) return;
  const currentOperationId = operationId.value ?? createOperationId();
  submitLocked.locked = true;
  operationId.value = currentOperationId;
  operationStatus.value = "pending";
  consuming.value = true;
  error.value = null;
  try {
    const next = await props.consumeCredit(props.account.id, selected.value.id, currentOperationId);
    result.value = next;
    if (next.code === "reset" || next.code === "already_redeemed") {
      operationStatus.value = "completed";
      step.value = "success";
      try {
        emit("completed");
      } catch {
        /* 已确认的上游结果不因页面刷新失败而改写。 */
      }
    } else {
      operationStatus.value = "failed";
      errorStage.value = "consume";
      step.value = "error";
    }
  } catch (reason) {
    // 请求可能已经到达上游，未知结果禁止在当前任务中重新生成幂等键或重发。
    operationStatus.value = "unknown";
    errorStage.value = "consume";
    error.value =
      typeof reason === "string"
        ? reason
        : "重置请求结果未知，当前任务已停止，请稍后查看官方用量页，不要重复提交。";
    step.value = "error";
  } finally {
    consuming.value = false;
  }
}

function isMonthly(credit: AuthResetCredit) {
  return /month|月/i.test(`${credit.title ?? ""} ${credit.description ?? ""}`);
}
</script>

<template>
  <Teleport to="body">
    <div class="mask" @mousedown="(event) => { if (event.target === event.currentTarget) close(); }">
      <div
        ref="dialogEl"
        class="panel"
        tabindex="-1"
        role="dialog"
        aria-modal="true"
        aria-label="重置卡"
      >
        <div class="scroll-area">
          <!-- ── 选择重置卡 ── -->
          <template v-if="step === 'select'">
            <header class="select-head">
              <div class="mark-box"><ResetCreditIcon :size="44" /></div>
              <div class="head-text">
                <h2 class="title">选择重置卡</h2>
                <p class="account">账号：{{ accountName }}</p>
                <p class="lead">从该账号下的可用重置卡中选择一张使用，重置 Codex 使用额度。</p>
              </div>
              <button type="button" class="close-btn" :disabled="consuming" aria-label="关闭重置卡弹窗" @click="close">
                <X :size="23" />
              </button>
            </header>

            <section class="list-section" aria-label="重置卡列表">
              <div class="list-head">
                <h3 class="list-title">可用的重置卡</h3>
                <span class="total-tag">共 {{ credits.length }} 张</span>
              </div>

              <div v-if="loading" class="loading" role="status">
                <Loader2 :size="18" class="spin" />正在查询重置卡…
              </div>
              <div v-else-if="availableCredits.length === 0" class="empty">
                当前没有可用的重置卡。
                <a
                  v-if="snapshot?.fallbackUrl"
                  class="fallback-link"
                  :href="snapshot.fallbackUrl"
                  target="_blank"
                  rel="noreferrer"
                >打开官方用量页<ExternalLink :size="14" /></a>
              </div>
              <div v-else class="cards">
                <button
                  v-for="credit in availableCredits"
                  :key="credit.id"
                  type="button"
                  class="credit-card"
                  :class="{ checked: selected?.id === credit.id }"
                  :disabled="consuming"
                  :aria-pressed="selected?.id === credit.id"
                  @click="selectedId = credit.id"
                >
                  <span class="credit-mark" aria-hidden="true"><OpenAIIcon :size="43" /></span>
                  <span class="credit-info">
                    <span class="credit-title">{{ credit.title || "Codex Full Reset" }}</span>
                    <span class="credit-desc">{{ credit.description || "适用于 Codex · 重置一次使用额度" }}</span>
                    <span class="credit-tag">{{ isMonthly(credit) ? "月度" : "Codex" }}</span>
                  </span>
                  <span class="credit-meta">
                    <span class="meta-line">{{ credit.expiresAt ? `${creditTime(credit.expiresAt)} 过期` : "长期有效" }}</span>
                    <span class="meta-line">剩余 1 次</span>
                  </span>
                  <span class="radio" :class="{ checked: selected?.id === credit.id }">
                    <span v-if="selected?.id === credit.id" class="radio-dot" />
                  </span>
                </button>
              </div>
            </section>

            <footer class="footer">
              <div class="tips">
                <Info :size="21" class="tips-icon" />
                <div>
                  <p>1. 使用后将立即重置该账号的 Codex 使用额度。</p>
                  <p>2. 每张重置卡仅可使用一次，请在确认后操作。</p>
                </div>
              </div>
              <div class="footer-actions">
                <el-button :disabled="consuming" @click="close">取消</el-button>
                <el-button type="primary" :loading="consuming" :disabled="!selected || loading" @click="confirm">
                  <ResetCreditIcon v-if="!consuming" :size="19" />确认使用
                </el-button>
              </div>
            </footer>
          </template>

          <!-- ── 结果态（成功 / 失败） ── -->
          <template v-else>
            <header class="result-head">
              <button type="button" class="close-btn" aria-label="关闭重置卡弹窗" @click="close">
                <X :size="23" />
              </button>
            </header>

            <div v-if="step === 'success' && result" class="result-body">
              <div class="result-icon success"><Check :size="38" /></div>
              <h2 class="result-title">额度已重置</h2>
              <p class="result-desc">{{ accountName }} 可以继续使用 Codex。</p>
              <p v-if="operationId" class="task-line">任务状态：已完成 · {{ operationId.slice(0, 8) }}</p>
              <p v-if="result.quotaRefreshStatus === 'failed'" class="refresh-warn">
                额度回读暂未完成，可稍后点击“刷新额度”。
              </p>
              <el-button type="primary" class="result-btn" @click="close">我知道了</el-button>
            </div>

            <div v-if="step === 'error'" class="result-body">
              <div class="result-icon warn"><AlertCircle :size="36" /></div>
              <h2 class="result-title">
                {{ result ? outcomeText(result.code) : errorStage === "list" ? "重置卡查询失败" : "重置未完成" }}
              </h2>
              <p class="result-desc block">{{ error || outcomeText(result?.code ?? null) }}</p>
              <p v-if="operationId && errorStage === 'consume'" class="task-line">
                任务状态：{{ operationStatus === "unknown" ? "结果未知，已停止重复提交" : "未完成" }} · {{ operationId.slice(0, 8) }}
              </p>
              <a
                v-if="result?.fallbackUrl || snapshot?.fallbackUrl"
                class="fallback-link big"
                :href="result?.fallbackUrl || snapshot?.fallbackUrl"
                target="_blank"
                rel="noreferrer"
              >打开官方用量页<ExternalLink :size="15" /></a>
              <div class="result-close">
                <el-button @click="close">关闭</el-button>
              </div>
            </div>
          </template>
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
  padding: 12px;
  background: color-mix(in srgb, var(--app-bg) 55%, transparent);
  backdrop-filter: blur(2px);
  @media (min-width: 1024px) {
    justify-content: flex-end;
    padding: 32px;
  }
}
.panel {
  display: flex;
  max-height: calc(100vh - 24px);
  width: 100%;
  max-width: 780px;
  flex-direction: column;
  overflow: hidden;
  border-radius: 14px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  color: var(--el-text-color-primary);
  box-shadow: var(--app-pop-shadow);
  outline: none;
  @media (min-width: 1024px) { max-height: calc(100vh - 64px); }
}
.scroll-area {
  overflow-y: auto;
  padding: 24px;
  @media (min-width: 640px) { padding: 32px; }
}
.select-head {
  display: flex;
  align-items: flex-start;
  gap: 16px;
}
.mark-box {
  display: flex;
  height: 86px;
  width: 86px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  border: 1px solid var(--el-border-color);
  background: var(--app-surface);
  color: var(--el-text-color-primary);
}
.head-text {
  min-width: 0;
  flex: 1;
}
.title {
  margin: 0;
  font-size: 24px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--el-text-color-primary);
}
.account {
  margin: 4px 0 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 16px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
}
.lead {
  margin: 12px 0 0;
  font-size: 14px;
  line-height: 24px;
  color: var(--el-text-color-secondary);
}
.close-btn {
  display: flex;
  height: 40px;
  width: 40px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border: none;
  background: none;
  border-radius: 8px;
  cursor: pointer;
  color: var(--el-text-color-placeholder);
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover:not(:disabled) { background: var(--el-fill-color-light); color: var(--el-text-color-primary); }
  &:disabled { opacity: 0.4; }
}

.list-section {
  margin-top: 36px;
}
.list-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
}
.list-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.total-tag {
  border-radius: 999px;
  background: var(--el-fill-color-light);
  padding: 4px 12px;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
}
.loading {
  display: flex;
  min-height: 160px;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.empty {
  border-radius: 12px;
  border: 1px dashed var(--el-border-color);
  padding: 32px 20px;
  text-align: center;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.fallback-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 8px;
  color: var(--el-color-primary);
  text-decoration: none;
  &:hover { text-decoration: underline; }
  &.big { margin-top: 16px; font-size: 14px; }
}
.cards {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.credit-card {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 16px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color);
  background: var(--app-surface);
  padding: 20px;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease, box-shadow 0.15s ease;
  &:hover:not(:disabled) { border-color: var(--el-color-primary-light-5); }
  &:disabled { cursor: default; }
  &.checked {
    border-color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
    box-shadow: var(--app-card-shadow);
  }
}
.credit-mark {
  display: flex;
  height: 72px;
  width: 72px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  background: linear-gradient(135deg, var(--el-color-primary-light-8), var(--el-color-primary-light-9));
  color: var(--el-color-primary);
}
.credit-info {
  min-width: 0;
  flex: 1;
}
.credit-title {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 16px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.credit-desc {
  display: block;
  margin-top: 4px;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.credit-tag {
  display: inline-flex;
  margin-top: 6px;
  border-radius: 6px;
  background: var(--el-color-primary-light-9);
  padding: 2px 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--el-color-primary);
}
.credit-meta {
  display: none;
  flex-shrink: 0;
  text-align: right;
  font-size: 14px;
  line-height: 24px;
  color: var(--el-text-color-secondary);
  @media (min-width: 640px) { display: block; }
}
.meta-line { display: block; }
.radio {
  display: flex;
  height: 28px;
  width: 28px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  border: 2px solid var(--el-border-color-darker);
  background: var(--app-surface);
  &.checked {
    border-color: var(--el-color-primary);
    background: var(--el-color-primary);
  }
}
.radio-dot {
  height: 10px;
  width: 10px;
  border-radius: 999px;
  background: #fff;
}

.footer {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-top: 32px;
  @media (min-width: 640px) {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }
}
.tips {
  display: flex;
  align-items: center;
  gap: 12px;
  border-radius: 12px;
  background: var(--el-color-primary-light-9);
  padding: 12px 16px;
  font-size: 12px;
  line-height: 20px;
  color: var(--el-text-color-secondary);
  p { margin: 0; }
}
.tips-icon {
  flex-shrink: 0;
  color: var(--el-color-primary);
}
.footer-actions {
  display: flex;
  flex-shrink: 0;
  justify-content: flex-end;
  gap: 12px;
}

.result-head {
  display: flex;
  justify-content: flex-end;
}
.result-body {
  padding: 0 16px 24px;
  text-align: center;
}
.result-icon {
  display: flex;
  height: 80px;
  width: 80px;
  margin: 0 auto;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  &.success {
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
  }
  &.warn {
    background: var(--el-color-warning-light-9);
    color: var(--el-color-warning);
  }
}
.result-title {
  margin: 20px 0 0;
  font-size: 24px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.result-desc {
  margin: 8px auto 0;
  max-width: 28rem;
  font-size: 14px;
  color: var(--el-text-color-secondary);
  &.block {
    margin-top: 12px;
    line-height: 24px;
  }
}
.task-line {
  margin: 8px 0 0;
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}
.refresh-warn {
  margin: 12px 0 0;
  font-size: 14px;
  color: var(--el-color-warning);
}
.result-btn { margin-top: 28px; }
.result-close { margin-top: 28px; }

.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
