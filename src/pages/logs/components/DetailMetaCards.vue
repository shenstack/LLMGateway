<script setup lang="ts">
import { computed } from "vue";
import {
  ArrowDownLeft, ArrowRightLeft, ArrowUpRight, Brain, Coins, FileCode2, Shield, Timer, Zap,
} from "lucide-vue-next";
import type { RequestLog } from "../../../types";
import { formatDuration, formatNumber } from "../../../lib/constants";
import UpstreamTypeBadge from "./UpstreamTypeBadge.vue";

/** 日志详情顶部指标卡：Token / 耗时 / 成本 / 请求大小 / 上游路由 / 推理档位 / 模型映射。 */
const props = defineProps<{
  log: RequestLog;
  costEstimate: string;
  sizeLabel: string;
  convStats: { msgCount: number; totalInputChars: number };
  modelMappingDisplay: string | null;
  modelRequested: string;
}>();

const inputCharsLabel = computed(() => {
  const chars = props.convStats.totalInputChars;
  return chars > 1000 ? `${(chars / 1000).toFixed(1)}K` : String(chars);
});

const protocolLabel = computed(() => props.log.upstream_protocol || props.log.downstream_protocol || "-");
</script>

<template>
  <div class="meta-cards">
    <!-- Token detail -->
    <div class="meta-card">
      <div class="card-label"><Coins :size="13" /> Token 消耗</div>
      <div class="card-value-lg">{{ formatNumber(log.total_tokens) }}</div>
      <div class="card-sub-row">
        <span class="card-inline">
          <ArrowDownLeft :size="11" /> <span class="card-inline-num">{{ formatNumber(log.prompt_tokens) }}</span>
        </span>
        <span class="card-dot">·</span>
        <span class="card-inline">
          <ArrowUpRight :size="11" /> <span class="card-inline-num">{{ formatNumber(log.completion_tokens) }}</span>
        </span>
      </div>
      <div v-if="log.cached_tokens > 0" class="cache-badge">
        命中 {{ formatNumber(log.cached_tokens) }} · {{ log.prompt_tokens > 0 ? Math.round((log.cached_tokens / log.prompt_tokens) * 100) : 0 }}%
      </div>
    </div>

    <!-- Duration -->
    <div class="meta-card">
      <div class="card-label"><Timer :size="13" /> 响应耗时</div>
      <div class="card-value">{{ formatDuration(log.duration_ms) }}</div>
      <div class="card-sub">
        {{ log.is_stream ? '流式传输' : '非流式' }}
        <span v-if="log.ttft_ms != null && log.ttft_ms > 0" class="ttft" title="首字耗时">
          <Zap :size="10" /> 首字 {{ formatDuration(log.ttft_ms) }}
        </span>
      </div>
      <div v-if="(log.attempts ?? 0) > 1" class="attempts-note">共 {{ log.attempts }} 次尝试</div>
    </div>

    <!-- Cost estimate -->
    <div class="meta-card">
      <div class="card-label"><Coins :size="13" /> 成本估算</div>
      <div class="card-value">{{ costEstimate }}</div>
      <div class="card-sub">参考 GPT-4o 定价</div>
    </div>

    <!-- Request size -->
    <div class="meta-card">
      <div class="card-label"><FileCode2 :size="13" /> 请求大小</div>
      <div class="card-value">{{ sizeLabel }}</div>
      <div class="card-sub">{{ convStats.msgCount }} 条消息 · {{ inputCharsLabel }} 字符</div>
    </div>

    <!-- Upstream route -->
    <div class="meta-card">
      <div class="card-label-row">
        <div class="card-label"><Shield :size="13" /> 上游路由</div>
        <UpstreamTypeBadge :upstream-type="log.upstream_type" />
      </div>
      <div class="card-value truncate" :title="log.channel_name || '-'">{{ log.channel_name || '-' }}</div>
      <div class="card-sub">{{ log.is_retry ? '⚠ 重试转发' : '✓ 首选渠道' }}</div>
    </div>

    <!-- Reasoning effort -->
    <div class="meta-card">
      <div class="card-label"><Brain :size="13" /> 推理档位</div>
      <div class="card-value truncate" :title="log.reasoning_effort || '-'">{{ log.reasoning_effort || '-' }}</div>
      <div class="card-sub truncate" :title="`协议: ${protocolLabel}`">{{ protocolLabel }}</div>
    </div>

    <!-- Model mapping -->
    <div class="meta-card">
      <div class="card-label"><ArrowRightLeft :size="13" /> 模型映射</div>
      <div class="card-value">{{ modelMappingDisplay || modelRequested }}</div>
      <div class="card-sub">{{ modelMappingDisplay ? '网关重映射' : '直传上游' }}</div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.meta-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(9rem, 100%), 1fr));
  gap: 12px;
  > * {
    min-width: 0;
  }
}
.meta-card {
  display: flex;
  flex-direction: column;
  min-height: 120px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 12px;
}
.card-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}
.card-label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.card-value-lg {
  margin-top: 8px;
  font-size: 24px;
  font-weight: 600;
  letter-spacing: -0.02em;
  line-height: 1;
  color: var(--el-text-color-primary);
  font-variant-numeric: tabular-nums;
}
.card-value {
  margin-top: 6px;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.truncate {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.card-sub-row {
  display: flex;
  align-items: center;
  margin-top: 8px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}
.card-inline {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.card-inline-num {
  font-weight: 500;
  color: var(--el-text-color-regular);
  font-variant-numeric: tabular-nums;
}
.card-dot {
  margin: 0 8px;
  color: var(--el-border-color);
}
.cache-badge {
  margin-top: 8px;
  display: inline-flex;
  width: fit-content;
  align-items: center;
  border-radius: 999px;
  border: 1px solid var(--el-color-success-light-7);
  background: var(--el-color-success-light-9);
  padding: 2px 8px;
  font-size: 10px;
  font-weight: 500;
  color: var(--el-color-success);
}
.card-sub {
  margin-top: 2px;
  font-size: 11px;
  color: var(--el-text-color-placeholder);
}
.ttft {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-left: 4px;
  color: var(--el-color-warning);
}
.attempts-note {
  margin-top: auto;
  padding-top: 6px;
  font-size: 10px;
  color: var(--el-color-warning);
}
</style>
