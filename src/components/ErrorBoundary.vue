<script setup lang="ts">
import { onErrorCaptured, ref } from "vue";

const crashed = ref(false);
const message = ref("");

onErrorCaptured((err) => {
  crashed.value = true;
  message.value = err instanceof Error ? err.message : String(err);
  console.error("[ErrorBoundary]", err);
  return false; // 阻止继续向上传播
});

function reloadPage() {
  window.location.reload();
}
</script>

<template>
  <slot v-if="!crashed" />
  <div v-else class="boundary-fallback">
    <el-result icon="error" title="页面出现异常" :sub-title="message">
      <template #extra>
        <el-button type="primary" @click="crashed = false">重试渲染</el-button>
        <el-button @click="reloadPage">刷新页面</el-button>
      </template>
    </el-result>
  </div>
</template>

<style scoped lang="scss">
.boundary-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
}
</style>
