<script setup lang="ts">
import { ref } from "vue";
import { Terminal, ChevronDown } from "lucide-vue-next";
import { parseCurlToChannel, type CurlChannelParseResult } from "../../../../lib/curl";

// curl 快速导入（默认收起）：解析粘贴的 curl，交给父组件填充协议 / Base URL / Key / 模型。
const emit = defineEmits<{ apply: [parsed: CurlChannelParseResult] }>();

const CURL_PLACEHOLDER =
  "curl https://api.example.com/v1/chat/completions \\\n  -H 'Authorization: Bearer sk-...' \\\n  -d '{\"model\":\"gpt-4o-mini\",\"messages\":[{\"role\":\"user\",\"content\":\"hi\"}]}'";

const curlOpen = ref(false);
const curlInput = ref("");
const curlError = ref<string | null>(null);

function handleCurlImport() {
  const input = curlInput.value.trim();
  if (!input) {
    curlError.value = "请先粘贴 curl 命令";
    return;
  }
  const parsed = parseCurlToChannel(input);
  if (!parsed) {
    curlError.value = "无法解析该命令：请确认是包含 URL 的合法 curl 请求（支持带 \\ 换行与引号）";
    return;
  }
  curlError.value = null;
  curlInput.value = "";
  curlOpen.value = false;
  emit("apply", parsed);
}
</script>

<template>
  <div class="curl-panel">
    <button
      type="button"
      class="curl-toggle"
      :aria-expanded="curlOpen"
      @click="curlOpen = !curlOpen"
    >
      <Terminal :size="15" class="curl-icon" />
      <span class="curl-title">从 curl 导入</span>
      <span class="curl-hint">
        {{ curlOpen ? "收起" : "粘贴 curl 命令，一键填充配置" }}
        <ChevronDown :size="14" class="curl-chevron" :class="{ rotated: curlOpen }" />
      </span>
    </button>

    <div v-if="curlOpen" class="curl-body">
      <el-input
        v-model="curlInput"
        type="textarea"
        :rows="5"
        resize="vertical"
        class="mono"
        :placeholder="CURL_PLACEHOLDER"
        autocomplete="off"
        spellcheck="false"
        @input="curlError = null"
      />
      <div class="curl-row">
        <p class="curl-help">
          使用方法：从终端或厂商文档复制任意 OpenAI / Anthropic / Ollama 兼容的 curl 命令，粘贴到上方后点击「解析并填充」，
          将自动识别协议、Base URL、API Key（Bearer / x-api-key）与模型，并填入下方表单；填充后仍可手动微调再保存。
        </p>
        <el-button class="curl-apply" @click="handleCurlImport">解析并填充</el-button>
      </div>
      <p v-if="curlError" class="curl-error">{{ curlError }}</p>
    </div>
  </div>
</template>

<style scoped lang="scss">
.curl-panel {
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  overflow: hidden;
}
.curl-toggle {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 8px;
  border: none;
  background: none;
  padding: 12px 16px;
  text-align: left;
  cursor: pointer;
}
.curl-icon {
  flex-shrink: 0;
  color: var(--el-color-primary);
}
.curl-title {
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.curl-hint {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.curl-chevron {
  transition: transform 0.15s ease;
  &.rotated { transform: rotate(180deg); }
}
.curl-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  border-top: 1px solid var(--el-border-color-lighter);
  padding: 14px 16px;
}
.mono {
  :deep(.el-textarea__inner) {
    font-family: ui-monospace, monospace;
    font-size: 12px;
    line-height: 1.6;
  }
}
.curl-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.curl-help {
  margin: 0;
  font-size: 12px;
  line-height: 20px;
  color: var(--el-text-color-secondary);
}
.curl-apply { flex-shrink: 0; }
.curl-error {
  margin: 0;
  border-radius: 12px;
  border: 1px solid var(--el-color-danger-light-5);
  background: var(--el-color-danger-light-9);
  padding: 8px 12px;
  font-size: 12px;
  color: var(--el-color-danger);
}
</style>
