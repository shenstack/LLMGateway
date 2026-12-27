<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { Check, Loader2, Save } from "lucide-vue-next";
import { channelApi, wikiApi, type WikiProject } from "../../../../lib/api";
import type { Channel } from "../../../../types";
import ChannelModelPicker from "./ChannelModelPicker.vue";
import { REASONING_EFFORT_OPTIONS } from "./wikiShared";

const props = defineProps<{
  project: WikiProject;
  onUpdated: (project: WikiProject) => void;
}>();

const name = ref(props.project.name);
const description = ref(props.project.description || "");
const ingestModel = ref(props.project.ingest_model || "");
const chatModel = ref(props.project.chat_model || "");
const ingestChannelId = ref(props.project.ingest_channel_id || "");
const chatChannelId = ref(props.project.chat_channel_id || "");
const pdfOcrChannelId = ref(props.project.pdf_ocr_channel_id || "");
const pdfOcrModel = ref(props.project.pdf_ocr_model || "");
const reasoningEffort = ref(props.project.reasoning_effort || "");
const temperature = ref(props.project.temperature != null ? String(props.project.temperature) : "");
const schemaText = ref(props.project.schema_text || "");
const mcpEnabled = ref(props.project.mcp_enabled ?? 1);
const saving = ref(false);
const saved = ref(false);
const channels = ref<Channel[]>([]);

let active = true;
let savedTimer: ReturnType<typeof setTimeout> | undefined;

onMounted(() => {
  channelApi
    .getAll()
    .then((list) => {
      if (!active) return;
      channels.value = list.filter((c) => c.status === 1);
    })
    .catch(() => {});
});

onBeforeUnmount(() => {
  active = false;
  if (savedTimer !== undefined) clearTimeout(savedTimer);
});

function setIngestChannelId(id: string) {
  ingestChannelId.value = id;
}
function setIngestModel(m: string) {
  ingestModel.value = m;
}
function setChatChannelId(id: string) {
  chatChannelId.value = id;
}
function setChatModel(m: string) {
  chatModel.value = m;
}
function setPdfOcrChannelId(id: string) {
  pdfOcrChannelId.value = id;
}
function setPdfOcrModel(m: string) {
  pdfOcrModel.value = m;
}

function onReasoningChange(v: unknown) {
  reasoningEffort.value = v == null ? "" : String(v);
}

function onTemperatureInput(e: Event) {
  temperature.value = (e.target as HTMLInputElement).value;
}

function onMcpToggle(e: Event) {
  mcpEnabled.value = (e.target as HTMLInputElement).checked ? 1 : 0;
}

function disablePdfOcr() {
  pdfOcrChannelId.value = "";
  pdfOcrModel.value = "";
}

