<script setup lang="ts">
import { Power } from "lucide-vue-next";
import type { RouteFlow } from "../../../../types";
import { formatNumber, formatDuration } from "../../../../lib/constants";

/** 单个上游节点卡片（渠道与 Auth 账号共用样式）。 */
export interface MappingPairChip {
  text: string;
  /** 是否处于关闭态（迁移 041/042 的 disabled pair）——灰色删除线展示。 */
  off: boolean;
}

const MAPPING_CHIPS_MAX = 4;

const props = withDefaults(
  defineProps<{
    particleKey: string;
    title: string;
    badge: string;
    /** Auth 账号节点用紫色系徽标区分。 */
    isAuth?: boolean;
    probeFailed: boolean;
    subtitle?: string;
    quotaPct?: number | null;
    /** 调度优先级（数字小者优先）。 */
    priority: number;
    /** 同优先级内的负载权重。 */
    weight: number;
    /** 映射对 chips（含关闭态：灰色删除线）。 */
    mappingPairs: MappingPairChip[] | null;
    /** 可用模型列表（映射 chips 不足时的补充展示）。 */
    models: string[];
    flow?: RouteFlow;
  }>(),
  { isAuth: false, subtitle: undefined, quotaPct: null, mappingPairs: null },
);

const emit = defineEmits<{
  toggleMapping: [name: string, target: string, currentlyOff: boolean];
}>();

function splitPair(pair: MappingPairChip): { from: string; to: string } | null {
  const [from, to] = pair.text.split(" → ");
  return from != null && to != null ? { from, to } : null;
}

function quotaClass(pct: number | null): string {
  if (pct == null) return "";
  return pct >= 90 ? "q-danger" : pct >= 70 ? "q-warn" : "q-ok";
}
</script>

<template>
  <div
    :data-particle-target="particleKey"
    class="node"
    :class="probeFailed ? 'probe-failed' : isAuth ? 'auth' : 'normal'"
  >
    <div class="row">
      <span class="dot" :class="{ ok: !probeFailed }">
        <span v-if="!probeFailed" class="dot-pulse" />
      </span>
      <span class="title" :title="title">{{ title }}</span>
      <!-- 调度参数徽标：优先级 P（小者先）+ 权重 W（大者更常被选中） -->
      <span
        class="pw"
        :title="`调度优先级 ${priority}（数字小者优先） · 权重 ${weight}（同优先级内权重大者更常被选中）`"
      >P{{ priority }} · W{{ weight }}</span>
      <span v-if="quotaPct != null" class="quota" :class="quotaClass(quotaPct)" title="配额使用率">
        {{ Math.round(quotaPct) }}%
      </span>
      <span class="badge" :class="{ auth: isAuth }">{{ badge }}</span>
    </div>
    <div v-if="subtitle" class="subtitle" :title="subtitle">{{ subtitle }}</div>

    <!-- 映射对 chips（点击电源快捷开关） -->
    <div v-if="mappingPairs && mappingPairs.length > 0" class="chips">
      <span
        v-for="pair in mappingPairs"
        :key="pair.text"
        class="chip"
        :class="{ off: pair.off }"
        :title="pair.off ? `映射已关闭（${pair.text}），点击电源开启` : `映射 ${pair.text}，点击电源关闭`"
      >
        <span :class="{ 'line-through': pair.off }">{{ pair.text }}</span>
        <span v-if="pair.off" class="off-tag">已关闭</span>
        <button
          v-if="splitPair(pair)"
          type="button"
          class="power-btn"
          :aria-label="pair.off ? `开启映射 ${pair.text}` : `关闭映射 ${pair.text}`"
          @click="splitPair(pair) && emit('toggleMapping', splitPair(pair)!.from, splitPair(pair)!.to, pair.off)"
        >
          <Power :size="9" />
        </button>
      </span>
    </div>

    <!-- 无映射时展示可用模型（最多 3 个）；有映射时若还有空间也补充展示直连模型 -->
    <div v-if="models.length > 0 && (!mappingPairs || mappingPairs.length < MAPPING_CHIPS_MAX)" class="models">
      <span v-for="m in models.slice(0, 3)" :key="m" class="model-tag" :title="`可用模型 ${m}`">{{ m }}</span>
    </div>

    <div v-if="flow" class="flow">
      <span>{{ formatNumber(flow.request_count) }} 请求</span>
      <span v-if="flow.avg_ttft_ms > 0">首字 {{ formatDuration(Math.round(flow.avg_ttft_ms)) }}</span>
    </div>
  </div>
