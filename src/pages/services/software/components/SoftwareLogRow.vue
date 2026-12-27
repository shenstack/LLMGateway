<script setup lang="ts">
import { computed } from "vue";
import type { SoftwareToolLog } from "../../../../types";
import { fmtTime } from "./softwareShared";

// 单条调用日志行（实例日志弹窗 / 全局日志共用）
const props = defineProps<{ log: SoftwareToolLog }>();

const statusClass = computed(() =>
  props.log.status === "ok" ? "ok" : props.log.status === "denied" ? "denied" : "err",
);
const timeText = computed(() => fmtTime(props.log.created_at));
</script>

<template>
  <div class="log-row">
    <span class="dot" :class="statusClass" />
    <code class="tool">{{ log.tool }}</code>
    <span class="status" :class="statusClass">{{ log.status }}</span>
    <span class="dur">{{ log.duration_ms }}ms</span>
    <span v-if="log.error" class="err-text" :title="log.error">{{ log.error }}</span>
    <span class="time">{{ timeText }}</span>
  </div>
</template>

<style scoped lang="scss">
.log-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}
.dot {
  height: 6px;
  width: 6px;
  flex-shrink: 0;
  border-radius: 999px;
  &.ok {
    background: var(--el-color-success);
  }
  &.denied {
    background: var(--el-color-warning);
  }
  &.err {
    background: var(--el-color-danger);
  }
}
.tool {
  flex-shrink: 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  color: var(--el-text-color-regular);
}
.status {
  flex-shrink: 0;
  &.ok {
    color: var(--el-text-color-secondary);
  }
  &.denied {
    color: var(--el-color-warning);
  }
  &.err {
    color: var(--el-color-danger);
  }
}
.dur {
  flex-shrink: 0;
  color: var(--el-text-color-secondary);
}
.err-text {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--el-color-danger);
}
.time {
  margin-left: auto;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
  color: var(--el-text-color-secondary);
}
</style>
