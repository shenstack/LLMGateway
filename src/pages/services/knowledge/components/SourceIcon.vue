<script setup lang="ts">
import { GitBranch, Link, FolderOpen, FileText } from "lucide-vue-next";

defineProps<{ type: string }>();
</script>

<template>
  <GitBranch v-if="type === 'git'" :size="20" class="source-icon" />
  <Link v-else-if="type === 'url'" :size="20" class="source-icon" />
  <FolderOpen v-else-if="type === 'local_dir'" :size="20" class="source-icon" />
  <FileText v-else :size="20" class="source-icon" />
</template>

<style scoped lang="scss">
.source-icon {
  height: 20px;
  width: 20px;
  flex-shrink: 0;
  color: var(--el-text-color-secondary);
}
</style>
