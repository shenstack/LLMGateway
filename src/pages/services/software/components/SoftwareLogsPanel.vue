<script setup lang="ts">
import type { SoftwareToolLog } from "../../../../types";
import SoftwareLogRow from "./SoftwareLogRow.vue";
import SoftwarePagination from "./SoftwarePagination.vue";

// 「近期调用」区块：全部软件工具调用日志 + 分页
defineProps<{
  logs: SoftwareToolLog[];
  pagedLogs: SoftwareToolLog[];
  page: number;
  totalPages: number;
}>();

const emit = defineEmits<{
  "update:page": [p: number];
}>();
</script>

<template>
  <div class="logs-card">
    <div v-if="logs.length === 0" class="logs-empty">
      暂无调用记录。通过 /mcp 调用软件工具后在这里查看。
    </div>
    <template v-else>
      <div class="log-list">
        <SoftwareLogRow v-for="l in pagedLogs" :key="l.id" :log="l" />
      </div>
      <SoftwarePagination
        v-if="totalPages > 1"
        compact
        :page="page"
        :total-pages="totalPages"
        :total="logs.length"
        @page="(p) => emit('update:page', p)"
      />
    </template>
  </div>
</template>

<style scoped lang="scss">
.logs-card {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 16px;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
}
.logs-empty {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.log-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
</style>
