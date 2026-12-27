<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ElMessageBox } from "element-plus";
import { ChevronRight, Edit3, FileText, Loader2, Save, Trash2 } from "lucide-vue-next";
import { wikiApi, type WikiPage, type WikiProject } from "../../../../lib/api";
import WikiMarkdown from "./WikiMarkdown.vue";

const props = defineProps<{
  project: WikiProject;
  searchQuery: string;
}>();

const pages = ref<WikiPage[]>([]);
const loading = ref(true);
const selectedPage = ref<string | null>(null);
const pageContent = ref("");
const editing = ref(false);
const editContent = ref("");
const saving = ref(false);

// 列表 ↔ MD 详情的滚动位置管理（滚动容器为 Layout 的 [data-wali-scroll]）：
// 进入详情始终从顶部显示；返回列表恢复到点击时的位置，避免双向继承滚动位置。
let listScroll = 0;
let needRestoreScroll = false;
function getScroller(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[data-wali-scroll]");
}

watch(
  selectedPage,
  (current) => {
    const scroller = getScroller();
    if (!scroller) return;
    if (current) {
      scroller.scrollTo({ top: 0 });
    } else if (needRestoreScroll) {
      needRestoreScroll = false;
      scroller.scrollTo({ top: listScroll });
    }
  },
  { flush: "post" },
);

async function fetchPages() {
  loading.value = true;
  try {
    const data = await wikiApi.getPages(props.project.id);
    pages.value = data;
  } catch {
    /* ignore */
  } finally {
    loading.value = false;
  }
}

watch(() => props.project.id, fetchPages, { immediate: true });

async function openPage(path: string) {
  listScroll = getScroller()?.scrollTop ?? 0;
  selectedPage.value = path;
  editing.value = false;
  try {
    const page = await wikiApi.getPage(props.project.id, path);
    pageContent.value = page.content || "";
  } catch {
    pageContent.value = "无法加载页面内容";
  }
}

function backToList() {
  needRestoreScroll = true;
  selectedPage.value = null;
}

async function doDeletePage(path: string) {
  try {
    await wikiApi.deletePage(props.project.id, path);
    selectedPage.value = null;
    editing.value = false;
    await fetchPages();
  } catch {
    /* ignore */
  }
}

async function confirmDeletePage(path: string) {
  try {
    await ElMessageBox.confirm(`确定删除页面 "${path}"？此操作不可恢复。`, "确认删除", {
      type: "warning",
      confirmButtonText: "删除",
      cancelButtonText: "取消",
    });
  } catch {
    return;
  }
  await doDeletePage(path);
}

async function handleSave() {
  if (!selectedPage.value) return;
  saving.value = true;
  try {
    await wikiApi.savePage(props.project.id, selectedPage.value, editContent.value);
    pageContent.value = editContent.value;
    editing.value = false;
    await fetchPages();
  } catch {
    /* ignore */
  } finally {
    saving.value = false;
  }
}

function startEdit() {
  editContent.value = pageContent.value;
  editing.value = true;
}

function confirmDeleteSelected() {
  if (selectedPage.value) void confirmDeletePage(selectedPage.value);
}

const PAGE_TYPES = ["entity", "concept", "summary", "index", "log"];
function typeClass(pageType: string): string {
  return PAGE_TYPES.includes(pageType) ? `type-${pageType}` : "type-default";
}

// 按搜索词过滤（标题/路径包含匹配，大小写不敏感）
const visiblePages = computed(() => {
  const q = props.searchQuery.trim().toLowerCase();
  if (!q) return pages.value;
  return pages.value.filter((p) => p.title.toLowerCase().includes(q) || p.path.toLowerCase().includes(q));
});

const emptyListText = computed(() => {
  const trimmed = props.searchQuery.trim();
  return trimmed ? `没有匹配「${trimmed}」的页面` : "还没有 Wiki 页面";
});
</script>

