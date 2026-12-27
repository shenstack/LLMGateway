<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { RouterLink } from "vue-router";
import { apiKeyApi, type KnowledgeHealthTest } from "../../../../lib/api";
import type { ApiKey } from "../../../../types";
import { writeClipboard } from "../../../../lib/runtime";

// 知识库连接面板：已授权 API Key 连接测试 + 真实 RAG 健康检测（仅 KB 使用）。
const props = defineProps<{ kbId: string }>();

const STAGE_LABELS: Record<string, string> = {
  permission: "知识库授权",
  embedding: "向量化",
  retrieval: "检索片段",
  answer: "回答模型",
  validation: "答案与来源",
};
const STATUS_LABELS: Record<string, string> = {
  passed: "通过",
  failed: "失败",
  skipped: "跳过",
};

const keys = ref<ApiKey[]>([]);
const keyId = ref("");
const loading = ref(true);
const testing = ref(false);
const message = ref("");
const error = ref("");
const model = ref("");
const models = ref<string[]>([]);
const modelsLoading = ref(false);
const modelsError = ref("");
const modelRefresh = ref(0);
const manualModel = ref(false);
const question = ref("");
const searchMode = ref("hybrid");
const health = ref<KnowledgeHealthTest | null>(null);
const generation = ref(0);

const selectedModel = computed(() =>
  manualModel.value || models.value.includes(model.value) ? model.value : "",
);

async function load() {
  const current = ++generation.value;
  loading.value = true;
  error.value = "";
  message.value = "";
  health.value = null;
  try {
    const all = await apiKeyApi.getAll();
    const grants = await Promise.all(all.map((key) => apiKeyApi.getKnowledgeAccess(key.id)));
    const eligible = all.filter((key, i) => key.status === 1 && grants[i].includes(props.kbId));
    if (current !== generation.value) return;
    keys.value = eligible;
    keyId.value = eligible.some((key) => key.id === keyId.value) ? keyId.value : eligible[0]?.id || "";
  } catch (e) {
    if (current === generation.value) error.value = String(e);
  } finally {
    if (current === generation.value) loading.value = false;
  }
}

// 切换知识库 / 组件卸载时让在途请求失效（对齐原版 useEffect cleanup 的 generation++）。
watch(
  () => props.kbId,
  (_newVal, _oldVal, onCleanup) => {
    model.value = "";
    void load();
    onCleanup(() => {
      generation.value++;
    });
  },
  { immediate: true },
);

watch(keyId, () => {
  model.value = "";
  health.value = null;
});

watch([keyId, () => props.kbId, loading, modelRefresh], (_vals, _old, onCleanup) => {
  let cancelled = false;
  models.value = [];
  modelsError.value = "";
  if (!keyId.value || loading.value) {
    modelsLoading.value = false;
    return;
  }
  modelsLoading.value = true;
  void apiKeyApi.getAnswerModels(keyId.value)
    .then((result) => {
      if (!cancelled) models.value = result;
    })
    .catch((e) => {
      if (!cancelled) modelsError.value = String(e);
    })
    .finally(() => {
      if (!cancelled) modelsLoading.value = false;
    });
  onCleanup(() => {
    cancelled = true;
  });
});

function onKeySelect(v: string) {
  keyId.value = v;
  model.value = "";
  message.value = "";
  error.value = "";
  health.value = null;
}

function onModelInput(v: string) {
  model.value = v;
  health.value = null;
}

function onModelPick(v: string) {
  model.value = v;
  health.value = null;
}

function onSearchModeChange(v: string) {
  searchMode.value = v;
  health.value = null;
}

function onQuestionInput(v: string) {
  question.value = v;
  health.value = null;
}

function toggleManualModel() {
  manualModel.value = !manualModel.value;
  health.value = null;
}

function refreshModels() {
  modelRefresh.value += 1;
  health.value = null;
}

async function test() {
  const current = generation.value;
  testing.value = true;
  message.value = "";
  error.value = "";
  try {
    const result = await apiKeyApi.testKnowledgeAccess(keyId.value, props.kbId);
    if (current !== generation.value) return;
    message.value = `REST：${result.rest_ok ? "授权通过" : `未通过（HTTP ${result.rest_status}）`}；MCP：${result.mcp_ok ? "授权通过" : `未通过（HTTP ${result.mcp_status}，请检查 MCP 开关及权限）`}`;
  } catch (e) {
    if (current === generation.value) error.value = String(e);
  } finally {
    if (current === generation.value) testing.value = false;
  }
}

