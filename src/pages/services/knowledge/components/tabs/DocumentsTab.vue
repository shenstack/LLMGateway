<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from "vue";
import { ElMessageBox } from "element-plus";
import { Upload, Loader2, XCircle, Trash2, RefreshCw, FileText } from "lucide-vue-next";
import { kbApi, type KbDocument, type KnowledgeBase } from "../../../../../lib/api";
import { listen, onFileDrop } from "../../../../../lib/runtime";
import DocStatusIcon from "../DocStatusIcon.vue";
import { fileToBase64, formatOcrFailedPages, formatPdfTextExtraction, formatSize } from "../kbFormat";

const props = defineProps<{ kb: KnowledgeBase }>();
const emit = defineEmits<{ refresh: [] }>();

const docs = ref<KbDocument[]>([]);
const loading = ref(false);
const uploadingCount = ref(0);
const uploadTotal = ref(0);
const errorNotices = ref<{ doc_id: string; filename: string; error: string }[]>([]);
const progressMap = ref<Record<string, { stage: string; progress: number; detail: string }>>({});

// 错误通知 8s 自动消失定时器：卸载时统一清理
const noticeTimers = new Set<number>();
onBeforeUnmount(() => {
  for (const timer of noticeTimers) window.clearTimeout(timer);
  noticeTimers.clear();
});

async function fetchDocs() {
  loading.value = true;
  try {
    const data = await kbApi.getDocuments(props.kb.id);
    docs.value = data;
  } catch (e) {
    console.error(e);
  } finally {
    loading.value = false;
  }
}

// 原版：3s 轮询 + 文档错误/进度事件 + 桌面端 OS 级文件拖放（均随 kb.id 重建/清理）
watch(
  () => props.kb.id,
  (kbId, _old, onCleanup) => {
    void fetchDocs();
    const interval = window.setInterval(() => { void fetchDocs(); }, 3000);

    let active = true;
    const unlistens: Array<() => void> = [];

    // 文档处理错误事件
    void listen<{ doc_id: string; kb_id: string; filename: string; error: string }>(
      "kb-document-error",
      (event) => {
        if (!active) return;
        const payload = event.payload;
        if (payload.kb_id !== kbId) return;
        errorNotices.value = [...errorNotices.value, payload];
        const next = { ...progressMap.value };
        delete next[payload.doc_id];
        progressMap.value = next;
        const timer = window.setTimeout(() => {
          noticeTimers.delete(timer);
          errorNotices.value = errorNotices.value.filter((n) => n.doc_id !== payload.doc_id);
        }, 8000);
        noticeTimers.add(timer);
        void fetchDocs();
        emit("refresh");
      },
    ).then((un) => {
      if (active) unlistens.push(un);
      else un();
    });

    // 文档处理进度事件
    void listen<{ doc_id: string; kb_id: string; filename: string; stage: string; progress: number; detail: string }>(
      "kb-document-progress",
      (event) => {
        if (!active) return;
        const p = event.payload;
        if (p.kb_id !== kbId) return;
        if (p.stage === "done") {
          const next = { ...progressMap.value };
          delete next[p.doc_id];
          progressMap.value = next;
          void fetchDocs();
          emit("refresh");
        } else {
          progressMap.value = {
            ...progressMap.value,
            [p.doc_id]: { stage: p.stage, progress: p.progress, detail: p.detail },
          };
        }
      },
    ).then((un) => {
      if (active) unlistens.push(un);
      else un();
    });

    // 桌面端文件拖放：tauri OS 级拖放只给路径（HTML5 drop 不触发），
    // 故用 onFileDrop 拿路径 → 后端按路径读取并入库。浏览器端为 no-op（走 HTML5 onDrop）。
    void onFileDrop(async (paths) => {
      if (!active) return;
      uploadTotal.value = paths.length;
      uploadingCount.value = 0;
      for (const p of paths) {
        try {
          await kbApi.uploadDocumentFromPath(kbId, p);
        } catch (e) {
          alert(`上传失败: ${e}`);
        }
        uploadingCount.value += 1;
      }
      uploadTotal.value = 0;
      uploadingCount.value = 0;
      await fetchDocs();
      emit("refresh");
    }).then((un) => {
      if (active) unlistens.push(un);
      else un();
    });

    onCleanup(() => {
      active = false;
      window.clearInterval(interval);
      for (const un of unlistens) un();
    });
  },
  { immediate: true },
);

