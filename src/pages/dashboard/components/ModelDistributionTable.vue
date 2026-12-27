<script setup lang="ts">
import { computed, ref } from "vue";
import { Layers, ChevronDown, ChevronUp } from "lucide-vue-next";
import type { ModelStats } from "../../../types";
import { formatNumber } from "../../../lib/constants";

/** 模型分布：Token 消耗与成功率（按模型），默认 8 行可展开。 */
const props = defineProps<{ data: ModelStats[] }>();

const MODEL_COLORS = ["#3b82f6", "#10b981", "#8b5cf6", "#f59e0b", "#f43f5e", "#06b6d4", "#6366f1", "#14b8a6", "#d946ef", "#f97316"];

const COLLAPSED_ROWS = 8;
const expanded = ref(false);
const maxTokens = computed(() => Math.max(...props.data.map((d) => d.total_tokens), 1));
const visible = computed(() => (expanded.value ? props.data : props.data.slice(0, COLLAPSED_ROWS)));
const canExpand = computed(() => props.data.length > COLLAPSED_ROWS);

function colorAt(i: number): string {
  return MODEL_COLORS[i % MODEL_COLORS.length];
}

function shareOf(row: ModelStats): number {
  return maxTokens.value > 0 ? (row.total_tokens / maxTokens.value) * 100 : 0;
}

function rateColor(row: ModelStats): string {
  const rate = row.success_rate * 100;
  return rate >= 95 ? "var(--el-color-success)" : rate >= 80 ? "var(--el-color-warning)" : "var(--el-color-danger)";
}

function cacheLabel(row: ModelStats): string {
  const cached = row.cached_tokens ?? 0;
  return row.input_tokens > 0 ? `${((cached / row.input_tokens) * 100).toFixed(0)}%` : formatNumber(cached);
}
</script>

<template>
  <section class="dist">
    <div class="head">
      <div>
        <h2 class="title">模型分布</h2>
        <p class="sub">Token 消耗与成功率（按模型）</p>
      </div>
      <Layers class="head-icon" :size="20" />
    </div>

    <div v-if="data.length === 0" class="empty">暂无调用记录</div>
    <div v-else class="rows">
      <div v-for="(row, i) in visible" :key="row.model" class="row">
        <div class="row-line">
          <span class="dot" :style="{ background: colorAt(i) }" />
          <span class="model" :title="row.model">{{ row.model }}</span>
          <span class="req-count">{{ formatNumber(row.request_count) }} 次</span>
          <span class="tokens">{{ formatNumber(row.total_tokens) }}</span>
        </div>
        <!-- token 占比条 + 缓存命中 + 成功率（同行紧凑排） -->
        <div class="sub-line">
          <div class="share-bar">
            <div class="share-fill" :style="{ width: `${shareOf(row)}%`, background: colorAt(i) }" />
          </div>
          <span class="share-pct">{{ Math.round(shareOf(row)) }}%</span>
          <span
            v-if="(row.cached_tokens ?? 0) > 0"
            class="cache"
            title="缓存命中（占输入）"
          >⚡{{ cacheLabel(row) }}</span>
          <span class="rate" :style="{ color: rateColor(row) }" title="成功率">{{ (row.success_rate * 100).toFixed(1) }}%</span>
        </div>
      </div>

      <!-- 展开/收起按钮：模块底部居中 -->
      <div v-if="canExpand" class="expand-row">
        <button type="button" class="expand-btn" @click="expanded = !expanded">
          <template v-if="expanded">
            <ChevronUp :size="13" />收起
          </template>
          <template v-else>
            <ChevronDown :size="13" />展开更多（{{ data.length - COLLAPSED_ROWS }}）
          </template>
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped lang="scss">
.dist {
  height: 100%;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 20px;
  box-shadow: var(--app-card-shadow);
}
.head {
  display: flex;
  align-items: center;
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
.head-icon { color: var(--el-text-color-placeholder); }
.empty {
  margin-top: 20px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 32px;
  text-align: center;
  font-size: 14px;
  color: var(--el-text-color-placeholder);
}
.rows {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin-top: 20px;
}
.row-line {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
}
.dot {
  height: 10px;
  width: 10px;
  flex-shrink: 0;
  border-radius: 999px;
}
.model {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.req-count {
  flex-shrink: 0;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--el-text-color-placeholder);
}
.tokens {
  width: 80px;
  flex-shrink: 0;
  text-align: right;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--el-text-color-primary);
}
.sub-line {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 6px;
  margin-left: 16px;
}
.share-bar {
  height: 6px;
  min-width: 40px;
  flex: 1;
  overflow: hidden;
  border-radius: 999px;
  background: var(--el-fill-color-light);
}
.share-fill {
  height: 100%;
  border-radius: 999px;
}
.share-pct {
  width: 36px;
  flex-shrink: 0;
  text-align: right;
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  color: var(--el-text-color-placeholder);
}
.cache {
  flex-shrink: 0;
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  color: var(--el-color-success);
}
.rate {
  width: 48px;
  flex-shrink: 0;
  text-align: right;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.expand-row {
  display: flex;
  justify-content: center;
  padding-top: 4px;
}
.expand-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  border-radius: 8px;
  border: 1px solid var(--el-border-color);
  background: transparent;
  padding: 6px 16px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  transition: border-color 0.15s ease, color 0.15s ease;
  &:hover { border-color: var(--el-color-primary-light-5); color: var(--el-color-primary); }
}
</style>
