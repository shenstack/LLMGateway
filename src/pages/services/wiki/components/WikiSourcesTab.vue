<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { ElMessageBox } from "element-plus";
import {
  AlertTriangle,
  FileText,
  FolderOpen,
  Loader2,
  RefreshCw,
  Settings as SettingsIcon,
  Sparkles,
  Trash2,
  Upload,
  XCircle,
} from "lucide-vue-next";
import { wikiApi, type WikiProject, type WikiSource } from "../../../../lib/api";
import { onFileDrop } from "../../../../lib/runtime";
import type { WikiProgressEntry } from "../../composables/useModuleWikiProgress";

const props = defineProps<{
  project: WikiProject;
  onRefresh: () => void;
  onNavigateSettings: () => void;
  progressMap: Record<string, WikiProgressEntry>;
  sourcesVersion: number;
}>();

const UPLOAD_ACCEPT =
  ".md,.txt,.json,.yaml,.yml,.rs,.ts,.tsx,.js,.py,.go,.java,.c,.cpp,.h,.sh,.toml,.xml,.html,.css,.pdf";

const sources = ref<WikiSource[]>([]);
const loading = ref(true);
const ingesting = ref<string | null>(null);
const error = ref<string | null>(null);
const uploadTotal = ref(0);
const uploadingCount = ref(0);

async function fetchSources() {
  loading.value = true;
  try {
    const data = await wikiApi.getSources(props.project.id);
    sources.value = data;
  } catch {
    /* ignore */
  } finally {
    loading.value = false;
  }
}

// 首次加载 + 父组件进度监听在任务完成/失败/取消时 bump sourcesVersion → 刷新列表
watch([() => props.project.id, () => props.sourcesVersion], fetchSources, { immediate: true });

// 桌面端文件拖放：tauri OS 级拖放只给路径（HTML5 drop 被接管不触发），
// 故用 runtime.onFileDrop 拿路径 → 后端按路径读文件落盘 → 自动摄入。浏览器端为 no-op。
function registerFileDrop(): () => void {
  let active = true;
  let unlisten: (() => void) | undefined;
  onFileDrop(async (paths) => {
    if (!active) return;
    uploadTotal.value = paths.length;
    uploadingCount.value = 0;
    for (const p of paths) {
      try {
        const source = await wikiApi.addSourceFromPath(props.project.id, p);
        uploadingCount.value += 1;
        ingesting.value = source.id;
        wikiApi.ingestSource(props.project.id, source.id).catch((e) => {
          error.value = `摄入失败: ${e}`;
          ingesting.value = null;
        });
      } catch (e) {
        error.value = `上传失败: ${e}`;
      }
    }
    uploadTotal.value = 0;
    uploadingCount.value = 0;
    await fetchSources();
    props.onRefresh();
  }).then((un) => {
    if (active) unlisten = un;
    else un();
  });
  return () => {
    active = false;
    if (unlisten) unlisten();
  };
}

let stopFileDrop: (() => void) | null = null;

onMounted(() => {
  stopFileDrop = registerFileDrop();
});

watch(
  () => props.project.id,
  () => {
    stopFileDrop?.();
    stopFileDrop = registerFileDrop();
  },
);

onBeforeUnmount(() => {
  stopFileDrop?.();
});

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const base64 = result.split(",")[1] || result;
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function handleDelete(id: string) {
  try {
    await ElMessageBox.confirm("确定删除此源文件？", "确认删除", {
      type: "warning",
      confirmButtonText: "删除",
      cancelButtonText: "取消",
    });
  } catch {
    return;
  }
  await wikiApi.deleteSource(id);
  await fetchSources();
  props.onRefresh();
}

// 停止处理：取消进行中的摄入（OCR/LLM 检查点尽快退出，不再继续后续步骤）
async function handleCancelIngest(id: string) {
  try {
    await wikiApi.cancelIngest(props.project.id, id);
    ingesting.value = null;
    await fetchSources();
  } catch (e) {
    error.value = `停止失败: ${e}`;
  }
}

