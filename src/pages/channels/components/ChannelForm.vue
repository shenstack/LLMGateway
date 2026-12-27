<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from "vue";
import { channelApi } from "../../../lib/api";
import { writeClipboard } from "../../../lib/runtime";
import type {
  Channel,
  CreateChannelInput,
  UpdateChannelInput,
  ChannelProtocol,
  ChannelProvider,
  ChannelEndpoint,
  ChannelAuthScheme,
  ChannelPreset,
  ChannelProtocolPresetGroup,
  DraftChannelTestResult,
  DraftChannelTestInput,
  UpstreamModelsResult,
} from "../../../types";
import { PROTOCOL_LABELS, ENDPOINT_LABELS, ENDPOINT_PATHS } from "../../../lib/constants";
import { X, Plus, Check, RefreshCw, Loader2, ExternalLink } from "lucide-vue-next";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { CurlChannelParseResult } from "../../../lib/curl";
import MappingSection from "../../../components/MappingSection.vue";
import ModelSyncModal from "../../../components/channel-form/ModelSyncModal.vue";
import DraftTestModal from "./channel-form/DraftTestModal.vue";
import ProviderDropdown from "./channel-form/ProviderDropdown.vue";
import CurlImportPanel from "./channel-form/CurlImportPanel.vue";
import KeyListSection from "./channel-form/KeyListSection.vue";
import RequestHeadersSection from "./channel-form/RequestHeadersSection.vue";
import type { FormState, ExtraKeyItem } from "./channel-form/types";

// ─── 协议级结构（UI 结构常量，非厂商模板副本）────────────────────────────────
// 这些描述的是「协议本身的语义」（设计 3.2）：OpenAI 可选择聊天、Responses 与 Embeddings 端点，
// Anthropic 固定 Messages，Ollama 固定 /api/chat。厂商 URL/模型模板唯一来源
// 是后端 registry（get_channel_presets）。
const PROTOCOLS: ChannelProtocol[] = ["openai", "anthropic", "ollama"];

const PROTOCOL_ENDPOINT_OPTIONS: Record<ChannelProtocol, ChannelEndpoint[]> = {
  openai: ["chat_completions", "responses", "embeddings"],
  anthropic: ["messages"],
  ollama: ["api_chat"],
};

const PROTOCOL_BASE_URL_HINTS: Record<ChannelProtocol, string> = {
  openai: "不包含端点路径；通常以 /v1 或兼容服务根路径结束",
  anthropic: "以 /v1 结尾（如 https://api.anthropic.com/v1），端点自动补 /messages",
  ollama: "本机或远程 Ollama 的主机与端口（例如 http://localhost:11434）",
};

const PROTOCOL_DEFAULT_AUTH: Record<ChannelProtocol, ChannelAuthScheme> = {
  openai: "bearer",
  anthropic: "x_api_key",
  ollama: "optional_bearer",
};

const isProtocol = (v: unknown): v is ChannelProtocol =>
  v === "openai" || v === "anthropic" || v === "ollama";

/** 全部已知端点（含能力端点 count_tokens/embeddings），用于编辑回填保真（F2）。 */
const ALL_ENDPOINTS: ChannelEndpoint[] = [
  "chat_completions", "responses", "messages", "count_tokens", "embeddings", "api_chat",
];

const isEndpoint = (v: unknown): v is ChannelEndpoint =>
  typeof v === "string" && (ALL_ENDPOINTS as string[]).includes(v);

/** 协议 custom option 的默认勾选端点（与后端 custom_preset 一致）。 */
function defaultEndpointsFor(protocol: ChannelProtocol): ChannelEndpoint[] {
  switch (protocol) {
    case "openai": return ["chat_completions"];
    case "anthropic": return ["messages"];
    case "ollama": return ["api_chat"];
  }
}

/** 应用预设时写入 form 的端点集合（F1）：
 *  Anthropic 的能力端点是固定的（固定 Messages + 模板声明的 count_tokens），
 *  必须持久化全量 native_endpoints 供路由命中；OpenAI/Ollama 端点可勾选，
 *  以 default_checked（决定 UI 勾选态）为准。 */
function endpointsForPreset(preset: ChannelPreset): ChannelEndpoint[] {
  if (preset.protocol === "anthropic") return [...preset.native_endpoints];
  return [...preset.default_checked_endpoints];
}

/** 自定义预设（legacy_base_url 为空）时，从 native 根推导旧代码兼容根（F6）。
 *  旧适配器在 base_url 后追加 /chat/completions（openai）或 /messages（claude），
 *  因此 anthropic/ollama 需要 /v1 根；openai 保留用户输入的根（通常已含 /v1）。 */
function deriveLegacyBaseUrl(protocol: ChannelProtocol, native: string): string {
  const root = native.trim().replace(/\/+$/, "");
  if (!root) return "";
  if (protocol === "openai") return root;
  return root.endsWith("/v1") ? root : `${root}/v1`;
}

/** 复制到剪贴板 */
async function copyToClipboard(text: string) {
  try {
    await writeClipboard(text);
  } catch {
    try {
      await writeClipboard(text);
    } catch {
      // ignore
    }
  }
}

/** Base URL（去尾斜杠）+ 端点路径（去首斜杠）→ 实际请求 URL；Base 为空返回空串。 */
function joinUrl(base: string, path: string): string {
  const root = base.trim().replace(/\/+$/, "");
  if (!root) return "";
  return `${root}/${path.replace(/^\/+/, "")}`;
}

/** 从渠道 config JSON 解析代理模式（缺省 = 跟随全局）。 */
function parseProxyMode(config: Record<string, unknown> | undefined): "global" | "direct" | "custom" {
  const proxy = config?.proxy as { mode?: unknown } | undefined;
  const mode = proxy?.mode;
  return mode === "direct" || mode === "custom" ? mode : "global";
}

/** 从渠道 config JSON 解析自定义代理 URL。 */
function parseProxyUrl(config: Record<string, unknown> | undefined): string {
  const proxy = config?.proxy as { url?: unknown } | undefined;
  return typeof proxy?.url === "string" ? proxy.url : "";
}

