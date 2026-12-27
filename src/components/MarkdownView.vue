<script setup lang="ts">
import { computed } from "vue";
import { renderMarkdown } from "../lib/markdown";

const props = defineProps<{ source: string; html?: boolean }>();
const html = computed(() => renderMarkdown(props.source, { html: props.html }));
</script>

<template>
  <div class="markdown-view" v-html="html" />
</template>

<style scoped lang="scss">
.markdown-view {
  font-size: 14px;
  line-height: 1.7;
  color: var(--el-text-color-primary);
  word-break: break-word;

  :deep(h1), :deep(h2), :deep(h3), :deep(h4) {
    font-weight: 600;
    margin: 0.6em 0 0.4em;
    line-height: 1.4;
  }
  :deep(h1) { font-size: 1.25em; }
  :deep(h2) { font-size: 1.15em; }
  :deep(h3) { font-size: 1.05em; }
  :deep(p) { margin: 0.5em 0; }
  :deep(ul), :deep(ol) { margin: 0.5em 0; padding-left: 1.4em; }
  :deep(ul) { list-style: disc; }
  :deep(ol) { list-style: decimal; }
  :deep(li) { margin: 0.15em 0; }
  :deep(a) { color: var(--el-color-primary); text-decoration: none; }
  :deep(a:hover) { text-decoration: underline; }
  :deep(blockquote) {
    margin: 0.6em 0;
    padding: 0.3em 0.9em;
    border-left: 3px solid var(--el-border-color);
    color: var(--el-text-color-secondary);
  }
  :deep(pre.hljs-code) {
    margin: 0.6em 0;
    background: #0d1117; // 代码块固定深底，配 github-dark 高亮主题，亮暗主题下均可读
    border-radius: var(--el-border-radius-base);
    padding: 12px;
    overflow: auto;
    font-size: 13px;
    line-height: 1.6;
  }
  :deep(pre.hljs-code > code) { color: #e6edf3; }
  :deep(code) {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.88em;
  }
  :deep(:not(pre) > code) {
    background: var(--el-fill-color);
    border-radius: 4px;
    padding: 1px 6px;
    color: var(--el-color-primary);
  }
  :deep(table) { border-collapse: collapse; margin: 0.6em 0; }
  :deep(th), :deep(td) {
    border: 1px solid var(--el-border-color-lighter);
    padding: 6px 10px;
  }
  :deep(th) { background: var(--el-fill-color-light); font-weight: 600; }
  :deep(hr) { border: none; border-top: 1px solid var(--el-border-color-lighter); margin: 0.8em 0; }
  :deep(img) { max-width: 100%; }
}
</style>
