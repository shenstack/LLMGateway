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
  border-radius: 16px;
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
.tone-0 {
  border-color: #ddd6fe;
  background: #f5f3ff;
  color: #6d28d9;
  &:hover {
    background: #ede9fe;
  }
}
.tone-1 {
  border-color: #bfdbfe;
  background: #eff6ff;
  color: #1d4ed8;
  &:hover {
    background: #dbeafe;
  }
}
.tone-2 {
  border-color: #a7f3d0;
  background: #ecfdf5;
  color: #047857;
  &:hover {
    background: #d1fae5;
  }
}
.tone-3 {
  border-color: #fde68a;
  background: #fffbeb;
  color: #b45309;
  &:hover {
    background: #fef3c7;
  }
}
.tone-4 {
  border-color: #fecdd3;
  background: #fff1f2;
  color: #be123c;
  &:hover {
    background: #ffe4e6;
  }
}
.tone-5 {
  border-color: #c7d2fe;
  background: #eef2ff;
  color: #4338ca;
  &:hover {
    background: #e0e7ff;
  }
}
.tone-6 {
  border-color: #a5f3fc;
  background: #ecfeff;
  color: #0e7490;
  &:hover {
    background: #cffafe;
  }
}
.tone-7 {
  border-color: #f5d0fe;
  background: #fdf4ff;
  color: #a21caf;
  &:hover {
    background: #fae8ff;
  }
}
@keyframes pulse {
  50% {
    opacity: 0.5;
  }
}
</style>