function initForm(editing: Channel | null, duplicate = false): FormState {
  if (editing) {
    const protocol = isProtocol(editing.protocol) ? editing.protocol : "openai";
    const endpoints = (editing.native_endpoints ?? []).filter(isEndpoint);
    return {
      name: duplicate ? `${editing.name} (副本)` : editing.name,
      protocol,
      provider: (editing.provider as ChannelProvider) || "custom",
      native_base_url: editing.native_base_url || editing.base_url,
      // 复制模式：清空 api_key（列表中是脱敏的），用户需重新输入
      api_key: duplicate ? "" : (editing.api_key || ""),
      models: editing.models ?? [],
      test_models: {},
      native_endpoints: endpoints.length > 0 ? endpoints : defaultEndpointsFor(protocol),
      model_mapping: editing.model_mapping ?? {},
      model_mapping_disabled: editing.model_mapping_disabled ?? [],
      priority: editing.priority ?? 0,
      weight: editing.weight ?? 1,
      timeout_secs: editing.timeout_secs ?? 300,
      preset_revision: editing.preset_revision ?? null,
      legacy_executor_override: editing.legacy_executor_override ?? undefined,
      request_headers: duplicate ? [] : ((editing.request_headers ?? []).map((h, index) => ({
        id: h.id || `header_${index}`,
        name: h.name,
        value: h.value,
        enabled: h.status !== 0,
      }))),
      extra_keys: duplicate
        ? [] // 复制模式不复制额外 key（脱敏值无法还原）
        : (editing.extra_keys ?? []).map(k => ({
        id: k.id,
        api_key: k.api_key,
        weight: k.weight,
        enabled: k.status === 1,
        isEditing: false,
        isRevealed: false,
        isExisting: true,
        rawValue: "",
      })),
      proxy_mode: parseProxyMode(editing.config),
      proxy_url: parseProxyUrl(editing.config),
      // 复制模式不继承主 Key 停用状态（副本从全新 Key 开始）。
      mainKeyEnabled: duplicate ? true : (editing.api_key_enabled ?? 1) !== 0,
    };
  }
  return {
    name: "",
    protocol: "openai",
    provider: "custom",
    native_base_url: "",
    api_key: "",
    models: [],
    test_models: {},
    native_endpoints: defaultEndpointsFor("openai"),
    model_mapping: {},
    model_mapping_disabled: [],
    priority: 0,
    weight: 1,
    timeout_secs: 300,
    preset_revision: null,
    extra_keys: [],
    request_headers: [],
    proxy_mode: "global",
    proxy_url: "",
    mainKeyEnabled: true,
  };
}

const props = withDefaults(
  defineProps<{
    editing?: Channel | null;
    duplicate?: boolean;
  }>(),
  { editing: null, duplicate: false },
);

const emit = defineEmits<{ close: []; saved: [] }>();

const form = reactive<FormState>(initForm(props.editing, props.duplicate));
// 记录编辑态初始掩码值，用于保存时区分「用户未改」vs「真实输入」
const mainKeyOriginalMasked = props.duplicate ? "" : (props.editing?.api_key || "");
const modelInput = ref("");

// ── presets（T01）────────────────────────────────────────────────────────
const presetGroups = ref<ChannelProtocolPresetGroup[]>([]);
const presetsLoading = ref(true);
const presetsError = ref<string | null>(null);

// 三协议 Tab 常驻（无功能开关依赖）。
const availableProtocols = PROTOCOLS;

// ── 连接参数 / 测试 receipt 状态 ─────────────────────────────────────────
// 编辑态下已保存的渠道名视为「用户已命名」，切换预设不自动改名。
// 复制模式下名称已被修改过（加了后缀），也视为已命名。
const nameTouched = ref(!!props.editing || props.duplicate);
let autoNameRef: string | null = null;
const receipt = ref<DraftChannelTestResult | null>(null);
const testPhase = ref<"idle" | "running" | "failed">("idle");
const testResult = ref<DraftChannelTestResult | null>(null);
const saving = ref(false);
const clearKeyRequested = ref(false);
const mainKeyEditing = ref(false);
const mainKeyStatusLoading = ref(false);
const extraKeyCopying = ref<string | null>(null);
const localError = ref<string | null>(null);
const saveError = ref<string | null>(null);
// ── T14 同步上游模型 ─────────────────────────────────────────────────────
const syncState = ref<"idle" | "loading">("idle");
const syncResult = ref<UpstreamModelsResult | null>(null);
const syncError = ref<string | null>(null);
const toastMsg = ref<string | null>(null);
/** 本次应用后新增的模型（绿色高亮动画用）。 */
const addedModels = ref<string[]>([]);
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let highlightTimer: ReturnType<typeof setTimeout> | null = null;
let disposed = false;

onMounted(() => {
  channelApi.getPresets()
    .then((groups) => {
      if (disposed) return;
      presetGroups.value = groups;
      presetsLoading.value = false;
    })
    .catch((e) => {
      if (disposed) return;
      presetsError.value = String(e);
      presetsLoading.value = false;
    });
});

// 卸载时清理 toast/高亮计时器并标记预设请求失效。
onBeforeUnmount(() => {
  disposed = true;
  if (toastTimer) clearTimeout(toastTimer);
  if (highlightTimer) clearTimeout(highlightTimer);
});

const currentPreset = computed(() => {
  const group = presetGroups.value.find((g) => g.protocol === form.protocol);
  return group?.presets.find((p) => p.provider === form.provider) ?? null;
});

const authScheme = computed<ChannelAuthScheme>(
  () => currentPreset.value?.auth_scheme ?? PROTOCOL_DEFAULT_AUTH[form.protocol],
);
const keyRequired = computed(() => authScheme.value !== "optional_bearer");
const probeEndpoints = computed(() => form.native_endpoints.filter((ep) => ep !== "count_tokens"));
const requiresTestModels = computed(
  () =>
    form.models.length > 1 &&
    probeEndpoints.value.includes("embeddings") &&
    probeEndpoints.value.some((ep) => ep !== "embeddings"),
);
const editingLegacy = computed(() => props.editing !== null && props.editing.identity_revision === 0);
const fixedEndpoints = computed<ChannelEndpoint[]>(() =>
  form.protocol === "anthropic" ? ["messages"] : ["api_chat"],
);

// ── receipt 失效规则（T07）：protocol/provider/URL/Key/模型/端点/测试模型/timeout 变更即失效；
//    name/priority/weight/映射 变更不失效。 ───────────────────────────────
function invalidateReceipt() {
  receipt.value = null;
  testPhase.value = "idle";
  testResult.value = null;
  saveError.value = null;
}

function findPreset(protocol: ChannelProtocol, provider: ChannelProvider): ChannelPreset | null {
  const group = presetGroups.value.find((g) => g.protocol === protocol);
  return group?.presets.find((p) => p.provider === provider) ?? null;
}

/**
 * 免费渠道的主 Key 预填值：选中预设时自动填充，零配置即用。
 * - opencode：上游固定公开令牌 `public`；
 * - kilo：免费池免 Key，预填空串（清掉可能残留的占位值）。
 * 返回 null 表示该渠道不参与自动填充（保留用户输入）。
 */
function freeLaneKey(provider: ChannelProvider): string | null {
  if (provider === "opencode") return "public";
  if (provider === "kilo") return "";
  return null;
}

