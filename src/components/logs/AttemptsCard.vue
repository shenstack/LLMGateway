<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { GitBranch, Zap } from "lucide-vue-next";
import { logApi } from "../../lib/api";
import { formatDuration } from "../../lib/constants";
import { outcomeMeta, toneColor } from "./promptPartsMeta";
import type { LogAttempt } from "../../types";

/**
 * 上游物理尝试明细（迁移 048）：多渠道 failover 时逐条展示每次尝试的
 * 渠道、结果与耗时；单次成功尝试只显示一行摘要（无时间线时不渲染）。
 */
const props = defineProps<{ logId: string }>();

const attempts = ref<LogAttempt[] | null>(null);

function load() {
  let cancelled = false;
  logApi.getAttempts(props.logId)
    .then((rows) => { if (!cancelled) attempts.value = rows; })
    .catch(() => { if (!cancelled) attempts.value = []; });
  return () => { cancelled = true; };
}

let cancel = load();
watch(() => props.logId, () => { cancel(); cancel = load(); });
onBeforeUnmount(() => cancel());

// 单次成功、无失败尝试时不需要时间线（列表行已表达完整）。
const visible = computed(() =>
  attempts.value !== null && !(attempts.value.length <= 1 && attempts.value[0]?.is_final),
);
</script>

<template>
  <div v-if="visible && attempts" class="attempts-card">
    <div class="head"><GitBranch :size="13" /> 调度尝试（{{ attempts.length }} 次）</div>
    <div class="rows">
      <div v-for="a in attempts" :key="a.seq" class="row">
        <span class="seq">#{{ a.seq }}</span>
        <span class="channel" :title="a.channel_name || '-'">{{ a.channel_name || "-" }}</span>
        <span
          v-if="a.upstream_model && a.upstream_model !== a.channel_name"
          class="upstream"
          :title="a.upstream_model"
        >
          {{ a.upstream_model }}
        </span>
        <span class="outcome" :style="{ color: toneColor(outcomeMeta(a.outcome).tone), borderColor: toneColor(outcomeMeta(a.outcome).tone) }">
          {{ outcomeMeta(a.outcome).label }}{{ a.status_code != null ? ` ${a.status_code}` : "" }}
        </span>
        <span v-if="a.ttft_ms != null" class="ttft" title="首字耗时">
          <Zap :size="10" /> {{ formatDuration(a.ttft_ms) }}
        </span>
        <span v-if="a.duration_ms != null" class="duration">{{ formatDuration(a.duration_ms) }}</span>
        <div v-if="a.error_message" class="error" :title="a.error_message">{{ a.error_message }}</div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.attempts-card {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 12px;
}
.head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
}
.rows {
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: 8px;
  row-gap: 4px;
  font-size: 11px;
}
.seq {
  width: 40px;
  flex-shrink: 0;
  font-family: ui-monospace, monospace;
  color: var(--el-text-color-placeholder);
}
.channel {
  min-width: 0;
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.upstream {
  min-width: 0;
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: ui-monospace, monospace;
  font-size: 10px;
  color: var(--el-text-color-placeholder);
}
.outcome {
  flex-shrink: 0;
  border-radius: 999px;
  border: 1px solid currentColor;
  padding: 1px 6px;
  font-size: 10px;
  font-weight: 500;
}
.ttft {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  gap: 2px;
  color: var(--el-text-color-secondary);
}
.duration {
  margin-left: auto;
  flex-shrink: 0;
  color: var(--el-text-color-placeholder);
  font-variant-numeric: tabular-nums;
}
.error {
  width: 100%;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10px;
  color: var(--el-text-color-placeholder);
}
</style>
