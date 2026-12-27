<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import {
  Check, Download, Edit3, Gauge, KeyRound, Loader2, Power, RefreshCw, RotateCw, Trash2, X,
} from "lucide-vue-next";
import type { AuthAccount } from "../../types";
import MappingChips from "../MappingChips.vue";
import QuotaBlock from "./QuotaBlock.vue";
import ResetCreditIcon from "./ResetCreditIcon.vue";

const props = defineProps<{
  account: AuthAccount;
  pending: boolean;
  quotaPending: boolean;
}>();

const emit = defineEmits<{
  edit: [];
  toggle: [];
  remove: [];
  refresh: [];
  refreshQuota: [];
  sync: [];
  export: [];
  relogin: [];
  toggleMapping: [from: string, to: string, currentlyOff: boolean];
  reset: [];
}>();

const invalid = computed(() => props.account.status === "invalid");
const disabled = computed(() => props.account.disabled);
const isKimi = computed(() => props.account.provider === "kimi");
const isGrok = computed(() => props.account.provider === "grok");
const isCodex = computed(() => props.account.provider === "codex");
const isGemini = computed(() => props.account.provider === "gemini");
const canExport = isCodex;
const canQuota = computed(() => isCodex.value || isGemini.value);

const showModels = ref(false);

const markIcon = computed(() =>
  isKimi.value ? "☾" : isGemini.value ? "G" : isGrok.value ? "✦" : "⌘",
);

function formatTime(value: string | null) {
  if (!value) return "未同步";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "未知"
    : date.toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function accountStatus(account: AuthAccount) {
  if (account.status === "invalid") return { label: "已失效", cls: "status-invalid" };
  if (account.disabled) return { label: "已停用", cls: "status-off" };
  if (account.quota?.exceeded) return { label: "已踢出路由", cls: "status-quota" };
  return { label: "正常", cls: "status-ok" };
}

// Stable, non-secret invalidation reasons → user-facing explanation.
const INVALIDATION_MESSAGES: Record<string, string> = {
  payment_required: "订阅未激活或权益无法验证（Kimi 侧返回 402）。请先在 Kimi 确认订阅生效，再重新登录或同步模型。",
  permission_denied: "账号没有调用权限（服务商返回 403）。请确认已开通对应服务，或重新登录。",
  quota_exhausted: "额度已用尽或触发限流（服务商返回 429）。请稍后重试，或检查账号配额。",
  validation_required: "账号需要先完成服务商验证才能使用。请按登录提示打开验证链接后，再重新登录。",
};

function invalidationText(reason: string | null): string {
  if (reason && INVALIDATION_MESSAGES[reason]) return INVALIDATION_MESSAGES[reason];
  return "自动刷新未成功；重新登录后才能恢复为路由候选。";
}

const subtitle = computed(() =>
  props.account.email || (props.account.account_id === "unknown" ? "" : props.account.account_id),
);

// ModelsPopup ESC 关闭
function onKey(e: KeyboardEvent) {
  if (e.key === "Escape") showModels.value = false;
}
onMounted(() => window.addEventListener("keydown", onKey));
onBeforeUnmount(() => window.removeEventListener("keydown", onKey));

// ModelChip：点击复制模型 id
const copiedId = ref<string | null>(null);
let copiedTimer: ReturnType<typeof setTimeout> | undefined;
async function copyModel(id: string) {
  try {
    await navigator.clipboard.writeText(id);
    copiedId.value = id;
    clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => (copiedId.value = null), 1200);
  } catch {
    /* 剪贴板不可用 */
  }
}
onBeforeUnmount(() => clearTimeout(copiedTimer));
</script>

