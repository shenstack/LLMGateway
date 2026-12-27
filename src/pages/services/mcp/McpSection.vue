<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch, type Component } from "vue";
import {
  Search,
  BookOpen,
  FileText,
  MessageCircle,
  Database,
  Plus,
  Settings as SettingsIcon,
  Trash2,
  Upload,
  Layers,
  Sparkles,
  GitBranch,
  Terminal,
  Server,
  Wifi,
  Copy,
  CheckCircle2,
  Loader2,
  Play,
  KeyRound,
} from "lucide-vue-next";
import { apiKeyApi, serverApi, serviceApi } from "../../../lib/api";
import type { ServiceStatus } from "../../../lib/api";
import type { ApiKey } from "../../../types";
import { isTauriRuntime } from "../../../lib/runtime";
import JsonView from "../../../components/JsonView.vue";

defineOptions({ name: "McpSection" });

// ─── MCP Service Section ─────────────────────────────────────────────────

/** 工具名 → 图标映射（未命中时兜底 Terminal） */
const TOOL_ICONS: Record<string, Component> = {
  search_knowledge_base: Search,
  list_knowledge_bases: BookOpen,
  read_document: FileText,
  ask_knowledge_base: MessageCircle,
  get_knowledge_base_stats: Database,
  create_knowledge_base: Plus,
  update_knowledge_base: SettingsIcon,
  delete_knowledge_base: Trash2,
  upload_document: Upload,
  delete_document: Trash2,
  list_documents: Layers,
  build_index: Sparkles,
  import_source: GitBranch,
};

interface McpTool {
  name: string;
  label: string;
  desc: string;
}

interface LastResp {
  ok: boolean;
  status: number | "err";
  ms: number;
  time: string;
  response: string;
}

interface AuthOption {
  value: string;
  label: string;
}

const services = ref<ServiceStatus[]>([]);
const loading = ref(true);
const copied = ref(false);
const serverUrl = ref("http://127.0.0.1:8777");

const mcpService = computed<ServiceStatus | undefined>(() => services.value.find((s) => s.id === "mcp"));
const kbService = computed<ServiceStatus | undefined>(() => services.value.find((s) => s.id === "knowledge"));

const mcpEndpoint = computed(() => `${serverUrl.value}/mcp`);
const sseEndpoint = computed(() => `${serverUrl.value}/mcp/sse`);
const tools = computed<McpTool[]>(() => {
  const raw = mcpService.value?.stats?.tools;
  return (raw as McpTool[] | undefined) || [];
});

/** 复制态定时器集合：卸载时统一清理 */
const copyTimers = new Set<number>();

function handleCopy(text: string) {
  void navigator.clipboard.writeText(text);
  copied.value = true;
  const timer = window.setTimeout(() => {
    copied.value = false;
    copyTimers.delete(timer);
  }, 2000);
  copyTimers.add(timer);
}

/** 服务统计字段取值（与原版 String(stats.xxx || 0) 等价） */
function statText(s: ServiceStatus | undefined, key: string): string {
  const v = s?.stats?.[key];
  return String((v as number | string | undefined) || 0);
}

function toolIcon(name: string): Component {
  return TOOL_ICONS[name] || Terminal;
}

// ── 在线调用示例（左示例 / 右真实调用）──
const mcpAuth = ref(localStorage.getItem("waliapi-mcp-auth") ?? "");
// 密钥下拉选择：值为 API Key id 或 "manual"（手动输入 MCP Token 等）
const mcpApiKeys = ref<ApiKey[]>([]);
const authChoice = ref<string>(localStorage.getItem("waliapi-mcp-auth-choice") ?? "manual");
const authLoading = ref(false);
const calling = ref(false);
// 最近一次响应（无需调用记录，只保留最后一次）
const lastResp = ref<LastResp | null>(null);

// 选择已保存的 API Key 时自动取完整密钥填入；手动输入则保留现有值
watch(
  authChoice,
  (choice, _prev, onCleanup) => {
    if (!choice || choice === "manual") return;
    let cancelled = false;
    onCleanup(() => {
      cancelled = true;
    });
    authLoading.value = true;
    apiKeyApi
      .getFull(choice)
      .then((full) => {
        if (cancelled) return;
        mcpAuth.value = full;
        localStorage.setItem("waliapi-mcp-auth", full);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) authLoading.value = false;
      });
  },
  { immediate: true },
);

