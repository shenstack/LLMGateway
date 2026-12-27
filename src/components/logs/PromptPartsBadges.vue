<script setup lang="ts">
import { computed } from "vue";
import { Image } from "lucide-vue-next";
import { formatNumber } from "../../lib/constants";
import { partMeta, toneColor } from "./promptPartsMeta";
import type { LogPromptPart } from "../../types";

/**
 * 「对话构成」徽标行内嵌的分类 token 摘要（迁移 048）。按比例条 + 明细徽标渲染：
 * 每个分类一枚徽标，内含色点、名称、条数、token 数与占比；未校准时 token 前带 ≈。
 */
const props = defineProps<{
  parts: LogPromptPart[];
  calibrated: boolean;
  hasImage: boolean;
}>();

const total = computed(() => props.parts.reduce((sum, p) => sum + p.tokens, 0));

function pct(tokens: number): number {
  return total.value > 0 ? Math.round((tokens / total.value) * 100) : 0;
}
</script>

<template>
  <template v-if="parts.length === 0">
    <span v-if="hasImage" class="image-badge"><Image :size="11" /> 含图片</span>
  </template>
  <template v-else>
    <!-- 比例条（与徽标同一行内，占满剩余宽度） -->
    <div class="ratio-bar" title="上下文构成比例">
      <div
        v-for="p in parts"
        :key="p.kind"
        class="ratio-seg"
        :style="{ width: `${(p.tokens / total) * 100}%`, background: toneColor(partMeta(p.kind).tone) }"
        :title="`${partMeta(p.kind).label}: ${formatNumber(p.tokens)} (${Math.round((p.tokens / total) * 100)}%)`"
      />
    </div>
    <!-- 分类明细徽标 -->
    <span
      v-for="p in parts"
      :key="p.kind"
      class="part-badge"
      :title="`${partMeta(p.kind).label}: ${calibrated ? '' : '≈'}${formatNumber(p.tokens)} tokens${pct(p.tokens) > 0 ? ` (${pct(p.tokens)}%)` : ''}`"
    >
      <span class="part-dot" :style="{ background: toneColor(partMeta(p.kind).tone) }" />
      <span class="part-label">{{ partMeta(p.kind).label }}</span>
      <span v-if="p.items > 0" class="part-muted">×{{ p.items }}</span>
      <span class="part-tokens">{{ calibrated ? "" : "≈" }}{{ formatNumber(p.tokens) }}</span>
      <span class="part-muted">{{ pct(p.tokens) }}%</span>
    </span>
    <span v-if="hasImage" class="image-badge"><Image :size="11" /> 含图片</span>
  </template>
</template>

<style scoped lang="scss">
.ratio-bar {
  display: flex;
  height: 8px;
  width: 96px;
  min-width: 64px;
  align-self: center;
  overflow: hidden;
  border-radius: 999px;
  background: var(--el-fill-color);
}
.ratio-seg {
  height: 100%;
}
.part-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border-radius: 6px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 500;
  color: var(--el-text-color-regular);
  white-space: nowrap;
}
.part-dot {
  height: 8px;
  width: 8px;
  flex-shrink: 0;
  border-radius: 2px;
}
.part-label {
  flex-shrink: 0;
}
.part-muted {
  flex-shrink: 0;
  font-weight: 400;
  color: var(--el-text-color-placeholder);
  font-variant-numeric: tabular-nums;
}
.part-tokens {
  flex-shrink: 0;
  font-weight: 400;
  color: var(--el-text-color-secondary);
  font-variant-numeric: tabular-nums;
}
.image-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border-radius: 6px;
  border: 1px solid var(--el-color-primary-light-7);
  background: var(--el-color-primary-light-9);
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 500;
  color: #9333ea;
}
</style>