function applyPreset(preset: ChannelPreset, apply: boolean) {
  const laneKey = apply ? freeLaneKey(preset.provider) : null;
  if (apply && preset.provider !== "custom" && !nameTouched.value) {
    // 仅当名称为空或仍等于上次自动名称时，更新为厂商展示名
    if (!form.name || form.name === autoNameRef) {
      form.name = preset.display_name;
      autoNameRef = preset.display_name;
    }
  }
  // 免费渠道 Key 自动填充：仅在当前为空、或已是另一免费车道填充值
  // （public）时改写，绝不覆盖用户手填的真实 Key。
  if (laneKey !== null && (form.api_key.trim() === "" || form.api_key.trim() === "public")) {
    form.api_key = laneKey;
  }
  form.protocol = preset.protocol;
  form.provider = preset.provider;
  form.preset_revision = preset.preset_revision;
  if (apply) {
    form.native_base_url = preset.native_base_url;
    form.native_endpoints = endpointsForPreset(preset);
    form.models = preset.model_suggestions.map((m) => m.id);
    form.test_models = {};
  }
  if (laneKey !== null) clearKeyRequested.value = false;
  invalidateReceipt();
}

function applyProtocolDefaults(protocol: ChannelProtocol) {
  form.protocol = protocol;
  form.provider = "custom";
  form.preset_revision = null;
  form.native_base_url = "";
  form.native_endpoints = defaultEndpointsFor(protocol);
  form.models = [];
  form.test_models = {};
  invalidateReceipt();
}

function requestProtocolSwitch(protocol: ChannelProtocol) {
  if (protocol === form.protocol || saving.value) return;
  // 无确认：回该协议 custom 模板（连接参数重置，Key/名称/映射/P/W/超时保留）。
  const custom = findPreset(protocol, "custom");
  if (custom) applyPreset(custom, true);
  else applyProtocolDefaults(protocol);
}

function selectProvider(provider: ChannelProvider) {
  if (provider === form.provider || saving.value) return;
  const target = findPreset(form.protocol, provider);
  if (target) applyPreset(target, true);
}

// ── 连接字段变更 ─────────────────────────────────────────────────────────
function onNameInput() {
  nameTouched.value = true;
  autoNameRef = null;
}

function onUrlChange(v: string) {
  form.native_base_url = v;
  invalidateReceipt();
}
function onKeyChange(v: string) {
  form.api_key = v;
  // 仅在非清除态下，有值时重置清除标记
  // 清除态下输入内容不应自动退出清除模式，需用户点撤销
  if (v.trim() !== "" && !clearKeyRequested.value) clearKeyRequested.value = false;
  invalidateReceipt();
}
function onTimeoutChange(v: number) {
  form.timeout_secs = v;
  invalidateReceipt();
}
function onModelListChange(nextModels: string[]) {
  form.models = nextModels;
  form.test_models = Object.fromEntries(
    Object.entries(form.test_models).filter(([, model]) => !!model && nextModels.includes(model)),
  ) as Partial<Record<ChannelEndpoint, string>>;
  invalidateReceipt();
}
function onEndpointCheckChange(ep: ChannelEndpoint, e: Event) {
  toggleEndpoint(ep, (e.target as HTMLInputElement).checked);
}
function toggleEndpoint(ep: ChannelEndpoint, checked: boolean) {
  const has = form.native_endpoints.includes(ep);
  const next = checked
    ? (has ? form.native_endpoints : [...form.native_endpoints, ep])
    : form.native_endpoints.filter((e) => e !== ep);
  form.native_endpoints = next;
  form.test_models = Object.fromEntries(
    Object.entries(form.test_models).filter(([endpoint]) => next.includes(endpoint as ChannelEndpoint)),
  ) as Partial<Record<ChannelEndpoint, string>>;
  invalidateReceipt();
}
function onTestModelChange(endpoint: ChannelEndpoint, model: string) {
  if (model) form.test_models[endpoint] = model;
  else delete form.test_models[endpoint];
  invalidateReceipt();
}
function requestClearKey() {
  form.api_key = "";
  clearKeyRequested.value = true;
  invalidateReceipt();
}
function undoClearKey() {
  form.api_key = mainKeyOriginalMasked;
  clearKeyRequested.value = false;
}

// ── 多 Key 管理（负载均衡）─────────────────────────────────────────────

// 主 Key 编辑模式：点钥匙进入，可看到/修改真实值；点确认退回缩略展示
async function enterMainKeyEdit() {
  mainKeyEditing.value = true;
  // 进入编辑后拉取真实 key 替换掩码值（复制模式不需要，因为没有原渠道）
  if (props.editing && !props.duplicate) {
    try {
      const fullValue = await channelApi.getApiKey(props.editing.id);
      onKeyChange(fullValue);
    } catch { /* ignore */ }
  }
}
function exitMainKeyEdit() {
  // 退出编辑：用户改过则保留真实值（保存时会提交），未改则仍是掩码值
  mainKeyEditing.value = false;
  invalidateReceipt();
}

function addRequestHeader() {
  const id = `header_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  form.request_headers.push({ id, name: "", value: "", enabled: true });
  invalidateReceipt();
}

function updateRequestHeader(id: string, field: "name" | "value" | "enabled", value: string | boolean) {
  const h = form.request_headers.find((x) => x.id === id);
  if (!h) return;
  if (field === "enabled") h.enabled = Boolean(value);
  else h[field] = String(value);
  invalidateReceipt();
}

function removeRequestHeader(id: string) {
  form.request_headers = form.request_headers.filter((h) => h.id !== id);
  invalidateReceipt();
}

function addExtraKey() {
  const tempId = `new_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  form.extra_keys.push({
    id: tempId,
    api_key: "",
    weight: 1,
    enabled: true,
    isEditing: true,
    isRevealed: true,
    isExisting: false,
    rawValue: "",
  });
}

function removeExtraKey(keyId: string) {
  form.extra_keys = form.extra_keys.filter((k) => k.id !== keyId);
  invalidateReceipt();
}

function updateExtraKeyField(
  keyId: string,
  field: "api_key" | "weight" | "enabled",
  value: string | number | boolean,
) {
  const k = form.extra_keys.find((x) => x.id === keyId);
  if (!k) return;
  if (field === "api_key") k.api_key = String(value);
  else if (field === "weight") k.weight = Number(value);
  else k.enabled = Boolean(value);
  invalidateReceipt();
}

async function toggleExtraKeyEdit(keyId: string) {
  const item = form.extra_keys.find((k) => k.id === keyId);
  if (!item) return;
  if (!item.isEditing && item.isExisting) {
    // 进入编辑时拉取真实 key 替换掩码值
    try {
      const fullValue = await channelApi.getExtraKeyValue(keyId);
      const target = form.extra_keys.find((k) => k.id === keyId);
      if (target) {
        target.isEditing = true;
        target.api_key = fullValue;
      }
      return;
    } catch { /* ignore */ }
  }
  item.isEditing = !item.isEditing;
}

async function toggleExtraKeyStatus(keyId: string) {
  const item = form.extra_keys.find((k) => k.id === keyId);
  if (!item || !item.isExisting) return;
  const newStatus = item.enabled ? 0 : 1;
  try {
    await channelApi.toggleExtraKey(keyId, newStatus);
    updateExtraKeyField(keyId, "enabled", !item.enabled);
  } catch {
    // ignore
  }
}