<template>
  <article class="card" :class="{ muted: disabled }" :aria-label="`${account.label} 认证账号`">
    <header class="head">
      <div class="mark" :class="{ off: disabled }">{{ markIcon }}</div>
      <div class="head-main">
        <h2 class="label">{{ account.label }}</h2>
        <p v-if="subtitle" class="subtitle">{{ subtitle }}</p>
        <div class="meta-line">
          <span class="meta-item">状态 <span class="status-pill" :class="accountStatus(account).cls"><span class="status-dot" :class="accountStatus(account).cls" />{{ accountStatus(account).label }}</span></span>
          <span v-if="account.plan_type" class="meta-item">账号类型 <span class="plan-pill">{{ account.plan_type }}</span></span>
        </div>
      </div>
      <div class="head-actions">
        <button type="button" :disabled="pending" aria-label="编辑账号" class="icon-btn" @click="emit('edit')">
          <Edit3 :size="16" />
        </button>
        <button
          type="button"
          :disabled="pending"
          :aria-label="disabled ? '启用账号' : '停用账号'"
          class="icon-btn toggle"
          :class="disabled ? 'to-enable' : 'to-disable'"
          @click="emit('toggle')"
        >
          <Power :size="16" />
        </button>
        <button type="button" :disabled="pending" aria-label="删除账号" class="icon-btn danger" @click="emit('remove')">
          <Trash2 :size="16" />
        </button>
      </div>
    </header>

    <div class="quota-area">
      <div v-if="invalid" class="invalid-box">
        <p class="invalid-title">令牌已失效 · 需重新登录</p>
        <p class="invalid-desc">{{ invalidationText(account.invalidation_reason) }}</p>
      </div>
      <QuotaBlock v-else-if="account.quota && canQuota" :quota="account.quota" :model-quotas="isGemini" />
      <p v-if="!invalid && isGemini && account.project_id" class="gcp-line">GCP 项目 {{ account.project_id }}</p>
    </div>

    <section class="models">
      <div class="models-head">
        <p class="models-title">◎ 可用模型</p>
        <span class="models-hint">登录/12h 自动同步 · 全量支持</span>
      </div>
      <div class="chips">
        <button
          v-for="model in account.models.slice(0, 4)"
          :key="model.id"
          type="button"
          class="chip"
          :title="model.id"
          :aria-label="`复制模型 id ${model.id}`"
          @click="copyModel(model.id)"
        >
          <span class="chip-text">{{ model.id }}</span>
          <Check v-if="copiedId === model.id" :size="11" class="chip-check" />
        </button>
        <button v-if="account.models.length > 4" type="button" class="chip" aria-label="查看全部模型" @click="showModels = true">
          +{{ account.models.length - 4 }}
        </button>
        <span v-if="account.models.length === 0" class="no-models">尚无模型快照，不参与路由</span>
      </div>
      <div v-if="account.model_mapping && Object.keys(account.model_mapping).length > 0" class="mapping">
        <p class="mapping-title">映射模型</p>
        <MappingChips
          :mapping="account.model_mapping"
          :disabled-pairs="account.model_mapping_disabled"
          :on-toggle="(from, to, currentlyOff) => emit('toggleMapping', from, to, currentlyOff)"
        />
      </div>
    </section>

    <div class="foot-pills">
      <span class="pill">优先级 {{ account.priority }} · 权重 {{ account.weight }}</span>
      <span class="pill">同步于 {{ formatTime(account.last_models_sync_at) }}</span>
      <span class="pill">刷新 {{ formatTime(account.last_refreshed_at) }}</span>
    </div>

    <div class="btn-grid" :class="canExport || canQuota ? 'wide' : ''">
      <button v-if="invalid" type="button" :disabled="pending" class="btn primary span-full" @click="emit('relogin')">
        <KeyRound :size="15" />重新登录
      </button>
      <button v-if="isCodex && !invalid && !disabled" type="button" :disabled="pending" class="btn reset" @click="emit('reset')">
        <ResetCreditIcon :size="15" />重置额度
      </button>
      <button v-if="canQuota" type="button" :disabled="pending" class="btn" @click="emit('refreshQuota')">
        <Loader2 v-if="quotaPending" :size="14" class="spin shrink" />
        <Gauge v-else :size="14" class="shrink" />刷新额度
      </button>
      <button type="button" :disabled="pending" class="btn" @click="emit('refresh')">
        <Loader2 v-if="pending && !quotaPending" :size="14" class="spin shrink" />
        <RefreshCw v-else :size="14" class="shrink" />刷新令牌
      </button>
      <button type="button" :disabled="pending" class="btn" @click="emit('sync')">
        <RotateCw :size="14" class="shrink" />同步模型
      </button>
      <button v-if="canExport" type="button" :disabled="pending" class="btn" @click="emit('export')">
        <Download :size="14" class="shrink" />导出 JSON
      </button>
    </div>

    <!-- 全部模型弹窗 -->
    <Teleport v-if="showModels" to="body">
      <div class="popup-mask" role="dialog" aria-modal="true" aria-label="全部模型" @click="showModels = false">
        <div class="popup" @click.stop>
          <div class="popup-head">
            <h2 class="popup-title">全部模型 ({{ account.models.length }})</h2>
            <button type="button" aria-label="关闭全部模型弹窗" class="popup-close" @click="showModels = false">
              <X :size="18" />
            </button>
          </div>
          <div class="popup-list">
            <button
              v-for="model in account.models"
              :key="model.id"
              type="button"
              class="chip full"
              :title="model.id"
              @click="copyModel(model.id)"
            >
              <span class="chip-text">{{ model.id }}</span>
              <Check v-if="copiedId === model.id" :size="11" class="chip-check" />
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </article>
</template>

