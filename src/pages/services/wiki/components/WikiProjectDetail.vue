<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch, type Component } from "vue";
import {
  ChevronRight,
  FileText,
  FolderOpen,
  Layers,
  ListTree,
  Loader2,
  Network,
  RefreshCw,
  Search,
  Settings as SettingsIcon,
} from "lucide-vue-next";
import { wikiApi, type WikiIndexRebuildResult, type WikiProject } from "../../../../lib/api";
import { patchWikiProgress, useModuleWikiProgress } from "../../composables/useModuleWikiProgress";
import RebuildIndexConfirmDialog from "./RebuildIndexConfirmDialog.vue";
import WikiGraphTab from "./WikiGraphTab.vue";
import WikiOverview from "./WikiOverview.vue";
import WikiPagesTab from "./WikiPagesTab.vue";
import WikiSearchTab from "./WikiSearchTab.vue";
import WikiSettingsTab from "./WikiSettingsTab.vue";
import WikiSourcesTab from "./WikiSourcesTab.vue";
import type { WikiTab } from "./wikiShared";

const props = defineProps<{
  project: WikiProject;
  tab: WikiTab;
  setTab: (t: WikiTab) => void;
  onBack: () => void;
  onRefresh: () => void;
  onUpdated: (project: WikiProject) => void;
}>();

const initialSearchQuery = ref<string | null>(null);

// ── 目录重建（程序 / LLM）：工具栏置顶 sticky，仅「页面」tab 可见 ──
const rebuildMode = ref<"program" | "llm">("program");
const rebuildConfirm = ref(false);
const rebuildBusy = ref(false);
const rebuildError = ref<string | null>(null);
const rebuildDone = ref<WikiIndexRebuildResult | null>(null);
// 页面列表搜索词（过滤标题/路径）
const pageSearchQuery = ref("");

// 实时测量次级菜单行（Breadcrumb + Tabs）高度 → CSS 变量 --wali-tabs-h。
// Wiki 页面详情里的"返回列表/编辑/删除"操作行 sticky top 用它做阈值（header + tabs 高度），
// 保证操作行钉在 Tabs 正下方而不重叠（Tabs 高度随窗口宽度/换行变化）。
const tabsRef = ref<HTMLDivElement | null>(null);
let tabsObserver: ResizeObserver | null = null;

// 摄入进度使用模块级状态：切换一级侧边栏（服务页整体卸载）不丢失，
// 回到「源」tab 时未完成任务进度条立即恢复显示；完成/失败/取消后删除条目并 bump 版本刷新列表。
const wikiProgress = useModuleWikiProgress();
const wikiSourcesVersion = ref(0);

interface WikiSourceProgressPayload {
  source_id: string;
  project_id: string;
  filename: string;
  stage: string;
  progress: number;
  detail: string;
}

let stopProgressListener: (() => void) | null = null;

function startProgressListener(): () => void {
  let active = true;
  let unlisten: (() => void) | undefined;
  void (async () => {
    const { listen } = await import("@tauri-apps/api/event");
    const un = await listen<WikiSourceProgressPayload>("wiki-source-progress", (event) => {
      if (!active) return;
      const p = event.payload;
      if (p.project_id !== props.project.id) return;
      if (p.stage === "done" || p.stage === "error" || p.stage === "cancelled") {
        patchWikiProgress((prev) => {
          const next = { ...prev };
          delete next[p.source_id];
          return next;
        });
        wikiSourcesVersion.value += 1;
        if (p.stage === "done") props.onRefresh();
      } else {
        patchWikiProgress((prev) => ({
          ...prev,
          [p.source_id]: {
            stage: p.stage,
            progress: p.progress,
            detail: p.detail,
            filename: p.filename || prev[p.source_id]?.filename || "",
          },
        }));
      }
    });
    if (active) unlisten = un;
    else un();
  })();
  return () => {
    active = false;
    if (unlisten) unlisten();
  };
}

onMounted(() => {
  const el = tabsRef.value;
  if (el) {
    const apply = () => {
      document.documentElement.style.setProperty("--wali-tabs-h", `${el.offsetHeight}px`);
    };
    apply();
    tabsObserver = new ResizeObserver(apply);
    tabsObserver.observe(el);
  }
  stopProgressListener = startProgressListener();
});

