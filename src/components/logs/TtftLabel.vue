<script setup lang="ts">
import { computed } from "vue";
import { Zap } from "lucide-vue-next";
import { formatDuration } from "../../lib/constants";

/** 列表「耗时」列上方的首字耗时小字；无数据不渲染。 */
const props = defineProps<{ ttftMs?: number | null }>();
const visible = computed(() => props.ttftMs != null && props.ttftMs > 0);
</script>

<template>
  <span v-if="visible" class="ttft-label" title="首字耗时（TTFT）">
    <Zap :size="9" class="zap" /> {{ formatDuration(props.ttftMs!) }}
  </span>
</template>

<style scoped lang="scss">
.ttft-label {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 10px;
  color: var(--el-text-color-placeholder);
  white-space: nowrap;
}
.zap {
  color: var(--el-color-warning);
}
</style>