const authOptions = computed<AuthOption[]>(() => [
  ...mcpApiKeys.value.map((k) => ({
    value: k.id,
    label: `${k.name}（…${(k.key || "").slice(-4)}）`,
  })),
  { value: "manual", label: "手动输入（MCP Token 等）" },
]);

function handleAuthChoice(v: string) {
  authChoice.value = v;
  localStorage.setItem("waliapi-mcp-auth-choice", v);
}

function onAuthInput(e: Event) {
  const v = (e.target as HTMLInputElement).value;
  mcpAuth.value = v;
  localStorage.setItem("waliapi-mcp-auth", v);
}

const curlExample = computed(
  () => `curl -X POST ${mcpEndpoint.value} \\
  -H "Authorization: Bearer $WALIAPI_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/list",
    "params": {}
  }'`,
);

async function runExample() {
  const started = performance.now();
  const time = new Date().toLocaleTimeString("zh-CN", { hour12: false });
  calling.value = true;
  const rpcBody = JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method: "tools/list", params: {} });
  let resp: LastResp;
  try {
    let status: number;
    let text: string;
    if (isTauriRuntime()) {
      // 桌面端：Rust 侧代理请求，绕开 WKWebView 对回环地址的混合内容/CORS 限制
      const r = await serverApi.mcpOnlineCall(mcpAuth.value, rpcBody);
      status = r.status;
      text = r.body;
    } else {
      // 非 Tauri 环境（浏览器同源/常规 fetch）：直接请求
      // WebKit 对安全上下文里的 127.0.0.1 字面 IP 不豁免混合内容，fetch 用 localhost
      const fetchEndpoint = mcpEndpoint.value.replace("127.0.0.1", "localhost");
      const res = await fetch(fetchEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Authorization: `Bearer ${mcpAuth.value}`,
        },
        body: rpcBody,
      });
      status = res.status;
      text = await res.text();
    }
    const ms = Math.round(performance.now() - started);
    // SSE 响应折叠出 data: 行；纯 JSON 直接美化
    if (text.startsWith("data:")) {
      text = text
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trim())
        .join("\n");
    }
    let ok = status >= 200 && status < 300;
    try {
      const parsed = JSON.parse(text);
      ok = ok && !parsed.error;
      text = JSON.stringify(parsed, null, 2);
    } catch {
      /* 非 JSON 保留原文 */
    }
    resp = { ok, status, ms, time, response: text };
  } catch (e) {
    const ms = Math.round(performance.now() - started);
    resp = {
      ok: false,
      status: "err",
      ms,
      time,
      response: `请求失败：${String(e)}\n\n可能原因：服务未启动或端口不正确；也可能是桌面端仍在运行旧版本（需重启使在线调用生效）。`,
    };
  } finally {
    calling.value = false;
  }
  lastResp.value = resp;
}

/** 最近一次响应状态文案 */
function respStatusText(r: LastResp): string {
  return r.status === "err" ? "网络错误" : `HTTP ${r.status}`;
}

/** 响应文本是否按 JSON 高亮展示 */
function isJsonResp(text: string): boolean {
  return text.startsWith("{") || text.startsWith("[");
}

onMounted(() => {
  serviceApi
    .getStatuses()
    .then((list) => {
      services.value = list;
    })
    .catch(console.error)
    .finally(() => {
      loading.value = false;
    });

  serverApi
    .getStatus()
    .then((s) => {
      if (s.running) serverUrl.value = `http://127.0.0.1:${s.port}`;
    })
    .catch(() => {});

  apiKeyApi
    .getAll()
    .then((keys) => {
      mcpApiKeys.value = keys.filter((k) => k.status === 1);
    })
    .catch(() => {});
});

onBeforeUnmount(() => {
  copyTimers.forEach((t) => window.clearTimeout(t));
  copyTimers.clear();
});
</script>

