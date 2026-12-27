<script setup lang="ts">
import { ref, watch } from "vue";
import { Tag } from "lucide-vue-next";
import { kbApi, type KbTag } from "../../../../lib/api";

const props = defineProps<{ kbId: string; chunkCount: number }>();

const tags = ref<KbTag[]>([]);
const loading = ref(false);

// 原版 useEffect([kbId, chunkCount])：切片数为 0 时不请求
watch(
  [() => props.kbId, () => props.chunkCount],
  ([kbId, chunkCount], _old, onCleanup) => {
    if (chunkCount === 0) return;
    let active = true;
    loading.value = true;
    kbApi.getTags(kbId, 12)
      .then((data) => { if (active) tags.value = data; })
      .catch(() => {})
      .finally(() => { if (active) loading.value = false; });
    onCleanup(() => { active = false; });
  },
  { immediate: true },
);
</script>

<template>
  <div v-if="loading && tags.length === 0" class="tags-bar">
    <div v-for="i in 5" :key="i" class="tag-skeleton" />
  </div>
  <div v-else-if="tags.length > 0" class="tags-bar">
    <Tag :size="11" class="tag-icon" />
    <span v-for="(tag, i) in tags" :key="tag.word" class="tag-chip" :class="'tag-c' + (i % 8)">
      {{ tag.word }}
    </span>
  </div>
</template>

<style scoped lang="scss">
@use "sass:map";

.tags-bar {
  margin-top: 10px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.tag-icon {
  flex-shrink: 0;
  color: var(--el-text-color-secondary);
}
.tag-skeleton {
  height: 20px;
  width: 48px;
  border-radius: 999px;
  background: var(--el-fill-color);
  animation: pulse 1.5s ease-in-out infinite;
}
.tag-chip {
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  border: 1px solid;
  padding: 2px 8px;
  font-size: 10px;
  font-weight: 500;
}
// 标签调色板（对齐原版 8 色循环）
$tag-palette: (
  0: (bg: #eff6ff, fg: #2563eb, bd: #dbeafe),
  1: (bg: #f5f3ff, fg: #7c3aed, bd: #ede9fe),
  2: (bg: #ecfdf5, fg: #059669, bd: #d1fae5),
  3: (bg: #fffbeb, fg: #d97706, bd: #fef3c7),
  4: (bg: #fff1f2, fg: #f43f5e, bd: #ffe4e6),
  5: (bg: #ecfeff, fg: #0891b2, bd: #cffafe),
  6: (bg: #eef2ff, fg: #4f46e5, bd: #e0e7ff),
  7: (bg: #f0fdfa, fg: #0d9488, bd: #ccfbf1),
);
@each $idx, $c in $tag-palette {
  .tag-c#{$idx} {
    background: map.get($c, bg);
    color: map.get($c, fg);
    border-color: map.get($c, bd);
  }
}
@keyframes pulse {
  50% { opacity: 0.5; }
}
</style>
