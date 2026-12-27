<script setup lang="ts">
import { computed, ref } from "vue";
import { AppWindow, FileJson } from "lucide-vue-next";
import { softwareApi } from "../../../../lib/api";
import { APPROVAL_OPTIONS, type EditorState } from "./softwareShared";
import SoftwareToggle from "./SoftwareToggle.vue";

// 新建/编辑软件实例弹窗（含 generic_http 的 OpenAPI / Swagger 导入）
const props = defineProps<{
  editor: EditorState;
  connectorLabel: string;
  sample: string;
  busy: boolean;
  error: string;
}>();

const emit = defineEmits<{
  "update:editor": [editor: EditorState];
  "set-error": [message: string];
  save: [];
  cancel: [];
}>();

// OpenAPI/Swagger 导入（generic_http 专用，弹窗局部状态）
const oaSpec = ref("");
const oaBaseUrl = ref("");
const oaImporting = ref(false);
const oaNotice = ref("");
const oaOpen = ref(false);

// 审批策略选项（带说明文案）
const approvalOptions = computed(() =>
  APPROVAL_OPTIONS.map((o) => ({ value: o.value, label: `${o.label} — ${o.hint}` })),
);

/** 局部更新表单（等价原版 setEditor({ ...editor, ...patch })） */
function patch(p: Partial<EditorState>) {
  emit("update:editor", { ...props.editor, ...p });
}

function onNameInput(e: Event) {
  patch({ name: (e.target as HTMLInputElement).value });
}

function onConfigInput(e: Event) {
  patch({ configText: (e.target as HTMLTextAreaElement).value });
}

function onOaSpecInput(e: Event) {
  oaSpec.value = (e.target as HTMLTextAreaElement).value;
}

function onOaBaseUrlInput(e: Event) {
  oaBaseUrl.value = (e.target as HTMLInputElement).value;
}