async function handleUploadBatch(files: File[]) {
  if (files.length === 0) return;
  uploadTotal.value = files.length;
  uploadingCount.value = 0;
  for (const file of files) {
    try {
      // PDF 是二进制：base64 传输，后端解码为原始字节再落盘（否则 UTF-8 解码会变乱码）；
      // 其余纯文本照旧按文本读取。
      const ext = (file.name.split(".").pop() || "txt").toLowerCase();
      const content = ext === "pdf" ? await fileToBase64(file) : await file.text();
      const source = await wikiApi.addSource(props.project.id, {
        source_type: ext,
        filename: file.name,
        content,
      });
      uploadingCount.value += 1;
      // 上传后自动摄入
      ingesting.value = source.id;
      wikiApi.ingestSource(props.project.id, source.id).catch((e) => {
        error.value = `摄入失败: ${e}`;
        ingesting.value = null;
      });
    } catch (e) {
      error.value = `上传失败 ${file.name}: ${e}`;
    }
  }
  uploadTotal.value = 0;
  uploadingCount.value = 0;
  await fetchSources();
  props.onRefresh();
}

async function handleIngest(sourceId: string) {
  ingesting.value = sourceId;
  try {
    await wikiApi.ingestSource(props.project.id, sourceId);
    await fetchSources();
    props.onRefresh();
  } catch (e) {
    error.value = `摄入失败: ${e}`;
  } finally {
    ingesting.value = null;
  }
}

async function handleRescanAll() {
  ingesting.value = "rescan";
  try {
    await wikiApi.rescanSources(props.project.id);
    await fetchSources();
    props.onRefresh();
  } catch (e) {
    error.value = `重新扫描失败: ${e}`;
  } finally {
    ingesting.value = null;
  }
}

function onDragOver(e: DragEvent) {
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
}

function onDrop(e: DragEvent) {
  e.preventDefault();
  const files = Array.from(e.dataTransfer?.files || []);
  if (files.length > 0) void handleUploadBatch(files);
}

function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const files = Array.from(input.files || []);
  if (files.length > 0) void handleUploadBatch(files);
  input.value = "";
}

function goSettings() {
  error.value = null;
  props.onNavigateSettings();
}

const isChannelError = computed(() => {
  const current = error.value;
  return !!current && (current.includes("No channel available") || current.includes("No active channel"));
});

const activeProgresses = computed(() => Object.entries(props.progressMap));

const hasPendingOrFailed = computed(() =>
  sources.value.some((s) => s.status === "pending" || s.status === "failed"),
);

function progressName(sid: string, prog: WikiProgressEntry): string {
  return prog.filename || sources.value.find((s) => s.id === sid)?.filename || "摄入中...";
}

function progressWidth(progress: number): string {
  return `${progress}%`;
}

const SOURCE_STATUSES = ["pending", "ingested", "failed", "cancelled"];
function statusClass(status: string): string {
  return SOURCE_STATUSES.includes(status) ? `status-${status}` : "status-default";
}
</script>

