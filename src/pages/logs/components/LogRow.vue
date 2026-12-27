<script setup lang="ts">
import { computed } from "vue";
import { RouterLink } from "vue-router";
import {
  ArrowDownLeft, ArrowUpRight, ChevronDown, ChevronRight, RefreshCw, Trash2,
} from "lucide-vue-next";
import type { RequestLog } from "../../../types";
import { formatDuration, formatNumber, formatTimeParts } from "../../../lib/constants";
import TtftLabel from "../../../components/logs/TtftLabel.vue";
import LogDetail from "./LogDetail.vue";
import RiskBadge from "./RiskBadge.vue";
import UpstreamTypeBadge from "./UpstreamTypeBadge.vue";

/** 日志表格行：摘要列 + 展开后的详情行（详情按需懒加载）。 */
const props = defineProps<{
  log: RequestLog;
  detail?: RequestLog;
  detailLoading: boolean;
  expanded: boolean;
  showTraceColumn: boolean;
}>();

const emit = defineEmits<{
  (e: "toggle"): void;
  (e: "delete"): void;
}>();

const timeParts = computed(() => formatTimeParts(props.log.created_at));

const tokenTitle = computed(() =>
  `Prompt: ${props.log.prompt_tokens}, Completion: ${props.log.completion_tokens}, Cached: ${props.log.cached_tokens ?? 0}`,
);

// 基本日志级别且无正文：无需请求详情接口，展开直接展示说明。
const basicOnly = computed(() =>
  props.log.detail_available === false || (!props.log.request_body && props.log.detail_level === "basic"),
);
</script>

<template>
  <tr class="row-main" :class="{ expanded }">
    <td class="cell cell-expand">
      <button type="button" class="expand-btn" @click="emit('toggle')">
        <ChevronDown v-if="expanded" :size="14" />
        <ChevronRight v-else :size="14" />
      </button>
    </td>
    <td class="cell cell-seq">{{ log.seq != null ? '#' + log.seq : '-' }}</td>
    <td class="cell cell-time">
      <div class="time-cell">
        <span class="time-main">{{ timeParts.time }}</span>
        <span class="time-date">{{ timeParts.date }}</span>
      </div>
    </td>
    <td v-if="showTraceColumn" class="cell cell-trace" :title="log.trace_id || undefined">
      {{ log.trace_id || '-' }}
    </td>
    <td class="cell cell-key">{{ log.api_key_name || '-' }}</td>
    <td class="cell cell-client">
      <span v-if="!log.client_name" class="muted">-</span>
      <span v-else class="client-tag" :title="log.client_name">{{ log.client_name }}</span>
    </td>
    <td class="cell cell-upstream">
      <div class="upstream-cell">
        <span class="upstream-name" :title="log.channel_name || undefined">{{ log.channel_name || '-' }}</span>
        <UpstreamTypeBadge :upstream-type="log.upstream_type" />
      </div>
    </td>
    <td class="cell cell-model" :title="log.model">
      <div class="model-cell">
        <span class="model-name">{{ log.model }}</span>
        <span v-if="log.upstream_model && log.upstream_model !== log.model" class="model-upstream">
          → {{ log.upstream_model }}
        </span>
      </div>
    </td>
    <td class="cell cell-reasoning" :title="log.reasoning_effort || undefined">
      <span v-if="log.reasoning_effort" class="reasoning-tag">{{ log.reasoning_effort }}</span>
      <span v-else class="muted">-</span>
    </td>
    <td class="cell cell-status">
      <div class="status-row">
        <span class="status-code" :class="log.status_code === 200 ? 'ok' : 'fail'">{{ log.status_code }}</span>
        <span v-if="log.is_stream" class="stream-tag">stream</span>
        <span v-if="log.is_retry" class="retry-tag">retry</span>
      </div>
    </td>
    <td class="cell cell-risk">
      <div class="risk-cell">
        <RiskBadge :log="log" />
      </div>
    </td>
    <td class="cell cell-token">
      <div class="token-cell" :title="tokenTitle">
        <div class="token-total">
          <template v-if="log.total_tokens > 0">{{ formatNumber(log.total_tokens) }}</template>
          <span v-else class="muted">0</span>
        </div>
        <div class="token-sub">
          <span class="token-io"><ArrowDownLeft :size="10" /> {{ formatNumber(log.prompt_tokens) }}</span>
          <span class="token-dot">·</span>
          <span class="token-io"><ArrowUpRight :size="10" /> {{ formatNumber(log.completion_tokens) }}</span>
        </div>
        <div v-if="log.cached_tokens > 0" class="cache-hit">
          命中 {{ formatNumber(log.cached_tokens) }} · {{ log.prompt_tokens > 0 ? Math.round((log.cached_tokens / log.prompt_tokens) * 100) : 0 }}%
        </div>
      </div>
    </td>
    <td class="cell cell-duration">
      <div class="duration-cell">
        <span>{{ formatDuration(log.duration_ms) }}</span>
        <TtftLabel :ttft-ms="log.ttft_ms" />
      </div>
    </td>
    <td class="cell cell-action">
      <button type="button" class="delete-btn" title="删除此日志" @click="emit('delete')">
        <Trash2 :size="13" />
      </button>
    </td>
  </tr>

  <!-- 展开详情行 -->
  <tr v-if="expanded" class="detail-row">
    <td :colspan="showTraceColumn ? 14 : 13" class="detail-cell">
      <div class="detail-inner">
        <div v-if="detailLoading" class="detail-loading">
          <RefreshCw :size="15" class="spinning" /> 正在加载日志详情…
        </div>
        <LogDetail v-else-if="detail" :log="detail" />
        <div v-else-if="basicOnly" class="basic-note">
          该记录使用“基本”日志级别，未保存请求与响应正文；网络状态、渠道、模型、推理档位、响应码和 Token 等摘要信息仍可查看。
          <RouterLink to="/settings#general" class="basic-link">前往「设置 → 通用设置」开启详细日志级别</RouterLink>
        </div>
        <div v-else class="unavailable-note">日志详情暂时不可用，请稍后重试。</div>
      </div>
    </td>
  </tr>