<template>
  <div v-if="loading" class="surface empty-state">
    <Loader2 :size="32" class="spin" />
  </div>
  <div v-else-if="pages.length === 0 && !selectedPage" class="surface empty-state">
    <FileText :size="40" class="empty-icon" />
    <p class="empty-title">还没有 Wiki 页面</p>
    <p class="empty-hint">摄入源文档后 LLM 会自动生成页面</p>
  </div>
  <div v-else-if="selectedPage" class="page-detail">
    <!-- 次级菜单（返回列表/编辑/删除）：滚动时钉在 Tabs（设置按钮所在菜单）正下方。
         阈值 = page-header 高度 + Tabs 行高度（两变量均由 ResizeObserver 实时测量）。 -->
    <div class="sticky-bar">
      <div class="bar-left">
        <button type="button" class="back-btn" @click="backToList">
          <ChevronRight :size="12" class="rotate-180" /> 返回列表
        </button>
        <span class="separator">/</span>
        <code class="page-path" :title="selectedPage ?? undefined">{{ selectedPage }}</code>
      </div>
      <div class="bar-actions">
        <template v-if="editing">
          <button type="button" class="action-secondary" @click="editing = false">取消</button>
          <button type="button" class="action-primary" :disabled="saving" @click="handleSave">
            <Loader2 v-if="saving" :size="16" class="spin" />
            <Save v-else :size="16" />
            保存
          </button>
        </template>
        <template v-else>
          <button type="button" class="action-secondary" @click="startEdit">
            <Edit3 :size="14" /> 编辑
          </button>
          <button type="button" class="danger-btn" @click="confirmDeleteSelected">
            <Trash2 :size="14" /> 删除
          </button>
        </template>
      </div>
    </div>
    <textarea v-if="editing" v-model="editContent" class="editor" />
    <div v-else class="surface content-card">
      <WikiMarkdown :content="pageContent" />
    </div>
  </div>
  <div v-else class="surface list-card">
    <div class="page-list">
      <div v-for="p in visiblePages" :key="p.id" class="page-row" @click="openPage(p.path)">
        <span class="type-badge" :class="typeClass(p.page_type)">{{ p.page_type }}</span>
        <div class="row-main">
          <p class="row-title">{{ p.title }}</p>
          <code class="row-path">{{ p.path }}</code>
        </div>
        <span class="row-tokens">{{ p.token_count }} tokens</span>
        <ChevronRight :size="16" class="row-arrow" />
      </div>
      <div v-if="visiblePages.length === 0" class="list-empty">{{ emptyListText }}</div>
    </div>
  </div>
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
.page-detail {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.sticky-bar {
  position: sticky;
  top: calc(var(--wali-page-header-h, 88px) + var(--wali-tabs-h, 40px));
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
.bar-left {
  display: flex;
  min-width: 0;
  flex: 1;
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
  flex-shrink: 0;
  color: var(--el-text-color-placeholder);
}
.page-path {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--el-text-color-regular);
}
.bar-actions {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 8px;
}
.action-secondary,
.action-primary,
.danger-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: 10px;
  padding: 6px 12px;
  font-size: 14px;
  cursor: pointer;
  transition: all 0.15s ease;
  white-space: nowrap;
}
.action-secondary {
  border: 1px solid var(--el-border-color);
  background: var(--app-surface);
  color: var(--el-text-color-regular);
  &:hover {
    border-color: var(--el-color-primary-light-5);
    color: var(--el-color-primary);
  }
}
.action-primary {
  border: 1px solid var(--el-color-primary);
  background: var(--el-color-primary);
  color: #fff;
  &:hover:not(:disabled) {
    background: var(--el-color-primary-dark-2);
    border-color: var(--el-color-primary-dark-2);
  }
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}
.danger-btn {
  border: 1px solid #fecaca;
  background: var(--app-surface);
  color: var(--el-color-danger);
  &:hover {
    background: #fef2f2;
  }
}
.editor {
  width: 100%;
  box-sizing: border-box;
  height: 60vh;
  border-radius: 12px;
  border: 1px solid var(--el-border-color);
  background: var(--app-surface);
  padding: 16px;
  font-size: 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  color: var(--el-text-color-primary);
  outline: none;
  resize: vertical;
  &:focus {
    border-color: var(--el-color-primary);
  }
}
.content-card {
  padding: 24px;
}
.list-card {
  overflow: hidden;
}
.page-list {
  display: flex;
  flex-direction: column;
  > .page-row + .page-row {
    border-top: 1px solid var(--el-border-color-lighter);
  }
}
.page-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  cursor: pointer;
  &:hover {
    background: var(--el-fill-color-light);
  }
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
  &.type-index {
    background: #fffbeb;
    color: #d97706;
  }
  &.type-log {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-secondary);
  }
  &.type-default {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-secondary);
  }
}
.row-main {
  min-width: 0;
  flex: 1;
}
.row-title {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.row-path {
  font-size: 11px;
  color: var(--el-text-color-placeholder);
}
.row-tokens {
  font-size: 10px;
  color: var(--el-text-color-placeholder);
}
.row-arrow {
  color: var(--el-text-color-placeholder);
}
.list-empty {
  padding: 40px 16px;
  text-align: center;
  font-size: 14px;
  color: var(--el-text-color-placeholder);
}
.spin {
  animation: spin 1s linear infinite;
  color: var(--el-text-color-placeholder);
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
