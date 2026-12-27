<script setup lang="ts">
import { computed } from "vue";
import hljs from "highlight.js";

/** 代码示例展示块：highlight.js 高亮 + github-dark 主题（全局已引入）。 */
const props = withDefaults(
  defineProps<{
    code: string;
    language: string;
    /** 深底底色（默认与原版代码窗一致） */
    background?: string;
    maxHeight?: string;
  }>(),
  { background: "#111827", maxHeight: "28rem" },
);

const html = computed(() => {
  const lang = props.language && hljs.getLanguage(props.language) ? props.language : undefined;
  if (lang) {
    try {
      return hljs.highlight(props.code, { language: lang }).value;
    } catch {
      /* 落到默认转义 */
    }
  }
  return props.code.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
});
</script>

<template>
  <pre class="code-block hljs" :style="{ background, maxHeight }"><code v-html="html" /></pre>
</template>

<style scoped lang="scss">
.code-block {
  margin: 0;
  overflow: auto;
  padding: 16px 20px;
  font-size: 14px;
  line-height: 1.6;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  white-space: pre;
  word-break: normal;
  code {
    font-family: inherit;
    background: transparent;
    padding: 0;
  }
}
</style>