async function handleSave() {
  saving.value = true;
  try {
    const updated = await wikiApi.updateProject(props.project.id, {
      name: name.value,
      description: description.value,
      ingest_model: ingestModel.value || undefined,
      chat_model: chatModel.value || undefined,
      schema_text: schemaText.value || undefined,
      ingest_channel_id: ingestChannelId.value || undefined,
      chat_channel_id: chatChannelId.value || undefined,
      // 空串=显式「不启用」（后端以 Some("") 覆盖旧值；摄入时按未配置处理）
      pdf_ocr_channel_id: pdfOcrChannelId.value,
      pdf_ocr_model: pdfOcrModel.value,
      // 推理档位：空串=跟随默认（摄入未配置时默认 high）；温度：空=不修改
      reasoning_effort: reasoningEffort.value,
      temperature: temperature.value.trim() === "" ? undefined : Number(temperature.value),
      mcp_enabled: mcpEnabled.value,
    });
    props.onUpdated(updated);
    saved.value = true;
    if (savedTimer !== undefined) clearTimeout(savedTimer);
    savedTimer = setTimeout(() => {
      saved.value = false;
    }, 2000);
  } catch {
    /* ignore */
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="surface settings-card">
    <div class="card-head">
      <h3 class="card-title">项目设置</h3>
      <button type="button" class="action-primary" :disabled="saving" @click="handleSave">
        <Loader2 v-if="saving" :size="16" class="spin" />
        <Check v-else-if="saved" :size="16" />
        <Save v-else :size="16" />
        {{ saved ? "已保存" : "保存" }}
      </button>
    </div>
    <!-- 两列六项布局：行1 基础信息+摄入；行2 对话+PDF 视觉；行3 推理档位+MCP。
         Wiki Schema 在 grid 外独占整行宽度（位置保持在最底部）。 -->
    <div class="settings-grid">
      <div class="section-card stack">
        <h4 class="section-title">项目基础信息</h4>
        <div>
          <label class="field-label">项目名称</label>
          <input v-model="name" class="text-input" />
        </div>
        <div>
          <label class="field-label">描述</label>
          <input v-model="description" class="text-input" />
        </div>
      </div>
      <div class="section-card">
        <label class="field-label">摄入渠道 &amp; 模型</label>
        <p class="field-hint">用于 LLM 解析文档并生成 Wiki 页面</p>
        <ChannelModelPicker
          :channels="channels"
          :channel-id="ingestChannelId"
          :on-channel-change="setIngestChannelId"
          :model="ingestModel"
          :on-model-change="setIngestModel"
          allow-auto
          auto-label="自动选择"
          stacked
        />
      </div>
      <div class="section-card">
        <label class="field-label">对话渠道 &amp; 模型</label>
        <p class="field-hint">用于 Wiki 问答</p>
        <ChannelModelPicker
          :channels="channels"
          :channel-id="chatChannelId"
          :on-channel-change="setChatChannelId"
          :model="chatModel"
          :on-model-change="setChatModel"
          allow-auto
          auto-label="同摄入渠道"
          stacked
        />
      </div>
      <div class="section-card">
        <div class="pdf-head">
          <label class="field-label inline">PDF 视觉模型</label>
          <button
            v-if="pdfOcrChannelId || pdfOcrModel"
            type="button"
            class="disable-btn"
            @click="disablePdfOcr"
          >
            不启用
          </button>
        </div>
        <p class="field-hint">
          摄入含扫描页/图文页的 PDF 时用该模型识别整页文字（复用渠道视觉模型）；纯文字层 PDF 不需要配置。未配置时扫描版 PDF 摄入会报错提示。
        </p>
        <ChannelModelPicker
          :channels="channels"
          :channel-id="pdfOcrChannelId"
          :on-channel-change="setPdfOcrChannelId"
          :model="pdfOcrModel"
          :on-model-change="setPdfOcrModel"
          stacked
        />
      </div>
      <div class="section-card stack">
        <div>
          <label class="field-label">推理档位（思考级别）</label>
          <p class="field-hint">
            摄入与问答使用的 LLM 推理档位。未配置或选 default 时不写档位字段与 thinking，完全跟随模型默认（对严格校验的上游最安全）；显式选择档位时自动联动 thinking。
          </p>
          <el-select :model-value="reasoningEffort" class="field-select" @update:model-value="onReasoningChange">
            <el-option v-for="opt in REASONING_EFFORT_OPTIONS" :key="opt.value" :value="opt.value" :label="opt.label" />
          </el-select>
        </div>
        <div>
          <label class="field-label">温度（0~2）</label>
          <p class="field-hint">留空不修改；摄入默认 0.3，问答默认 0.4。</p>
          <input
            class="text-input"
            type="number"
            min="0"
            max="2"
            step="0.1"
            placeholder="留空"
            :value="temperature"
            @input="onTemperatureInput"
          />
        </div>
      </div>
      <div class="section-card">
        <label class="mcp-label">
          <input type="checkbox" class="checkbox" :checked="mcpEnabled === 1" @change="onMcpToggle" />
          <span class="mcp-text">MCP 暴露</span>
        </label>
        <p class="mcp-hint">
          关闭后该 Wiki 项目不出现在 MCP 工具列表中。仍需在密钥页为 Key 授权该项目，Key 才有查询权限。
        </p>
      </div>
    </div>
    <div>
      <label class="field-label">Wiki Schema (CLAUDE.md)</label>
      <p class="field-hint">定义 LLM 维护 Wiki 的规则</p>
      <textarea v-model="schemaText" class="text-input schema-input" rows="10" />
    </div>
  </div>
</template>

<style scoped lang="scss">
.surface {
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
}
.settings-card {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: 24px;
}
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.card-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.action-primary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: 10px;
  border: 1px solid var(--el-color-primary);
  background: var(--el-color-primary);
  padding: 8px 14px;
  font-size: 14px;
  color: #fff;
  cursor: pointer;
  transition: all 0.15s ease;
  &:hover:not(:disabled) {
    background: var(--el-color-primary-dark-2);
    border-color: var(--el-color-primary-dark-2);
  }
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}
.settings-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 20px;
  @media (min-width: 768px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.section-card {
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  padding: 16px;
  &.stack {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
}
.section-title {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.field-label {
  display: block;
  margin-bottom: 6px;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-regular);
  &.inline {
    margin-bottom: 0;
  }
}
.field-hint {
  margin: 0 0 8px;
  font-size: 11px;
  color: var(--el-text-color-placeholder);
}
.field-select {
  width: 100%;
}
.text-input {
  width: 100%;
  box-sizing: border-box;
  border-radius: 12px;
  border: 1px solid var(--el-border-color);
  background: var(--app-surface);
  padding: 10px 14px;
  font-size: 14px;
  color: var(--el-text-color-primary);
  outline: none;
  &::placeholder {
    color: var(--el-text-color-placeholder);
  }
  &:focus {
    border-color: var(--el-color-primary);
  }
}
.schema-input {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  resize: vertical;
}
.pdf-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}
.disable-btn {
  border: none;
  background: none;
  padding: 0;
  font-size: 11px;
  color: var(--el-text-color-placeholder);
  cursor: pointer;
  &:hover {
    color: var(--el-text-color-regular);
  }
}
.mcp-label {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
}
.checkbox {
  border-radius: 4px;
  accent-color: var(--el-color-primary);
}
.mcp-text {
  font-size: 14px;
  color: var(--el-text-color-regular);
}
.mcp-hint {
  margin: 6px 0 0;
  font-size: 11px;
  color: var(--el-text-color-placeholder);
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