</template>

<style scoped lang="scss">
.node {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 12px 16px;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);
  transition: box-shadow 0.15s ease, border-color 0.15s ease;
  &:hover {
    box-shadow: 0 4px 14px rgba(47, 111, 237, 0.1);
    &.probe-failed { border-color: var(--el-color-warning-light-5); }
    &.auth { border-color: var(--el-color-primary-light-7); }
    &.normal { border-color: var(--el-color-primary-light-5); }
  }
  &.probe-failed {
    border-color: var(--el-color-warning-light-5);
    background: color-mix(in srgb, var(--el-color-warning-light-9) 60%, var(--app-surface));
  }
  &.auth { border-color: var(--el-color-primary-light-8); }
}
.row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.dot {
  position: relative;
  height: 8px;
  width: 8px;
  flex-shrink: 0;
  border-radius: 999px;
  background: var(--el-color-warning);
  &.ok { background: var(--el-color-success); }
}
.dot-pulse {
  position: absolute;
  inset: 0;
  display: block;
  border-radius: 999px;
  background: var(--el-color-success);
  opacity: 0.6;
  animation: dot-pulse 2s ease-in-out infinite;
}
@keyframes dot-pulse {
  0%, 100% { opacity: 0.6; }
  50% { opacity: 0.15; }
}
.title {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.pw {
  flex-shrink: 0;
  border-radius: 6px;
  background: var(--el-fill-color-lighter);
  padding: 2px 6px;
  font-size: 10px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: var(--el-text-color-secondary);
}
.quota {
  flex-shrink: 0;
  border-radius: 999px;
  padding: 2px 6px;
  font-size: 10px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  &.q-danger { background: var(--el-color-danger-light-9); color: var(--el-color-danger); }
  &.q-warn { background: var(--el-color-warning-light-9); color: var(--el-color-warning); }
  &.q-ok { background: var(--el-fill-color-lighter); color: var(--el-text-color-secondary); }
}
.badge {
  flex-shrink: 0;
  border-radius: 6px;
  background: var(--el-fill-color);
  padding: 2px 6px;
  font-size: 10px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
  &.auth {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
  }
}
.subtitle {
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding-left: 16px;
  font-size: 10px;
  color: var(--el-text-color-placeholder);
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 6px;
  padding-left: 16px;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  border-radius: 999px;
  padding: 0 4px 0 6px;
  font-family: ui-monospace, monospace;
  font-size: 10px;
  font-weight: 500;
  line-height: 16px;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  &.off {
    background: var(--el-fill-color);
    color: var(--el-text-color-placeholder);
  }
}
.off-tag {
  font-family: var(--el-font-family);
  font-size: 9px;
  color: var(--el-text-color-placeholder);
}
.power-btn {
  display: flex;
  border: none;
  background: none;
  border-radius: 999px;
  padding: 2px;
  cursor: pointer;
  color: var(--el-color-primary-light-3);
  transition: color 0.15s ease, background-color 0.15s ease;
  &:hover { color: var(--el-color-danger); background: var(--el-color-primary-light-9); }
  .off & {
    color: var(--el-text-color-placeholder);
    &:hover { color: var(--el-color-success); background: var(--el-fill-color-dark); }
  }
}
.models {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 6px;
  padding-left: 16px;
}
.model-tag {
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  background: var(--el-fill-color);
  padding: 0 6px;
  font-size: 10px;
  font-weight: 500;
  line-height: 16px;
  color: var(--el-text-color-secondary);
}
.flow {
  display: flex;
  gap: 12px;
  margin-top: 4px;
  padding-left: 16px;
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  color: var(--el-text-color-placeholder);
}
</style>
