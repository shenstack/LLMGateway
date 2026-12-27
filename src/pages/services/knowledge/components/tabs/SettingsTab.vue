<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { RouterLink } from "vue-router";
import { Settings as SettingsIcon, CheckCircle2, ChevronDown, Check } from "lucide-vue-next";
import { channelApi, kbApi, type KnowledgeBase } from "../../../../../lib/api";
import type { Channel } from "../../../../../types";
import {
  aggregateChannelModels,
  filterVisionModels,
  mergeEmbeddingOptions,
  useOcrModelOptions,
} from "../useOcrModelOptions";

const props = defineProps<{ kb: KnowledgeBase }>();
const emit = defineEmits<{ updated: [kb: KnowledgeBase] }>();

const channels = ref<Channel[]>([]);
const name = ref(props.kb.name);
const description = ref(props.kb.description || "");
const embeddingModel = ref(props.kb.embedding_model || "text-embedding-3-small");
const embeddingCapability = ref<{ available: boolean; message: string } | null>(null);
const capabilityRevision = ref(0);
const embeddingChannelId = ref(props.kb.embedding_channel_id || "");
const status = ref(props.kb.status);
const mcpEnabled = ref(props.kb.mcp_enabled ?? 1);
const chunkSize = ref(props.kb.chunk_size || 512);
const chunkOverlap = ref(props.kb.chunk_overlap || 64);
const embeddingBatchSize = ref(props.kb.embedding_batch_size || 32);
const excludedDirs = ref(props.kb.excluded_dirs || "");
const excludedFiles = ref(props.kb.excluded_files || "");
const includedFiles = ref(props.kb.included_files || "");
const saving = ref(false);
const saved = ref(false);
const showChannelPicker = ref(false);
const ocrModel = ref(props.kb.ocr_model || "");
const reasoningEffort = ref(props.kb.reasoning_effort || "");
const temperature = ref(props.kb.temperature != null ? String(props.kb.temperature) : "");

const { ocrEnabled, options: ocrModelOptionsRaw } = useOcrModelOptions();
// OCR 只应选视觉模型：过滤掉疑似 embedding 的模型；
// 当前已配置的模型即使被过滤也保留为可选值，避免误清空（可在下拉里改选正确的视觉模型）
const visionOptions = computed(() => filterVisionModels(ocrModelOptionsRaw.value));
const ocrModelOptions = computed(() =>
  ocrModel.value && !visionOptions.value.includes(ocrModel.value)
    ? [...visionOptions.value, ocrModel.value]
    : visionOptions.value,
);

const reasoningOptions = [
  { value: "", label: "跟随默认（不覆盖模型默认）" },
  { value: "default", label: "default（模型默认）" },
  { value: "none", label: "none（关闭推理）" },
  { value: "low", label: "low" },
  { value: "medium", label: "medium" },
  { value: "high", label: "high" },
];

onMounted(() => {
  channelApi.getAll().then((list) => { channels.value = list; }).catch(console.error);
});

// 原版 useEffect([embeddingModel, capabilityRevision])：模型变化时重新检查能力
watch(
  [embeddingModel, capabilityRevision],
  ([model], _old, onCleanup) => {
    let active = true;
    embeddingCapability.value = null;
    kbApi.getEmbeddingCapability(model).then((result) => {
      if (active) embeddingCapability.value = result;
    }).catch(() => {
      if (active) embeddingCapability.value = { available: false, message: "无法检查渠道能力，请刷新后重试" };
    });
    onCleanup(() => { active = false; });
  },
  { immediate: true },
);

const activeChannels = computed(() => channels.value.filter((c) => c.status === 1));
const selectedEmbeddingChannel = computed(() => activeChannels.value.find((c) => c.id === embeddingChannelId.value));
// Embedding 下拉选项：默认模型 + 已配置渠道声明的模型（复用本页已有的 channels，不额外请求）
const embeddingOptions = computed(() => mergeEmbeddingOptions(aggregateChannelModels(channels.value), embeddingModel.value));

// 「已保存」提示的 2s 定时器：卸载时清理
let savedTimer: number | undefined;
onBeforeUnmount(() => {
  if (savedTimer !== undefined) window.clearTimeout(savedTimer);
});

