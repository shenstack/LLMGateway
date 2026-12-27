<script setup lang="ts">
import { ref } from "vue";
import {
  ChevronDown, Download, Edit3, Gauge, GripVertical, KeyRound, Loader2,
  Power, RefreshCw, RotateCw, Trash2,
} from "lucide-vue-next";
import type { AuthAccount, AuthQuotaState, AuthQuotaWindow } from "../../types";
import { quotaDisplayState } from "./quotaDisplay";
import QuotaBlock from "./QuotaBlock.vue";
import MappingChips from "../MappingChips.vue";
import ResetCreditIcon from "./ResetCreditIcon.vue";

const WINDOW_MINUTES = {
  fiveHours: 5 * 60,
  week: 7 * 24 * 60,
  month: 30 * 24 * 60,
} as const;

const props = defineProps<{
  accounts: AuthAccount[];
  /** 正在执行互斥操作（刷新令牌/导入等）的账号 id；null 表示无 */
  pendingId?: string | null;
  /** 正在刷新额度的账号 id 集合 */
  quotaPendingIds?: string[];
  onReorder?: (orderedIds: string[]) => void;
}>();

const emit = defineEmits<{
  edit: [account: AuthAccount];
  toggle: [account: AuthAccount];
  remove: [account: AuthAccount];
  refresh: [account: AuthAccount];
  refreshQuota: [account: AuthAccount];
  sync: [account: AuthAccount];
  export: [account: AuthAccount];
  relogin: [account: AuthAccount];
  toggleMapping: [account: AuthAccount, from: string, to: string, currentlyOff: boolean];
  reset: [account: AuthAccount];
}>();

const expandedId = ref<string | null>(null);
const draggedId = ref<string | null>(null);
const dragOverId = ref<string | null>(null);

function isAvailable(account: AuthAccount) {
  return account.status !== "invalid" && !account.disabled && !account.quota?.exceeded;
}

function statusInfo(account: AuthAccount) {
  if (account.status === "invalid") return { label: "已失效", cls: "st-invalid" };
  if (account.disabled) return { label: "已停用", cls: "st-off" };
  if (account.quota?.exceeded) return { label: "额度耗尽", cls: "st-quota" };
  return { label: "正常", cls: "st-ok" };
}

function displayTime(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function hasWindowData(window: AuthQuotaWindow) {
  return (
    (window.used_percent != null && window.used_percent !== 0) ||
    (window.window_minutes != null && window.window_minutes !== 0) ||
    window.reset_at != null
  );
}

function getWindow(quota: AuthQuotaState | null, target: number) {
  if (!quota) return null;
  for (const limit of quota.limits) {
    for (const window of [limit.primary, limit.secondary]) {
      if (!window || !hasWindowData(window) || !window.window_minutes) continue;
      if (window.window_minutes >= target * 0.95 && window.window_minutes <= target * 1.05) {
        return window;
      }
    }
  }
  return null;
}

// ── 拖拽排序 ──
function onDragStart(e: DragEvent, id: string) {
  draggedId.value = id;
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", id);
  }
}

function onDragEnd() {
  draggedId.value = null;
  dragOverId.value = null;
}

function onDragOver(e: DragEvent, id: string) {
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
  if (id !== draggedId.value) dragOverId.value = id;
}

function onDrop(e: DragEvent, targetId: string) {
  e.preventDefault();
  const from = draggedId.value;
  if (!from || from === targetId || !props.onReorder) return;
  const fromIdx = props.accounts.findIndex((a) => a.id === from);
  const toIdx = props.accounts.findIndex((a) => a.id === targetId);
  if (fromIdx === -1 || toIdx === -1) return;
  const next = [...props.accounts];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  props.onReorder(next.map((a) => a.id));
  draggedId.value = null;
  dragOverId.value = null;
}

function toggleExpand(account: AuthAccount) {
  expandedId.value = expandedId.value === account.id ? null : account.id;
}

function quotaCellClass(usedPercent: number | null): string {
  const { tone } = quotaDisplayState(usedPercent);
  return tone === "destructive" ? "qc-danger" : tone === "warning" ? "qc-warning" : "qc-ok";
}

function cellState(window: AuthQuotaWindow) {
  return quotaDisplayState(window.used_percent);
}

