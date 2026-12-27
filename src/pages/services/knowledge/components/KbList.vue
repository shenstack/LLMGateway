<script setup lang="ts">
import { Loader2, BookOpen, Plus, FileText, Hash, Terminal, Trash2, ChevronRight } from "lucide-vue-next";
import type { KnowledgeBase } from "../../../../lib/api";
import KbTagsBar from "./KbTagsBar.vue";

defineProps<{
  kbs: KnowledgeBase[];
  loading: boolean;
}>();

const emit = defineEmits<{
  select: [kb: KnowledgeBase];
  delete: [id: string];
  create: [];
  toggleStatus: [kb: KnowledgeBase, newStatus: number];
  toggleMcp: [kb: KnowledgeBase, newMcp: number];
}>();
</script>

<template>
  <!-- 加载中（首次加载，列表为空） -->
  <div v-if="loading && kbs.length === 0" class="surface empty-state">
    <Loader2 :size="32" class="spin empty-spin" />
  </div>

  <!-- 空态 -->
  <div v-else-if="kbs.length === 0" class="surface empty-state">
    <BookOpen :size="48" class="empty-icon" />
    <p class="empty-title">还没有 RAG</p>
    <el-button type="primary" class="empty-btn" @click="emit('create')">
      <Plus :size="16" />新建 RAG
    </el-button>
  </div>

  <!-- 列表 -->
  <template v-else>
    <div class="list-toolbar">
      <el-button type="primary" @click="emit('create')">
        <Plus :size="16" />新建 RAG
      </el-button>
    </div>
    <div class="kb-list">
      <div v-for="kb in kbs" :key="kb.id" class="kb-card">
        <div class="card-body">
          <!-- 图标 -->
          <div class="kb-icon" :class="{ active: kb.status === 1 }">
            <BookOpen :size="20" />
          </div>

          <!-- 主体（可点击进入详情） -->
          <div class="kb-main" @click="emit('select', kb)">
            <div class="kb-title-row">
              <h3 class="kb-name">{{ kb.name }}</h3>
              <span v-if="kb.status === 1" class="state-pill on">活跃</span>
              <span v-else class="state-pill off">已禁用</span>
            </div>
            <p class="kb-desc">{{ kb.description || '暂无描述' }}</p>
            <div class="kb-meta">
              <span class="meta-item"><FileText :size="12" /> {{ kb.doc_count }} 文档</span>
              <span class="meta-item"><Hash :size="12" /> {{ kb.chunk_count }} 切片</span>
              <span v-if="kb.embedding_model" class="meta-model" :title="kb.embedding_model">{{ kb.embedding_model }}</span>
            </div>
            <KbTagsBar :kb-id="kb.id" :chunk-count="kb.chunk_count" />
          </div>

          <!-- 右侧：开关 + 操作 -->
          <div class="kb-side">
            <div class="side-actions">
              <!-- MCP 暴露开关 -->
              <button
                type="button"
                class="mcp-toggle"
                :class="{ on: kb.mcp_enabled === 1 }"
                title="MCP 暴露开关"
                @click.stop="emit('toggleMcp', kb, kb.mcp_enabled === 1 ? 0 : 1)"
              >
                <Terminal :size="11" />
                MCP {{ kb.mcp_enabled === 1 ? '已暴露' : '未暴露' }}
              </button>

              <!-- RAG 开关 -->
              <button
                type="button"
                class="status-switch"
                :class="{ on: kb.status === 1 }"
                title="RAG 开关"
                @click.stop="emit('toggleStatus', kb, kb.status === 1 ? 0 : 1)"
              >
                <span class="knob" />
              </button>

              <!-- 删除 -->
              <button type="button" class="del-btn" @click.stop="emit('delete', kb.id)">
                <Trash2 :size="16" />
              </button>
            </div>
            <ChevronRight :size="16" class="side-arrow" />
          </div>
        </div>
      </div>
    </div>
  </template>
</template>

<style scoped lang="scss">
.surface {
  border-radius: 16px;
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
.empty-spin,
.empty-icon {
  color: var(--el-text-color-placeholder);
}
.empty-title {
  margin: 0;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.empty-btn { margin-top: 8px; }

.list-toolbar {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 16px;
}
.kb-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.kb-card {
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 20px;
  transition: box-shadow 0.15s ease;
  &:hover {
    box-shadow: 0 8px 24px rgba(15, 23, 42, 0.06);
  }
}
.card-body {
  display: flex;
  align-items: flex-start;
  gap: 16px;
}
.kb-icon {
  display: flex;
  height: 40px;
  width: 40px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  background: var(--el-fill-color);
  color: var(--el-text-color-secondary);
  &.active {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
  }
}
.kb-main {
  min-width: 0;
  flex: 1;
  cursor: pointer;
}
.kb-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.kb-name {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.state-pill {
  flex-shrink: 0;
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 10px;
  font-weight: 500;
  &.on {
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
  }
  &.off {
    background: var(--el-fill-color);
    color: var(--el-text-color-secondary);
  }
}
.kb-desc {
  margin: 2px 0 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.kb-meta {
  margin-top: 8px;
  display: flex;
  align-items: center;
  gap: 16px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.meta-item {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
.meta-model {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.kb-side {
  display: flex;
  flex-shrink: 0;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}
.side-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}
.mcp-toggle {
  display: flex;
  align-items: center;
  gap: 6px;
  border: none;
  border-radius: 8px;
  background: var(--el-fill-color);
  padding: 4px 8px;
  font-size: 10px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover { background: var(--el-fill-color-dark); }
  &.on {
    background: color-mix(in srgb, #8b5cf6 10%, transparent);
    color: #7c3aed;
    &:hover { background: color-mix(in srgb, #8b5cf6 18%, transparent); }
  }
}
:global(html.dark) .mcp-toggle.on { color: #c4b5fd; }
.status-switch {
  position: relative;
  display: inline-flex;
  height: 20px;
  width: 36px;
  flex-shrink: 0;
  align-items: center;
  border: none;
  border-radius: 999px;
  background: var(--el-border-color);
  padding: 0;
  cursor: pointer;
  transition: background-color 0.15s ease;
  &.on { background: var(--el-color-success); }
  .knob {
    display: inline-block;
    height: 14px;
    width: 14px;
    transform: translateX(4px);
    border-radius: 999px;
    background: #fff;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.2);
    transition: transform 0.15s ease;
  }
  &.on .knob { transform: translateX(16px); }
}
.del-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 8px;
  background: none;
  padding: 6px;
  color: var(--el-text-color-secondary);
  opacity: 0;
  cursor: pointer;
  transition: opacity 0.15s ease, background-color 0.15s ease, color 0.15s ease;
  &:hover {
    background: var(--el-color-danger-light-9);
    color: var(--el-color-danger);
  }
}
.kb-card:hover .del-btn,
.del-btn:focus-visible { opacity: 1; }
.side-arrow {
  color: var(--el-text-color-placeholder);
  transition: color 0.15s ease;
}
.kb-card:hover .side-arrow { color: var(--el-color-primary); }

.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
