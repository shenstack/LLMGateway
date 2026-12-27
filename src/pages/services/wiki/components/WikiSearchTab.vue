<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from "vue";
import { Inbox, Loader2, Search, Sparkles } from "lucide-vue-next";
import { wikiApi, type WikiProject, type WikiSearchResult, type WikiTag } from "../../../../lib/api";

const props = defineProps<{
  project: WikiProject;
  initialQuery?: string | null;
  onInitialQueryConsumed?: () => void;
}>();

const query = ref(props.initialQuery ?? "");
const results = ref<WikiSearchResult[]>([]);
const searching = ref(false);
const searched = ref(false);
const tags = ref<WikiTag[]>([]);
const tagsLoading = ref(false);

// 加载标签作为预置搜索词
let tagsSeq = 0;
function loadTags() {
  const seq = ++tagsSeq;
  tagsLoading.value = true;
  wikiApi
    .getTags(props.project.id, 12)
    .then((data) => {
      if (seq === tagsSeq) tags.value = data;
    })
    .catch(() => {})
    .finally(() => {
      if (seq === tagsSeq) tagsLoading.value = false;
    });
}

watch(() => props.project.id, loadTags, { immediate: true });

onBeforeUnmount(() => {
  tagsSeq += 1;
});

async function handleSearch(searchQuery?: string) {
  const q = (searchQuery ?? query.value).trim();
  if (!q) return;
  if (searchQuery) query.value = searchQuery;
  searching.value = true;
  searched.value = true;
  try {
    const data = await wikiApi.search(props.project.id, q, 10);
    results.value = data;
  } catch {
    /* ignore */
  } finally {
    searching.value = false;
  }
}

// 概览页点击标签后带 initialQuery 进入搜索：自动填入并触发搜索，随后通知父组件消费掉该值
watch(
  () => props.initialQuery,
  (value) => {
    if (value) {
      query.value = value;
      void handleSearch(value);
      props.onInitialQueryConsumed?.();
    }
  },
  { immediate: true },
);

function onKeydown(e: KeyboardEvent) {
  if (e.key === "Enter" && !e.isComposing && e.keyCode !== 229) void handleSearch();
}

const SEARCH_TYPES = ["entity", "concept", "summary"];
function typeClass(pageType: string): string {
  return SEARCH_TYPES.includes(pageType) ? `type-${pageType}` : "type-default";
}
</script>

<template>
  <div class="search-tab">
    <div class="surface search-card">
      <div class="search-row">
        <input
          v-model="query"
          class="search-input"
          placeholder="搜索 Wiki 页面..."
          @keydown="onKeydown"
        />
        <button type="button" class="action-primary" :disabled="searching" @click="handleSearch()">
          <Loader2 v-if="searching" :size="16" class="spin" />
          <Search v-else :size="16" />
          搜索
        </button>
      </div>

      <!-- 标签预置搜索词 -->
      <div v-if="tagsLoading || tags.length > 0" class="preset-row">
        <span class="preset-label">
          <Sparkles :size="12" />
          快速搜索
        </span>
        <template v-if="tagsLoading">
          <div v-for="i in 5" :key="i" class="preset-skeleton" />
        </template>
        <template v-else>
          <button
            v-for="tag in tags"
            :key="tag.word"
            type="button"
            class="preset-chip"
            :title="`${tag.count} 个页面`"
            @click="handleSearch(tag.word)"
          >
            {{ tag.word }}
            <span class="preset-count">{{ tag.count }}</span>
          </button>
        </template>
      </div>
    </div>

    <div v-if="results.length > 0" class="surface result-card">
      <div class="result-list">
        <div v-for="r in results" :key="r.page_id" class="result-row">
          <div class="result-head">
            <span class="type-badge" :class="typeClass(r.page_type)">{{ r.page_type }}</span>
            <p class="result-title">{{ r.title }}</p>
            <span v-if="r.score > 0" class="result-score">{{ r.score.toFixed(2) }}</span>
          </div>
          <code class="result-path">{{ r.path }}</code>
          <p v-if="r.snippet" class="result-snippet">{{ r.snippet }}</p>
        </div>
      </div>
    </div>
    <div v-if="searched && !searching && results.length === 0" class="surface empty-state">
      <Inbox :size="40" class="empty-icon" />
      <p class="empty-title">未找到匹配的页面</p>
      <p class="empty-hint">试试点击下方标签快速搜索</p>
    </div>
  </div>
</template>

<style scoped lang="scss">
.search-tab {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.surface {
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
}
.search-card {
  padding: 20px;
}
.search-row {
  display: flex;
  gap: 8px;
}
.search-input {
  flex: 1;
  min-width: 0;
  border-radius: 12px;
  border: 1px solid var(--el-border-color);
  background: var(--app-surface);
  padding: 10px 16px;
  font-size: 14px;
  color: var(--el-text-color-primary);
  outline: none;
  &::placeholder {
    color: var(--el-text-color-placeholder);
  }
  &:focus {
    border-color: var(--el-color-primary);
  }
}
.action-primary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: 10px;
  border: 1px solid var(--el-color-primary);
  background: var(--el-color-primary);
  padding: 8px 14px;
  font-size: 14px;
  color: #fff;
  cursor: pointer;
  transition: all 0.15s ease;
  &:hover:not(:disabled) {
    background: var(--el-color-primary-dark-2);
    border-color: var(--el-color-primary-dark-2);
  }
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}
.preset-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}
.preset-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 500;
  color: var(--el-text-color-placeholder);
}
.preset-skeleton {
  width: 64px;
  height: 24px;
  border-radius: 999px;
  background: var(--el-fill-color);
  animation: pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;
}
.preset-chip {
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  border: 1px solid var(--el-border-color);
  background: linear-gradient(135deg, var(--el-fill-color-light), var(--app-surface));
  padding: 4px 12px;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-regular);
  cursor: pointer;
  transition: all 0.15s ease;
  &:hover {
    border-color: #bfdbfe;
    background: #eff6ff;
    color: #2563eb;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
  }
}
.preset-count {
  margin-left: 4px;
  font-size: 9px;
  opacity: 0.5;
}
.result-card {
  overflow: hidden;
}
.result-list {
  display: flex;
  flex-direction: column;
  > .result-row + .result-row {
    border-top: 1px solid var(--el-border-color-lighter);
  }
}
.result-row {
  padding: 12px 16px;
  &:hover {
    background: var(--el-fill-color-light);
  }
}
.result-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.type-badge {
  flex-shrink: 0;
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 10px;
  font-weight: 500;
  &.type-entity {
    background: #eff6ff;
    color: #2563eb;
  }
  &.type-concept {
    background: #f5f3ff;
    color: #7c3aed;
  }
  &.type-summary {
    background: #ecfdf5;
    color: #059669;
  }
  &.type-default {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-secondary);
  }
}
.result-title {
  margin: 0;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.result-score {
  margin-left: auto;
  font-size: 10px;
  color: var(--el-text-color-placeholder);
}
.result-path {
  font-size: 11px;
  color: var(--el-text-color-placeholder);
}
.result-snippet {
  margin: 6px 0 0;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 12px;
  line-height: 1.625;
  color: var(--el-text-color-secondary);
}
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 56px 16px;
  text-align: center;
}
.empty-icon {
  color: var(--el-text-color-placeholder);
}
.empty-title {
  margin: 0;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.empty-hint {
  margin: 0;
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}
.spin {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
@keyframes pulse {
  50% {
    opacity: 0.5;
  }
}
</style>