<template>
  <!-- 加载态 -->
  <div v-if="loading" class="mcp-loading">
    <Loader2 :size="32" class="loading-icon spin" />
  </div>

  <div v-else class="mcp-grid">
    <!-- Service Status -->
    <section class="data-card">
      <div class="card-head">
        <Server :size="18" class="head-icon" />
        <h3 class="card-title">服务状态</h3>
      </div>
      <div class="status-list">
        <div v-if="kbService" class="status-item">
          <div class="status-row">
            <span class="status-name">RAG 服务</span>
            <span class="status-state" :class="kbService.running ? 'on' : 'off'">
              <Wifi :size="12" /> {{ kbService.running ? '运行中' : '已停止' }}
            </span>
          </div>
          <div class="status-meta">
            RAG: {{ statText(kbService, 'knowledge_bases') }} · 文档: {{ statText(kbService, 'documents') }} · 切片: {{ statText(kbService, 'chunks') }}
          </div>
        </div>
        <div v-if="mcpService" class="status-item">
          <div class="status-row">
            <span class="status-name">MCP</span>
            <span class="status-state" :class="mcpService.running ? 'on' : 'off'">
              <Wifi :size="12" /> {{ mcpService.running ? '运行中' : '已停止' }}
            </span>
          </div>
          <div class="status-meta">
            可用 RAG: {{ statText(mcpService, 'available_knowledge_bases') }} · 工具: {{ tools.length }}
          </div>
        </div>
      </div>
    </section>

    <!-- MCP Endpoints -->
    <section class="data-card">
      <div class="card-head">
        <Terminal :size="18" class="head-icon" />
        <h3 class="card-title">MCP 端点</h3>
      </div>
      <div class="endpoint-list">
        <div>
          <label class="field-label">JSON-RPC 端点（仅 POST，浏览器直接访问无效）</label>
          <div class="endpoint-row">
            <code class="endpoint-code">{{ mcpEndpoint }}</code>
            <button type="button" class="copy-icon-btn" @click="handleCopy(mcpEndpoint)">
              <CheckCircle2 v-if="copied" :size="14" class="copied" />
              <Copy v-else :size="14" class="copy-icon" />
            </button>
          </div>
        </div>
        <div>
          <label class="field-label">SSE 端点（GET，可用于 EventSource）</label>
          <div class="endpoint-row">
            <code class="endpoint-code">{{ sseEndpoint }}</code>
            <button type="button" class="copy-icon-btn" @click="handleCopy(sseEndpoint)">
              <CheckCircle2 v-if="copied" :size="14" class="copied" />
              <Copy v-else :size="14" class="copy-icon" />
            </button>
          </div>
        </div>
        <div class="endpoint-note">
          RAG 查询使用在“密钥”页授权的 API Key，通过 HTTP POST /mcp 接入。管理工具、Wiki 和旧版 SSE 使用 WALIAPI_MCP_TOKEN；MCP 开关不代表已经授权。
        </div>
      </div>
    </section>

    <!-- 调用示例：左 curl 示例 / 右在线调用 + 调用记录 -->
    <section class="data-card span-2">
      <div class="card-head">
        <Terminal :size="18" class="head-icon" />
        <h3 class="card-title">调用示例</h3>
      </div>
      <div class="example-grid">
        <!-- 左：curl 示例 -->
        <div>
          <div class="example-head">
            <span class="field-label">curl 示例（tools/list）</span>
            <button type="button" class="copy-link" @click="handleCopy(curlExample)">
              <CheckCircle2 v-if="copied" :size="12" class="copied" />
              <Copy v-else :size="12" />
              复制
            </button>
          </div>
          <pre class="code-pre"><code>{{ curlExample }}</code></pre>
          <p class="example-hint">
            RAG 查询用「密钥」页签发的 API Key；管理工具与 Wiki 用 MCP Token。在右侧下拉选择密钥即可在本页直接试调。
          </p>
        </div>

        <!-- 右：在线调用 -->
        <div class="online-panel">
          <span class="field-label">在线调用（真实请求 /mcp）</span>
          <div class="online-row">
            <el-select
              :model-value="authChoice"
              class="auth-select"
              placeholder="选择 API Key"
              aria-label="选择密钥"
              @update:model-value="(v) => handleAuthChoice(String(v))"
            >
              <el-option v-for="opt in authOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
            </el-select>
            <el-button
              type="primary"
              class="call-btn"
              :disabled="calling || authLoading || !mcpAuth.trim()"
              @click="runExample()"
            >
              <Loader2 v-if="calling" :size="13" class="spin" />
              <Play v-else :size="13" />
              <span>{{ calling ? '调用中...' : '调用 tools/list' }}</span>
            </el-button>
          </div>
          <div v-if="authChoice === 'manual'" class="auth-input-wrap">
            <KeyRound :size="13" class="auth-input-icon" />
            <input
              type="password"
              autocomplete="off"
              placeholder="API Key 或 MCP Token（Bearer）"
              class="auth-input"
              :value="mcpAuth"
              @input="onAuthInput"
            />
          </div>

          <!-- 最近一次响应 -->
          <div class="resp-block">
            <div class="resp-head">
              最近一次响应
              <span v-if="lastResp" class="resp-meta">
                <span class="resp-dot" :class="lastResp.ok ? 'ok' : 'fail'" />
                <span class="resp-status" :class="lastResp.ok ? 'ok' : 'fail'">
                  {{ respStatusText(lastResp) }}
                </span>
                <span>· {{ lastResp.ms }}ms · {{ lastResp.time }}</span>
              </span>
            </div>
            <pre v-if="lastResp" class="code-pre"><code><JsonView v-if="isJsonResp(lastResp.response)" :text="lastResp.response" /><template v-else>{{ lastResp.response }}</template></code></pre>
            <div v-else class="resp-empty">
              <Play :size="16" class="resp-empty-icon" />
              <span class="resp-empty-text">选择密钥后点击「调用 tools/list」，这里会显示真实响应</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- 可用工具（表格列表） -->
    <section class="data-card span-2">
      <div class="card-head">
        <Terminal :size="18" class="head-icon" />
        <h3 class="card-title">可用工具 ({{ tools.length }})</h3>
      </div>
      <div class="table-wrap">
        <table class="tool-table">
          <thead>
            <tr>
              <th>工具</th>
              <th>MCP 名称</th>
              <th>说明</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="tool in tools" :key="tool.name">
              <td class="nowrap">
                <div class="tool-cell">
                  <span class="tool-icon"><component :is="toolIcon(tool.name)" :size="13" /></span>
                  <span class="tool-label">{{ tool.label }}</span>
                </div>
              </td>
              <td class="nowrap">
                <code class="tool-name">{{ tool.name }}</code>
              </td>
              <td class="tool-desc">{{ tool.desc }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>

<style scoped lang="scss">
.mcp-loading { display: flex; align-items: center; justify-content: center; padding: 80px 0; }
.loading-icon { color: var(--el-text-color-placeholder); }

.mcp-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  @media (min-width: 1024px) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
.span-2 { grid-column: 1 / -1; }

// 通用卡片
.data-card { min-width: 0; border-radius: 16px; background: var(--app-surface); padding: 20px; }
.card-head { display: flex; align-items: center; gap: 8px; margin-bottom: 16px; }
.head-icon { color: var(--el-text-color-regular); }
.card-title { margin: 0; font-size: 14px; font-weight: 600; color: var(--el-text-color-primary); }

// 服务状态
.status-list { display: flex; flex-direction: column; gap: 12px; }
.status-item {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-light);
  padding: 16px;
}
.status-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.status-name { font-size: 14px; font-weight: 500; color: var(--el-text-color-regular); }
.status-state {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  &.on { color: var(--el-color-success); }
  &.off { color: var(--el-color-danger); }
}
.status-meta { margin-top: 8px; font-size: 12px; color: var(--el-text-color-secondary); }

