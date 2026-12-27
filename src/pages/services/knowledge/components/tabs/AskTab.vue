<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  MessageCircle,
  ChevronDown,
  ChevronRight,
  Check,
  Sparkles,
  Sliders,
} from "lucide-vue-next";
import {
  channelApi,
  kbApi,
  type ConversationMessage,
  type KbRagAnswer,
  type KnowledgeBase,
} from "../../../../../lib/api";
import type { Channel } from "../../../../../types";
import type { AskConversationItem } from "../kbTypes";
import AskConversation from "./AskConversation.vue";

const props = defineProps<{ kb: KnowledgeBase }>();

const question = ref("");
const answer = ref<KbRagAnswer | null>(null);
const asking = ref(false);
const channels = ref<Channel[]>([]);
const selectedChannelId = ref("");
const selectedModel = ref("");
const showChannelPicker = ref(false);
const showModelPicker = ref(false);
const conversation = ref<AskConversationItem[]>([]);
const deepResearch = ref(false);
const showSearchConfig = ref(false);
const searchMode = ref<"hybrid" | "vector" | "keyword">("hybrid");
const vectorWeight = ref(0.7);
const keywordWeight = ref(0.3);
const topK = ref(5);

// 该 KB 的问答偏好持久化键
const storageKey = computed(() => `kb_ask_prefs_${props.kb.id}`);

const searchModes: { key: "hybrid" | "vector" | "keyword"; label: string }[] = [
  { key: "hybrid", label: "混合" },
  { key: "vector", label: "向量" },
  { key: "keyword", label: "关键词" },
];

// 原版 useEffect([storageKey])：拉取活跃渠道并恢复已保存的渠道/模型偏好
watch(
  storageKey,
  () => {
    channelApi.getAll().then((chs) => {
      const active = chs.filter((c) => c.status === 1);
      channels.value = active;

      // 读取 localStorage 中的偏好
      try {
        const saved = localStorage.getItem(storageKey.value);
        if (saved) {
          const prefs = JSON.parse(saved) as { channelId?: string; model?: string };
          // 校验已保存渠道仍存在且处于启用状态
          const savedCh = active.find((c) => c.id === prefs.channelId);
          if (savedCh) {
            selectedChannelId.value = savedCh.id;
            // 校验已保存模型仍在该渠道模型列表中
            if (prefs.model && savedCh.models.includes(prefs.model)) {
              selectedModel.value = prefs.model;
            } else {
              selectedModel.value = savedCh.models[0] || "";
            }
            return;
          }
        }
      } catch { /* 解析失败走默认选择 */ }

      // 兜底：自动选中第一个配置了模型的渠道
      const first = active.find((c) => c.models.length > 0);
      if (first) {
        selectedChannelId.value = first.id;
        selectedModel.value = first.models[0];
      }
    }).catch(console.error);
  },
  { immediate: true },
);

// 偏好变化时持久化
watch([storageKey, selectedChannelId, selectedModel], () => {
  if (selectedChannelId.value && selectedModel.value) {
    localStorage.setItem(storageKey.value, JSON.stringify({
      channelId: selectedChannelId.value,
      model: selectedModel.value,
    }));
  }
});

// 当前选中渠道的模型列表
const selectedChannel = computed(() => channels.value.find((c) => c.id === selectedChannelId.value));
const channelModels = computed(() => selectedChannel.value?.models ?? []);

function toggleChannelPicker() {
  showChannelPicker.value = !showChannelPicker.value;
  showModelPicker.value = false;
}

function toggleModelPicker() {
  showModelPicker.value = !showModelPicker.value;
  showChannelPicker.value = false;
}

function handleSelectChannel(chId: string) {
  selectedChannelId.value = chId;
  const ch = channels.value.find((c) => c.id === chId);
  if (ch && ch.models.length > 0) {
    selectedModel.value = ch.models[0];
  } else {
    selectedModel.value = "";
  }
  showChannelPicker.value = false;
}

function handleSelectModel(model: string) {
  selectedModel.value = model;
  showModelPicker.value = false;
}

function clearConversation() {
  conversation.value = [];
  answer.value = null;
}