/** 主 Key 启用/停用（立即持久化到 api_key_enabled 列，与额外 Key 开关同语义）。 */
async function toggleMainKeyStatus() {
  if (!props.editing || props.duplicate) return;
  const next = !form.mainKeyEnabled;
  mainKeyStatusLoading.value = true;
  form.mainKeyEnabled = next;
  try {
    await channelApi.togglePrimaryKey(props.editing.id, next);
    invalidateReceipt();
  } catch {
    form.mainKeyEnabled = !next;
  } finally {
    mainKeyStatusLoading.value = false;
  }
}

async function copyMainKey() {
  if (!props.editing || props.duplicate) return;
  try {
    const v = await channelApi.getApiKey(props.editing.id);
    await copyToClipboard(v);
    showToast("已复制主 Key");
  } catch { /* ignore */ }
}

async function copyExtraKey(k: ExtraKeyItem, idx: number) {
  extraKeyCopying.value = k.id;
  try {
    const v = k.isExisting ? await channelApi.getExtraKeyValue(k.id) : k.api_key;
    await copyToClipboard(v);
    showToast(`已复制从 Key #${idx + 2}`);
  } catch { /* ignore */ } finally {
    extraKeyCopying.value = null;
  }
}

// ── 模型列表 ────────────────────────────────────────────────────────────
function addModel() {
  const m = modelInput.value.trim();
  if (!m) return;
  if (!form.models.includes(m)) onModelListChange([...form.models, m]);
  modelInput.value = "";
}
function removeModel(m: string) {
  onModelListChange(form.models.filter((x) => x !== m));
}
function onModelEnter(e: Event | KeyboardEvent) {
  if (!(e instanceof KeyboardEvent)) return;
  e.preventDefault();
  if (e.isComposing || e.keyCode === 229) return;
  addModel();
}

// ── legacy type/base_url 兼容字段 ────────────────────────────────────────
function legacyType(): string {
  // 旧 Gemini 原生配置保留 type=gemini（后端 new_to_legacy 同规则）。
  if (form.legacy_executor_override === "gemini_native") return "gemini";
  return currentPreset.value?.legacy_type ?? (form.protocol === "anthropic" ? "claude" : "openai");
}
function legacyBaseUrl(): string {
  // 旧 Gemini 原生配置：保持原始 native 根（后端 new_to_legacy 同规则）。
  if (form.legacy_executor_override === "gemini_native") return form.native_base_url || "";
  if (currentPreset.value?.legacy_base_url) return currentPreset.value.legacy_base_url;
  // 自定义预设 legacy_base_url 为空：按后端 T02 推导约定生成旧代码兼容根（F6）。
  return deriveLegacyBaseUrl(form.protocol, form.native_base_url);
}

function buildDraftInput(): DraftChannelTestInput {
  // 编辑场景：如果 api_key 仍是掩码值（用户未修改），不传给后端测试，
  // 让 resolve_draft_api_key 走「编辑留空回填已存 Key」路径拿到真实 Key。
  // 与 buildSaveInput 的保存逻辑保持一致，避免用掩码值当真实 Key 探测。
  const draftApiKey =
    props.editing && form.api_key === mainKeyOriginalMasked ? "" : form.api_key;
  return {
    id: props.editing?.id,
    name: form.name,
    type: legacyType(),
    base_url: legacyBaseUrl(),
    api_key: draftApiKey,
    // 让草稿测试在后端与保存路径解析出相同的有效 Key：
    // 编辑留空未清除 → 沿用已存 Key；显式清除 → 空 Key。
    clear_api_key: clearKeyRequested.value || undefined,
    models: form.models,
    test_models: form.test_models,
    priority: form.priority,
    weight: form.weight,
    model_mapping: form.model_mapping,
    timeout_secs: form.timeout_secs,
    protocol: form.protocol,
    provider: form.provider,
    native_base_url: form.native_base_url,
    native_endpoints: form.native_endpoints,
    preset_revision: form.preset_revision || undefined,
    legacy_executor_override: form.legacy_executor_override,
    request_headers: form.request_headers
      .filter((h) => h.name.trim() !== "")
      .map((h) => ({ name: h.name.trim(), value: h.value, status: h.enabled ? 1 : 0 })),
    // 草稿测试同样走渠道级出站代理（后端经 endpoint_executor 解析 config.proxy）。
    config: proxyConfig(),
  };
}

// ── T14 同步上游模型流程 ────────────────────────────────────────────────
function showToast(msg: string) {
  toastMsg.value = msg;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toastMsg.value = null), 2600);
}

// ── curl 快速导入：解析粘贴的 curl，一键填充协议 / Base URL / Key / 模型 ──
function onCurlApply(parsed: CurlChannelParseResult) {
  form.protocol = parsed.protocol;
  form.provider = "custom";
  form.preset_revision = null;
  form.native_base_url = parsed.baseUrl;
  form.native_endpoints = parsed.endpoint ? [parsed.endpoint] : defaultEndpointsFor(parsed.protocol);
  form.test_models = {};
  if (parsed.model && !form.models.includes(parsed.model)) {
    form.models = [...form.models, parsed.model];
  }
  if (parsed.apiKey) form.api_key = parsed.apiKey;
  // 解析出的身份与已选提供商预设无关，重置模板选择由 provider: "custom" 表达。
  invalidateReceipt();
  showToast(`已解析 curl 并填充：${PROTOCOL_LABELS[parsed.protocol]} · ${parsed.baseUrl}`);
}

async function handleSync() {
  if (saving.value || syncState.value === "loading") return;
  syncState.value = "loading";
  syncError.value = null;
  try {
    // 后端绝不写库；api_key 复用草稿语义（编辑留空回填已存 Key）。
    const result = await channelApi.syncUpstreamModels(buildDraftInput());
    syncResult.value = result;
  } catch (e) {
    syncError.value = String(e);
  } finally {
    syncState.value = "idle";
  }
}

/** 合并去重（保序：已有顺序 + 新增追加），新增 chip 高亮 + toast。 */
function applySync(selected: string[]) {
  const existing = new Set(form.models);
  const toAdd = selected.filter((m) => !existing.has(m));
  if (toAdd.length === 0) { syncResult.value = null; return; }
  onModelListChange([...form.models, ...toAdd]);
  addedModels.value = toAdd;
  syncResult.value = null;
  showToast(`已添加 ${toAdd.length} 个模型到「${form.name || "渠道"}」`);
  if (highlightTimer) clearTimeout(highlightTimer);
  highlightTimer = setTimeout(() => (addedModels.value = []), 1800);
}

