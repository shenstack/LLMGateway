<script setup lang="ts">
import { computed, ref } from "vue";
import { Clock3 } from "lucide-vue-next";
import { quotaDisplayState } from "./quotaDisplay";
import type { AuthAccount, AuthQuotaLimit, AuthQuotaWindow } from "../../types";

// `window_minutes` is in minutes: 5h = 300, 7d = 10080, 30d = 43200.
const MINUTES_5H = 5 * 60;
const MINUTES_WEEK = 7 * 24 * 60;
const MINUTES_MONTH = 30 * 24 * 60;

type QuotaEntry = { limit: AuthQuotaLimit; window: AuthQuotaWindow };

const props = withDefaults(
  defineProps<{
    quota: NonNullable<AuthAccount["quota"]>;
    modelQuotas?: boolean;
  }>(),
  { modelQuotas: false },
);

const expanded = ref(false);

function modelOrder(id: string) {
  if (id.startsWith("claude-")) return 0;
  if (id.startsWith("gemini-")) return 1;
  return 2;
}

function resetLabel(resetAt: string | null) {
  if (!resetAt) return null;
  const date = new Date(resetAt);
  if (!Number.isFinite(date.getTime())) return null;
  if (date.getTime() <= Date.now()) return "即将重置";
  return date.toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

/// Whether a window carries real data (mirrors upstream codex `has_data`):
/// a window whose used_percent / window_minutes / reset_at are all empty or
/// zero carries nothing to display and must not render an empty bar.
function hasWindowData(window: AuthQuotaWindow) {
  return (
    (window.used_percent != null && window.used_percent !== 0) ||
    (window.window_minutes != null && window.window_minutes !== 0) ||
    window.reset_at != null
  );
}

/// Only three window types are labeled (5H / weekly / monthly), matching the
/// durations the backend actually reports. Anything else shows bare "限额"
/// rather than a guessed duration (e.g. a 12h mislabel).
function windowLabel(window: AuthQuotaWindow) {
  const minutes = window.window_minutes;
  if (minutes) {
    const known = [
      { expected: MINUTES_5H, label: "5H限额" },
      { expected: MINUTES_WEEK, label: "周限额" },
      { expected: MINUTES_MONTH, label: "月限额" },
    ];
    // Approximate match (±5%) mirrors upstream codex `get_limits_duration`.
    const hit = known.find(({ expected }) => minutes >= expected * 0.95 && minutes <= expected * 1.05);
    if (hit) return hit.label;
  }
  return "限额";
}

function collectWindows(): QuotaEntry[] {
  const out: QuotaEntry[] = [];
  for (const limit of props.quota.limits) {
    for (const window of [limit.primary, limit.secondary]) {
      if (!window) continue;
      if (hasWindowData(window) || (props.modelQuotas && window.used_percent != null)) {
        out.push({ limit, window });
      }
    }
  }
  // Shorter windows first (5H before weekly/monthly) so the card always
  // reads in the same order regardless of which slot upstream fills.
  return out.sort((a, b) =>
    props.modelQuotas
      ? (b.window.used_percent ?? 0) - (a.window.used_percent ?? 0) ||
        modelOrder(a.limit.limit_id) - modelOrder(b.limit.limit_id) ||
        a.limit.limit_id.localeCompare(b.limit.limit_id)
      : (a.window.window_minutes ?? 0) - (b.window.window_minutes ?? 0),
  );
}

const windows = computed(collectWindows);
const visible = computed(() =>
  props.modelQuotas && !expanded.value ? windows.value.slice(0, 4) : windows.value,
);

function barClass(usedPercent: number | null): string {
  const { tone } = quotaDisplayState(usedPercent);
  return tone === "destructive" ? "bar-danger" : tone === "warning" ? "bar-warning" : "bar-success";
}

function textClass(usedPercent: number | null): string {
  const { tone } = quotaDisplayState(usedPercent);
  return tone === "destructive" ? "text-danger" : tone === "warning" ? "text-warning" : "text-secondary";
}

function remainingOf(window: AuthQuotaWindow): number | null {
  return quotaDisplayState(window.used_percent).remaining;
}
</script>

<template>
  <div v-if="quota.exceeded && windows.length === 0" class="exceeded">
    已踢出路由 · {{ quota.reason || "订阅限额已耗尽" }}
  </div>
  <div v-else class="block">
    <p v-if="modelQuotas" class="head">模型额度 · {{ windows.length }} 项</p>
    <div
      v-for="({ limit, window }, index) in visible"
      :key="`${limit.limit_id}-${index}`"
      class="window"
    >
      <div class="window-row">
        <span class="window-name"><Clock3 :size="13" /> 限额 · {{ limit.limit_name || windowLabel(window) }}</span>
        <span class="window-remaining" :class="textClass(window.used_percent)">
          {{ remainingOf(window) == null
            ? "剩余 --"
            : modelQuotas
              ? `已用 ${(100 - (remainingOf(window) as number)).toFixed(0)}% · 剩余 ${(remainingOf(window) as number).toFixed(0)}%`
              : `剩余 ${(remainingOf(window) as number).toFixed(0)}%` }}
        </span>
      </div>
      <div class="bar-track">
        <div class="bar-fill" :class="barClass(window.used_percent)" :style="{ width: `${remainingOf(window) ?? 0}%` }" />
      </div>
      <p v-if="resetLabel(window.reset_at) || modelQuotas" class="window-foot">
        <template v-if="resetLabel(window.reset_at)">重置 {{ resetLabel(window.reset_at) }} · </template>{{ limit.limit_id }}
      </p>
    </div>
    <button
      v-if="modelQuotas && windows.length > 4"
      type="button"
      class="expand-btn"
      @click="expanded = !expanded"
    >
      {{ expanded ? "收起额度" : `查看全部 ${windows.length} 项额度` }}
    </button>
  </div>
</template>

<style scoped lang="scss">
.block {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.exceeded {
  border-radius: 12px;
  border: 1px solid var(--el-color-danger-light-5);
  background: var(--el-color-danger-light-9);
  padding: 10px 12px;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-color-danger);
}
.head {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-secondary);
}
.window {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-light);
  padding: 12px;
}
.window-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 12px;
}
.window-name {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.window-remaining {
  font-weight: 600;
  &.text-danger { color: var(--el-color-danger); }
  &.text-warning { color: var(--el-text-color-secondary); }
  &.text-secondary { color: var(--el-text-color-secondary); }
}
.bar-track {
  height: 6px;
  margin-top: 8px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--app-surface);
}
.bar-fill {
  height: 100%;
  border-radius: 999px;
  &.bar-danger { background: var(--el-color-danger); }
  &.bar-warning { background: var(--el-color-warning); }
  &.bar-success { background: var(--el-color-success); }
}
.window-foot {
  margin: 8px 0 0;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}
.expand-btn {
  align-self: flex-start;
  border: none;
  background: none;
  padding: 0;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-color-primary);
  cursor: pointer;
  &:hover { text-decoration: underline; }
}
</style>