async function handleAsk() {
  if (!question.value.trim()) return;
  asking.value = true;
  const userMsg = question.value;
  question.value = "";
  // 以提问前的会话作为历史（与原版闭包读取一致）
  const prevConversation = conversation.value;
  conversation.value = [...prevConversation, { role: "user", content: userMsg }];
  try {
    // 取当前会话最近 20 条作为历史
    const history: ConversationMessage[] = prevConversation.slice(-20).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const result = await kbApi.ask({
      question: userMsg,
      kb_id: props.kb.id,
      top_k: topK.value,
      model: selectedModel.value || undefined,
      history,
      deep_research: deepResearch.value,
      max_rounds: 5,
      vector_weight: searchMode.value === "hybrid" ? vectorWeight.value : undefined,
      keyword_weight: searchMode.value === "hybrid" ? keywordWeight.value : undefined,
      search_mode: searchMode.value,
    });
    answer.value = result;
    conversation.value = [
      ...conversation.value,
      { role: "assistant", content: result.answer, sources: result.sources, retrievalDetails: result.retrieval_details },
    ];
  } catch (e) {
    const errMsg = `请求失败: ${e}`;
    answer.value = { answer: errMsg, sources: [], usage: null, retrieval_details: null };
    conversation.value = [...conversation.value, { role: "assistant", content: errMsg }];
  } finally {
    asking.value = false;
  }
}

function onQuestionKeydown(e: KeyboardEvent) {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
    e.preventDefault();
    void handleAsk();
  }
}

function onTopKInput(e: Event) {
  const target = e.target as HTMLInputElement;
  topK.value = Math.max(1, Math.min(20, Number(target.value) || 5));
}

function onVectorWeightInput(e: Event) {
  const target = e.target as HTMLInputElement;
  const v = Number(target.value);
  vectorWeight.value = v;
  keywordWeight.value = Math.round((1 - v) * 10) / 10;
}

function onKeywordWeightInput(e: Event) {
  const target = e.target as HTMLInputElement;
  const v = Number(target.value);
  keywordWeight.value = v;
  vectorWeight.value = Math.round((1 - v) * 10) / 10;
}
</script>