async function handleUploadBatch(files: File[]) {
  if (files.length === 0) return;
  uploadTotal.value = files.length;
  uploadingCount.value = 0;
  for (const file of files) {
    try {
      const content = await fileToBase64(file);
      await kbApi.uploadDocument({
        kb_id: props.kb.id,
        filename: file.name,
        content,
      });
    } catch (e) {
      console.error(`Upload failed for ${file.name}:`, e);
      alert(`上传失败 ${file.name}: ${e}`);
    }
    uploadingCount.value += 1;
  }
  uploadTotal.value = 0;
  uploadingCount.value = 0;
  await fetchDocs();
  emit("refresh");
}

async function handleDelete(docId: string) {
  try {
    await ElMessageBox.confirm("删除此文档？", "确认删除", {
      type: "warning",
      confirmButtonText: "删除",
      cancelButtonText: "取消",
    });
  } catch {
    return; // 用户取消
  }
  try {
    await kbApi.deleteDocument(docId, props.kb.id);
    await fetchDocs();
    emit("refresh");
  } catch (e) {
    alert(`删除失败: ${e}`);
  }
}

async function handleReindex(docId: string) {
  try {
    await kbApi.reindexDocument(docId);
    await fetchDocs();
  } catch (e) {
    alert(`重新索引失败: ${e}`);
  }
}

function onDragOver(e: DragEvent) {
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
}

function onDrop(e: DragEvent) {
  e.preventDefault();
  const files = Array.from(e.dataTransfer?.files ?? []);
  if (files.length > 0) void handleUploadBatch(files);
}

function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  if (files.length > 0) void handleUploadBatch(files);
  input.value = "";
}

function dismissNotice(docId: string) {
  errorNotices.value = errorNotices.value.filter((n) => n.doc_id !== docId);
}

// ── 展示辅助（避免模板中对可空字段反复断言）──
function docPdfQuality(doc: KbDocument): { label: string; detail: string; warning: boolean } | null {
  return doc.file_type === "pdf" ? formatPdfTextExtraction(doc.doc_meta) : null;
}
function errorSlice(doc: KbDocument): string {
  return (doc.error_message ?? "").slice(0, 50);
}
function errorSuffix(doc: KbDocument): string {
  const ocrFailedPages = formatOcrFailedPages(doc.ocr_failed_pages);
  return ocrFailedPages ? `（${ocrFailedPages}）` : "";
}
function errorTitle(doc: KbDocument): string {
  const ocrFailedPages = formatOcrFailedPages(doc.ocr_failed_pages);
  return ocrFailedPages ? `${doc.error_message ?? ""}；${ocrFailedPages}` : doc.error_message ?? "";
}
function ocrBadgeTitle(doc: KbDocument): string {
  return doc.page_count > 0 ? `经 LLM OCR 识别，共 ${doc.page_count} 页` : "经 LLM OCR 识别";
}
</script>

