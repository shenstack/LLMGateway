<script setup lang="ts">
import { onBeforeUnmount, ref } from "vue";
import { writeClipboard } from "../../lib/runtime";

/** 审计原文/JSON 文本面板：标题 + 复制按钮 + 等宽文本区（迁移自 AuditTextPanel.tsx）。 */
const props = withDefaults(defineProps<{
  title: string;
  description?: string;
  text: string | null;
  copyLabel?: string;
}>(), {
  copyLabel: "复制原文",
});

const copied = ref(false);
const copyError = ref(false);
let copiedTimer: ReturnType<typeof setTimeout> | null = null;

async function handleCopy() {
  if (props.text === null) return;
  try {
    await writeClipboard(props.text);
    copyError.value = false;
    copied.value = true;
    copiedTimer = setTimeout(() => { copied.value = false; }, 1500);
  } catch {
    copyError.value = true;
  }
}

onBeforeUnmount(() => {
  if (copiedTimer) clearTimeout(copiedTimer);
});
</script>

<template>
  <div class="audit-text-panel">
    <div class="head">
      <span class="title">{{ title }}</span>
      <button v-if="text !== null" type="button" class="copy-btn" @click="handleCopy">
        {{ copied ? '已复制' : copyLabel }}
      </button>
    </div>
    <p v-if="description" class="desc">{{ description }}</p>
    <p v-if="copyError" role="alert" class="copy-error">复制失败，请重试。</p>
    <pre v-if="text !== null" class="text-box">{{ text }}</pre>
    <p v-else class="empty">无内容记录</p>
  </div>
</template>

<style scoped lang="scss">
.audit-text-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.title {
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-regular);
}
.copy-btn {
  border-radius: 6px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 4px 8px;
  font-size: 12px;
  color: var(--el-text-color-regular);
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease;
  &:hover {
    border-color: var(--el-color-primary-light-5);
    color: var(--el-color-primary);
  }
}
.desc {
  margin: 0;
  font-size: 11px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}
.copy-error {
  margin: 0;
  font-size: 12px;
  color: var(--el-color-danger);
}
.text-box {
  max-height: 420px;
  width: 100%;
  max-width: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  margin: 0;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-light);
  padding: 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  white-space: pre-wrap;
  word-break: break-word;
  overflow-wrap: anywhere;
  color: var(--el-text-color-regular);
}
.empty {
  margin: 0;
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}
</style>
