<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { Check, Loader2, Network, XCircle } from "lucide-vue-next";
import { channelApi, wikiApi } from "../../../../lib/api";
import type { Channel } from "../../../../types";
import ChannelModelPicker from "./ChannelModelPicker.vue";
import { REASONING_EFFORT_OPTIONS } from "./wikiShared";

const props = defineProps<{
  onClose: () => void;
  onCreated: () => void;
}>();

const name = ref("");
const description = ref("");
const schemaText = ref("");
const creating = ref(false);
const error = ref<string | null>(null);
const channels = ref<Channel[]>([]);
const selectedChannel = ref("");
const selectedModel = ref("");
const chatChannel = ref("");
const chatModel = ref("");
const pdfOcrChannel = ref("");
const pdfOcrModel = ref("");
// 推理档位（思考级别）：新建时即可配置（摄入/问答 LLM 调用联动 thinking）
const reasoningEffort = ref("");

let active = true;

onMounted(() => {
  channelApi
    .getAll()
    .then((list) => {
      if (!active) return;
      const activeChannels = list.filter((c) => c.status === 1);
      channels.value = activeChannels;
      if (activeChannels.length > 0) {
        const first = activeChannels[0];
        selectedChannel.value = first.id;
        chatChannel.value = first.id;
        const firstModel = first.models[0];
        if (firstModel) {
          selectedModel.value = firstModel;
          chatModel.value = firstModel;
        }
      }
    })
    .catch(() => {});
});

onBeforeUnmount(() => {
  active = false;
});

function onReasoningChange(v: unknown) {
  reasoningEffort.value = v == null ? "" : String(v);
}

function setSelectedChannel(id: string) {
  selectedChannel.value = id;
}
function setSelectedModel(m: string) {
  selectedModel.value = m;
}
function setChatChannel(id: string) {
  chatChannel.value = id;
}
function setChatModel(m: string) {
  chatModel.value = m;
}
function setPdfOcrChannel(id: string) {
  pdfOcrChannel.value = id;
}
function setPdfOcrModel(m: string) {
  pdfOcrModel.value = m;
}

async function handleCreate() {
  if (!name.value.trim()) {
    error.value = "请输入项目名称";
    return;
  }
  if (!selectedChannel.value || !selectedModel.value) {
    error.value = "请选择摄入渠道和模型";
    return;
  }
  creating.value = true;
  error.value = null;
  try {
    await wikiApi.createProject({
      name: name.value.trim(),
      description: description.value.trim() || undefined,
      schema_text: schemaText.value.trim() || undefined,
      ingest_channel_id: selectedChannel.value,
      ingest_model: selectedModel.value,
      chat_channel_id: chatChannel.value || selectedChannel.value,
      chat_model: chatModel.value || selectedModel.value,
      pdf_ocr_channel_id: pdfOcrChannel.value || undefined,
      pdf_ocr_model: pdfOcrModel.value || undefined,
      reasoning_effort: reasoningEffort.value || undefined,
    });
    props.onCreated();
  } catch (e) {
    error.value = String(e);
  } finally {
    creating.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <div class="mask" @click="props.onClose()">
      <div class="panel create-panel" @click.stop>
        <button type="button" class="close-btn" @click="props.onClose()">
          <XCircle :size="20" />
        </button>
        <div class="head">
          <div class="head-icon"><Network :size="20" /></div>
          <div>
            <h2 class="title">新建 Wiki 项目</h2>
            <p class="subtitle">LLM 增量 RAG</p>
          </div>
        </div>
        <div class="body">
          <div>
            <label class="field-label">项目名称 *</label>
            <input v-model="name" class="text-input" placeholder="例如：项目文档 Wiki" />
          </div>
          <div>
            <label class="field-label">描述</label>
            <input v-model="description" class="text-input" placeholder="简单描述这个 Wiki 的用途" />
          </div>
          <div class="section-card">
            <label class="field-label">摄入渠道 &amp; 模型 *</label>
            <p class="field-hint">用于 LLM 解析文档并生成 Wiki 页面</p>
            <ChannelModelPicker
              :channels="channels"
              :channel-id="selectedChannel"
              :on-channel-change="setSelectedChannel"
              :model="selectedModel"
              :on-model-change="setSelectedModel"
            />
          </div>
          <div class="section-card">
            <label class="field-label">对话渠道 &amp; 模型</label>
            <p class="field-hint">用于 Wiki 问答，默认同摄入渠道</p>
            <ChannelModelPicker
              :channels="channels"
              :channel-id="chatChannel"
              :on-channel-change="setChatChannel"
              :model="chatModel"
              :on-model-change="setChatModel"
              allow-auto
              auto-label="同摄入渠道"
            />
          </div>
          <div class="section-card">
            <label class="field-label">PDF 视觉模型</label>
            <p class="field-hint">摄入含扫描页/图文页的 PDF 时识别整页文字，纯文字层 PDF 不需要。可留空稍后在项目设置中配置。</p>
            <ChannelModelPicker
              :channels="channels"
              :channel-id="pdfOcrChannel"
              :on-channel-change="setPdfOcrChannel"
              :model="pdfOcrModel"
              :on-model-change="setPdfOcrModel"
            />
          </div>
          <div class="section-card">
            <label class="field-label">推理档位（思考级别）</label>
            <p class="field-hint">摄入与问答使用的 LLM 推理档位，选择后自动联动 thinking 参数。未配置或选 default 时跟随模型默认。</p>
            <el-select :model-value="reasoningEffort" class="field-select" @update:model-value="onReasoningChange">
              <el-option v-for="opt in REASONING_EFFORT_OPTIONS" :key="opt.value" :value="opt.value" :label="opt.label" />
            </el-select>
          </div>
          <div>
            <label class="field-label">Wiki Schema (CLAUDE.md)</label>
            <p class="field-hint">定义 LLM 维护 Wiki 的规则。留空使用默认模板。</p>
            <textarea v-model="schemaText" class="text-input schema-input" rows="4" placeholder="留空使用默认 Schema..." />
          </div>
          <p v-if="error" class="error-text">{{ error }}</p>
        </div>
        <div class="footer">
          <button type="button" class="action-secondary" @click="props.onClose()">取消</button>
          <button type="button" class="action-primary" :disabled="creating" @click="handleCreate">
            <Loader2 v-if="creating" :size="16" class="spin" />
            <Check v-else :size="16" />
            创建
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
  max-height: 60vh;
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
  margin: 0 0 8px;
  font-size: 11px;
  color: var(--el-text-color-placeholder);
}
.field-select {
  width: 100%;
}
.section-card {
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  padding: 16px;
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
.error-text {
  margin: 0;
  font-size: 12px;
  color: var(--el-color-danger);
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