function isPending(account: AuthAccount): boolean {
  return props.pendingId === account.id || (props.quotaPendingIds?.includes(account.id) ?? false);
}

function isQuotaPending(account: AuthAccount): boolean {
  return props.quotaPendingIds?.includes(account.id) ?? false;
}
</script>

<template>
  <div class="list">
    <div
      v-for="(account, index) in accounts"
      :key="account.id"
      class="row"
      :class="{
        dragging: draggedId === account.id,
        dragOver: dragOverId === account.id,
      }"
      :draggable="!!onReorder"
      @dragstart="onReorder && onDragStart($event, account.id)"
      @dragend="onDragEnd"
      @dragover="onDragOver($event, account.id)"
      @drop="onDrop($event, account.id)"
      @click="toggleExpand(account)"
    >
      <div class="row-main">
        <!-- 拖拽手柄 -->
        <div v-if="onReorder" class="drag-handle" @click.stop>
          <GripVertical :size="18" />
        </div>

        <!-- 排序序号 -->
        <div class="seq">{{ index + 1 }}</div>

        <!-- 状态点 -->
        <span class="dot" :class="{ ok: isAvailable(account) }" />

        <!-- 名称 + 邮箱 + 类型 -->
        <div class="main">
          <div class="name-line">
            <h3 class="name">{{ account.label || account.account_id }}</h3>
            <span class="status-pill" :class="statusInfo(account).cls">{{ statusInfo(account).label }}</span>
            <span v-if="account.plan_type" class="plan-pill">{{ account.plan_type }}</span>
          </div>
          <div class="email" :title="account.email || account.account_id">
            {{ account.email || account.account_id }}
          </div>
        </div>

        <!-- 额度信息 -->
        <div class="quota-cells">
          <template v-if="account.provider === 'gemini'">
            <span class="quota-text">{{ account.quota ? `模型额度 ${account.quota.limits.length} 项` : "额度未刷新" }}</span>
          </template>
          <template v-else>
            <div v-for="({ target, label }) in [
              { target: WINDOW_MINUTES.fiveHours, label: '5H' },
              { target: WINDOW_MINUTES.week, label: '周' },
              { target: WINDOW_MINUTES.month, label: '月' },
            ]" :key="label" class="quota-cell">
              <template v-if="getWindow(account.quota, target)">
                <div class="qc-value" :class="quotaCellClass(getWindow(account.quota, target)!.used_percent)">
                  {{ cellState(getWindow(account.quota, target)!).remaining == null
                    ? `${label} --`
                    : `${(cellState(getWindow(account.quota, target)!).remaining as number).toFixed(0)}%` }}
                </div>
                <div class="qc-bar">
                  <div
                    class="qc-fill"
                    :class="quotaCellClass(getWindow(account.quota, target)!.used_percent)"
                    :style="{ width: `${cellState(getWindow(account.quota, target)!).remaining ?? 0}%` }"
                  />
                </div>
                <div v-if="displayTime(getWindow(account.quota, target)!.reset_at)" class="qc-reset">
                  重置 {{ displayTime(getWindow(account.quota, target)!.reset_at) }}
                </div>
              </template>
              <div v-else class="qc-empty">{{ account.quota?.exceeded ? "已耗尽" : "--" }}</div>
            </div>
          </template>
        </div>

        <!-- 调度信息 -->
        <div class="schedule">
          <span class="sched-pill">P{{ account.priority }}</span>
          <span class="sched-pill">W{{ account.weight }}</span>
        </div>

        <!-- 操作按钮 -->
        <div class="row-actions" @click.stop>
          <!-- 失效账号：仅重新登录 -->
          <template v-if="account.status === 'invalid'">
            <button type="button" class="act-btn primary" :disabled="isPending(account)" aria-label="重新登录" title="重新登录" @click="emit('relogin', account)">
              <KeyRound :size="15" />
            </button>
          </template>
          <template v-else>
            <button
              v-if="account.provider === 'codex' || account.provider === 'gemini'"
              type="button"
              class="act-btn"
              :disabled="isPending(account)"
              aria-label="刷新额度"
              title="刷新额度"
              @click="emit('refreshQuota', account)"
            >
              <Loader2 v-if="isQuotaPending(account)" :size="15" class="spin" />
              <Gauge v-else :size="15" />
            </button>
            <button type="button" class="act-btn" :disabled="isPending(account)" aria-label="刷新令牌" title="刷新令牌" @click="emit('refresh', account)">
              <Loader2 v-if="isPending(account) && !isQuotaPending(account)" :size="15" class="spin" />
              <RefreshCw v-else :size="15" />
            </button>
            <button type="button" class="act-btn" :disabled="isPending(account)" aria-label="同步模型" title="同步模型" @click="emit('sync', account)">
              <RotateCw :size="15" />
            </button>
            <button
              v-if="account.provider === 'codex' && !account.disabled && account.status !== 'invalid'"
              type="button"
              class="act-btn reset"
              :disabled="isPending(account)"
              aria-label="重置额度"
              title="重置额度"
              @click="emit('reset', account)"
            >
              <ResetCreditIcon :size="17" />
            </button>
            <button
              v-if="account.provider === 'codex'"
              type="button"
              class="act-btn"
              :disabled="isPending(account)"
              aria-label="导出 JSON"
              title="导出 JSON"
              @click="emit('export', account)"
            >
              <Download :size="15" />
            </button>
          </template>
          <button type="button" class="act-btn" :disabled="isPending(account)" aria-label="编辑账号" title="编辑账号" @click="emit('edit', account)">
            <Edit3 :size="15" />
          </button>
          <button
            type="button"
            class="act-btn"
            :class="account.disabled ? 'power-on' : 'power-off'"
            :disabled="isPending(account)"
            :aria-label="account.disabled ? '启用账号' : '停用账号'"
            :title="account.disabled ? '启用账号' : '停用账号'"
            @click="emit('toggle', account)"
          >
            <Power :size="15" />
          </button>
          <button type="button" class="act-btn danger" :disabled="isPending(account)" aria-label="删除账号" title="删除账号" @click="emit('remove', account)">
            <Trash2 :size="15" />
          </button>
          <button
            type="button"
            class="act-btn expand"
            :title="expandedId === account.id ? '收起' : '展开'"
            :aria-label="expandedId === account.id ? '收起' : '展开'"
            @click="toggleExpand(account)"
          >
            <ChevronDown :size="15" :class="{ rotated: expandedId === account.id }" />
          </button>
        </div>
      </div>

      <!-- 展开区域（内部交互不触发行点击折叠） -->
      <div v-if="expandedId === account.id" class="expand-area" @click.stop>
        <QuotaBlock
          v-if="account.provider === 'gemini' && account.quota"
          :quota="account.quota"
          model-quotas
        />
        <div>
          <div class="sec-title">可用模型 ({{ account.models.length }})</div>
          <div class="model-tags">
            <span v-if="account.models.length === 0" class="no-models">尚无模型快照，不参与路由</span>
            <span
              v-for="model in account.models"
              :key="model.id"
              class="model-tag"
              :class="{ off: model.unavailable }"
              :title="model.last_error || model.id"
            >
              {{ model.id }}
            </span>
          </div>
        </div>
        <div v-if="account.model_mapping && Object.keys(account.model_mapping).length > 0">
          <div class="sec-title">映射模型</div>
          <MappingChips
            :mapping="account.model_mapping"
            :disabled-pairs="account.model_mapping_disabled"
            :on-toggle="(from, to, currentlyOff) => emit('toggleMapping', account, from, to, currentlyOff)"
          />
        </div>
        <div class="sync-line">
          <span class="sync-label">最近刷新：</span>
          <span>{{ displayTime(account.last_refreshed_at) || "未刷新" }}</span>
          <span class="sync-label">模型同步：</span>
          <span>{{ displayTime(account.last_models_sync_at) || "未同步" }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.row {
  cursor: pointer;
  border-radius: 16px;
  background: var(--app-surface);
  padding: 16px;
  transition: opacity 0.15s ease, transform 0.15s ease, box-shadow 0.15s ease;
  &.dragging { opacity: 0.4; transform: scale(0.98); }
  &.dragOver { box-shadow: 0 0 0 2px var(--el-color-primary-light-5); }
}
.row-main {
  display: flex;
  align-items: center;
  gap: 12px;
}
.drag-handle {
  display: flex;
  align-items: center;
  color: var(--el-text-color-placeholder);
  cursor: grab;
  &:active { cursor: grabbing; }
}
.seq {
  display: flex;
  height: 24px;
  width: 24px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background: var(--el-fill-color);
  font-size: 12px;
  font-weight: 700;
  color: var(--el-text-color-secondary);
}
.dot {
  height: 8px;
  width: 8px;
  flex-shrink: 0;
  border-radius: 999px;
  background: var(--el-text-color-disabled);
  &.ok {
    background: var(--el-color-success);
    box-shadow: 0 0 8px rgba(52, 211, 153, 0.6);
  }
}
.main {
  min-width: 0;
  flex: 1;
}
.name-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.name {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--el-text-color-primary);
}
.status-pill {
  flex-shrink: 0;
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 10px;
  font-weight: 600;
  &.st-ok { background: var(--el-color-success-light-9); color: var(--el-color-success); }
  &.st-invalid { background: var(--el-color-danger-light-9); color: var(--el-color-danger); }
  &.st-off { background: var(--el-fill-color); color: var(--el-text-color-secondary); }
  &.st-quota { background: var(--el-color-warning-light-8); color: var(--el-color-warning); }
}
.plan-pill {
  flex-shrink: 0;
  border-radius: 999px;
  border: 1px solid var(--el-color-primary-light-5);
  background: var(--el-color-primary-light-9);
  padding: 2px 8px;
  font-size: 10px;
  font-weight: 600;
  color: var(--el-color-primary);
}
.email {
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: ui-monospace, monospace;
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}