/** 代理设置合并进 config：global 时移除 proxy 键（恢复跟随全局），custom 保留既有 config 其他键。 */
function proxyConfig(): Record<string, unknown> {
  const base: Record<string, unknown> = { ...(props.editing?.config ?? {}) };
  if (form.proxy_mode === "global") {
    delete base.proxy;
  } else {
    base.proxy = {
      mode: form.proxy_mode,
      ...(form.proxy_mode === "custom" && form.proxy_url.trim() ? { url: form.proxy_url.trim() } : {}),
    };
  }
  return base;
}

type ReceiptFields = { test_run_id: string; draft_fingerprint: string; force_save: boolean };

function receiptFields(result: DraftChannelTestResult | null, forceSave: boolean): ReceiptFields | null {
  if (!result) return null;
  return {
    test_run_id: result.test_run_id,
    draft_fingerprint: result.draft_fingerprint,
    force_save: forceSave,
  };
}

function buildCreateInput(rf: ReceiptFields | null): CreateChannelInput {
  return {
    name: form.name,
    type: legacyType(),
    base_url: legacyBaseUrl(),
    api_key: form.api_key,
    models: form.models,
    test_models: form.test_models,
    priority: form.priority,
    weight: form.weight,
    model_mapping: form.model_mapping,
    model_mapping_disabled: form.model_mapping_disabled,
    timeout_secs: form.timeout_secs,
    protocol: form.protocol,
    provider: form.provider,
    native_base_url: form.native_base_url,
    native_endpoints: form.native_endpoints,
    preset_revision: form.preset_revision || undefined,
    legacy_executor_override: form.legacy_executor_override,
    // Multi-key: send extra keys that have a non-empty api_key value
    extra_keys: form.extra_keys
      .filter((k) => k.api_key.trim() !== "")
      .map((k) => ({
        api_key: k.api_key,
        weight: k.weight,
        status: k.enabled ? 1 : 0,
      })),
    request_headers: form.request_headers
      .filter((h) => h.name.trim() !== "")
      .map((h) => ({ name: h.name.trim(), value: h.value, status: h.enabled ? 1 : 0 })),
    config: proxyConfig(),
    ...(rf ?? {}),
  };
}

function buildUpdateInput(rf: ReceiptFields | null): UpdateChannelInput {
  return {
    id: props.editing!.id,
    name: form.name,
    models: form.models,
    test_models: form.test_models,
    priority: form.priority,
    weight: form.weight,
    model_mapping: form.model_mapping,
    model_mapping_disabled: form.model_mapping_disabled,
    timeout_secs: form.timeout_secs,
    // F3：始终写回解析后的身份（type/base_url/protocol/provider/native_*）。
    // 对 legacy（identity_revision 0）渠道，保存即迁移；对已迁移渠道为幂等写。
    // 配合 F2（isEndpoint 保留 count_tokens/embeddings），编辑保存不再剥离能力端点。
    type: legacyType(),
    base_url: legacyBaseUrl(),
    protocol: form.protocol,
    provider: form.provider,
    native_base_url: form.native_base_url,
    native_endpoints: form.native_endpoints,
    preset_revision: form.preset_revision || undefined,
    legacy_executor_override: form.legacy_executor_override,
    // 编辑留空 = 不修改；掩码值未改 = 不修改；显式清除走 clear_api_key 标记。
    ...((form.api_key.trim() !== "" && form.api_key !== mainKeyOriginalMasked) ? { api_key: form.api_key } : {}),
    ...(clearKeyRequested.value ? { clear_api_key: true } : {}),
    // Multi-key: full-replace semantics — send all extra keys（存量 Key 回传
    // id，后端据此把掩码值识别为未修改，用库中真实值落库）。
    extra_keys: form.extra_keys
      .filter((k) => k.api_key.trim() !== "")
      .map((k) => ({
        id: k.isExisting ? k.id : undefined,
        api_key: k.api_key,
        weight: k.weight,
        status: k.enabled ? 1 : 0,
      })),
    request_headers: form.request_headers
      .filter((h) => h.name.trim() !== "")
      .map((h) => ({ name: h.name.trim(), value: h.value, status: h.enabled ? 1 : 0 })),
    config: proxyConfig(),
    ...(rf ?? {}),
  };
}

// ── 保存流程：本地校验 → 草稿测试 → 全过自动保存 / 失败弹窗强制保存 ───────
function validate(): string | null {
  if (!form.name.trim()) return "名称不能为空";
  if (!/^https?:\/\//i.test(form.native_base_url.trim())) {
    return "Base URL 必须是 http(s) 地址";
  }
  if (form.protocol === "openai" && form.native_endpoints.length === 0) {
    return "OpenAI 协议至少勾选一个端点（Chat Completions、Responses 或 Embeddings）";
  }
  if (form.protocol === "anthropic" && !form.native_endpoints.includes("messages")) {
    return "Anthropic 协议必须包含 /messages 端点";
  }
  if (form.protocol === "ollama" && !form.native_endpoints.includes("api_chat")) {
    return "Ollama 协议必须包含 /api/chat 端点";
  }
  if (requiresTestModels.value && probeEndpoints.value.some((ep) => !form.test_models[ep])) {
    return "聊天与 Embeddings 混合渠道请为每个端点选择测试模型";
  }
  if ((!props.editing || props.duplicate) && keyRequired.value && !form.api_key.trim()) {
    return "API Key 不能为空";
  }
  return null;
}

async function doSave(result: DraftChannelTestResult | null, forceSave: boolean) {
  if (saving.value) return;
  saving.value = true;
  saveError.value = null;
  try {
    const rf = receiptFields(result, forceSave);
    if (props.editing && !props.duplicate) await channelApi.update(buildUpdateInput(rf));
    else await channelApi.create(buildCreateInput(rf));
    emit("saved");
  } catch (e) {
    const msg = `保存失败：${String(e)}`;
    saveError.value = msg;
    localError.value = msg;
    saving.value = false;
    // 自动保存（全过）失败：回到 idle 关闭测试弹窗，展示表单错误。
    // 强制保存失败：保持 failed 弹窗，展示 saveError 供重试。
    if (testPhase.value === "running") testPhase.value = "idle";
  }
}

async function handleSubmit() {
  if (saving.value || testPhase.value === "running") return;
  const err = validate();
  if (err) { localError.value = err; return; }
  localError.value = null;
  saveError.value = null;
  testPhase.value = "running";
  testResult.value = null;
  try {
    const result = await channelApi.testDraft(buildDraftInput());
    receipt.value = result;
    const allPassed = result.results.length > 0 && result.results.every((r) => r.status === "passed");
    if (allPassed) {
      await doSave(result, false);
    } else {
      testResult.value = result;
      testPhase.value = "failed";
    }
  } catch (e) {
    testPhase.value = "failed";
    testResult.value = null;
    localError.value = `连通性测试失败：${String(e)}`;
  }
}

async function handleForceSave() {
  await doSave(receipt.value ?? testResult.value, true);
}

function onTestModify() {
  testPhase.value = "idle";
  testResult.value = null;
  saveError.value = null;
}