// MCP 端点
.endpoint-list { display: flex; flex-direction: column; gap: 12px; }
.field-label { display: block; margin-bottom: 4px; font-size: 12px; font-weight: 500; color: var(--el-text-color-secondary); }
.endpoint-row { display: flex; align-items: center; gap: 8px; }
.endpoint-code {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-light);
  padding: 8px 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  color: var(--el-text-color-primary);
}
.copy-icon-btn {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 8px;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  transition: background-color 0.15s ease;
  &:hover { background: var(--el-fill-color-light); }
}
.copied { color: var(--el-color-success); }
.copy-icon { color: var(--el-text-color-secondary); }
.endpoint-note {
  border-radius: 8px;
  border: 1px solid var(--el-color-warning-light-8);
  background: var(--el-color-warning-light-9);
  padding: 8px 12px;
  font-size: 12px;
  line-height: 1.65;
  color: var(--el-color-warning-dark-2);
}

// 调用示例
.example-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 20px;
  @media (min-width: 1024px) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
.example-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
  .field-label { margin-bottom: 0; }
}
.copy-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: none;
  background: none;
  padding: 0;
  font-size: 11px;
  color: var(--el-text-color-placeholder);
  cursor: pointer;
  transition: color 0.15s ease;
  &:hover { color: var(--el-text-color-secondary); }
}
.code-pre {
  margin: 0;
  max-height: 288px;
  overflow: auto;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-light);
  padding: 14px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  line-height: 1.65;
  color: var(--el-text-color-primary);
  white-space: pre;
  &::-webkit-scrollbar { width: 6px; height: 6px; }
  &::-webkit-scrollbar-thumb { border-radius: 999px; background: var(--el-border-color); }
  &::-webkit-scrollbar-track { background: transparent; }
}
.example-hint { margin: 8px 0 0; font-size: 11px; line-height: 1.65; color: var(--el-text-color-placeholder); }