<template>
  <div v-if="loading" class="surface empty-state">
    <Loader2 :size="32" class="spin placeholder-icon" />
  </div>
  <div v-else class="sources-tab">
    <!-- 上传区 -->
    <label class="upload-zone" @dragover="onDragOver" @drop="onDrop">
      <input
        class="file-input"
        type="file"
        multiple
        :accept="UPLOAD_ACCEPT"
        :disabled="uploadTotal > 0"
        @change="onFileChange"
      />
      <div v-if="uploadTotal > 0" class="upload-progress">
        <Loader2 :size="20" class="spin" />
        上传中 {{ uploadingCount }}/{{ uploadTotal }}...
      </div>
      <div v-else class="upload-hint">
        <Upload :size="24" />
        <span>点击上传文件（支持多选）</span>
        <span class="upload-sub">支持 md/txt/code/json/yaml/pdf，上传后自动摄入</span>
      </div>
    </label>

    <!-- 错误提示 -->
    <div v-if="error" class="error-notice" :class="isChannelError ? 'channel' : 'generic'">
      <AlertTriangle :size="20" class="error-icon" :class="isChannelError ? 'channel' : 'generic'" />
      <div class="error-main">
        <p class="error-title">{{ isChannelError ? "渠道未配置" : "操作失败" }}</p>
        <p class="error-detail">{{ error }}</p>
        <button v-if="isChannelError" type="button" class="goto-settings" @click="goSettings">
          <SettingsIcon :size="13" /> 前往设置配置渠道
        </button>
        <button v-else type="button" class="close-error" @click="error = null">关闭</button>
      </div>
    </div>

    <!-- 进行中的摄入进度条 -->
    <div v-if="activeProgresses.length > 0" class="progress-list">
      <div v-for="[sid, prog] in activeProgresses" :key="sid" class="surface progress-item">
        <Loader2 :size="20" class="spin progress-icon" />
        <div class="progress-main">
          <div class="progress-head">
            <span class="progress-name">{{ progressName(sid, prog) }}</span>
          </div>
          <div class="progress-bar-row">
            <div class="progress-track">
              <div class="progress-fill" :style="{ width: progressWidth(prog.progress) }" />
            </div>
            <span class="progress-text">{{ prog.detail }} · {{ prog.progress }}%</span>
          </div>
        </div>
      </div>
    </div>

    <!-- 工具栏 -->
    <div class="toolbar">
      <button type="button" class="action-secondary" :disabled="loading" @click="fetchSources()">
        <Loader2 v-if="loading" :size="16" class="spin" />
        <RefreshCw v-else :size="16" />
        刷新
      </button>
      <button
        v-if="hasPendingOrFailed"
        type="button"
        class="action-secondary"
        :disabled="Boolean(ingesting)"
        @click="handleRescanAll"
      >
        <Loader2 v-if="ingesting === 'rescan'" :size="16" class="spin" />
        <RefreshCw v-else :size="16" />
        全部处理
      </button>
    </div>

    <!-- 源文件列表 -->
    <div v-if="sources.length === 0" class="surface empty-state">
      <FolderOpen :size="40" class="placeholder-icon" />
      <p class="empty-title">还没有源文件</p>
      <p class="empty-hint">上传文档后 LLM 会自动摄入并生成 Wiki 页面</p>
    </div>
    <div v-else class="surface sources-card">
      <div class="source-list">
        <div v-for="s in sources" :key="s.id" class="source-row">
          <FileText :size="16" class="source-icon" />
          <div class="source-main">
            <p class="source-name">{{ s.filename }}</p>
            <div class="source-meta">
              <span>{{ (s.file_size / 1024).toFixed(1) }} KB</span>
              <span v-if="s.page_count > 0">{{ s.page_count }} 页面</span>
              <span v-if="s.ingested_at">{{ s.ingested_at.slice(0, 10) }}</span>
              <span
                v-if="s.status === 'failed' && s.error_message"
                class="source-error"
                :title="s.error_message ?? undefined"
              >{{ s.error_message.slice(0, 50) }}</span>
            </div>
          </div>
          <span class="status-badge" :class="statusClass(s.status)">{{ s.status }}</span>
          <button
            v-if="ingesting === s.id || s.status === 'pending'"
            type="button"
            class="icon-btn danger"
            title="停止处理"
            @click="handleCancelIngest(s.id)"
          >
            <XCircle :size="14" />
          </button>
          <button
            v-if="s.status === 'pending' || s.status === 'failed' || s.status === 'cancelled'"
            type="button"
            class="icon-btn violet"
            :disabled="Boolean(ingesting)"
            :title="s.status === 'failed' || s.status === 'cancelled' ? '重新摄入' : '摄入'"
            @click="handleIngest(s.id)"
          >
            <Loader2 v-if="ingesting === s.id" :size="14" class="spin" />
            <Sparkles v-else :size="14" />
          </button>
          <button type="button" class="icon-btn delete" @click="handleDelete(s.id)">
            <Trash2 :size="14" />
          </button>
        </div>
      </div>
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
.placeholder-icon {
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
.sources-tab {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.upload-zone {
  display: flex;
  cursor: pointer;
  align-items: center;
  justify-content: center;
  border-radius: 16px;
  border: 2px dashed var(--el-border-color);
  background: var(--app-surface);
  padding: 32px 24px;
  transition: border-color 0.15s ease, background-color 0.15s ease;
  &:hover {
    border-color: var(--el-color-primary-light-3);
    background: color-mix(in srgb, var(--el-color-primary-light-9) 40%, transparent);
  }
}
.file-input {
  display: none;
}
.upload-progress {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  color: var(--el-color-primary);
}
.upload-hint {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.upload-sub {
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}
.error-notice {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  border-radius: 16px;
  border: 1px solid transparent;
  padding: 16px;
  &.channel {
    border-color: #fde68a;
    background: #fffbeb;
  }
  &.generic {
    border-color: #fecaca;
    background: #fef2f2;
  }
}
.error-icon {
  flex-shrink: 0;
  &.channel {
    color: #f59e0b;
  }
  &.generic {
    color: var(--el-color-danger);
  }
}
.error-main {
  flex: 1;
  min-width: 0;
}
.error-title {
  margin: 0;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.error-detail {
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.goto-settings {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  border: none;
  border-radius: 8px;
  background: var(--el-text-color-primary);
  padding: 6px 12px;
  font-size: 12px;
  font-weight: 500;
  color: var(--app-surface);
  cursor: pointer;
  &:hover {
    opacity: 0.9;
  }
}
.close-error {
  margin-top: 8px;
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
.progress-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.progress-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
}
.progress-icon {
  flex-shrink: 0;
  color: #8b5cf6;
}
.progress-main {
  min-width: 0;
  flex: 1;
}
.progress-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.progress-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.progress-bar-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
}
.progress-track {
  height: 6px;
  flex: 1;
  overflow: hidden;
  border-radius: 999px;
  background: var(--el-fill-color);
}
.progress-fill {
  height: 100%;
  border-radius: 999px;
  background: #8b5cf6;
  transition: all 0.3s ease;
}
.progress-text {
  flex-shrink: 0;
  font-size: 11px;
  color: #7c3aed;
}
.toolbar {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.action-secondary {
  display: inline-flex;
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
.sources-card {
  overflow: hidden;
}
.source-list {
  display: flex;
  flex-direction: column;
  > .source-row + .source-row {
    border-top: 1px solid var(--el-border-color-lighter);
  }
}
.source-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
}
.source-icon {
  flex-shrink: 0;
  color: var(--el-text-color-placeholder);
}
.source-main {
  min-width: 0;
  flex: 1;
}
.source-name {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.source-meta {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 11px;
  color: var(--el-text-color-placeholder);
}
.source-error {
  color: var(--el-color-danger);
}
.status-badge {
  flex-shrink: 0;
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 10px;
  font-weight: 500;
  &.status-pending {
    background: #fffbeb;
    color: #d97706;
  }
  &.status-ingested {
    background: #ecfdf5;
    color: #059669;
  }
  &.status-failed {
    background: #fef2f2;
    color: var(--el-color-danger);
  }
  &.status-cancelled {
    background: var(--el-fill-color);
    color: var(--el-text-color-secondary);
  }
  &.status-default {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-secondary);
  }
}
.icon-btn {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 8px;
  background: none;
  padding: 6px;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
  &.danger {
    color: var(--el-color-danger);
    &:hover {
      background: #fef2f2;
    }
  }
  &.violet {
    color: #7c3aed;
    &:hover {
      background: #f5f3ff;
    }
  }
  &.delete {
    color: var(--el-text-color-placeholder);
    &:hover {
      background: #fef2f2;
      color: var(--el-color-danger);
    }
  }
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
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
