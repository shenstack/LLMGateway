<script setup lang="ts">
import { CheckCircle2, Loader2, XCircle, Clock, FileText } from "lucide-vue-next";

defineProps<{ status: string }>();
</script>

<template>
  <CheckCircle2 v-if="status === 'ready'" :size="20" class="doc-icon ready" />
  <Loader2 v-else-if="status === 'processing'" :size="20" class="doc-icon processing spin" />
  <XCircle v-else-if="status === 'failed'" :size="20" class="doc-icon failed" />
  <Clock v-else-if="status === 'pending'" :size="20" class="doc-icon pending" />
  <FileText v-else :size="20" class="doc-icon pending" />
</template>

<style scoped lang="scss">
.doc-icon {
  height: 20px;
  width: 20px;
  flex-shrink: 0;
  &.ready { color: var(--el-color-success); }
  &.processing { color: var(--el-color-primary); }
  &.failed { color: var(--el-color-danger); }
  &.pending { color: var(--el-text-color-secondary); }
}
.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
