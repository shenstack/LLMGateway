<script setup lang="ts">
import { ref, watch } from "vue";
import { Search, Sparkles } from "lucide-vue-next";
import { kbApi, type KbSearchResult, type KbTag, type KnowledgeBase } from "../../../../../lib/api";

const props = defineProps<{ kb: KnowledgeBase }>();

const query = ref("");
const results = ref<KbSearchResult[]>([]);
const searching = ref(false);
const searched = ref(false);
const tags = ref<KbTag[]>([]);
const tagsLoading = ref(false);

// 载入高频词作为快捷检索项（切片数为 0 时不请求）
watch(
  [() => props.kb.id, () => props.kb.chunk_count],
  ([kbId, chunkCount], _old, onCleanup) => {
    if (chunkCount === 0) return;
    let active = true;
    tagsLoading.value = true;
    kbApi.getTags(kbId, 8)
      .then((data) => { if (active) tags.value = data; })
      .catch(() => {})
      .finally(() => { if (active) tagsLoading.value = false; });
    onCleanup(() => { active = false; });
  },
  { immediate: true },
);

async function handleSearch(searchQuery?: string) {
  const q = (searchQuery ?? query.value).trim();
  if (!q) return;
  if (searchQuery) query.value = searchQuery;
  searching.value = true;
  searched.value = true;
  try {
    const data = await kbApi.search({ query: q, kb_id: props.kb.id, top_k: 10 });
    results.value = data;
  } catch (e) {
    console.error(e);
  } finally {
    searching.value = false;
  }
}

function onQueryKeydown(e: Event | KeyboardEvent) {
  if (!(e instanceof KeyboardEvent)) return;
  // 中文输入法组合输入中的回车不触发搜索
  if (e.key === "Enter" && !e.isComposing && e.keyCode !== 229) void handleSearch();
}
</script>

<template>
  <div class="search-tab">
    <!-- 搜索框 -->
    <div class="search-row">
      <el-input
        v-model="query"
        class="search-input"
        placeholder="输入搜索内容..."
        @keydown="onQueryKeydown"
      />
      <el-button type="primary" :loading="searching" :disabled="searching || !query.trim()" @click="handleSearch()">
        <Search v-if="!searching" :size="16" />
        搜索
      </el-button>
    </div>

    <!-- 快捷检索词 -->
    <div v-if="tagsLoading || tags.length > 0" class="quick-row">
      <span class="quick-label"><Sparkles :size="12" />快速检索</span>
      <template v-if="tagsLoading">
        <div v-for="i in 5" :key="i" class="tag-skeleton" />
      </template>
      <template v-else>
        <button
          v-for="tag in tags"
          :key="tag.word"
          type="button"
          class="quick-tag"
          @click="query = tag.word"
        >
          {{ tag.word }}
        </button>
      </template>
    </div>

    <!-- 无结果 -->
    <div v-if="searched && !searching && results.length === 0" class="surface empty-state">
      <Search :size="32" class="empty-icon" />
      <p class="empty-title">未找到相关内容</p>
    </div>

    <!-- 结果列表 -->
    <div v-if="results.length > 0" class="result-list">
      <div v-for="(r, i) in results" :key="r.chunk_id" class="result-card">
        <div class="result-head">
          <span class="rank-pill">#{{ i + 1 }}</span>
          <span class="result-name">{{ r.filename }}</span>
          <span class="result-score">相似度: {{ (r.score * 100).toFixed(1) }}%</span>
        </div>
        <p class="result-content">{{ r.content }}</p>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.search-tab {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.search-row {
  display: flex;
  gap: 8px;
}
.search-input { flex: 1; min-width: 0; }

.quick-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.quick-label {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
}
.tag-skeleton {
  height: 24px;
  width: 64px;
  border-radius: 999px;
  background: var(--el-fill-color);
  animation: pulse 1.5s ease-in-out infinite;
}
.quick-tag {
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  border: 1px solid var(--el-border-color-lighter);
  background: linear-gradient(135deg, var(--el-fill-color-light), var(--app-surface));
  padding: 4px 12px;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-regular);
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
  &:hover {
    border-color: var(--el-color-primary-light-7);
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
  }
}

.surface {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
}
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 48px 24px;
  text-align: center;
}
.empty-icon { color: var(--el-text-color-placeholder); }
.empty-title {
  margin: 0;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}

.result-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.result-card {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 16px;
}
.result-head {
  margin-bottom: 8px;
  display: flex;
  align-items: center;
  gap: 8px;
}
.rank-pill {
  border-radius: 4px;
  background: var(--el-color-primary-light-9);
  padding: 2px 8px;
  font-size: 10px;
  font-weight: 500;
  color: var(--el-color-primary);
}
.result-name {
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-regular);
}
.result-score {
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}
.result-content {
  margin: 0;
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 6;
  white-space: pre-wrap;
  font-size: 14px;
  color: var(--el-text-color-regular);
}

@keyframes pulse { 50% { opacity: 0.5; } }
</style>