<template>
  <div class="documents-tab">
    <!-- 上传区 -->
    <label class="upload-zone" @dragover="onDragOver" @drop="onDrop">
      <input
        type="file"
        class="file-input"
        multiple
        accept=".md,.txt,.json,.yaml,.yml,.rs,.ts,.tsx,.js,.py,.go,.java,.c,.cpp,.h,.sh,.toml,.xml,.html,.css,.pdf"
        :disabled="uploadTotal > 0"
        @change="onFileChange"
      />
      <div v-if="uploadTotal > 0" class="uploading">
        <Loader2 :size="20" class="spin" />
        上传中 {{ uploadingCount }}/{{ uploadTotal }}...
      </div>
      <div v-else class="upload-hint">
        <Upload :size="24" />
        <span>点击上传文件到 RAG（支持多选）</span>
        <span class="upload-sub">支持 md/txt/code/json/yaml/pdf</span>
      </div>
    </label>

    <!-- 处理失败通知 -->
    <div v-if="errorNotices.length > 0" class="notice-list">
      <div v-for="notice in errorNotices" :key="notice.doc_id" class="notice-item">
        <XCircle :size="20" class="notice-icon" />
        <div class="notice-main">
          <div class="notice-title">{{ notice.filename }} 处理失败</div>
          <div class="notice-detail">{{ notice.error }}</div>
        </div>
        <button type="button" class="notice-close" @click="dismissNotice(notice.doc_id)">
          <Trash2 :size="14" />
        </button>
      </div>
    </div>

    <!-- 文档列表 -->
    <div v-if="loading && docs.length === 0" class="loading-box">
      <Loader2 :size="24" class="spin loading-icon" />
    </div>
    <div v-else-if="docs.length === 0" class="surface empty-state">
      <FileText :size="32" class="empty-icon" />
      <p class="empty-title">暂无文档</p>
    </div>
    <div v-else class="doc-list">
      <div v-for="doc in docs" :key="doc.id" class="doc-row">
        <DocStatusIcon :status="progressMap[doc.id] ? 'processing' : doc.status" />

        <div class="doc-main">
          <div class="doc-title-row">
            <span class="doc-name">{{ doc.filename }}</span>
            <span class="type-pill">{{ doc.file_type }}</span>
            <span v-if="doc.ocr_engine === 'vlm'" class="ocr-pill" :title="ocrBadgeTitle(doc)">OCR</span>
          </div>

          <div v-if="progressMap[doc.id]" class="progress-row">
            <el-progress
              :percentage="progressMap[doc.id]?.progress ?? 0"
              :show-text="false"
              :stroke-width="6"
              class="progress-bar"
            />
            <span class="progress-text">{{ progressMap[doc.id]?.detail }} · {{ progressMap[doc.id]?.progress }}%</span>
          </div>
          <div v-else class="doc-meta">
            <span>{{ formatSize(doc.file_size) }}</span>
            <span v-if="doc.file_type === 'pdf'">{{ doc.page_count > 0 ? doc.page_count + ' 页' : '页数未记录' }}</span>
            <span v-if="doc.chunk_count > 0">{{ doc.chunk_count }} 切片</span>
            <span v-if="doc.token_count > 0">{{ doc.token_count }} tokens</span>
            <span v-if="doc.error_message" class="doc-error" :title="errorTitle(doc)">
              {{ errorSlice(doc) }}{{ errorSuffix(doc) }}
            </span>
          </div>

          <div
            v-if="!progressMap[doc.id] && docPdfQuality(doc)"
            class="pdf-quality"
            :class="{ warn: docPdfQuality(doc)?.warning }"
            :title="docPdfQuality(doc)?.detail"
          >
            {{ docPdfQuality(doc)?.label }}
          </div>
        </div>

        <div class="doc-actions">
          <button type="button" class="icon-btn" title="重新索引" @click="handleReindex(doc.id)">
            <RefreshCw :size="15" />
          </button>
          <button type="button" class="icon-btn danger" title="删除" @click="handleDelete(doc.id)">
            <Trash2 :size="15" />
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.documents-tab {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.upload-zone {
  display: flex;
  cursor: pointer;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  border: 2px dashed var(--el-border-color);
  background: var(--app-surface);
  padding: 32px 24px;
  transition: border-color 0.15s ease, background-color 0.15s ease;
  &:hover {
    border-color: var(--el-color-primary-light-5);
    background: color-mix(in srgb, var(--el-color-primary-light-9) 40%, var(--app-surface));
  }
}
.file-input { display: none; }
.uploading {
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

.notice-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.notice-item {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  border-radius: 12px;
  border: 1px solid var(--el-color-danger-light-5);
  background: var(--el-color-danger-light-9);
  padding: 12px 16px;
}
.notice-icon {
  margin-top: 2px;
  flex-shrink: 0;
  color: var(--el-color-danger);
}
.notice-main {
  min-width: 0;
  flex: 1;
}
.notice-title {
  font-size: 14px;
  font-weight: 500;
  color: var(--el-color-danger);
}
.notice-detail {
  margin-top: 2px;
  font-size: 12px;
  color: var(--el-color-danger);
}
.notice-close {
  display: inline-flex;
  flex-shrink: 0;
  border: none;
  border-radius: 8px;
  background: none;
  padding: 4px;
  color: var(--el-color-danger);
  opacity: 0.7;
  cursor: pointer;
  &:hover { opacity: 1; }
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

.doc-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.doc-row {
  display: flex;
  align-items: center;
  gap: 12px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 12px 16px;
}
.doc-main {
  min-width: 0;
  flex: 1;
}
.doc-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.doc-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.type-pill {
  flex-shrink: 0;
  border-radius: 4px;
  background: var(--el-fill-color);
  padding: 2px 6px;
  font-size: 10px;
  color: var(--el-text-color-secondary);
}
.ocr-pill {
  flex-shrink: 0;
  border-radius: 4px;
  background: color-mix(in srgb, #8b5cf6 14%, transparent);
  padding: 2px 6px;
  font-size: 10px;
  font-weight: 500;
  color: #7c3aed;
}
:global(html.dark) .ocr-pill { color: #c4b5fd; }
.doc-meta {
  margin-top: 4px;
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.doc-error {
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
.pdf-quality {
  margin-top: 4px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  &.warn { color: var(--el-color-warning); }
}
.doc-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
.icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 8px;
  background: none;
  padding: 6px;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-primary);
  }
  &.danger:hover {
    background: var(--el-color-danger-light-9);
    color: var(--el-color-danger);
  }
}

.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
