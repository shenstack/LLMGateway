<script setup lang="ts">
import { computed } from "vue";
import type { PromptPartStat } from "../../../types";
import { formatNumber } from "../../../lib/constants";

/** 上下文构成（近 24h 按消息分类的 token 聚合，迁移 048）——单行紧凑布局。 */
const props = defineProps<{ data: PromptPartStat[] }>();

// 分类色板（比例条与色点同色）。
const PART_META: Record<string, { label: string; color: string; text: string }> = {
  system: { label: "系统提示词", color: "#94a3b8", text: "var(--el-text-color-secondary)" },
  tools: { label: "工具定义", color: "#c084fc", text: "#9333ea" },
  injected: { label: "注入内容", color: "#fbbf24", text: "#d97706" },
  assistant: { label: "助手消息", color: "#34d399", text: "#059669" },
  tool_result: { label: "工具结果", color: "#60a5fa", text: "#2563eb" },
  chat: { label: "用户消息", color: "#38bdf8", text: "#0284c7" },
};

const FALLBACK_META = { label: "", color: "#cbd5e1", text: "var(--el-text-color-secondary)" };

const nonZero = computed(() => props.data.filter((d) => d.tokens > 0));
const total = computed(() => nonZero.value.reduce((sum, d) => sum + d.tokens, 0));

function metaOf(kind: string) {
  return PART_META[kind] ?? { ...FALLBACK_META, label: kind };
}

function pctOf(tokens: number): number {
  return Math.round((tokens / total.value) * 100);
}
</script>

<template>
  <section v-if="nonZero.length > 0" class="composition">
    <div class="head">
      <h2 class="title">上下文构成</h2>
      <span class="sub">近 24 小时 · 共 {{ formatNumber(total) }} tokens</span>
    </div>
    <!-- 单行紧凑布局：比例条与图例同行，减少纵向空间 -->
    <div class="body">
      <div class="bar">
        <div
          v-for="d in nonZero"
          :key="d.kind"
          class="seg"
          :style="{ width: `${(d.tokens / total) * 100}%`, background: metaOf(d.kind).color }"
          :title="`${metaOf(d.kind).label}: ${formatNumber(d.tokens)} (${pctOf(d.tokens)}%)`"
        />
      </div>
      <div class="legend">
        <div v-for="d in nonZero" :key="d.kind" class="legend-item">
          <span class="dot" :style="{ background: metaOf(d.kind).color }" />
          <span class="legend-label" :style="{ color: metaOf(d.kind).text }">{{ metaOf(d.kind).label }}</span>
          <span class="legend-num">{{ formatNumber(d.tokens) }}</span>
          <span class="legend-pct">{{ pctOf(d.tokens) }}%</span>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped lang="scss">
.composition {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 20px;
  box-shadow: var(--app-card-shadow);
}
.head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.sub {
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}
.body {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: 20px;
  row-gap: 8px;
  margin-top: 12px;
}
.bar {
  display: flex;
  height: 10px;
  min-width: 120px;
  flex: 1;
  overflow: hidden;
  border-radius: 999px;
  background: var(--el-fill-color-light);
}
.seg { height: 100%; }
.legend {
  display: flex;
  flex-wrap: wrap;
  column-gap: 16px;
  row-gap: 6px;
}
.legend-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
}
.dot {
  height: 8px;
  width: 8px;
  border-radius: 2px;
}
.legend-label { font-weight: 500; }
.legend-num {
  font-variant-numeric: tabular-nums;
  color: var(--el-text-color-secondary);
}
.legend-pct {
  font-variant-numeric: tabular-nums;
  color: var(--el-text-color-placeholder);
}
</style>