async function testHealth() {
  const current = generation.value;
  testing.value = true;
  message.value = "";
  error.value = "";
  health.value = null;
  try {
    const result = await apiKeyApi.testKnowledgeHealth(
      keyId.value,
      props.kbId,
      selectedModel.value.trim(),
      question.value.trim(),
      searchMode.value,
    );
    if (current === generation.value) health.value = result;
  } catch (e) {
    if (current === generation.value) error.value = String(e);
  } finally {
    if (current === generation.value) testing.value = false;
  }
}

async function copy() {
  try {
    await writeClipboard(await apiKeyApi.getFull(keyId.value));
    message.value = "API Key 已复制，请将它配置为客户端的 Bearer Token。";
  } catch (e) {
    error.value = String(e);
  }
}
</script>

<template>
  <div class="conn-panel">
    <p class="panel-title">API Key 授权</p>
    <p class="panel-desc">
      新建密钥默认授权全部现有 RAG，新建 RAG 默认授权全部已有密钥。可在
      <RouterLink to="/api-keys" class="link">密钥 → 知识库查询权限</RouterLink>
      中调整，再使用已授权的 API Key 连接 REST 或 MCP，无需设置环境变量 Token。
    </p>
    <div class="row-wrap">
      <el-select
        :model-value="keyId"
        :disabled="loading || testing"
        class="flex-1"
        :placeholder="loading ? '正在加载…' : '尚无已授权的 API Key'"
        aria-label="已授权的 API Key"
        @update:model-value="(v) => onKeySelect(String(v))"
      >
        <el-option
          v-for="key in keys"
          :key="key.id"
          :label="`${key.name} · ${key.key}`"
          :value="key.id"
        />
      </el-select>
      <el-button :disabled="loading || testing" @click="load">刷新</el-button>
      <el-button :disabled="!keyId || loading || testing" @click="copy">复制 API Key</el-button>
      <el-button type="primary" :disabled="!keyId || loading || testing" @click="test">
        {{ testing ? "检查中…" : "测试授权连接" }}
      </el-button>
    </div>
    <p class="panel-desc">
      连接测试只验证本机 REST / MCP 的查询授权，不调用模型。向量检索还需授权 Embedding 模型，问答还需授权生成模型并保有额度。
    </p>

    <div class="health-section">
      <p class="panel-title">RAG 健康检测</p>
      <p class="panel-desc">
        使用上面选择的 API Key 发起真实问答，会消耗模型额度。请填写此知识库中有依据的问题；结果检查检索、回答和来源是否有效，不代表答案事实正确。
      </p>
      <div class="row-wrap">
        <el-input
          v-if="manualModel"
          :model-value="model"
          :disabled="testing"
          class="flex-1"
          placeholder="输入客户端实际使用的回答模型名称"
          aria-label="检测回答模型"
          @update:model-value="(v) => onModelInput(String(v))"
        />
        <el-select
          v-else
          :model-value="selectedModel"
          :disabled="testing || loading || modelsLoading || !keyId"
          class="flex-1"
          :placeholder="modelsLoading ? '正在加载可用回答模型…' : '请选择回答模型'"
          aria-label="检测回答模型"
          @update:model-value="(v) => onModelPick(String(v))"
        >
          <el-option v-for="name in models" :key="name" :label="name" :value="name" />
        </el-select>
        <el-button :disabled="testing" @click="toggleManualModel">
          {{ manualModel ? "选择模型" : "手动输入" }}
        </el-button>
        <el-button :disabled="testing || loading || modelsLoading || !keyId" @click="refreshModels">
          刷新模型
        </el-button>
        <el-select
          :model-value="searchMode"
          :disabled="testing"
          class="mode-select"
          aria-label="检测检索模式"
          @update:model-value="(v) => onSearchModeChange(String(v))"
        >
          <el-option value="hybrid" label="混合检索（含 Embedding）" />
          <el-option value="vector" label="向量检索（含 Embedding）" />
          <el-option value="keyword" label="关键词检索（跳过 Embedding）" />
        </el-select>
      </div>

      <p v-if="modelsError" role="status" class="hint warn">
        模型列表加载失败：{{ modelsError }}。可刷新重试，或手动输入回答模型名称。
      </p>
      <p v-else-if="!loading && !modelsLoading && keyId && models.length === 0" role="status" class="hint">
        暂无可选回答模型，请检查密钥权限、额度和渠道配置；也可手动输入模型名称。
      </p>
      <p v-else class="hint">
        候选模型按当前 API Key 权限和回答能力筛选；请选择与客户端一致的名称，也可手动输入。加载列表不调用模型、不消耗额度。
      </p>

      <el-input
        type="textarea"
        :rows="2"
        :model-value="question"
        :disabled="testing"
        placeholder="输入知识库中有依据的测试问题"
        aria-label="检测问题"
        @update:model-value="(v) => onQuestionInput(String(v))"
      />
      <div>
        <el-button
          type="primary"
          :disabled="testing || loading || !keyId || !selectedModel.trim() || !question.trim()"
          @click="testHealth"
        >
          {{ testing ? "检查中…" : "运行真实 RAG 检测（消耗额度）" }}
        </el-button>
      </div>

      <div v-if="health" role="status" class="health-box">
        <p class="health-head" :class="health.ok ? 'ok' : 'fail'">
          {{ health.ok ? "RAG 链路通过" : "RAG 链路未通过" }} · HTTP {{ health.status }} · {{ (health.elapsed_ms / 1000).toFixed(2) }} 秒
        </p>
        <ul v-if="health.diagnostics" class="stage-list">
          <li v-for="(stage, index) in health.diagnostics.stages" :key="`${stage.stage}-${index}`">
            {{ STAGE_LABELS[stage.stage] || stage.stage }}：{{ STATUS_LABELS[stage.status] || stage.status }} · {{ (stage.elapsed_ms / 1000).toFixed(2) }} 秒
          </li>
        </ul>
        <p v-if="health.error" class="fail-text">
          {{ health.error.message }} {{ health.error.code ? `（${health.error.code}）` : "" }}
        </p>
        <p v-if="health.answer" class="answer-text">回答：{{ health.answer }}</p>
        <p v-for="(source, index) in health.sources" :key="index" class="source-line">
          来源：{{ source.filename }} — {{ source.snippet }}
        </p>
        <p v-if="health.diagnostics?.request_id || health.error?.request_id" class="req-id">
          请求编号：{{ health.diagnostics?.request_id || health.error?.request_id }}
        </p>
      </div>
    </div>

    <p v-if="message" role="status" class="msg">{{ message }}</p>
    <p v-if="error" role="alert" class="err">{{ error }}</p>
  </div>