function onStatusChange(val: string | number | boolean) {
  status.value = val ? 1 : 0;
}
function onMcpChange(val: string | number | boolean) {
  mcpEnabled.value = val ? 1 : 0;
}
function selectEmbeddingChannel(id: string) {
  embeddingChannelId.value = id;
  showChannelPicker.value = false;
}
function onTemperatureInput(e: Event) {
  temperature.value = (e.target as HTMLInputElement).value;
}
function onChunkSizeInput(e: Event) {
  chunkSize.value = Number((e.target as HTMLInputElement).value) || 512;
}
function onChunkOverlapInput(e: Event) {
  chunkOverlap.value = Number((e.target as HTMLInputElement).value) || 64;
}
function onBatchSizeInput(e: Event) {
  embeddingBatchSize.value = Number((e.target as HTMLInputElement).value) || 32;
}

async function handleSave() {
  saving.value = true;
  saved.value = false;
  try {
    const updated = await kbApi.update(props.kb.id, {
      name: name.value.trim(),
      description: description.value.trim() || undefined,
      embedding_model: embeddingModel.value.trim() || undefined,
      embedding_channel_id: embeddingChannelId.value || undefined,
      // ocr_model 总是提交：空字符串表示「不启用」（后端 null/缺省视为不修改，无法清空）
      ocr_model: ocrModel.value.trim(),
      // 推理档位：空串=跟随默认；温度：空=不修改
      reasoning_effort: reasoningEffort.value,
      temperature: temperature.value.trim() === "" ? undefined : Number(temperature.value),
      status: status.value,
      mcp_enabled: mcpEnabled.value,
      chunk_size: chunkSize.value,
      chunk_overlap: chunkOverlap.value,
      embedding_batch_size: embeddingBatchSize.value,
      excluded_dirs: excludedDirs.value,
      excluded_files: excludedFiles.value,
      included_files: includedFiles.value,
    });
    emit("updated", updated);
    saved.value = true;
    savedTimer = window.setTimeout(() => { saved.value = false; }, 2000);
  } catch (e) {
    alert(`保存失败: ${e}`);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="settings-tab">
    <!-- 基本信息 -->
    <section class="data-card">
      <h3 class="card-title">基本信息</h3>
      <div class="fields">
        <div class="field">
          <label class="field-label">名称</label>
          <el-input v-model="name" />
        </div>
        <div class="field">
          <label class="field-label">描述</label>
          <el-input v-model="description" type="textarea" :rows="2" />
        </div>
        <div class="check-row">
          <el-checkbox :model-value="status === 1" @change="onStatusChange">启用 RAG</el-checkbox>
          <el-checkbox :model-value="mcpEnabled === 1" @change="onMcpChange">MCP 暴露</el-checkbox>
        </div>
        <p class="field-hint">
          关闭 MCP 暴露后，该 RAG 不会出现在 MCP 工具的列表中，也不会被全局搜索命中。仍可通过显式指定 kb_id 访问。
        </p>
      </div>
    </section>

    <!-- Embedding 配置 -->
    <section class="data-card">
      <h3 class="card-title">Embedding 配置</h3>
      <div class="fields">
        <div class="field">
          <label class="field-label">Embedding 模型</label>
          <el-select
            :model-value="embeddingModel"
            class="full-select"
            @update:model-value="(v) => (embeddingModel = String(v))"
          >
            <el-option v-for="m in embeddingOptions" :key="m" :label="m" :value="m" />
          </el-select>
          <p class="field-hint">
            默认提供 OpenAI 系模型，已配置渠道声明的模型也会出现在列表中；请确保所选渠道支持 /embeddings 接口（DeepSeek 不提供 Embedding）
          </p>
          <div role="status" class="capability-box" :class="embeddingCapability?.available ? 'ok' : 'warn'">
            <p class="capability-msg">{{ embeddingCapability?.message || '正在检查 Embeddings 渠道配置…' }}</p>
            <div class="capability-links">
              <RouterLink to="/channels" class="capability-link">前往渠道配置</RouterLink>
              <button type="button" class="capability-link" @click="capabilityRevision += 1">刷新能力检查</button>
            </div>
          </div>
        </div>

        <div class="field">
          <label class="field-label">绑定渠道（可选）</label>
          <div class="picker-wrap">
            <button type="button" class="picker-btn" @click="showChannelPicker = !showChannelPicker">
              <span :class="selectedEmbeddingChannel ? 'picker-value' : 'picker-placeholder'">
                {{ selectedEmbeddingChannel ? selectedEmbeddingChannel.name + ' (' + selectedEmbeddingChannel.type + ')' : '自动选择（默认）' }}
              </span>
              <ChevronDown :size="15" class="picker-chev" :class="{ open: showChannelPicker }" />
            </button>
            <template v-if="showChannelPicker">
              <div class="picker-mask" @click="showChannelPicker = false" />
              <div class="picker-panel">
                <button
                  type="button"
                  class="picker-item"
                  :class="{ active: embeddingChannelId === '' }"
                  @click="selectEmbeddingChannel('')"
                >
                  <span>自动选择（默认）</span>
                  <Check v-if="embeddingChannelId === ''" :size="14" class="picker-check" />
                </button>
                <button
                  v-for="c in activeChannels"
                  :key="c.id"
                  type="button"
                  class="picker-item"
                  :class="{ active: embeddingChannelId === c.id }"
                  @click="selectEmbeddingChannel(c.id)"
                >
                  <span class="picker-item-main">
                    <span class="picker-item-name">{{ c.name }}</span>
                    <span class="type-pill">{{ c.type }}</span>
                  </span>
                  <Check v-if="embeddingChannelId === c.id" :size="14" class="picker-check" />
                </button>
              </div>
            </template>
          </div>
          <p class="field-hint">指定后，embedding 请求会优先使用该渠道。不指定则自动调度。</p>
        </div>
      </div>
    </section>

    <!-- OCR 配置 -->
    <section class="data-card">
      <h3 class="card-title">OCR 配置</h3>
      <div class="fields">
        <div class="field">
          <label class="field-label">OCR 视觉模型</label>
          <el-select
            :model-value="ocrModel"
            :disabled="!ocrEnabled"
            class="full-select"
            @update:model-value="(v) => (ocrModel = String(v))"
          >
            <el-option label="不启用（默认）" value="" />
            <el-option v-for="m in ocrModelOptions" :key="m" :label="m" :value="m" />
          </el-select>
          <p class="field-hint">
            {{ ocrEnabled
              ? "用于识别扫描版 PDF，需有渠道声明支持该视觉模型（如 qwen-vl-max / glm-4v-flash）；留空则不启用"
              : "请先在设置中心开启 LLM OCR" }}
          </p>
        </div>
      </div>
    </section>

    <!-- 推理档位 & 温度 -->
    <section class="data-card">
      <h3 class="card-title">推理与温度</h3>
      <div class="fields">
        <div class="field">
          <label class="field-label">推理档位（思考级别）</label>
          <el-select
            :model-value="reasoningEffort"
            class="full-select"
            aria-label="推理档位（思考级别）"
            @update:model-value="(v) => (reasoningEffort = String(v))"
          >
            <el-option v-for="opt in reasoningOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
          </el-select>
          <p class="field-hint">问答未显式传档位时使用该值；仅对支持 reasoning_effort 的上游有效。</p>
        </div>
        <div class="field">
          <label class="field-label">温度（0~2）</label>
          <input
            type="number"
            min="0"
            max="2"
            step="0.1"
            :value="temperature"
            placeholder="留空不修改"
            class="text-input"
            @input="onTemperatureInput"
          />
          <p class="field-hint">问答未显式传温度时使用该值。</p>
        </div>
      </div>
    </section>

    <!-- 分块与过滤 -->
    <section class="data-card">
      <h3 class="card-title">分块与过滤</h3>
      <div class="fields">
        <div class="field-grid">
          <div class="field">
            <label class="field-label">分块大小 (tokens)</label>
            <input
              type="number"
              :value="chunkSize"
              min="50"
              max="2000"
              step="50"
              class="text-input"
              @input="onChunkSizeInput"
            />
            <p class="field-hint">默认 512，越大上下文越完整但消耗更多 token</p>
          </div>
          <div class="field">
            <label class="field-label">分块重叠 (tokens)</label>
            <input
              type="number"
              :value="chunkOverlap"
              min="0"
              max="500"
              step="16"
              class="text-input"
              @input="onChunkOverlapInput"
            />
            <p class="field-hint">默认 64，保持上下文连续性</p>
          </div>
        </div>
        <div class="field-grid">
          <div class="field">
            <label class="field-label">Embedding 批次大小</label>
            <input
              type="number"
              :value="embeddingBatchSize"
              min="1"
              max="100"
              step="1"
              class="text-input"
              @input="onBatchSizeInput"
            />
            <p class="field-hint">默认 32，单次 API 调用处理的最大 chunk 数量</p>
          </div>
        </div>
        <div class="field">
          <label class="field-label">排除目录（逗号分隔）</label>
          <el-input v-model="excludedDirs" placeholder="tests, examples, vendor" />
          <p class="field-hint">导入 Git/本地目录时跳过这些目录（默认排除 .git, node_modules 等）</p>
        </div>
        <div class="field-grid">
          <div class="field">
            <label class="field-label">排除文件（逗号分隔）</label>
            <el-input v-model="excludedFiles" placeholder="*.lock, *.min.js" />
          </div>
          <div class="field">
            <label class="field-label">包含文件类型（逗号分隔，空=全部）</label>
            <el-input v-model="includedFiles" placeholder="md, rs, ts, py" />
          </div>
        </div>
      </div>
    </section>

    <!-- 统计 -->
    <section class="data-card">
      <h3 class="card-title">统计</h3>
      <div class="stats-grid">
        <div class="stat-box">
          <div class="stat-num">{{ kb.doc_count }}</div>
          <div class="stat-label">文档数</div>
        </div>
        <div class="stat-box">
          <div class="stat-num">{{ kb.chunk_count }}</div>
          <div class="stat-label">切片数</div>
        </div>
        <div class="stat-box">
          <div class="stat-num">{{ kb.total_tokens }}</div>
          <div class="stat-label">总 Tokens</div>
        </div>
      </div>
    </section>

    <!-- 保存 -->
    <section class="data-card save-card">
      <el-button type="primary" :loading="saving" @click="handleSave">
        <SettingsIcon v-if="!saving" :size="16" />
        保存设置
      </el-button>
      <span v-if="saved" class="saved-tip"><CheckCircle2 :size="16" />已保存</span>
    </section>
  </div>
</template>

<style scoped lang="scss">
.settings-tab {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  @media (min-width: 1024px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.data-card {
  min-width: 0;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 20px;
}
.card-title {
  margin: 0 0 16px;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.fields {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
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
.field-hint {
  margin: 4px 0 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--el-text-color-secondary);
}
.full-select { width: 100%; }
.text-input {
  width: 100%;
  border: 1px solid var(--el-border-color);
  border-radius: 12px;
  background: var(--app-surface);
  padding: 8px 12px;
  font-family: inherit;
  font-size: 14px;
  color: var(--el-text-color-primary);
  outline: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
  &:focus {
    border-color: var(--el-color-primary);
    box-shadow: 0 0 0 2px var(--el-color-primary-light-8);
  }
}
.check-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

// 能力检查提示
.capability-box {
  margin-top: 8px;
  border-radius: 8px;
  padding: 12px;
  font-size: 12px;
  &.ok {
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
  }
  &.warn {
    background: var(--el-color-warning-light-9);
    color: var(--el-color-warning);
  }
}
.capability-msg { margin: 0; }
.capability-links {
  margin-top: 8px;
  display: flex;
  gap: 12px;
}
.capability-link {
  border: none;
  background: none;
  padding: 0;
  font-size: 12px;
  color: inherit;
  text-decoration: underline;
  cursor: pointer;
}

// 绑定渠道下拉
.picker-wrap { position: relative; }
.picker-btn {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  border: 1px solid var(--el-border-color);
  border-radius: 12px;
  background: var(--app-surface);
  padding: 8px 12px;
  font-size: 14px;
  cursor: pointer;
  outline: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
  &:focus {
    border-color: var(--el-color-primary);
    box-shadow: 0 0 0 2px var(--el-color-primary-light-8);
  }
}
.picker-value { color: var(--el-text-color-primary); }
.picker-placeholder { color: var(--el-text-color-placeholder); }
.picker-chev {
  flex-shrink: 0;
  color: var(--el-text-color-secondary);
  transition: transform 0.15s ease;
  &.open { transform: rotate(180deg); }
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
  width: 100%;
  max-height: 280px;
  overflow: auto;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 8px;
  box-shadow: 0 20px 25px -5px rgba(15, 23, 42, 0.18);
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
  color: var(--el-text-color-regular);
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

// 统计
.stats-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}
.stat-box {
  border-radius: 12px;
  background: var(--el-fill-color-light);
  padding: 12px;
  text-align: center;
}
.stat-num {
  font-size: 24px;
  font-weight: 700;
  color: var(--el-text-color-primary);
}
.stat-label {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

// 保存
.save-card {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
}
.saved-tip {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 14px;
  color: var(--el-color-success);
}
</style>