watch(
  () => props.project.id,
  () => {
    stopProgressListener?.();
    stopProgressListener = startProgressListener();
  },
);

onBeforeUnmount(() => {
  stopProgressListener?.();
  tabsObserver?.disconnect();
});

const tabs: Array<{ key: WikiTab; label: string; icon: Component }> = [
  { key: "overview", label: "概览", icon: Layers },
  { key: "pages", label: "页面", icon: FileText },
  { key: "sources", label: "源", icon: FolderOpen },
  { key: "search", label: "搜索", icon: Search },
  { key: "graph", label: "图谱", icon: Network },
  { key: "settings", label: "设置", icon: SettingsIcon },
];

function onRebuildModeChange(v: unknown) {
  rebuildMode.value = v === "llm" ? "llm" : "program";
  rebuildDone.value = null;
  rebuildError.value = null;
}

function handleTagClick(tag: string) {
  initialSearchQuery.value = tag;
  props.setTab("search");
}

function handleNavigateSettings() {
  props.setTab("settings");
}

function handleInitialQueryConsumed() {
  initialSearchQuery.value = null;
}

function closeRebuildConfirm() {
  rebuildConfirm.value = false;
}

async function handleRebuildConfirm() {
  rebuildConfirm.value = false;
  rebuildBusy.value = true;
  rebuildError.value = null;
  rebuildDone.value = null;
  try {
    const res = await wikiApi.rebuildIndex(props.project.id, rebuildMode.value);
    rebuildDone.value = res;
  } catch (e) {
    rebuildError.value = String(e);
  } finally {
    rebuildBusy.value = false;
  }
}
</script>

<template>
  <div class="project-detail">
    <!-- Breadcrumb + Tabs：滚动时钉在 page-header（sticky top-0）下方 -->
    <div ref="tabsRef" class="sticky-tabs">
      <div class="tabs-left">
        <button type="button" class="back-btn" @click="onBack()">
          <ChevronRight :size="12" class="rotate-180" /> 返回
        </button>
        <span class="separator">/</span>
        <Network :size="16" class="project-icon" />
        <h2 class="project-name">{{ project.name }}</h2>
      </div>
      <div class="tabs-right">
        <button
          v-for="t in tabs"
          :key="t.key"
          type="button"
          class="tab-btn"
          :class="{ active: tab === t.key }"
          @click="setTab(t.key)"
        >
          <component :is="t.icon" :size="13" />
          {{ t.label }}
        </button>
      </div>
    </div>

    <!-- 目录重建工具栏：仅在「页面」tab 显示；置顶 sticky，钉在 Breadcrumb + Tabs 正下方，
         不随页面滚动隐藏（log 缺失时一并回溯修复） -->
    <div v-if="tab === 'pages'" class="sticky-toolbar">
      <div class="toolbar-title">
        <ListTree :size="16" class="toolbar-title-icon" />
        <span class="toolbar-title-text">重建目录</span>
      </div>
      <el-select
        :model-value="rebuildMode"
        class="rebuild-select"
        @update:model-value="onRebuildModeChange"
      >
        <el-option value="program" label="程序化（按类型分组，零消耗）" />
        <el-option value="llm" label="LLM 智能归组（消耗 token）" />
      </el-select>
      <button
        type="button"
        class="action-secondary rebuild-btn"
        :disabled="rebuildBusy"
        title="按所选方式重建 wiki/index.md；log 缺失时自动回溯修复"
        @click="rebuildConfirm = true"
      >
        <Loader2 v-if="rebuildBusy" :size="16" class="spin" />
        <RefreshCw v-else :size="16" />
        {{ rebuildBusy ? "重建中..." : "重建" }}
      </button>
      <span v-if="rebuildError" class="rebuild-error">重建失败：{{ rebuildError }}</span>
      <span v-if="rebuildDone" class="rebuild-done">
        重建完成：{{ rebuildDone.page_count }} 个页面{{ rebuildDone.log_rebuilt ? "，并已回溯修复日志" : "" }}
      </span>
      <!-- 搜索文档：过滤页面列表（标题/路径关键字） -->
      <div class="search-box">
        <Search :size="14" class="search-icon" />
        <input v-model="pageSearchQuery" class="search-input" placeholder="搜索文档" />
      </div>
    </div>

    <!-- Tab 内容 -->
    <WikiOverview
      v-if="tab === 'overview'"
      :project="project"
      :on-tag-click="handleTagClick"
    />
    <WikiPagesTab v-if="tab === 'pages'" :project="project" :search-query="pageSearchQuery" />
    <WikiSourcesTab
      v-if="tab === 'sources'"
      :project="project"
      :on-refresh="onRefresh"
      :on-navigate-settings="handleNavigateSettings"
      :progress-map="wikiProgress"
      :sources-version="wikiSourcesVersion"
    />
    <WikiSearchTab
      v-if="tab === 'search'"
      :project="project"
      :initial-query="initialSearchQuery"
      :on-initial-query-consumed="handleInitialQueryConsumed"
    />
    <WikiGraphTab v-if="tab === 'graph'" :project="project" />
    <WikiSettingsTab v-if="tab === 'settings'" :project="project" :on-updated="onUpdated" />

    <!-- 目录重建二次确认弹窗（锁定页面滚动；LLM 消耗说明仅在弹窗内提示） -->
    <RebuildIndexConfirmDialog
      v-if="rebuildConfirm"
      :mode="rebuildMode"
      :on-close="closeRebuildConfirm"
      :on-confirm="handleRebuildConfirm"
    />
  </div>