</template>

<style scoped lang="scss">
.conn-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 16px;
  font-size: 14px;
  color: var(--el-text-color-primary);
}
.panel-title {
  margin: 0;
  font-weight: 600;
}
.panel-desc {
  margin: 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.link {
  color: var(--el-color-primary);
  text-decoration: underline;
}
.row-wrap {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.flex-1 {
  flex: 1;
  min-width: 0;
}
.mode-select { width: 200px; }
.health-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
  border-top: 1px solid var(--el-border-color-lighter);
  padding-top: 12px;
}
.hint {
  margin: 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  &.warn { color: var(--el-color-warning); }
}
.health-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  border-radius: 8px;
  background: var(--el-fill-color-lighter);
  padding: 12px;
  font-size: 12px;
}
.health-head {
  margin: 0;
  font-weight: 600;
  &.ok { color: var(--el-color-success); }
  &.fail { color: var(--el-color-danger); }
}
.stage-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.fail-text {
  margin: 0;
  color: var(--el-color-danger);
  word-break: break-word;
}
.answer-text {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
}
.source-line {
  margin: 0;
  word-break: break-word;
}
.req-id {
  margin: 0;
  color: var(--el-text-color-secondary);
  word-break: break-all;
}
.msg {
  margin: 0;
  font-size: 12px;
  color: var(--el-text-color-regular);
}
.err {
  margin: 0;
  font-size: 12px;
  color: var(--el-color-danger);
}
</style>
