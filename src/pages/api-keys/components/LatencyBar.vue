<script setup lang="ts">
import { computed } from "vue";

// 延迟条：0-500ms 绿 / 500-2000ms 琥珀 / 2000ms+ 红
const props = defineProps<{ latencyMs: number }>();

const pct = computed(() => Math.min(props.latencyMs / 3000, 1) * 100);
const color = computed(() =>
  props.latencyMs === 0 ? "#94a3b8" : props.latencyMs < 500 ? "#10b981" : props.latencyMs < 2000 ? "#f59e0b" : "#ef4444",
);
const label = computed(() => (props.latencyMs > 0 ? `${Math.round(props.latencyMs)}ms` : "—"));
</script>

<template>
  <div class="latency">
    <div class="bar">
      <div class="fill" :style="{ width: `${pct}%`, backgroundColor: color }" />
    </div>
    <span class="label" :style="{ color: latencyMs === 0 ? '#94a3b8' : color }">{{ label }}</span>
  </div>
</template>

<style scoped lang="scss">
.latency {
  display: flex;
  align-items: center;
  gap: 8px;
}
.bar {
  height: 6px;
  flex: 1;
  overflow: hidden;
  border-radius: 999px;
  background: var(--el-fill-color);
}
.fill {
  height: 100%;
  border-radius: 999px;
  transition: width 0.6s ease;
}
.label {
  font-size: 14px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
</style>