/** OpenAPI/Swagger 导入：服务端转换 generic_http 配置并回填编辑器 */
async function runOpenapiImport() {
  if (!oaSpec.value.trim()) return;
  emit("set-error", "");
  oaNotice.value = "";
  oaImporting.value = true;
  try {
    const out = await softwareApi.importOpenapi(oaSpec.value, oaBaseUrl.value.trim() || undefined);
    patch({ configText: JSON.stringify(out.config, null, 2) });
    oaNotice.value =
      `导入成功：${out.tool_count} 个工具已生成配置` +
      (out.skipped.length ? `，${out.skipped.length} 项被跳过` : "") +
      "。请核对后保存。";
  } catch (e) {
    emit("set-error", `OpenAPI 导入失败: ${String(e)}`);
  } finally {
    oaImporting.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <div class="mask">
      <div class="panel">
        <div class="head">
          <AppWindow :size="18" class="head-icon" />
          <h2 class="title">{{ editor.id === null ? '接入软件' : '编辑软件实例' }}</h2>
          <span class="conn-badge">{{ connectorLabel }}</span>
        </div>

        <div class="form">
          <div>
            <label class="field-label">实例名称</label>
            <input
              class="text-input"
              placeholder="如：微信 / 本地 Ollama"
              :value="editor.name"
              @input="onNameInput"
            />
          </div>

          <!-- OpenAPI / Swagger 导入（仅通用本地 HTTP） -->
          <div v-if="editor.connectorId === 'generic_http'" class="oa-box">
            <button type="button" class="oa-toggle" @click="oaOpen = !oaOpen">
              <span class="oa-toggle-label">
                <FileJson :size="14" class="head-icon" />
                从 OpenAPI / Swagger 导入（免手写 JSON）
              </span>
              <span class="oa-toggle-state">{{ oaOpen ? '收起' : '展开' }}</span>
            </button>
            <div v-if="oaOpen" class="oa-body">
              <textarea
                class="spec-textarea"
                placeholder="粘贴 OpenAPI 3.x / Swagger 2.0 文档全文（JSON 或 YAML），或让 AI Agent 通过 /mcp 的 software_import_openapi 工具自动完成"
                :value="oaSpec"
                spellcheck="false"
                @input="onOaSpecInput"
              />
              <div class="oa-row">
                <input
                  class="text-input oa-url-input"
                  placeholder="可选：base_url 覆盖（规范内 servers 为相对地址时必填）"
                  :value="oaBaseUrl"
                  @input="onOaBaseUrlInput"
                />
                <el-button
                  class="oa-import-btn"
                  size="small"
                  :disabled="oaImporting || !oaSpec.trim()"
                  @click="runOpenapiImport"
                >
                  {{ oaImporting ? '导入中...' : '导入生成配置' }}
                </el-button>
              </div>
              <p v-if="oaNotice" class="oa-notice">{{ oaNotice }}</p>
            </div>
          </div>

          <div>
            <div class="config-head">
              <label class="field-label">配置（JSON）</label>
              <button type="button" class="sample-btn" @click="patch({ configText: sample })">
                插入示例配置
              </button>
            </div>
            <textarea
              class="config-textarea"
              :value="editor.configText"
              spellcheck="false"
              @input="onConfigInput"
            />
          </div>

          <div>
            <label class="field-label">审批策略</label>
            <el-select
              class="approval-select"
              aria-label="审批策略"
              :model-value="editor.approvalMode"
              @update:model-value="(v) => patch({ approvalMode: String(v) })"
            >
              <el-option v-for="o in approvalOptions" :key="o.value" :value="o.value" :label="o.label" />
            </el-select>
          </div>

          <label class="mcp-field">
            <SoftwareToggle :checked="editor.mcpEnabled" @change="(v) => patch({ mcpEnabled: v })" />
            立即在 MCP 中暴露该实例的工具
          </label>

          <div v-if="error" class="error-box">{{ error }}</div>

          <div class="foot">
            <el-button @click="emit('cancel')">取消</el-button>
            <el-button type="primary" :disabled="busy" @click="emit('save')">
              {{ busy ? '保存中...' : '保存' }}
            </el-button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.mask {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(15, 23, 42, 0.4);
  padding: 24px;
}
.panel {
  max-height: 90vh;
  width: 100%;
  max-width: 672px;
  overflow-y: auto;
  border-radius: 16px;
  background: var(--app-surface);
  padding: 24px;
  box-shadow: 0 20px 25px rgba(0, 0, 0, 0.12);
}
.head {
  margin-bottom: 16px;
  display: flex;
  align-items: center;
  gap: 8px;
}
.head-icon {
  color: var(--el-color-primary);
}
.title {
  margin: 0;
  font-size: 16px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.conn-badge {
  border-radius: 999px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 2px 8px;
  font-size: 10px;
  color: var(--el-text-color-secondary);
}
.form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.field-label {
  margin-bottom: 4px;
  display: block;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-regular);
}
.text-input {
  width: 100%;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 8px 12px;
  font-size: 14px;
  color: var(--el-text-color-primary);
  outline: none;
  &:focus {
    border-color: var(--el-color-primary-light-5);
  }
}
.oa-box {
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 12px;
}
.oa-toggle {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  border: none;
  background: none;
  padding: 0;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-regular);
  cursor: pointer;
}
.oa-toggle-label {
  display: flex;
  align-items: center;
  gap: 6px;
}
.oa-toggle-state {
  color: var(--el-text-color-secondary);
}
.oa-body {
  margin-top: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.spec-textarea {
  height: 128px;
  width: 100%;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 8px 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  line-height: 1.6;
  color: var(--el-text-color-primary);
  outline: none;
  resize: vertical;
  &:focus {
    border-color: var(--el-color-primary-light-5);
  }
}
.oa-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.oa-url-input {
  flex: 1;
  padding: 6px 12px;
  font-size: 12px;
}
.oa-import-btn {
  flex-shrink: 0;
  white-space: nowrap;
  font-size: 12px;
}
.oa-notice {
  margin: 0;
  font-size: 12px;
  color: var(--el-color-success);
}
.config-head {
  margin-bottom: 4px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.config-head .field-label {
  margin-bottom: 0;
}
.sample-btn {
  border: none;
  background: none;
  padding: 0;
  font-size: 12px;
  color: var(--el-color-primary);
  cursor: pointer;
  &:hover {
    text-decoration: underline;
  }
}
.config-textarea {
  height: 256px;
  width: 100%;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 8px 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-text-color-primary);
  outline: none;
  resize: vertical;
  &:focus {
    border-color: var(--el-color-primary-light-5);
  }
}
.approval-select {
  width: 100%;
}
.mcp-field {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  color: var(--el-text-color-regular);
}
.error-box {
  border-radius: 12px;
  border: 1px solid var(--el-color-danger-light-5);
  background: var(--el-color-danger-light-9);
  padding: 8px 12px;
  font-size: 12px;
  color: var(--el-color-danger);
}
.foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
