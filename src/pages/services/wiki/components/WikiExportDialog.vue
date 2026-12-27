<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { CheckCircle2, FolderSearch, Loader2, Upload, XCircle } from "lucide-vue-next";
import { wikiApi, type WikiExportResult, type WikiProject } from "../../../../lib/api";
import { isTauriRuntime } from "../../../../lib/runtime";

const props = defineProps<{
  projects: WikiProject[];
  onClose: () => void;
}>();

const projectId = ref(props.projects[0]?.id ?? "");
const targetDir = ref("");
const busy = ref(false);
const error = ref<string | null>(null);
const done = ref<WikiExportResult | null>(null);

// 弹窗期间锁定页面滚动（关闭时恢复）
onMounted(() => {
  document.body.style.overflow = "hidden";
});
onBeforeUnmount(() => {
  document.body.style.overflow = "";
});

// 备份大小格式化
function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

function projectLabel(p: WikiProject): string {
  return `${p.name}（${p.page_count} 页面 · ${p.source_count} 源）`;
}

function onProjectChange(v: unknown) {
  projectId.value = v == null ? "" : String(v);
  done.value = null;
}

async function handlePickDir() {
  error.value = null;
  try {
    const dir = await wikiApi.pickExportDir();
    if (dir) targetDir.value = dir;
  } catch (e) {
    error.value = String(e);
  }
}

async function handleExport() {
  if (!projectId.value) {
    error.value = "请选择要导出的 Wiki 项目";
    return;
  }
  const dir = targetDir.value.trim();
  if (!dir) {
    error.value = "请输入或选择导出目录";
    return;
  }
  busy.value = true;
  error.value = null;
  done.value = null;
  try {
    const res = await wikiApi.exportProject(projectId.value, dir);
    done.value = res;
  } catch (e) {
    error.value = String(e);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <div class="mask" @click="onClose()">
      <div class="panel export-panel" @click.stop>
        <button type="button" class="close-btn" @click="onClose()">
          <XCircle :size="20" />
        </button>
        <div class="head">
          <div class="head-icon"><Upload :size="20" /></div>
          <div>
            <h2 class="title">导出 Wiki 备份</h2>
            <p class="subtitle">打包页面 MD、源文件、图片资产（含 token）与核心数据为 zip</p>
          </div>
        </div>
        <div class="body">
          <div>
            <label class="field-label">选择项目 *</label>
            <el-select :model-value="projectId" class="field-select" @update:model-value="onProjectChange">
              <el-option v-for="p in projects" :key="p.id" :value="p.id" :label="projectLabel(p)" />
            </el-select>
          </div>
          <div>
            <label class="field-label">导出目录 *</label>
            <p class="field-hint">
              {{ isTauriRuntime() ? "备份以 wiki-backup-<项目名>-<时间戳>.zip 保存到该目录" : "填写服务端存放备份的目录路径" }}
            </p>
            <div class="dir-row">
              <input
                v-model="targetDir"
                class="text-input dir-input"
                :placeholder="isTauriRuntime() ? '例如 D:\\Backups\\wiki 或 /home/user/backups' : '例如 /data/waliapi/backups'"
              />
              <button
                v-if="isTauriRuntime()"
                type="button"
                class="action-secondary pick-btn"
                title="打开本地路径选择目录"
                @click="handlePickDir"
              >
                <FolderSearch :size="16" />
                打开本地路径
              </button>
            </div>
          </div>

          <div v-if="error" class="notice error">
            <XCircle :size="14" class="notice-icon" />
            <span>导出失败：{{ error }}</span>
          </div>
          <div v-if="done" class="notice success">
            <CheckCircle2 :size="14" class="notice-icon" />
            <div class="done-body">
              <p class="done-title">导出成功</p>
              <p class="done-path">{{ done.path }}</p>
              <p>
                {{ done.page_count }} 页面 · {{ done.source_count }} 源 · {{ done.file_count }} 个文件 ·
                {{ formatBytes(done.size_bytes) }}
              </p>
            </div>
          </div>
        </div>
        <div class="footer">
          <button type="button" class="action-secondary" @click="onClose()">关闭</button>
          <button type="button" class="action-primary" :disabled="busy || projects.length === 0" @click="handleExport">
            <Loader2 v-if="busy" :size="16" class="spin" />
            <Upload v-else :size="16" />
            {{ busy ? "导出中..." : "开始导出" }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.mask {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(0, 0, 0, 0.4);
  backdrop-filter: blur(4px);
}
.panel {
  position: relative;
  width: 100%;
  max-width: 512px;
  max-height: 70vh;
  overflow-y: auto;
  border-radius: 24px;
  background: var(--app-surface);
  padding: 28px;
  box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.25);
}
.close-btn {
  position: absolute;
  right: 20px;
  top: 20px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 999px;
  background: none;
  padding: 4px;
  color: var(--el-text-color-placeholder);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-regular);
  }
}
.head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.head-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 16px;
  border: 1px solid #ede9fe;
  background: #f5f3ff;
  padding: 10px;
  color: #7c3aed;
}
.title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.subtitle {
  margin: 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.body {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-top: 20px;
}
.field-label {
  display: block;
  margin-bottom: 6px;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-regular);
}
.field-hint {
  margin: 0 0 6px;
  font-size: 11px;
  color: var(--el-text-color-placeholder);
}
.field-select {
  width: 100%;
}
.dir-row {
  display: flex;
  gap: 8px;
}
.text-input {
  min-width: 0;
  flex: 1;
  border-radius: 12px;
  border: 1px solid var(--el-border-color);
  background: var(--app-surface);
  padding: 10px 14px;
  font-size: 14px;
  color: var(--el-text-color-primary);
  outline: none;
  &:focus {
    border-color: var(--el-color-primary);
  }
}
.pick-btn {
  flex-shrink: 0;
}
.notice {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  border-radius: 12px;
  border: 1px solid transparent;
  padding: 12px 14px;
  font-size: 12px;
  &.error {
    border-color: #fecaca;
    background: #fef2f2;
    color: var(--el-color-danger);
  }
  &.success {
    border-color: #a7f3d0;
    background: #ecfdf5;
    color: #047857;
  }
}
.notice-icon {
  margin-top: 2px;
  flex-shrink: 0;
}
.done-body {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  p {
    margin: 0;
  }
}
.done-title {
  font-weight: 500;
}
.done-path {
  word-break: break-all;
}
.footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 20px;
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
  &:hover:not(:disabled) {
    background: var(--el-color-primary-dark-2);
    border-color: var(--el-color-primary-dark-2);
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
