<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from "vue";
import { Tag } from "lucide-vue-next";
import { wikiApi, type WikiTag } from "../../../../lib/api";

const props = defineProps<{
  projectId: string;
  onTagClick?: (tag: string) => void;
}>();

const tags = ref<WikiTag[]>([]);
const loading = ref(true);

// 与项目切换同步刷新；seq 守卫丢弃过期响应（对齐原版 active 标记 + 依赖 projectId 的重跑）
let requestSeq = 0;
function loadTags() {
  const seq = ++requestSeq;
  loading.value = true;
  wikiApi
    .getTags(props.projectId, 16)
    .then((data) => {
      if (seq === requestSeq) tags.value = data;
    })
    .catch(() => {})
    .finally(() => {
      if (seq === requestSeq) loading.value = false;
    });
}

watch(() => props.projectId, loadTags, { immediate: true });

onBeforeUnmount(() => {
  requestSeq += 1;
});
</script>

<template>
  <div v-if="loading && tags.length === 0" class="surface data-card skeleton">
    <div class="skeleton-title" />
    <div class="skeleton-row">
      <div v-for="i in 6" :key="i" class="skeleton-chip" />
    </div>
  </div>
  <div v-else-if="tags.length > 0" class="surface data-card">
    <div class="head">
      <Tag :size="13" class="head-icon" />
      <span class="head-title">标签</span>
      <span class="head-dot">·</span>
      <span class="head-hint">从页面 frontmatter 自动提取</span>
      <span v-if="onTagClick" class="head-hint head-hint-right">点击标签快速搜索</span>
    </div>
    <div class="tag-list">
      <button
        v-for="(tag, i) in tags"
        :key="tag.word"
        type="button"
        class="tag-chip"
        :class="[onTagClick ? 'clickable' : 'static', `tone-${i % 8}`]"
        :title="`${tag.count} 个页面`"
        @click="onTagClick?.(tag.word)"
      >
        {{ tag.word }}
        <span class="tag-count">{{ tag.count }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss">
.surface {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
}
.data-card {
  padding: 16px;
}
.skeleton {
  animation: pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;
}
.skeleton-title {
  width: 96px;
  height: 16px;
  border-radius: 6px;
  background: var(--el-fill-color);
}
.skeleton-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 12px;
}
.skeleton-chip {
  width: 64px;
  height: 20px;
  border-radius: 999px;
  background: var(--el-fill-color);
}
.head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
}
.head-icon {
  color: var(--el-text-color-placeholder);
}
.head-title {
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
}
.head-dot {
  font-size: 10px;
  color: var(--el-text-color-placeholder);
}
.head-hint {
  font-size: 10px;
  color: var(--el-text-color-placeholder);
}
.head-hint-right {
  margin-left: auto;
}
.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.tag-chip {
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  border: 1px solid transparent;
  padding: 2px 8px;
  font-size: 10px;
  font-weight: 500;
  line-height: 1.5;
  transition: all 0.15s ease;
  &.clickable {
    cursor: pointer;
    &:hover {
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
    }
  }
  &.static {
    cursor: default;
  }
}
.tag-count {
  margin-left: 4px;
  font-size: 9px;
  opacity: 0.6;
}
// 彩色标签：半透明底色在明暗主题下自动适配（暗色下为深底淡彩），文字在暗色下提亮
.tone-0 {
  border-color: color-mix(in srgb, #8b5cf6 30%, transparent);
  background: color-mix(in srgb, #8b5cf6 10%, transparent);
  color: #6d28d9;
  &:hover {
    background: color-mix(in srgb, #8b5cf6 16%, transparent);
  }
}
.tone-1 {
  border-color: color-mix(in srgb, #3b82f6 30%, transparent);
  background: color-mix(in srgb, #3b82f6 10%, transparent);
  color: #1d4ed8;
  &:hover {
    background: color-mix(in srgb, #3b82f6 16%, transparent);
  }
}
.tone-2 {
  border-color: color-mix(in srgb, #10b981 30%, transparent);
  background: color-mix(in srgb, #10b981 10%, transparent);
  color: #047857;
  &:hover {
    background: color-mix(in srgb, #10b981 16%, transparent);
  }
}
.tone-3 {
  border-color: color-mix(in srgb, #f59e0b 30%, transparent);
  background: color-mix(in srgb, #f59e0b 10%, transparent);
  color: #b45309;
  &:hover {
    background: color-mix(in srgb, #f59e0b 16%, transparent);
  }
}
.tone-4 {
  border-color: color-mix(in srgb, #f43f5e 30%, transparent);
  background: color-mix(in srgb, #f43f5e 10%, transparent);
  color: #be123c;
  &:hover {
    background: color-mix(in srgb, #f43f5e 16%, transparent);
  }
}
.tone-5 {
  border-color: color-mix(in srgb, #6366f1 30%, transparent);
  background: color-mix(in srgb, #6366f1 10%, transparent);
  color: #4338ca;
  &:hover {
    background: color-mix(in srgb, #6366f1 16%, transparent);
  }
}
.tone-6 {
  border-color: color-mix(in srgb, #06b6d4 30%, transparent);
  background: color-mix(in srgb, #06b6d4 10%, transparent);
  color: #0e7490;
  &:hover {
    background: color-mix(in srgb, #06b6d4 16%, transparent);
  }
}
.tone-7 {
  border-color: color-mix(in srgb, #d946ef 30%, transparent);
  background: color-mix(in srgb, #d946ef 10%, transparent);
  color: #a21caf;
  &:hover {
    background: color-mix(in srgb, #d946ef 16%, transparent);
  }
}
:global(html.dark) .tone-0 { color: #c4b5fd; }
:global(html.dark) .tone-1 { color: #93c5fd; }
:global(html.dark) .tone-2 { color: #6ee7b7; }
:global(html.dark) .tone-3 { color: #fcd34d; }
:global(html.dark) .tone-4 { color: #fda4af; }
:global(html.dark) .tone-5 { color: #a5b4fc; }
:global(html.dark) .tone-6 { color: #67e8f9; }
:global(html.dark) .tone-7 { color: #f0abfc; }
@keyframes pulse {
  50% {
    opacity: 0.5;
  }
}
</style>
