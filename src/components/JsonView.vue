<script setup lang="ts">
import { computed } from "vue";

/** 轻量 JSON 语法高亮（零依赖，迁移自 React 版 HighlightedJson）：
 *  key 蓝、string 绿、number 琥珀、bool/null 玫红、标点灰。 */
const JSON_TOKEN_RE =
  /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function highlightJson(text: string): string {
  const re = new RegExp(JSON_TOKEN_RE.source, "g");
  let html = "";
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) html += `<span class="jv-punc">${escapeHtml(text.slice(last, m.index))}</span>`;
    if (m[1] !== undefined) {
      if (m[2] !== undefined) {
        html += `<span class="jv-key">${escapeHtml(m[1])}</span><span class="jv-colon">${escapeHtml(m[2])}</span>`;
      } else {
        html += `<span class="jv-string">${escapeHtml(m[1])}</span>`;
      }
    } else if (m[3] !== undefined) {
      html += `<span class="jv-bool">${escapeHtml(m[3])}</span>`;
    } else if (m[4] !== undefined) {
      html += `<span class="jv-num">${escapeHtml(m[4])}</span>`;
    }
    last = re.lastIndex;
    if (m[0] === "") re.lastIndex++;
  }
  if (last < text.length) html += `<span class="jv-punc">${escapeHtml(text.slice(last))}</span>`;
  return html;
}

const props = defineProps<{ text: string }>();
const html = computed(() => highlightJson(props.text));
</script>

<template>
  <span class="json-view" v-html="html" />
</template>

<style scoped lang="scss">
.json-view {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  line-height: 1.6;
  word-break: break-all;
  white-space: pre-wrap;
}
.json-view :deep(.jv-key) { color: var(--el-color-primary); }
.json-view :deep(.jv-colon) { color: var(--el-text-color-placeholder); }
.json-view :deep(.jv-string) { color: var(--el-color-success); }
.json-view :deep(.jv-bool) { color: var(--el-color-danger); font-weight: 500; }
.json-view :deep(.jv-num) { color: var(--el-color-warning); }
.json-view :deep(.jv-punc) { color: var(--el-text-color-secondary); }
</style>