</template>

<style scoped lang="scss">
.project-detail {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.sticky-tabs {
  position: sticky;
  top: var(--wali-page-header-h, 88px);
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-left: -4px;
  margin-right: -4px;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: color-mix(in srgb, var(--app-surface) 95%, transparent);
  padding: 10px 16px;
  backdrop-filter: blur(8px);
}
.tabs-left {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 8px;
}
.back-btn {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  gap: 4px;
  border: none;
  background: none;
  padding: 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  &:hover {
    color: var(--el-text-color-primary);
  }
}
.rotate-180 {
  transform: rotate(180deg);
}
.separator {
  color: var(--el-text-color-placeholder);
}
.project-icon {
  flex-shrink: 0;
  color: #7c3aed;
}
.project-name {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 18px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.tabs-right {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 4px;
}
.tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: none;
  border-radius: 8px;
  background: none;
  padding: 6px 12px;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: all 0.15s ease;
  &:hover {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-primary);
  }
  &.active {
    background: var(--el-color-primary);
    color: #fff;
  }
}
.sticky-toolbar {
  position: sticky;
  top: calc(var(--wali-page-header-h, 88px) + var(--wali-tabs-h, 40px));
  z-index: 20;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-left: -4px;
  margin-right: -4px;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: color-mix(in srgb, var(--app-surface) 95%, transparent);
  padding: 10px 16px;
  backdrop-filter: blur(8px);
}
.toolbar-title {
  display: flex;
  align-items: center;
  gap: 8px;
}
.toolbar-title-icon {
  color: var(--el-text-color-placeholder);
}
.toolbar-title-text {
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-regular);
}
.rebuild-select {
  width: 224px;
  flex-shrink: 0;
}
.action-secondary {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  gap: 6px;
  border-radius: 10px;
  border: 1px solid var(--el-border-color);
  background: var(--app-surface);
  padding: 8px 14px;
  font-size: 14px;
  color: var(--el-text-color-regular);
  cursor: pointer;
  transition: all 0.15s ease;
  &:hover:not(:disabled) {
    border-color: var(--el-color-primary-light-5);
    color: var(--el-color-primary);
  }
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}
.rebuild-error {
  font-size: 12px;
  color: var(--el-color-danger);
}
.rebuild-done {
  font-size: 12px;
  color: #047857;
}
.search-box {
  display: flex;
  margin-left: auto;
  flex-shrink: 0;
  align-items: center;
  gap: 6px;
}
.search-icon {
  color: var(--el-text-color-placeholder);
}
.search-input {
  width: 208px;
  border-radius: 8px;
  border: 1px solid var(--el-border-color);
  background: var(--app-surface);
  padding: 6px 10px;
  font-size: 12px;
  color: var(--el-text-color-regular);
  outline: none;
  transition: all 0.15s ease;
  &::placeholder {
    color: var(--el-text-color-placeholder);
  }
  &:hover,
  &:focus {
    border-color: var(--el-color-primary-light-3);
  }
  &:focus {
    box-shadow: 0 0 0 2px var(--el-color-primary-light-9);
  }
}
.spin {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
