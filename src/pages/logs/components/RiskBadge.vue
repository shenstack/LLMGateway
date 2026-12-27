<script setup lang="ts">
import { computed } from "vue";
import { ShieldAlert } from "lucide-vue-next";
import type { RequestLog } from "../../../types";
import { getRiskMeta, riskStyle } from "../logHelpers";

/** 风险等级胶囊徽标：等级色 + 标签 + 可选风险分（列表「安全」列与详情安全卡片共用）。 */
const props = defineProps<{ log: RequestLog }>();

const meta = computed(() => getRiskMeta(props.log.risk_level));
const style = computed(() => riskStyle(props.log.risk_level));
</script>

<template>
  <span class="risk-badge" :style="style" :title="log.risk_summary || undefined">
    <ShieldAlert :size="11" />
    {{ meta.label }}{{ log.risk_score > 0 ? ` ${log.risk_score}` : '' }}
  </span>
</template>

<style scoped lang="scss">
.risk-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border-radius: 999px;
  border: 1px solid var(--el-border-color-lighter);
  padding: 2px 10px;
  font-size: 11px;
  font-weight: 500;
  white-space: nowrap;
}
</style>