</template>

<style scoped lang="scss">
.row-main {
  border-bottom: 1px solid var(--el-border-color-extra-light);
  transition: background-color 0.15s ease;
  &:hover {
    background: var(--el-fill-color-lighter);
  }
  // 展开时把这一行钉在表头正下方：详情面板很长，滚到底后 ﹀ 会跟着滑出视口，
  // 就没法再点它收纳。sticky 在 tr 上于 Chromium/WKWebView 表现不一致，
  // 故逐格钉住，并用 inset shadow 保留随行移动的底部细分隔线。
  &.expanded > td {
    position: sticky;
    top: var(--logs-thead-h, 44px);
    z-index: 10;
    background: var(--app-surface);
    box-shadow: inset 0 -1px 0 rgba(15, 23, 42, 0.08);
  }
}
.cell {
  overflow: hidden;
  padding: 10px 8px;
  font-size: 12px;
  vertical-align: middle;
}
.cell-expand {
  padding: 10px 8px;
}
.expand-btn {
  display: flex;
  border: none;
  background: none;
  padding: 0;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: color 0.15s ease;
  &:hover {
    color: var(--el-text-color-primary);
  }
}
.cell-seq {
  font-size: 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: var(--el-text-color-placeholder);
  white-space: nowrap;
}
.cell-time {
  white-space: nowrap;
}
.time-cell {
  display: flex;
  flex-direction: column;
  line-height: 1.15;
}
.time-main {
  font-size: 13px;
  font-weight: 500;
  color: var(--el-text-color-primary);
  font-variant-numeric: tabular-nums;
}
.time-date {
  font-size: 10px;
  color: var(--el-text-color-placeholder);
  font-variant-numeric: tabular-nums;
}
.cell-trace {
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: var(--el-text-color-secondary);
}
.cell-key,
.cell-client {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.client-tag {
  display: inline-flex;
  max-width: 100%;
  align-items: center;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  border-radius: 6px;
  background: rgba(20, 184, 166, 0.1);
  padding: 2px 6px;
  font-size: 11px;
  font-weight: 500;
  color: #0f766e;
}
.muted {
  color: var(--el-text-color-placeholder);
}
.cell-upstream {
  max-width: 180px;
}
.upstream-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
  overflow: hidden;
}
.upstream-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--el-text-color-regular);
}
.cell-model {
  max-width: 220px;
  font-size: 13px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.model-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow: hidden;
}
.model-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.model-upstream {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10px;
  line-height: 1.2;
  color: var(--el-color-primary);
}
.cell-reasoning {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.reasoning-tag {
  border-radius: 6px;
  background: rgba(139, 92, 246, 0.1);
  padding: 2px 6px;
  font-size: 11px;
  font-weight: 500;
  color: #7c3aed;
}
.status-row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.status-code {
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 12px;
  &.ok {
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
  }
  &.fail {
    background: var(--el-color-danger-light-9);
    color: var(--el-color-danger);
  }
}
.stream-tag {
  font-size: 10px;
  color: var(--el-color-primary);
}
.retry-tag {
  font-size: 10px;
  color: var(--el-color-warning);
}
.risk-cell {
  display: flex;
  justify-content: flex-end;
}
.cell-token {
  text-align: right;
}
.token-cell {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
}
.token-total {
  font-size: 16px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.02em;
  color: var(--el-text-color-primary);
  font-variant-numeric: tabular-nums;
}
.token-sub {
  display: flex;
  align-items: center;
  font-size: 10px;
  color: var(--el-text-color-secondary);
  white-space: nowrap;
}
.token-io {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}
.token-dot {
  margin: 0 4px;
  color: var(--el-border-color);
}
.cache-hit {
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  border: 1px solid var(--el-color-success-light-7);
  background: var(--el-color-success-light-9);
  padding: 2px 6px;
  font-size: 10px;
  font-weight: 500;
  color: var(--el-color-success);
  white-space: nowrap;
}
.cell-duration {
  padding: 10px 12px;
  text-align: right;
  white-space: nowrap;
  color: var(--el-text-color-secondary);
}
.duration-cell {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
}
.cell-action {
  padding: 10px 12px;
}
.delete-btn {
  display: flex;
  border: none;
  background: none;
  padding: 0;
  color: var(--el-text-color-placeholder);
  cursor: pointer;
  transition: color 0.15s ease;
  &:hover {
    color: var(--el-color-danger);
  }
}
.detail-row {
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.detail-cell {
  padding: 16px;
  vertical-align: top;
  background: var(--el-fill-color-lighter);
}
.detail-inner {
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
}
.detail-loading {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 16px 0;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.spinning {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
.basic-note {
  border-radius: 12px;
  border: 1px solid var(--el-color-primary-light-7);
  background: var(--el-color-primary-light-9);
  padding: 12px 16px;
  font-size: 14px;
  color: var(--el-color-primary-dark-2);
}
.basic-link {
  margin-left: 8px;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-weight: 600;
  color: #4f46e5;
  text-decoration: underline;
  text-underline-offset: 2px;
  &:hover {
    color: #3730a3;
  }
}
.unavailable-note {
  border-radius: 12px;
  border: 1px solid var(--el-color-warning-light-7);
  background: var(--el-color-warning-light-9);
  padding: 12px 16px;
  font-size: 14px;
  color: var(--el-color-warning);
}
</style>
