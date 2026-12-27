<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { ElMessageBox } from "element-plus";
import { Download, FileText, Layers, Loader2, Network, Plus, Terminal, Trash2, Upload } from "lucide-vue-next";
import { wikiApi, type WikiProject } from "../../../lib/api";
import CreateWikiProjectModal from "./components/CreateWikiProjectModal.vue";
import WikiExportDialog from "./components/WikiExportDialog.vue";
import WikiImportDialog from "./components/WikiImportDialog.vue";
import WikiProjectDetail from "./components/WikiProjectDetail.vue";
import type { WikiTab } from "./components/wikiShared";

defineOptions({ name: "WikiSection" });

const projects = ref<WikiProject[]>([]);
const selectedProjectId = ref<string | null>(null);
const loading = ref(false);
const showCreate = ref(false);
const showExport = ref(false);
const showImport = ref(false);
const error = ref<string | null>(null);
const wikiTab = ref<WikiTab>("overview");

const selectedProject = computed<WikiProject | null>(() => {
  const id = selectedProjectId.value;
  if (!id) return null;
  return projects.value.find((project) => project.id === id) ?? null;
});

// 同 KB 列表的 NEW-2 竞态守卫：加载期间若发生本地变更，丢弃过期列表响应。
let projectMutations = 0;

async function fetchProjects() {
  loading.value = true;
  const mutationsAtStart = projectMutations;
  try {
    const data = await wikiApi.getProjects();
    if (projectMutations === mutationsAtStart) projects.value = data;
  } catch (e) {
    error.value = String(e);
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void fetchProjects();
});

function handleProjectUpdated(updated: WikiProject) {
  projectMutations += 1;
  projects.value = projects.value.map((project) => (project.id === updated.id ? updated : project));
}

async function handleDelete(id: string) {
  try {
    await ElMessageBox.confirm("确定删除此 Wiki 项目？所有页面和源数据将一并删除。", "确认删除", {
      type: "warning",
      confirmButtonText: "删除",
      cancelButtonText: "取消",
    });
  } catch {
    return;
  }
  try {
    await wikiApi.deleteProject(id);
    await fetchProjects();
    if (selectedProjectId.value === id) selectedProjectId.value = null;
  } catch (e) {
    error.value = String(e);
  }
}

async function handleToggleStatus(p: WikiProject, newStatus: number) {
  try {
    await wikiApi.updateProject(p.id, { status: newStatus });
    await fetchProjects();
  } catch (e) {
    error.value = String(e);
  }
}

async function handleToggleMcp(p: WikiProject, newMcp: number) {
  try {
    await wikiApi.updateProject(p.id, { mcp_enabled: newMcp });
    await fetchProjects();
  } catch (e) {
    error.value = String(e);
  }
}

function setWikiTab(t: WikiTab) {
  wikiTab.value = t;
}

function handleBack() {
  selectedProjectId.value = null;
  wikiTab.value = "overview";
}

function closeCreate() {
  showCreate.value = false;
}
function closeExport() {
  showExport.value = false;
}
function closeImport() {
  showImport.value = false;
}

async function handleProjectCreated() {
  showCreate.value = false;
  await fetchProjects();
}

async function handleProjectImported() {
  showImport.value = false;
  await fetchProjects();
}
</script>

<template>
  <div v-if="error" class="error-banner">
    {{ error }}
    <button type="button" class="error-close" @click="error = null">✕</button>
  </div>
  <WikiProjectDetail
    v-else-if="selectedProject"
    :project="selectedProject"
    :tab="wikiTab"
    :set-tab="setWikiTab"
    :on-back="handleBack"
    :on-refresh="fetchProjects"
    :on-updated="handleProjectUpdated"
  />
  <div v-else-if="loading && projects.length === 0" class="surface empty-state">
    <Loader2 :size="32" class="spin placeholder-icon" />
  </div>
  <div v-else-if="projects.length === 0" class="surface empty-state">
    <Network :size="48" class="empty-icon" />
    <p class="empty-title">还没有 Wiki 项目</p>
    <p class="empty-hint">LLM 增量 RAG：摄入文档 → 生成结构化页面 → 知识图谱</p>
    <div class="empty-actions">
      <button type="button" class="action-secondary" @click="showImport = true">
        <Download :size="16" />
        导入备份
      </button>
      <button type="button" class="action-primary" @click="showCreate = true">
        <Plus :size="16" />
        新建 Wiki 项目
      </button>
    </div>
    <CreateWikiProjectModal v-if="showCreate" :on-close="closeCreate" :on-created="handleProjectCreated" />
    <WikiImportDialog v-if="showImport" :on-close="closeImport" :on-imported="handleProjectImported" />
  </div>
  <div v-else class="wiki-section">
    <div class="section-toolbar">
      <button
        type="button"
        class="action-secondary"
        title="把项目导出为 zip 备份（含页面、源文件、图片与 token）"
        @click="showExport = true"
      >
        <Upload :size="16" />
        导出
      </button>
      <button
        type="button"
        class="action-secondary"
        title="从 zip 备份导入并恢复项目"
        @click="showImport = true"
      >
        <Download :size="16" />
        导入
      </button>
      <button type="button" class="action-primary" @click="showCreate = true">
        <Plus :size="16" />
        新建 Wiki 项目
      </button>
    </div>
    <div class="projects-list">
      <div v-for="p in projects" :key="p.id" class="surface project-card">
        <div class="project-row">
          <div class="project-icon" :class="p.status === 1 ? 'active' : 'inactive'">
            <Network :size="20" />
          </div>
          <div class="project-info" @click="selectedProjectId = p.id">
            <div class="project-name-row">
              <h3 class="project-name">{{ p.name }}</h3>
              <span v-if="p.status === 1" class="status-badge active">活跃</span>
              <span v-else class="status-badge disabled">已禁用</span>
            </div>
            <p class="project-desc">{{ p.description || "暂无描述" }}</p>
            <div class="project-meta">
              <span class="meta-item"><FileText :size="12" /> {{ p.page_count }} 页面</span>
              <span class="meta-item"><Layers :size="12" /> {{ p.source_count }} 源</span>
              <span v-if="p.ingest_model" class="meta-model" :title="p.ingest_model">{{ p.ingest_model }}</span>
            </div>
          </div>
          <div class="project-actions">
            <div class="actions-row">
              <button
                type="button"
                class="mcp-toggle"
                :class="p.mcp_enabled === 1 ? 'on' : 'off'"
                title="MCP 暴露开关"
                @click.stop="handleToggleMcp(p, p.mcp_enabled === 1 ? 0 : 1)"
              >
                <Terminal :size="11" />
                MCP {{ p.mcp_enabled === 1 ? "已暴露" : "未暴露" }}
              </button>
              <button
                type="button"
                class="status-switch"
                :class="p.status === 1 ? 'on' : 'off'"
                title="项目开关"
                @click.stop="handleToggleStatus(p, p.status === 1 ? 0 : 1)"
              >
                <span class="switch-knob" :class="p.status === 1 ? 'on' : 'off'" />
              </button>
              <button type="button" class="delete-btn" @click.stop="handleDelete(p.id)">
                <Trash2 :size="16" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
    <CreateWikiProjectModal v-if="showCreate" :on-close="closeCreate" :on-created="handleProjectCreated" />
    <WikiExportDialog v-if="showExport" :projects="projects" :on-close="closeExport" />
    <WikiImportDialog v-if="showImport" :on-close="closeImport" :on-imported="handleProjectImported" />
  </div>
