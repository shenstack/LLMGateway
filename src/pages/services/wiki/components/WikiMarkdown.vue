<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import MarkdownView from "../../../../components/MarkdownView.vue";
import { serverApi } from "../../../../lib/api";
import { isTauriRuntime } from "../../../../lib/runtime";

const props = defineProps<{ content: string }>();

// 渲染前去掉 YAML frontmatter
function stripFrontmatter(content: string): string {
  if (content.startsWith("---\n")) {
    const end = content.indexOf("\n---\n", 4);
    if (end !== -1) return content.slice(end + 5);
  }
  return content;
}

// 把 markdown 中 root-relative 的 `/api/wiki/...` URL 补成绝对地址。
// 只匹配出现在括号/引号后（`(`、`"`、`'`）的路径，避免误伤已是 http://... 的链接。
function absolutizeWikiApiUrls(md: string, baseUrl: string): string {
  return md.replace(/([("'])\/api\/wiki\//g, `$1${baseUrl}/api/wiki/`);
}

// 桌面端（tauri WebView）无法解析 root-relative 的 /api/...（base 是 tauri://），
// 渲染前把图像/链接 URL 补成本机服务绝对地址 http://127.0.0.1:{port}/api/...
// Web 面板与 location.origin 同源，相对路径可直接解析，无需转换。
const serverBase = ref<string | null>(null);
let active = true;

onMounted(() => {
  if (!isTauriRuntime()) return;
  serverApi
    .getStatus()
    .then((s) => {
      if (active && s.port > 0) serverBase.value = `http://127.0.0.1:${s.port}`;
    })
    .catch(() => {});
});

onBeforeUnmount(() => {
  active = false;
});

const body = computed(() =>
  stripFrontmatter(serverBase.value ? absolutizeWikiApiUrls(props.content, serverBase.value) : props.content),
);
</script>

<template>
  <div class="wiki-markdown">
    <!-- html=true：解析内嵌 HTML 并经白名单净化（对齐原 rehype-raw + rehype-sanitize） -->
    <MarkdownView :source="body" html />
  </div>
</template>

<style scoped lang="scss">
.wiki-markdown {
  min-width: 0;
  color: var(--el-text-color-primary);
}
</style>
