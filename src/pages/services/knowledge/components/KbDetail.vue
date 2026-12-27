<script setup lang="ts">
import type { Component } from "vue";
import {
  FileText,
  GitBranch,
  Search,
  MessageCircle,
  Database,
  Settings as SettingsIcon,
  Terminal,
} from "lucide-vue-next";
import type { KnowledgeBase } from "../../../../lib/api";
import type { KbTab } from "./kbTypes";
import DocumentsTab from "./tabs/DocumentsTab.vue";
import SourcesTab from "./tabs/SourcesTab.vue";
import SearchTab from "./tabs/SearchTab.vue";
import AskTab from "./tabs/AskTab.vue";
import IndexTab from "./tabs/IndexTab.vue";
import SettingsTab from "./tabs/SettingsTab.vue";
import McpTab from "./tabs/McpTab.vue";

defineProps<{
  kb: KnowledgeBase;
  tab: KbTab;
}>();

const emit = defineEmits<{
  "update:tab": [tab: KbTab];
  back: [];
  refresh: [];
  updated: [kb: KnowledgeBase];
}>();

const tabs: { key: KbTab; label: string; icon: Component }[] = [
  { key: "documents", label: "文档", icon: FileText },
  { key: "sources", label: "来源", icon: GitBranch },
  { key: "search", label: "检索", icon: Search },
  { key: "ask", label: "问答", icon: MessageCircle },
  { key: "index", label: "索引", icon: Database },
  { key: "settings", label: "设置", icon: SettingsIcon },
  { key: "mcp", label: "MCP", icon: Terminal },
];
</script>

<template>
  <div class="kb-detail">
    <!-- 顶部操作行 + 子菜单：滚动时钉在 page-header 下方 -->
    <div class="detail-head">
      <div class="head-row">
        <button type="button" class="back-btn" @click="emit('back')">← 返回</button>
        <div class="head-divider" />
        <h2 class="kb-name">{{ kb.name }}</h2>
        <span class="kb-count">{{ kb.doc_count }} 文档 · {{ kb.chunk_count }} 切片</span>
      </div>

      <!-- Tabs -->
      <div class="tab-row">
        <button
          v-for="t in tabs"
          :key="t.key"
          type="button"
          class="tab-btn"
          :class="{ active: tab === t.key }"
          @click="emit('update:tab', t.key)"
        >
          <component :is="t.icon" :size="15" />
          {{ t.label }}
        </button>
      </div>
    </div>

    <DocumentsTab v-if="tab === 'documents'" :kb="kb" @refresh="emit('refresh')" />
    <SourcesTab v-else-if="tab === 'sources'" :kb="kb" @refresh="emit('refresh')" />
    <SearchTab v-else-if="tab === 'search'" :kb="kb" />
    <AskTab v-else-if="tab === 'ask'" :kb="kb" />
    <IndexTab v-else-if="tab === 'index'" :kb="kb" />
    <SettingsTab v-else-if="tab === 'settings'" :kb="kb" @updated="(k) => emit('updated', k)" />
    <McpTab v-else-if="tab === 'mcp'" :kb="kb" />
  </div>
</template>

<style scoped lang="scss">
.kb-detail {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.detail-head {
  position: sticky;
  top: var(--wali-page-header-h, 88px);
  z-index: 20;
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin: 0 -4px;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: color-mix(in srgb, var(--app-surface) 95%, transparent);
  padding: 12px 16px;
  backdrop-filter: blur(8px);
}
.head-row {
  display: flex;
  align-items: center;
  gap: 12px;
}
.back-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  border: none;
  border-radius: 8px;
  background: none;
  padding: 6px 12px;
  font-size: 14px;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-primary);
  }
}
.head-divider {
  height: 16px;
  width: 1px;
  background: var(--el-border-color);
}
.kb-name {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.kb-count {
  border-radius: 999px;
  background: var(--el-color-success-light-9);
  padding: 2px 8px;
  font-size: 10px;
  font-weight: 500;
  color: var(--el-color-success);
}
.tab-row {
  display: flex;
  gap: 4px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.tab-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  border: none;
  border-bottom: 2px solid transparent;
  background: none;
  padding: 10px 16px;
  font-size: 14px;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: color 0.15s ease, border-color 0.15s ease;
  &:hover { color: var(--el-text-color-primary); }
  &.active {
    border-bottom-color: var(--el-color-primary);
    color: var(--el-color-primary);
  }
}
</style>