<template>
  <div class="ask-tab">
    <!-- 顶部模型选择栏 -->
    <div class="ask-head">
      <!-- 渠道选择 -->
      <div class="picker-wrap">
        <button type="button" class="picker-btn" @click="toggleChannelPicker">
          <span class="picker-label">渠道</span>
          <span :class="selectedChannel ? 'picker-value' : 'picker-placeholder'">
            {{ selectedChannel?.name ?? '选择渠道' }}
          </span>
          <ChevronDown :size="13" class="picker-chev" :class="{ open: showChannelPicker }" />
        </button>
        <template v-if="showChannelPicker">
          <div class="picker-mask" @click="showChannelPicker = false" />
          <div class="picker-panel channel-panel">
            <div class="picker-title">活跃渠道</div>
            <div v-if="channels.length === 0" class="picker-empty">暂无可用渠道</div>
            <button
              v-for="ch in channels"
              :key="ch.id"
              type="button"
              class="picker-item"
              :class="{ active: selectedChannelId === ch.id }"
              @click="handleSelectChannel(ch.id)"
            >
              <span class="picker-item-main">
                <span class="picker-item-name">{{ ch.name }}</span>
                <span class="type-pill">{{ ch.type }}</span>
              </span>
              <Check v-if="selectedChannelId === ch.id" :size="14" class="picker-check" />
            </button>
          </div>
        </template>
      </div>

      <ChevronRight :size="14" class="picker-arrow" />

      <!-- 模型选择 -->
      <div class="picker-wrap">
        <button type="button" class="picker-btn" :disabled="!selectedChannelId" @click="toggleModelPicker">
          <span class="picker-label">模型</span>
          <span :class="selectedModel ? 'picker-value' : 'picker-placeholder'">
            {{ selectedModel || '选择模型' }}
          </span>
          <ChevronDown :size="13" class="picker-chev" :class="{ open: showModelPicker }" />
        </button>
        <template v-if="showModelPicker && selectedChannelId">
          <div class="picker-mask" @click="showModelPicker = false" />
          <div class="picker-panel model-panel">
            <div class="picker-title">{{ selectedChannel?.name }} 模型</div>
            <div v-if="channelModels.length === 0" class="picker-empty">该渠道未配置模型</div>
            <button
              v-for="m in channelModels"
              :key="m"
              type="button"
              class="picker-item mono"
              :class="{ active: selectedModel === m }"
              @click="handleSelectModel(m)"
            >
              <span class="picker-item-name">{{ m }}</span>
              <Check v-if="selectedModel === m" :size="14" class="picker-check" />
            </button>
          </div>
        </template>
      </div>

      <!-- 右侧操作 -->
      <div class="head-actions">
        <span v-if="selectedModel" class="model-pill">{{ selectedModel }}</span>
        <button
          type="button"
          class="toggle-btn"
          :class="{ on: deepResearch }"
          title="Deep Research: 多轮迭代检索+综合分析"
          @click="deepResearch = !deepResearch"
        >
          <Sparkles :size="12" />Deep Research
        </button>
        <button
          type="button"
          class="toggle-btn"
          :class="{ on: showSearchConfig }"
          title="检索配置: 模式/权重/top_k"
          @click="showSearchConfig = !showSearchConfig"
        >
          <Sliders :size="12" />检索配置
        </button>
        <button v-if="conversation.length > 0" type="button" class="clear-btn" @click="clearConversation">
          清空对话
        </button>
      </div>
    </div>

    <!-- 检索配置面板 -->
    <div v-if="showSearchConfig" class="config-panel">
      <div class="config-row">
        <div class="config-item">
          <span class="config-label">检索模式</span>
          <div class="mode-group">
            <button
              v-for="m in searchModes"
              :key="m.key"
              type="button"
              class="mode-btn"
              :class="{ active: searchMode === m.key }"
              @click="searchMode = m.key"
            >
              {{ m.label }}
            </button>
          </div>
        </div>
        <div class="config-item">
          <span class="config-label">Top K</span>
          <input type="number" min="1" max="20" :value="topK" class="topk-input" @input="onTopKInput" />
        </div>
      </div>
      <div v-if="searchMode === 'hybrid'" class="config-row">
        <div class="config-item">
          <span class="config-label">向量权重</span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.1"
            :value="vectorWeight"
            class="weight-range"
            @input="onVectorWeightInput"
          />
          <span class="weight-num">{{ vectorWeight.toFixed(1) }}</span>
        </div>
        <div class="config-item">
          <span class="config-label">关键词权重</span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.1"
            :value="keywordWeight"
            class="weight-range"
            @input="onKeywordWeightInput"
          />
          <span class="weight-num">{{ keywordWeight.toFixed(1) }}</span>
        </div>
      </div>
    </div>

    <!-- 会话区 -->
    <AskConversation
      :conversation="conversation"
      :asking="asking"
      :doc-count="kb.doc_count"
      :chunk-count="kb.chunk_count"
    />

    <!-- 输入栏 -->
    <div class="input-bar">
      <div class="input-row">
        <textarea
          v-model="question"
          class="question-input"
          placeholder="输入问题，Enter 发送，Shift+Enter 换行..."
          rows="1"
          :disabled="asking"
          @keydown="onQuestionKeydown"
        />
        <el-button type="primary" :loading="asking" :disabled="asking || !question.trim()" @click="handleAsk">
          <MessageCircle v-if="!asking" :size="16" />
          发送
        </el-button>
      </div>
      <!-- Token 用量 -->
      <div v-if="answer?.usage" class="usage-row">
        <span>Prompt: {{ answer.usage.prompt_tokens }}</span>
        <span>Completion: {{ answer.usage.completion_tokens }}</span>
        <span>Total: {{ answer.usage.total_tokens }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.ask-tab {
  display: flex;
  flex-direction: column;
  height: calc(100vh - 300px);
  min-height: 360px;
}

// 顶部选择栏
.ask-head {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 12px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  border-radius: 16px 16px 0 0;
  background: color-mix(in srgb, var(--app-bg) 60%, transparent);
  padding: 12px 16px;
}
.picker-wrap { position: relative; }
.picker-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 12px;
  background: var(--app-surface);
  padding: 8px 12px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
  &:hover:not(:disabled) {
    border-color: var(--el-color-primary-light-5);
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
  }
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}
.picker-label { color: var(--el-text-color-secondary); }
.picker-value {
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--el-text-color-primary);
}
.picker-placeholder { color: var(--el-text-color-secondary); }
.picker-chev {
  flex-shrink: 0;
  color: var(--el-text-color-secondary);
  transition: transform 0.15s ease;
  &.open { transform: rotate(180deg); }
}
.picker-arrow {
  flex-shrink: 0;
  color: var(--el-text-color-placeholder);
}
.picker-mask {
  position: fixed;
  inset: 0;
  z-index: 40;
}
.picker-panel {
  position: absolute;
  left: 0;
  top: 100%;
  z-index: 50;
  margin-top: 6px;
  max-height: 280px;
  overflow: auto;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 8px;
  box-shadow: 0 20px 25px -5px rgba(15, 23, 42, 0.18);
}
.channel-panel { width: 224px; }
.model-panel {
  width: 224px;
  .picker-item { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
}
.picker-title {
  padding: 6px 8px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--el-text-color-placeholder);
}
.picker-empty {
  padding: 8px 12px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.picker-item {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  border: none;
  border-radius: 12px;
  background: none;
  padding: 10px 12px;
  font-size: 14px;
  color: var(--el-text-color-primary);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover { background: var(--el-fill-color-light); }
  &.active {
    background: var(--el-color-primary-light-9);
    font-weight: 600;
    color: var(--el-color-primary);
  }
}
.picker-item-main {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 8px;
}
.picker-item-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.picker-check { flex-shrink: 0; }
.type-pill {
  flex-shrink: 0;
  border-radius: 999px;
  background: var(--el-fill-color);
  padding: 2px 6px;
  font-size: 10px;
  color: var(--el-text-color-secondary);
}

.head-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
}
.model-pill {
  display: none;
  border-radius: 999px;
  background: var(--el-color-primary-light-9);
  padding: 4px 10px;
  font-size: 10px;
  font-weight: 500;
  color: var(--el-color-primary);
  @media (min-width: 640px) { display: inline-flex; }
}
.toggle-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  border: none;
  border-radius: 8px;
  background: var(--el-fill-color);
  padding: 6px 10px;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover { background: var(--el-fill-color-dark); }
  &.on {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
    &:hover { background: var(--el-color-primary-light-8); }
  }
}
.clear-btn {
  border: none;
  border-radius: 8px;
  background: none;
  padding: 6px 10px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover {
    background: var(--el-fill-color);
    color: var(--el-text-color-primary);
  }
}

