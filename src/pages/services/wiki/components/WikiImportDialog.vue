<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { Check, CheckCircle2, Download, FileArchive, FolderOpen, Loader2, XCircle } from "lucide-vue-next";
import { wikiApi, type WikiImportResult } from "../../../../lib/api";
import { isTauriRuntime } from "../../../../lib/runtime";
import { pickFileAsBase64 } from "../../../../lib/web";

const props = defineProps<{
  onClose: () => void;
  onImported: () => void;
}>();

const picked = ref<{ label: string; path?: string; base64?: string } | null>(null);
const busy = ref(false);
const error = ref<string | null>(null);
const done = ref<WikiImportResult | null>(null);

// 弹窗期间锁定页面滚动（关闭时恢复）
onMounted(() => {
  document.body.style.overflow = "hidden";
});
onBeforeUnmount(() => {
  document.body.style.overflow = "";
});

async function handlePickFile() {
  error.value = null;
  try {
    if (isTauriRuntime()) {
      const path = await wikiApi.pickImportFile();
      if (path) picked.value = { label: path.split(/[\\/]/).pop() || path, path };
    } else {
      const pickedFile = await pickFileAsBase64(".zip,application/zip");
      if (pickedFile) picked.value = { label: pickedFile.name, base64: pickedFile.base64 };
    }
  } catch (e) {
    error.value = String(e);
  }
}

async function handleImport() {
  if (!picked.value) {
    error.value = "请先选择要导入的 zip 备份文件";
    return;
  }
  busy.value = true;
  error.value = null;
  done.value = null;
  try {
    const current = picked.value;
    const res = current.path
      ? await wikiApi.importBackup(current.path)
      : await wikiApi.importBackupBytes(current.base64 || "");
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
    <div class="mask" @click="props.onClose()">
      <div class="panel import-panel" @click.stop>
        <button type="button" class="close-btn" @click="props.onClose()">
          <XCircle :size="20" />
        </button>
        <div class="head">
          <div class="head-icon"><FileArchive :size="20" /></div>
          <div>
            <h2 class="title">导入 Wiki 备份</h2>
            <p class="subtitle">从导出 zip 恢复项目</p>
          </div>
        </div>
        <div class="body">
          <div class="tips">
            <p>• 备份包含页面 MD、源文件、图片资产（token）与核心数据库记录，导入后可直接使用，无需重新摄入。</p>
            <p>• 导入会创建为新项目（全新 ID），同名项目允许共存，不会覆盖任何现有数据。</p>
            <p>• API Key 的 Wiki 查询授权不随备份恢复，导入后请在「密钥」页重新授权。</p>
          </div>

          <div class="pick-row">
            <input
              readonly
              class="text-input picked-input"
              :value="picked?.label ?? ''"
              :placeholder="isTauriRuntime() ? '尚未选择备份文件' : '尚未选择备份文件（浏览器选择）'"
            />
            <button type="button" class="action-secondary pick-btn" :disabled="busy" @click="handlePickFile">
              <FolderOpen :size="16" />
              选择文件
            </button>
          </div>

          <div v-if="error" class="notice error">
            <XCircle :size="14" class="notice-icon" />
            <span>导入失败：{{ error }}</span>
          </div>
          <div v-if="done" class="notice success">
            <CheckCircle2 :size="14" class="notice-icon" />
            <div class="done-body">
              <p class="done-title">导入成功：已恢复为项目「{{ done.project_name }}」</p>
              <p>{{ done.page_count }} 页面 · {{ done.source_count }} 源 · {{ done.file_count }} 个文件（含图片与 token）</p>
            </div>
          </div>
        </div>
        <div class="footer">
          <template v-if="done">
            <button type="button" class="action-primary" @click="props.onImported()">
              <Check :size="16" />
              完成
            </button>
          </template>
          <template v-else>
            <button type="button" class="action-secondary" @click="props.onClose()">取消</button>
            <button
              type="button"
              class="action-primary"
              :disabled="busy || !picked"
              @click="handleImport"
            >
              <Loader2 v-if="busy" :size="16" class="spin" />
              <Download v-else :size="16" />
              {{ busy ? "导入中..." : "开始导入" }}
            </button>
          </template>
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
.tips {
  display: flex;
  flex-direction: column;
  gap: 4px;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  padding: 12px 16px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
  p {
    margin: 0;
  }
}
.pick-row {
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
}
.picked-input {
  background: var(--el-fill-color-light);
  color: var(--el-text-color-regular);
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
  &:hover:not(:disabled) {
    border-color: var(--el-color-primary-light-5);
    color: var(--el-color-primary);
  }
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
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
