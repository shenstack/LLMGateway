<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import { toolArgumentsSource } from "../../lib/auditLog";
import { formatToolArguments } from "../../lib/toolArguments";
import { writeClipboard } from "../../lib/runtime";

/** 工具调用明细：工具名 + 参数可读/JSON 双视图 + 三种复制（迁移自 AuditToolCall.tsx）。 */
const props = defineProps<{
  toolCall: {
    id?: string;
    function?: { name?: string; arguments?: unknown };
  };
}>();

const jsonView = ref(false);
const copiedMode = ref<string | null>(null);
const copyError = ref(false);
let copiedTimer: ReturnType<typeof setTimeout> | null = null;

const argumentsValue = computed(() => props.toolCall.function?.arguments);
const sourceArguments = computed(() => toolArgumentsSource(argumentsValue.value));
const formattedArguments = computed(() => formatToolArguments(argumentsValue.value));
const formattedJson = computed(() => JSON.stringify(props.toolCall, null, 2) ?? "");

async function copy(text: string, mode: string) {
  try {
    await writeClipboard(text);
    copyError.value = false;
    copiedMode.value = mode;
    copiedTimer = setTimeout(() => { copiedMode.value = null; }, 1500);
  } catch {
    copyError.value = true;
  }
}

onBeforeUnmount(() => {
  if (copiedTimer) clearTimeout(copiedTimer);
});
</script>

<template>
  <div class="audit-tool-call">
    <div class="head">
      <div class="tool-id">
        <span class="name-badge">🔧 {{ toolCall.function?.name }}</span>
        <span v-if="toolCall.id" class="call-id">{{ toolCall.id }}</span>
      </div>
      <div class="actions">
        <button
          type="button"
          class="action-btn"
          title="复制解析后的参数字段；字符串不做二次反转义，对象参数序列化为 JSON。完整入库存文请使用源数据视图。"
          @click="copy(sourceArguments, 'source')"
        >
          {{ copiedMode === 'source' ? '已复制原文' : typeof argumentsValue === 'string' ? '复制原文' : '复制参数 JSON' }}
        </button>
        <button type="button" class="action-btn" @click="copy(formattedArguments, 'readable')">
          {{ copiedMode === 'readable' ? '已复制可读内容' : '复制可读内容' }}
        </button>
        <button type="button" class="action-btn" @click="jsonView = !jsonView">
          {{ jsonView ? '可读参数' : '工具调用 JSON' }}
        </button>
      </div>
    </div>
    <div class="box">
      <div class="box-head">
        <span>{{ jsonView ? '工具调用 JSON（格式化展示）' : '工具参数（可读展示，可能展开字符串转义）' }}</span>
        <button v-if="jsonView" type="button" class="json-copy" @click="copy(formattedJson, 'json')">
          {{ copiedMode === 'json' ? '已复制 JSON' : '复制格式化 JSON' }}
        </button>
      </div>
      <pre class="box-pre">{{ jsonView ? formattedJson : formattedArguments }}</pre>
    </div>
    <p v-if="copyError" role="alert" class="copy-error">复制失败，请重试。</p>
  </div>
</template>

<style scoped lang="scss">
.audit-tool-call {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 8px 0;
}
.head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.tool-id {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.name-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border-radius: 6px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color);
  padding: 2px 6px;
  font-size: 10px;
  font-weight: 600;
  color: var(--el-text-color-regular);
  word-break: break-all;
}
.call-id {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: var(--el-text-color-placeholder);
}
.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  font-size: 10px;
}
.action-btn {
  border-radius: 6px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 4px 8px;
  font-size: 10px;
  color: var(--el-text-color-regular);
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease;
  &:hover {
    border-color: var(--el-color-primary-light-5);
    color: var(--el-color-primary);
  }
}
.box {
  overflow: hidden;
  border-radius: 6px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-light);
}
.box-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  padding: 6px 12px;
  font-size: 10px;
  color: var(--el-text-color-secondary);
}
.json-copy {
  border: none;
  background: none;
  padding: 0;
  font-size: 10px;
  color: var(--el-color-primary);
  cursor: pointer;
}
.box-pre {
  max-height: 360px;
  max-width: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  margin: 0;
  padding: 12px;
  font-size: 12px;
  line-height: 1.6;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: var(--el-text-color-regular);
  white-space: pre-wrap;
  word-break: break-word;
  overflow-wrap: anywhere;
}
.copy-error {
  margin: 0;
  font-size: 12px;
  color: var(--el-color-danger);
}
</style>