// 检索配置面板
.config-panel {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 12px 16px;
}
.config-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
}
.config-item {
  display: flex;
  align-items: center;
  gap: 8px;
}
.config-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
}
.mode-group {
  display: flex;
  overflow: hidden;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
}
.mode-btn {
  border: none;
  background: var(--app-surface);
  padding: 4px 10px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover { background: var(--el-fill-color-light); }
  &.active {
    background: var(--el-color-primary);
    color: #fff;
  }
}
.topk-input {
  width: 56px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  background: var(--app-surface);
  padding: 4px 8px;
  font-size: 12px;
  text-align: center;
  color: var(--el-text-color-regular);
  outline: none;
  &:focus { border-color: var(--el-color-primary); }
}
.weight-range {
  width: 96px;
  accent-color: var(--el-color-primary);
}
.weight-num {
  width: 32px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

// 输入栏
.input-bar {
  flex-shrink: 0;
  border-top: 1px solid var(--el-border-color-lighter);
  border-radius: 0 0 16px 16px;
  background: color-mix(in srgb, var(--app-bg) 40%, transparent);
  padding: 12px 16px;
}
.input-row {
  display: flex;
  align-items: flex-end;
  gap: 8px;
}
.question-input {
  flex: 1;
  min-height: 42px;
  max-height: 128px;
  resize: none;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 16px;
  background: var(--app-surface);
  padding: 10px 14px;
  font-family: inherit;
  font-size: 14px;
  line-height: 20px;
  color: var(--el-text-color-primary);
  outline: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
  &:focus {
    border-color: var(--el-color-primary);
    box-shadow: 0 0 0 2px var(--el-color-primary-light-8);
  }
  &:disabled { opacity: 0.6; }
}
.usage-row {
  margin-top: 8px;
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 10px;
  color: var(--el-text-color-secondary);
}
</style>