// 在线调用
.online-panel { display: flex; flex-direction: column; min-width: 0; }
.online-row { display: flex; align-items: center; gap: 8px; }
.auth-select { flex: 1; min-width: 0; }
.call-btn { flex-shrink: 0; display: inline-flex; align-items: center; gap: 6px; font-size: 12px; }
.auth-input-wrap { position: relative; margin-top: 8px; }
.auth-input-icon {
  position: absolute;
  left: 10px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--el-text-color-placeholder);
  pointer-events: none;
}
.auth-input {
  box-sizing: border-box;
  width: 100%;
  border-radius: 8px;
  border: 1px solid var(--el-border-color);
  background: var(--el-fill-color-blank);
  padding: 8px 8px 8px 32px;
  font-size: 12px;
  color: var(--el-text-color-primary);
  outline: none;
  transition: border-color 0.15s ease;
  &:focus { border-color: var(--el-color-primary); }
  &::placeholder { color: var(--el-text-color-placeholder); }
}

// 最近一次响应
.resp-block { margin-top: 12px; }
.resp-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
  font-size: 11px;
  color: var(--el-text-color-placeholder);
}
.resp-meta { display: inline-flex; align-items: center; gap: 4px; }
.resp-dot {
  height: 6px;
  width: 6px;
  border-radius: 999px;
  &.ok { background: var(--el-color-success); }
  &.fail { background: var(--el-color-danger); }
}
.resp-status {
  &.ok { color: var(--el-color-success); }
  &.fail { color: var(--el-color-danger); }
}
.resp-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border-radius: 12px;
  border: 1px dashed var(--el-border-color);
  background: var(--el-fill-color-lighter);
  padding: 32px 16px;
  text-align: center;
}
.resp-empty-icon { color: var(--el-text-color-disabled); }
.resp-empty-text { font-size: 11px; color: var(--el-text-color-placeholder); }

// 可用工具表格
.table-wrap {
  overflow-x: auto;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
}
.tool-table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
  font-size: 12px;
  thead { background: var(--el-fill-color-light); color: var(--el-text-color-secondary); }
  th { padding: 8px 12px; font-weight: 500; white-space: nowrap; }
  tbody tr {
    border-top: 1px solid var(--el-border-color-lighter);
    transition: background-color 0.15s ease;
    &:hover { background: var(--el-fill-color-light); }
  }
  td { padding: 8px 12px; vertical-align: middle; }
}
.nowrap { white-space: nowrap; }
.tool-cell { display: flex; align-items: center; gap: 8px; }
.tool-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background: var(--el-fill-color);
  padding: 6px;
  color: var(--el-text-color-regular);
}
.tool-label { font-weight: 600; color: var(--el-text-color-primary); }
.tool-name {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}
.tool-desc { line-height: 1.65; color: var(--el-text-color-secondary); }

// 加载旋转
.spin { animation: mcp-spin 1s linear infinite; }
@keyframes mcp-spin {
  to { transform: rotate(360deg); }
}
</style>
