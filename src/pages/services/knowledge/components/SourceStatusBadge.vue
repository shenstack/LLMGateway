<script setup lang="ts">
import { CheckCircle2, Loader2, XCircle, Clock } from "lucide-vue-next";

defineProps<{ status: string }>();
</script>

<template>
  <span v-if="status === 'done'" class="badge done"><CheckCircle2 :size="12" /> 完成</span>
  <span v-else-if="status === 'processing'" class="badge processing"><Loader2 :size="12" class="spin" /> 处理中</span>
  <span v-else-if="status === 'error'" class="badge error"><XCircle :size="12" /> 失败</span>
  <span v-else class="badge pending"><Clock :size="12" /> 等待中</span>
</template>

<style scoped lang="scss">
.badge {
  display: flex;
  align-items: center;
  gap: 4px;
  &.done { color: var(--el-color-success); }
  &.processing { color: var(--el-color-primary); }
  &.error { color: var(--el-color-danger); }
  &.pending { color: var(--el-text-color-secondary); }
}
.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
