<script setup lang="ts">
import { ref } from "vue";
import type { Component } from "vue";
import { GitBranch, Link, FolderOpen, FolderInput } from "lucide-vue-next";
import { kbApi } from "../../../../lib/api";

const props = defineProps<{ kbId: string }>();

const emit = defineEmits<{
  close: [];
  imported: [];
}>();

type SourceType = "git" | "url" | "local_dir";

const sourceType = ref<SourceType>("git");
const repoUrl = ref("");
const branch = ref("main");
const token = ref("");
const url = ref("");
const dirPath = ref("");
const excludedDirs = ref("");
const includedFiles = ref("");
const maxFileSize = ref(1);
const importing = ref(false);
const error = ref<string | null>(null);

const sourceTypes: { key: SourceType; label: string; icon: Component }[] = [
  { key: "git", label: "Git 仓库", icon: GitBranch },
  { key: "url", label: "URL", icon: Link },
  { key: "local_dir", label: "本地目录", icon: FolderOpen },
];

function onMaxFileSizeInput(e: Event) {
  const target = e.target as HTMLInputElement;
  maxFileSize.value = Number(target.value) || 1;
}

async function browseDir() {
  try {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const selected = await open({
      directory: true,
      multiple: false,
      title: "选择导入目录",
    });
    if (typeof selected === "string") {
      dirPath.value = selected;
    }
  } catch {
    // 对话框取消或不可用，忽略
  }
}

async function handleImport() {
  importing.value = true;
  error.value = null;
  try {
    const input: Parameters<typeof kbApi.importSource>[1] = {
      source_type: sourceType.value,
      excluded_dirs: excludedDirs.value ? excludedDirs.value.split(",").map((s) => s.trim()) : [],
      included_files: includedFiles.value ? includedFiles.value.split(",").map((s) => s.trim()) : [],
      max_file_size: maxFileSize.value * 1024 * 1024,
    };

    if (sourceType.value === "git") {
      if (!repoUrl.value.trim()) {
        error.value = "请输入仓库 URL";
        importing.value = false;
        return;
      }
      input.repo_url = repoUrl.value.trim();
      input.branch = branch.value.trim() || "main";
      if (token.value.trim()) input.token = token.value.trim();
    } else if (sourceType.value === "url") {
      if (!url.value.trim()) {
        error.value = "请输入 URL";
        importing.value = false;
        return;
      }
      input.url = url.value.trim();
    } else if (sourceType.value === "local_dir") {
      if (!dirPath.value.trim()) {
        error.value = "请输入目录路径";
        importing.value = false;
        return;
      }
      input.dir_path = dirPath.value.trim();
    }

    await kbApi.importSource(props.kbId, input);
    emit("imported");
  } catch (e) {
    error.value = String(e);
  } finally {
    importing.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <div class="mask" @click="emit('close')">
      <div class="panel" role="dialog" aria-modal="true" aria-label="导入来源" @click.stop>
        <h3 class="modal-title">导入来源</h3>

        <!-- 来源类型 -->
        <div class="type-row">
          <button
            v-for="t in sourceTypes"
            :key="t.key"
            type="button"
            class="type-btn"
            :class="{ active: sourceType === t.key }"
            @click="sourceType = t.key"
          >
            <component :is="t.icon" :size="15" />
            {{ t.label }}
          </button>
        </div>

        <div class="form-body">
          <!-- Git 仓库 -->
          <template v-if="sourceType === 'git'">
            <div class="field">
              <label class="field-label">仓库 URL</label>
              <el-input v-model="repoUrl" placeholder="https://github.com/owner/repo" />
            </div>
            <div class="field-grid">
              <div class="field">
                <label class="field-label">分支</label>
                <el-input v-model="branch" placeholder="main" />
              </div>
              <div class="field">
                <label class="field-label">Access Token（可选）</label>
                <el-input v-model="token" type="password" placeholder="私有仓库需要" />
              </div>
            </div>
          </template>

          <!-- URL -->
          <div v-if="sourceType === 'url'" class="field">
            <label class="field-label">URL</label>
            <el-input v-model="url" placeholder="https://example.com/doc.md" />
          </div>

          <!-- 本地目录 -->
          <div v-if="sourceType === 'local_dir'" class="field">
            <label class="field-label">目录路径</label>
            <div class="dir-row">
              <el-input v-model="dirPath" class="dir-input" placeholder="/path/to/project/docs" />
              <button type="button" class="browse-btn" @click="browseDir">
                <FolderInput :size="15" />浏览
              </button>
            </div>
          </div>

          <!-- 通用过滤选项 -->
          <div class="filter-box">
            <div class="filter-title">过滤选项（可选）</div>
            <div class="field-grid">
              <div class="field">
                <label class="sub-label">排除目录（逗号分隔）</label>
                <el-input v-model="excludedDirs" size="small" placeholder="tests, examples, docs" />
              </div>
              <div class="field">
                <label class="sub-label">包含文件类型（逗号分隔，空=全部）</label>
                <el-input v-model="includedFiles" size="small" placeholder="md, rs, ts, py" />
              </div>
            </div>
            <div class="field">
              <label class="sub-label">最大文件大小 (MB)</label>
              <input
                type="number"
                :value="maxFileSize"
                min="0.1"
                step="0.1"
                class="size-input"
                @input="onMaxFileSizeInput"
              />
            </div>
          </div>

          <div v-if="error" class="error-box">{{ error }}</div>
        </div>

        <div class="modal-footer">
          <el-button @click="emit('close')">取消</el-button>
          <el-button type="primary" :loading="importing" @click="handleImport">
            {{ importing ? '导入中...' : '开始导入' }}
          </el-button>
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
  background: rgba(0, 0, 0, 0.3);
}
.panel {
  width: 100%;
  max-width: 512px;
  border-radius: 16px;
  background: var(--app-surface);
  padding: 24px;
  box-shadow: 0 20px 25px -5px rgba(15, 23, 42, 0.2);
}
.modal-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.type-row {
  margin-top: 16px;
  display: flex;
  gap: 8px;
}
.type-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  border: 1px solid transparent;
  border-radius: 12px;
  background: none;
  padding: 10px 16px;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
  &:hover { background: var(--el-fill-color-light); }
  &.active {
    border-color: var(--el-color-primary-light-8);
    background: var(--app-surface);
    color: var(--el-text-color-primary);
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
  }
}
.form-body {
  margin-top: 16px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.field-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.field-label {
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-regular);
}
.sub-label {
  font-size: 12px;
  color: var(--el-text-color-regular);
}
.dir-row {
  display: flex;
  gap: 8px;
}
.dir-input { flex: 1; min-width: 0; }
.browse-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 12px;
  background: var(--el-fill-color-light);
  padding: 8px 12px;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-regular);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover {
    background: var(--el-fill-color);
    color: var(--el-text-color-primary);
  }
}
.filter-box {
  display: flex;
  flex-direction: column;
  gap: 12px;
  border-radius: 12px;
  background: var(--el-fill-color-light);
  padding: 12px;
}
.filter-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-secondary);
}
.size-input {
  width: 96px;
  border: 1px solid var(--el-border-color);
  border-radius: 8px;
  background: var(--app-surface);
  padding: 6px 10px;
  font-size: 12px;
  color: var(--el-text-color-regular);
  outline: none;
  &:focus { border-color: var(--el-color-primary); }
}
.error-box {
  border-radius: 8px;
  background: var(--el-color-danger-light-9);
  padding: 12px;
  font-size: 14px;
  color: var(--el-color-danger);
}
.modal-footer {
  margin-top: 24px;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
