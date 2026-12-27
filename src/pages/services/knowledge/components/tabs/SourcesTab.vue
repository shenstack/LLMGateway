<script setup lang="ts">
import { ref, watch } from "vue";
import { ElMessageBox } from "element-plus";
import { Plus, Loader2, GitBranch, Trash2 } from "lucide-vue-next";
import { kbApi, type KbSource, type KnowledgeBase } from "../../../../../lib/api";
import { listen } from "../../../../../lib/runtime";
import SourceIcon from "../SourceIcon.vue";
import SourceStatusBadge from "../SourceStatusBadge.vue";
import ImportSourceModal from "../ImportSourceModal.vue";

const props = defineProps<{ kb: KnowledgeBase }>();
const emit = defineEmits<{ refresh: [] }>();

const sources = ref<KbSource[]>([]);
const loading = ref(false);
const showImport = ref(false);
const progressMap = ref<Record<string, { progress: number; detail: string }>>({});

async function fetchSources() {
  loading.value = true;
  try {
    const data = await kbApi.getSources(props.kb.id);
    sources.value = data;
  } catch (e) {
    console.error(e);
  } finally {
    loading.value = false;
  }
}

// 原版：3s 轮询 + 订阅导入进度事件（均随 kb.id 重建/清理）
watch(
  () => props.kb.id,
  (kbId, _old, onCleanup) => {
    void fetchSources();
    const interval = window.setInterval(() => { void fetchSources(); }, 3000);

    let active = true;
    let unlisten: (() => void) | undefined;
    // 导入进度事件
    void listen<{ kb_id: string; source_id: string; progress: number; detail: string }>(
      "kb-import-progress",
      (event) => {
        if (!active) return;
        const p = event.payload;
        if (p.kb_id !== kbId) return;
        if (p.progress >= 100) {
          const next = { ...progressMap.value };
          delete next[p.source_id];
          progressMap.value = next;
          void fetchSources();
          emit("refresh");
        } else {
          progressMap.value = {
            ...progressMap.value,
            [p.source_id]: { progress: p.progress, detail: p.detail },
          };
        }
      },
    ).then((un) => {
      if (active) unlisten = un;
      else un();
    });

    onCleanup(() => {
      active = false;
      window.clearInterval(interval);
      if (unlisten) unlisten();
    });
  },
  { immediate: true },
);

async function handleDelete(sourceId: string) {
  try {
    await ElMessageBox.confirm(
      "删除此来源？关联的文档将保留但不再标记来源。",
      "确认删除",
      { type: "warning", confirmButtonText: "删除", cancelButtonText: "取消" },
    );
  } catch {
    return; // 用户取消
  }
  try {
    await kbApi.deleteSource(sourceId, props.kb.id);
    await fetchSources();
    emit("refresh");
  } catch (e) {
    alert(`删除失败: ${e}`);
  }
}

async function onImported() {
  showImport.value = false;
  await fetchSources();
  emit("refresh");
}
</script>

<template>
  <div class="sources-tab">
    <div class="toolbar">
      <el-button type="primary" @click="showImport = true">
        <Plus :size="16" />导入来源
      </el-button>
    </div>

    <!-- 加载中 -->
    <div v-if="loading && sources.length === 0" class="loading-box">
      <Loader2 :size="24" class="spin loading-icon" />
    </div>

    <!-- 空态 -->
    <div v-else-if="sources.length === 0" class="surface empty-state">
      <GitBranch :size="32" class="empty-icon" />
      <p class="empty-title">暂无导入来源</p>
      <p class="empty-desc">从 Git 仓库、URL 或本地目录导入文档</p>
    </div>

    <!-- 来源列表 -->
    <div v-else class="source-list">
      <div v-for="src in sources" :key="src.id" class="source-row">
        <SourceIcon :type="src.source_type" />
        <div class="source-main">
          <div class="source-title-row">
            <span class="source-title">{{ src.source_url || src.source_path || src.source_type }}</span>
            <span v-if="src.branch && src.source_type === 'git'" class="branch-pill">{{ src.branch }}</span>
          </div>
          <div v-if="progressMap[src.id]" class="progress-row">
            <el-progress
              :percentage="progressMap[src.id]?.progress ?? 0"
              :show-text="false"
              :stroke-width="6"
              class="progress-bar"
            />
            <span class="progress-text">{{ progressMap[src.id]?.detail }} · {{ progressMap[src.id]?.progress }}%</span>
          </div>
          <div v-else class="source-meta">
            <SourceStatusBadge :status="src.status" />
            <span v-if="src.file_count > 0">{{ src.file_count }} 文件</span>
            <span v-if="src.error" class="source-error" :title="src.error">{{ src.error.slice(0, 60) }}</span>
          </div>
        </div>
        <button type="button" class="del-btn" title="删除" @click="handleDelete(src.id)">
          <Trash2 :size="15" />
        </button>
      </div>
    </div>

    <ImportSourceModal
      v-if="showImport"
      :kb-id="kb.id"
      @close="showImport = false"
      @imported="onImported"
    />
  </div>
</template>

<style scoped lang="scss">
.sources-tab {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.toolbar {
  display: flex;
  justify-content: flex-end;
}
.loading-box {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48px 0;
}
.loading-icon { color: var(--el-text-color-placeholder); }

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
.empty-desc {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}

.source-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.source-row {
  display: flex;
  align-items: center;
  gap: 12px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 12px 16px;
}
.source-main {
  min-width: 0;
  flex: 1;
}
.source-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.source-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.branch-pill {
  flex-shrink: 0;
  border-radius: 4px;
  background: var(--el-fill-color);
  padding: 2px 6px;
  font-size: 10px;
  color: var(--el-text-color-secondary);
}
.source-meta {
  margin-top: 4px;
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.source-error {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--el-color-danger);
}
.progress-row {
  margin-top: 6px;
  display: flex;
  align-items: center;
  gap: 8px;
}
.progress-bar {
  flex: 1;
  min-width: 0;
  :deep(.el-progress-bar__outer) { background: var(--el-fill-color-darker); }
}
.progress-text {
  flex-shrink: 0;
  font-size: 11px;
  color: var(--el-color-primary);
}
.del-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border: none;
  border-radius: 8px;
  background: none;
  padding: 6px;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover {
    background: var(--el-color-danger-light-9);
    color: var(--el-color-danger);
  }
}

.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
