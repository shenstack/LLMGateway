<script setup lang="ts">
import { CheckCircle2, Loader2, XCircle, Clock } from "lucide-vue-next";

defineProps<{ status: string }>();
</script>

<template>
  <span v-if="status === 'ready'" class="badge ready"><CheckCircle2 :size="12" /> 就绪</span>
  <span v-else-if="status === 'building'" class="badge building"><Loader2 :size="12" class="spin" /> 构建中</span>
  <span v-else-if="status === 'error'" class="badge error"><XCircle :size="12" /> 失败</span>
  <span v-else-if="status === 'none'" class="badge pending"><Clock :size="12" /> 未构建</span>
  <span v-else class="badge pending"><Clock :size="12" /> {{ status }}</span>
</template>

<style scoped lang="scss">
.badge {
  display: flex;
  align-items: center;
  gap: 4px;
  &.ready { color: var(--el-color-success); }
  &.building { color: var(--el-color-primary); }
  &.error { color: var(--el-color-danger); }
  &.pending { color: var(--el-text-color-secondary); }
}
.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