</template>

<style scoped lang="scss">
.surface {
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
}
.error-banner {
  border-radius: 12px;
  border: 1px solid #fecaca;
  background: #fef2f2;
  padding: 16px;
  font-size: 14px;
  color: var(--el-color-danger);
}
.error-close {
  margin-left: 8px;
  border: none;
  background: none;
  padding: 0;
  font-size: 14px;
  color: #f87171;
  cursor: pointer;
  &:hover {
    color: var(--el-color-danger);
  }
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
.placeholder-icon {
  color: var(--el-text-color-placeholder);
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
.empty-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}
.action-secondary,
.action-primary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: 10px;
  padding: 8px 14px;
  font-size: 14px;
  cursor: pointer;
  transition: all 0.15s ease;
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
  &:hover {
    background: var(--el-color-primary-dark-2);
    border-color: var(--el-color-primary-dark-2);
  }
}
.wiki-section {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.section-toolbar {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.projects-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.project-card {
  padding: 20px;
  transition: all 0.2s ease;
  &:hover {
    box-shadow: 0 8px 24px rgba(15, 23, 42, 0.06);
    .delete-btn {
      opacity: 1;
    }
  }
}
.project-row {
  display: flex;
  align-items: flex-start;
  gap: 16px;
}
.project-icon {
  display: flex;
  height: 40px;
  width: 40px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  &.active {
    background: #f5f3ff;
    color: #7c3aed;
  }
  &.inactive {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-placeholder);
  }
}
.project-info {
  min-width: 0;
  flex: 1;
  cursor: pointer;
}
.project-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.project-name {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.status-badge {
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 10px;
  font-weight: 500;
  &.active {
    background: #ecfdf5;
    color: #059669;
  }
  &.disabled {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-secondary);
  }
}
.project-desc {
  margin: 2px 0 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.project-meta {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-top: 8px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.meta-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.meta-model {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.project-actions {
  display: flex;
  flex-shrink: 0;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}
.actions-row {
  display: flex;
  align-items: center;
  gap: 12px;
}
.mcp-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: none;
  border-radius: 8px;
  padding: 4px 8px;
  font-size: 10px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
  &.on {
    background: #f5f3ff;
    color: #7c3aed;
    &:hover {
      background: #ede9fe;
    }
  }
  &.off {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-placeholder);
    &:hover {
      background: var(--el-fill-color);
    }
  }
}
.status-switch {
  position: relative;
  display: inline-flex;
  height: 20px;
  width: 36px;
  flex-shrink: 0;
  align-items: center;
  border: none;
  border-radius: 999px;
  padding: 0;
  cursor: pointer;
  transition: background-color 0.15s ease;
  &.on {
    background: #10b981;
  }
  &.off {
    background: var(--el-border-color);
  }
}
.switch-knob {
  display: inline-block;
  height: 14px;
  width: 14px;
  border-radius: 999px;
  background: #fff;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.2);
  transition: transform 0.15s ease;
  &.on {
    transform: translateX(16px);
  }
  &.off {
    transform: translateX(4px);
  }
}
.delete-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 8px;
  background: none;
  padding: 6px;
  color: var(--el-text-color-placeholder);
  opacity: 0;
  cursor: pointer;
  transition: opacity 0.15s ease, background-color 0.15s ease, color 0.15s ease;
  &:hover {
    background: #fef2f2;
    color: var(--el-color-danger);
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