<style scoped lang="scss">
.card {
  border-radius: 12px;
  background: var(--app-surface);
  padding: 20px;
  transition: box-shadow 0.2s ease;
  &:hover { box-shadow: 0 2px 10px rgba(15, 23, 42, 0.08); }
  &.muted {
    opacity: 0.65;
    filter: saturate(0.5);
    box-shadow: none;
    &:hover { box-shadow: none; }
  }
}
.head {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}
.mark {
  display: flex;
  height: 44px;
  width: 44px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  font-size: 18px;
  font-weight: 700;
  color: #fff;
  background: var(--el-color-success);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
  &.off { background: var(--el-text-color-disabled); }
}
.head-main {
  min-width: 0;
  flex: 1;
}
.label {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 16px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.subtitle {
  margin: 4px 0 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.meta-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}
.meta-item { display: inline-flex; align-items: center; gap: 4px; }
.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 600;
  &.status-ok { background: var(--el-color-success-light-9); color: var(--el-color-success); }
  &.status-invalid { background: var(--el-color-danger-light-9); color: var(--el-color-danger); }
  &.status-off { background: var(--el-fill-color); color: var(--el-text-color-secondary); }
  &.status-quota { background: var(--el-color-warning-light-8); color: var(--el-color-warning); }
}
.status-dot {
  height: 6px;
  width: 6px;
  border-radius: 999px;
  &.status-ok { background: var(--el-color-success); }
  &.status-invalid { background: var(--el-color-danger); }
  &.status-off { background: var(--el-text-color-disabled); }
  &.status-quota { background: var(--el-color-warning); }
}
.plan-pill {
  border-radius: 999px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color);
  padding: 2px 8px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}
.head-actions {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 4px;
}
.icon-btn {
  display: flex;
  border: none;
  background: none;
  border-radius: 8px;
  padding: 6px;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  transition: background-color 0.15s ease;
  &:hover:not(:disabled) { background: var(--el-fill-color); }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
  &.danger { color: var(--el-color-danger); &:hover:not(:disabled) { background: var(--el-color-danger-light-9); } }
  &.toggle.to-enable { color: var(--el-color-success); border: 1px solid var(--el-color-success-light-5); background: var(--el-color-success-light-9); }
  &.toggle.to-disable { color: var(--el-color-warning); border: 1px solid var(--el-color-warning-light-5); background: var(--el-color-warning-light-9); }
}

.quota-area {
  margin-top: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  border-top: 1px solid var(--el-border-color-lighter);
  border-bottom: 1px solid var(--el-border-color-lighter);
  padding: 16px 0;
}
.invalid-box {
  border-radius: 12px;
  border: 1px solid var(--el-color-danger-light-5);
  background: var(--el-color-danger-light-9);
  padding: 12px;
  font-size: 14px;
}
.invalid-title {
  margin: 0;
  font-weight: 600;
  color: var(--el-color-danger);
}
.invalid-desc {
  margin: 4px 0 0;
  font-size: 12px;
  line-height: 20px;
  color: var(--el-text-color-secondary);
}
.gcp-line {
  margin: 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.models-title {
  margin: 0;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.models-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.models-hint {
  font-size: 11px;
  color: var(--el-text-color-secondary);
}
.chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 10rem;
  appearance: none;
  border: none;
  border-radius: 999px;
  background: var(--el-fill-color);
  padding: 4px 8px;
  font-size: 11px;
  font-weight: 400;
  line-height: 14px;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover { background: var(--el-fill-color-dark); color: var(--el-text-color-primary); }
  &.full { max-width: 100%; }
}
.chip-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.chip-check { flex-shrink: 0; color: var(--el-color-success); }
.no-models {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.mapping {
  margin-top: 8px;
}
.mapping-title {
  margin: 0 0 4px;
  font-size: 11px;
  font-weight: 600;
  color: var(--el-text-color-secondary);
}

.foot-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 16px;
}
.pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  background: var(--el-fill-color);
  padding: 4px 8px;
  font-size: 11px;
  font-weight: 400;
  line-height: 14px;
  color: var(--el-text-color-secondary);
}

.btn-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-top: 16px;
  border-top: 1px solid var(--el-border-color-lighter);
  padding-top: 16px;
  &.wide {
    @media (min-width: 640px) { grid-template-columns: repeat(5, 1fr); }
  }
}
.span-full { grid-column: 1 / -1; }
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  border: 1px solid var(--el-border-color);
  border-radius: 8px;
  background: var(--app-surface);
  padding: 8px 6px;
  font-size: 12px;
  color: var(--el-text-color-regular);
  cursor: pointer;
  transition: background-color 0.15s ease;
  &:hover:not(:disabled) { background: var(--el-fill-color-light); }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
  &.primary {
    border-color: var(--el-color-primary);
    background: var(--el-color-primary);
    color: #fff;
    &:hover:not(:disabled) { background: var(--el-color-primary-dark-2); }
  }
  &.reset { background: var(--app-surface); }
}
.shrink { flex-shrink: 0; }

.popup-mask {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(0, 0, 0, 0.35);
}
.popup {
  width: 100%;
  max-width: 448px;
  border-radius: 14px;
  background: var(--app-surface);
  padding: 24px;
  box-shadow: var(--app-pop-shadow);
}
.popup-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.popup-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.popup-close {
  display: flex;
  border: none;
  background: none;
  border-radius: 8px;
  padding: 4px;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  &:hover { background: var(--el-fill-color); }
}
.popup-list {
  display: flex;
  max-height: 60vh;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 16px;
  overflow-y: auto;
}

.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