.quota-cells {
  display: none;
  align-items: center;
  gap: 16px;
  @media (min-width: 1024px) { display: flex; }
}
.quota-text {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.quota-cell { min-width: 92px; }
.qc-value {
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  &.qc-danger { color: var(--el-color-danger); }
  &.qc-warning { color: var(--el-color-warning); }
  &.qc-ok { color: var(--el-text-color-primary); }
}
.qc-bar {
  height: 6px;
  margin-top: 4px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--el-fill-color);
}
.qc-fill {
  height: 100%;
  border-radius: 999px;
  &.qc-danger { background: var(--el-color-danger); }
  &.qc-warning { background: var(--el-color-warning); }
  &.qc-ok { background: var(--el-color-success); }
}
.qc-reset {
  margin-top: 4px;
  white-space: nowrap;
  font-size: 10px;
  color: var(--el-text-color-secondary);
}
.qc-empty {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.schedule {
  display: none;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--el-text-color-placeholder);
  @media (min-width: 768px) { display: flex; }
}
.sched-pill {
  border-radius: 6px;
  background: var(--el-fill-color);
  padding: 2px 6px;
}

.row-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  overflow: visible;
}
.act-btn {
  display: flex;
  border: none;
  background: none;
  border-radius: 8px;
  padding: 6px;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover { background: var(--el-fill-color); color: var(--el-text-color-primary); }
  &.primary { color: var(--el-color-primary); &:hover { background: var(--el-color-primary-light-9); color: var(--el-color-primary); } }
  &.reset {
    border: 1px solid var(--el-border-color);
    background: var(--app-surface);
    &:hover { background: var(--el-fill-color); }
  }
  &.power-on { color: var(--el-color-success); &:hover { background: var(--el-color-success-light-9); color: var(--el-color-success); } }
  &.power-off { color: var(--el-color-warning); &:hover { background: var(--el-color-warning-light-9); color: var(--el-color-warning); } }
  &.danger { color: var(--el-color-danger); &:hover { background: var(--el-color-danger-light-9); color: var(--el-color-danger); } }
  &.expand { color: var(--el-text-color-placeholder); }
}
.rotated { transform: rotate(180deg); }

.expand-area {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 12px;
  border-top: 1px solid var(--el-border-color-lighter);
  padding-top: 12px;
}
.sec-title {
  margin-bottom: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-secondary);
}
.model-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.model-tag {
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  border-radius: 999px;
  background: var(--el-fill-color);
  padding: 4px 8px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
  &.off {
    background: var(--el-color-warning-light-9);
    color: var(--el-color-warning);
  }
}
.no-models {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.sync-line {
  display: flex;
  align-items: center;
  gap: 16px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.sync-label { color: var(--el-text-color-placeholder); }

.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