// ── 渲染用派生 / 事件辅助 ────────────────────────────────────────────────
function onTabKeyDown(e: KeyboardEvent, idx: number) {
  if (e.key === "ArrowRight") { e.preventDefault(); requestProtocolSwitch(availableProtocols[(idx + 1) % availableProtocols.length]); }
  else if (e.key === "ArrowLeft") { e.preventDefault(); requestProtocolSwitch(availableProtocols[(idx - 1 + availableProtocols.length) % availableProtocols.length]); }
  else if (e.key === "Home") { e.preventDefault(); requestProtocolSwitch(availableProtocols[0]); }
  else if (e.key === "End") { e.preventDefault(); requestProtocolSwitch(availableProtocols[availableProtocols.length - 1]); }
}

function onProxyModeChange(v: string) {
  if (v === "global" || v === "direct" || v === "custom") form.proxy_mode = v;
}

function openKeySignup() {
  const url = currentPreset.value?.key_signup_url;
  if (url) void openUrl(url);
}

function onFormKeydown(e: Event | KeyboardEvent) {
  if (!(e instanceof KeyboardEvent)) return;
  if (e.key === "Enter" && (e.isComposing || e.keyCode === 229)) e.preventDefault();
}
</script>

<template>
  <Teleport to="body">
    <div class="mask" @click="emit('close')">
      <div class="panel" @click.stop>
        <div class="head">
          <h2 class="title">{{ props.duplicate ? "复制渠道" : props.editing ? "编辑渠道" : "新建渠道" }}</h2>
          <button type="button" class="close-btn" :disabled="saving" aria-label="关闭" @click="emit('close')">
            <X :size="18" />
          </button>
        </div>

        <form class="body" @submit.prevent="handleSubmit" @keydown="onFormKeydown">
          <!-- curl 快速导入（默认收起，点击展开） -->
          <CurlImportPanel @apply="onCurlApply" />

          <!-- 协议 Tab -->
          <div>
            <label class="field-label">协议</label>
            <div role="tablist" aria-label="协议" class="proto-tabs">
              <button
                v-for="(p, idx) in availableProtocols"
                :key="p"
                type="button"
                role="tab"
                :id="`protocol-tab-${p}`"
                :aria-selected="form.protocol === p"
                :aria-controls="`protocol-panel-${p}`"
                :tabindex="form.protocol === p ? 0 : -1"
                class="proto-tab"
                :class="{ active: form.protocol === p }"
                @click="requestProtocolSwitch(p)"
                @keydown="(e) => onTabKeyDown(e, idx)"
              >
                {{ PROTOCOL_LABELS[p] }}
              </button>
            </div>
          </div>

          <p v-if="editingLegacy" class="legacy-tip">
            来自旧配置：该渠道身份由旧 type/base_url 推导；保存后才写入新的 protocol/provider 字段。
          </p>

          <!-- 名称 -->
          <div>
            <label class="field-label">名称</label>
            <el-input v-model="form.name" placeholder="渠道名称" required @input="onNameInput" />
          </div>

          <!-- 渠道提供商选择器 -->
          <div>
            <label class="field-label">渠道提供商</label>
            <div v-if="presetsLoading" class="preset-loading">
              <Loader2 :size="15" class="spin" /> 正在加载提供商模板…
            </div>
            <div v-else-if="presetsError" class="preset-error">
              提供商模板加载失败（{{ presetsError }}）。已禁用厂商预设，可继续使用自定义配置手动填写；恢复后刷新重试。
            </div>
            <ProviderDropdown
              v-else
              :presets="presetGroups.find((g) => g.protocol === form.protocol)?.presets ?? []"
              :current="form.provider"
              @select="selectProvider"
            />
          </div>

          <!-- 协议配置区 -->
          <div :id="`protocol-panel-${form.protocol}`" role="tabpanel" :aria-labelledby="`protocol-tab-${form.protocol}`">
            <!-- Base URL -->
            <div>
              <label class="field-label">Base URL</label>
              <el-input
                :model-value="form.native_base_url"
                class="mono"
                :placeholder="form.protocol === 'ollama' ? 'http://localhost:11434' : 'https://api.example.com'"
                required
                @update:model-value="(v) => onUrlChange(String(v))"
              />
              <p class="field-tip">{{ PROTOCOL_BASE_URL_HINTS[form.protocol] }}</p>
            </div>

            <!-- 端点 -->
            <div class="mt-4">
              <label class="field-label">端点</label>
              <div v-if="form.protocol === 'openai'" class="endpoint-list">
                <label
                  v-for="ep in PROTOCOL_ENDPOINT_OPTIONS.openai"
                  :key="ep"
                  class="endpoint-item"
                  :class="{ active: form.native_endpoints.includes(ep) }"
                >
                  <input
                    type="checkbox"
                    :checked="form.native_endpoints.includes(ep)"
                    class="endpoint-check"
                    @change="(e) => onEndpointCheckChange(ep, e)"
                  />
                  <span class="endpoint-name">{{ ENDPOINT_LABELS[ep] }}</span>
                  <span class="endpoint-path">{{ ENDPOINT_PATHS[ep] }}</span>
                </label>
              </div>
              <div v-else class="endpoint-list col">
                <label v-for="ep in fixedEndpoints" :key="ep" class="endpoint-item static">
                  <input type="checkbox" checked disabled class="endpoint-check" />
                  <span class="endpoint-name strong">{{ ENDPOINT_LABELS[ep] }}</span>
                  <span class="endpoint-path">{{ ENDPOINT_PATHS[ep] }}</span>
                </label>
              </div>
            </div>

            <!-- 实际请求 URL 预览：Base URL + 端点路径，随输入实时派生。纯文本靠左；
                count_tokens 不在表单展示（T06 legacy 推断的能力保留，仅 UI 隐藏）。 -->
            <div class="mt-4">
              <label class="field-label">实际请求 URL</label>
              <p v-if="form.native_base_url.trim() === ''" class="field-tip">
                填写 Base URL 后显示各端点的实际请求地址
              </p>
              <ul v-else class="url-list">
                <li v-for="ep in probeEndpoints" :key="ep">
                  <span class="url-name">{{ ENDPOINT_LABELS[ep] }}</span>
                  <code class="url-code">{{ joinUrl(form.native_base_url, ENDPOINT_PATHS[ep]) }}</code>
                </li>
              </ul>
            </div>

            <!-- 免费层渠道：Key 配置上方提供「获取 API Key」跳转（key_signup_url
                由后端 preset 下发，点击经系统浏览器打开官方控制台）。 -->
            <div v-if="currentPreset?.key_signup_url" class="signup-box">
              <span class="signup-text">
                免费层渠道：注册后在官方控制台领取 API Key，粘贴到下方即可使用（免费额度有限，超额会被上游限流）。
              </span>
              <el-button class="signup-btn" title="在系统浏览器中打开官方 Key 管理页" @click="openKeySignup">
                前往获取 API Key <ExternalLink :size="12" />
              </el-button>
            </div>

            <!-- API Keys（负载均衡）：主 Key（#1）+ 额外 Keys 统一管理 -->
            <KeyListSection
              :form="form"
              :editing="props.editing"
              :duplicate="props.duplicate"
              :clear-key-requested="clearKeyRequested"
              :main-key-editing="mainKeyEditing"
              :main-key-status-loading="mainKeyStatusLoading"
              :extra-key-copying="extraKeyCopying"
              :key-required="keyRequired"
              :on-key-change="onKeyChange"
              :on-weight-change="(v) => (form.weight = v)"
              :on-enter-main-key-edit="enterMainKeyEdit"
              :on-exit-main-key-edit="exitMainKeyEdit"
              :on-request-clear-key="requestClearKey"
              :on-undo-clear-key="undoClearKey"
              :on-confirm-new-key="() => (clearKeyRequested = false)"
              :on-toggle-main-key-status="toggleMainKeyStatus"
              :on-copy-main-key="copyMainKey"
              :on-add-extra-key="addExtraKey"
              :on-remove-extra-key="removeExtraKey"
              :on-update-extra-key="updateExtraKeyField"
              :on-toggle-extra-key-edit="toggleExtraKeyEdit"
              :on-toggle-extra-key-status="toggleExtraKeyStatus"
              :on-copy-extra-key="copyExtraKey"
            />

            <!-- 自定义上游请求头 -->
            <RequestHeadersSection
              :headers="form.request_headers"
              :on-add="addRequestHeader"
              :on-update="updateRequestHeader"
              :on-remove="removeRequestHeader"
            />
          </div>

          <!-- 模型列表 -->
          <div>
            <label class="field-label">模型列表</label>
            <div class="model-row">
              <el-input
                v-model="modelInput"
                class="model-input"
                placeholder="输入模型名称，回车添加"
                @keydown.enter="onModelEnter"
              />
              <el-button @click="addModel"><Plus :size="16" /></el-button>
              <el-button
                :disabled="syncState === 'loading' || saving"
                title="按协议拉取上游模型列表，弹窗勾选后合并进模型列表；失败时不会覆盖已有模型列表"
                @click="handleSync"
              >
                <Loader2 v-if="syncState === 'loading'" :size="14" class="spin" />
                <RefreshCw v-else :size="14" />
                同步上游模型
              </el-button>
            </div>
            <p v-if="syncError" class="sync-error">同步失败：{{ syncError }}</p>
            <div class="model-chips">
              <span
                v-for="m in form.models"
                :key="m"
                class="model-chip"
                :class="{ pop: addedModels.includes(m) }"
              >
                {{ m }}
                <button type="button" class="chip-x" @click="removeModel(m)"><X :size="12" /></button>
              </span>
            </div>
            <p v-if="form.models.length === 0" class="field-tip">空模型列表表示「接受所有模型」（通配）。</p>
          </div>

          <!-- 端点测试模型 -->
          <div v-if="form.models.length > 0 && probeEndpoints.length > 0">
            <label class="field-label">端点测试模型</label>
            <p class="field-tip block">
              为每个端点选择当前模型列表中的模型。聊天与向量模型应分别选择，保存时将发起真实请求，可能产生费用。
            </p>
            <div class="test-model-list">
              <div v-for="ep in probeEndpoints" :key="ep" class="test-model-row">
                <span class="test-model-label">{{ ENDPOINT_LABELS[ep] }}</span>
                <el-select
                  :model-value="form.test_models[ep] ?? ''"
                  class="test-model-select"
                  :placeholder="requiresTestModels ? '请选择该端点的测试模型' : '默认：' + form.models[0]"
                  @update:model-value="(v) => onTestModelChange(ep, String(v))"
                >
                  <el-option v-for="model in form.models" :key="model" :label="model" :value="model" />
                </el-select>
              </div>
            </div>
          </div>

          <!-- 模型映射 -->
          <MappingSection
            :value="form.model_mapping"
            :disabled-pairs="form.model_mapping_disabled"
            :available-targets="form.models"
            :on-disabled-change="(d) => (form.model_mapping_disabled = d)"
            @change="(m) => (form.model_mapping = m)"
            @disabled-change="(d) => (form.model_mapping_disabled = d)"
          />

          <!-- 优先级 + 权重 -->
          <div class="grid-2">
            <div>
              <label class="field-label">优先级</label>
              <el-input
                type="number"
                :model-value="form.priority"
                @update:model-value="(v) => (form.priority = parseInt(String(v)) || 0)"
              />
              <p class="field-tip">数字越大优先级越高，相同映射名的请求会优先路由到高优先级渠道</p>
            </div>
            <div>
              <label class="field-label">权重</label>
              <el-input
                type="number"
                :model-value="form.weight"
                @update:model-value="(v) => (form.weight = parseInt(String(v)) || 1)"
              />
              <p class="field-tip">同优先级渠道间的负载均衡比例，数值越大分配的请求越多</p>
            </div>
          </div>

          <!-- 超时 -->
          <div>
            <label class="field-label">请求超时时间（秒）</label>
            <el-input
              type="number"
              :min="1"
              :max="600"
              :model-value="form.timeout_secs"
              @update:model-value="(v) => onTimeoutChange(Math.max(1, parseInt(String(v)) || 60))"
            />
            <p class="field-tip">非流式请求的超时时间（默认 300 秒）。流式请求仅限制连接建立时间，不受此限制。超时后会自动重试下一个渠道</p>
          </div>

          <!-- 出站代理 -->
          <div>
            <label class="field-label">出站代理</label>
            <div class="grid-2">
              <el-select
                :model-value="form.proxy_mode"
                class="proxy-select"
                @update:model-value="(v) => onProxyModeChange(String(v))"
              >
                <el-option label="跟随全局设置" value="global" />
                <el-option label="强制直连（不走代理）" value="direct" />
                <el-option label="自定义代理" value="custom" />
              </el-select>
              <el-input
                v-if="form.proxy_mode === 'custom'"
                :model-value="form.proxy_url"
                class="mono"
                placeholder="http://127.0.0.1:7890"
                @update:model-value="(v) => (form.proxy_url = String(v))"
              />
            </div>
            <p class="field-tip">控制该渠道的上游请求是否经 VPN/代理转发。全局代理在「设置 → 服务配置」中开启与自动探测端口。</p>
          </div>

          <div v-if="localError" class="error-bar">
            <span>{{ localError }}</span>
            <button type="button" class="error-close" aria-label="关闭错误提示" @click="localError = null">
              <X :size="16" />
            </button>
          </div>

          <!-- Actions -->
          <div class="form-actions">
            <p class="actions-tip">
              保存前会逐端点发送最小推理请求验证（<span class="strong">可能产生极少上游费用</span>）；失败时可选择「仍然保存」。
            </p>
            <div class="actions-btns">
              <el-button :disabled="saving" @click="emit('close')">取消</el-button>
              <el-button
                type="primary"
                native-type="submit"
                :loading="saving"
                :disabled="saving || testPhase === 'running'"
              >
                <Check v-if="!saving" :size="16" />
                {{ saving ? "保存中…" : "保存" }}
              </el-button>
            </div>
          </div>
        </form>
      </div>

      <!-- 草稿测试弹窗 -->
      <DraftTestModal
        v-if="testPhase === 'running' || (testPhase === 'failed' && testResult)"
        :phase="testPhase === 'running' ? 'running' : 'failed'"
        :result="testResult"
        :saving="saving"
        :save-error="saveError"
        @modify="onTestModify"
        @force-save="handleForceSave"
      />

      <!-- T14 同步上游模型弹窗（仅在拉取成功后打开；失败走表单内错误提示，不覆盖列表） -->
      <ModelSyncModal
        v-if="syncResult"
        :result="syncResult"
        :channel-name="form.name || '渠道'"
        :existing-models="form.models"
        @apply="applySync"
        @close="syncResult = null"
      />

      <!-- 应用后 toast -->
      <Transition name="fade">
        <div v-if="toastMsg" class="toast">
          <Check :size="15" class="toast-icon" />
          {{ toastMsg }}
        </div>
      </Transition>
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
  padding: 16px;
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(4px);
}
.panel {
  width: 100%;
  max-width: 672px;
  max-height: 92vh;
  overflow-y: auto;
  border-radius: 28px;
  background: var(--app-surface);
}
.head {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 16px 20px;
}
.title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.close-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  border-radius: 8px;
  padding: 8px 12px;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover:not(:disabled) { background: var(--el-fill-color-light); color: var(--el-text-color-primary); }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
}
.body {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: 20px;
}
.field-label {
  display: block;
  margin-bottom: 8px;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.field-tip {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  &.block { margin: 0 0 12px; }
}
.strong { font-weight: 500; }
.mt-4 { margin-top: 16px; }
.mono {
  :deep(.el-input__inner) { font-family: ui-monospace, monospace; }
}
.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

// 协议 Tab
.proto-tabs {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  border-radius: 16px;
  background: var(--el-fill-color);
  padding: 6px;
}
.proto-tab {
  border: none;
  border-radius: 12px;
  background: transparent;
  padding: 10px 16px;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
  &:hover { color: var(--el-text-color-primary); }
  &.active {
    background: var(--app-surface);
    color: var(--el-color-primary);
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
  }
}

.legacy-tip {
  margin: 0;
  border-radius: 12px;
  border: 1px solid var(--el-color-warning-light-5);
  background: var(--el-color-warning-light-9);
  padding: 8px 12px;
  font-size: 12px;
  color: var(--el-color-warning);
}
.preset-loading {
  display: flex;
  align-items: center;
  gap: 8px;
  border-radius: 16px;
  border: 1px dashed var(--el-border-color);
  background: var(--el-fill-color-lighter);
  padding: 20px 16px;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.preset-error {
  border-radius: 16px;
  border: 1px solid var(--el-color-danger-light-5);
  background: var(--el-color-danger-light-9);
  padding: 12px 16px;
  font-size: 14px;
  color: var(--el-color-danger);
}

// 端点
.endpoint-list {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  &.col { flex-direction: column; }
}
.endpoint-item {
  display: flex;
  align-items: center;
  gap: 8px;
  border-radius: 14px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 10px 14px;
  font-size: 13px;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease;
  &:hover:not(.static) { border-color: var(--el-color-primary-light-5); }
  &.active {
    border-color: var(--el-color-primary-light-5);
    background: var(--el-color-primary-light-9);
    .endpoint-name { color: var(--el-color-primary); font-weight: 500; }
  }
  &.static { cursor: default; }
}
.endpoint-check {
  width: 16px;
  height: 16px;
  accent-color: var(--el-color-primary);
}
.endpoint-name {
  flex-shrink: 0;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.endpoint-path {
  font-family: ui-monospace, monospace;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.url-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  li { text-align: left; }
}
.url-name {
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.url-code {
  font-family: ui-monospace, monospace;
  word-break: break-all;
}

.signup-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 16px;
  border-radius: 12px;
  border: 1px solid var(--el-color-primary-light-7);
  background: var(--el-color-primary-light-9);
  padding: 10px 14px;
}
.signup-text {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.signup-btn { flex-shrink: 0; }

// 模型列表
.model-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}
.model-input {
  flex: 1;
  min-width: 200px;
}
.sync-error {
  margin: 0 0 8px;
  border-radius: 12px;
  border: 1px solid var(--el-color-danger-light-5);
  background: var(--el-color-danger-light-9);
  padding: 8px 12px;
  font-size: 12px;
  color: var(--el-color-danger);
}
.model-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.model-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border-radius: 999px;
  background: var(--el-color-primary-light-9);
  padding: 6px 12px;
  font-size: 12px;
  color: var(--el-color-primary);
  &.pop { animation: model-pop 1.8s ease; }
}
.chip-x {
  display: inline-flex;
  align-items: center;
  border: none;
  background: none;
  padding: 0;
  cursor: pointer;
  color: inherit;
  opacity: 0.7;
  &:hover { opacity: 1; }
}
@keyframes model-pop {
  0% {
    background: rgba(31, 143, 95, 0.55);
    color: #fff;
  }
  60% {
    background: rgba(31, 143, 95, 0.3);
    color: var(--el-color-success);
  }
  100% {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
  }
}

// 端点测试模型
.test-model-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.test-model-row {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 14px;
}
.test-model-label {
  width: 144px;
  flex-shrink: 0;
  color: var(--el-text-color-primary);
}
.test-model-select { flex: 1; min-width: 0; }

// 优先级 + 权重 / 出站代理
.grid-2 {
  display: grid;
  grid-template-columns: 1fr;
  gap: 16px;
  @media (min-width: 768px) {
    grid-template-columns: 1fr 1fr;
  }
}
.proxy-select { width: 100%; }

.error-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-radius: 16px;
  border: 1px solid var(--el-color-danger-light-5);
  background: var(--el-color-danger-light-9);
  padding: 12px 16px;
  font-size: 14px;
  color: var(--el-color-danger);
}
.error-close {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  border: none;
  background: none;
  padding: 2px;
  cursor: pointer;
  color: var(--el-color-danger);
  opacity: 0.7;
  &:hover { opacity: 1; }
}

.form-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 8px;
}
.actions-tip {
  margin: 0;
  font-size: 12px;
  line-height: 20px;
  color: var(--el-text-color-secondary);
}
.actions-btns {
  display: flex;
  flex-shrink: 0;
  gap: 8px;
}

.toast {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 80;
  display: flex;
  align-items: center;
  gap: 8px;
  border-radius: 16px;
  background: #0f172a;
  padding: 10px 16px;
  font-size: 14px;
  font-weight: 500;
  color: #fff;
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.24);
}
.toast-icon { color: #34d399; }
</style>
