<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { channelApi, apiKeyApi, serverApi, authApi } from "../../lib/api";
import type { Channel, ApiKey, ServerStatus, AuthAccount } from "../../types";
import { isTauriRuntime, writeClipboard } from "../../lib/runtime";
import { makeKeyGuards } from "../../lib/keyRules";
import { activeMappingFroms } from "../../lib/modelMappings";
import { ElMessage } from "element-plus";
import { getAppIcon } from "./components/getAppIcon";
import { buildScripts, type Platform, type Protocol } from "./components/codeSamples";
import CodeBlock from "./components/CodeBlock.vue";
import AppConfigPanel from "./components/AppConfigPanel.vue";
import {
  BookOpen, Copy, Check, Play, Loader2, Link2, KeyRound, Bot,
  Terminal, Code2, Coffee, Zap, ArrowRight,
  MessageSquare, Layers, Sparkles, AlertCircle,
} from "lucide-vue-next";
import type { Component } from "vue";

type TestState = "idle" | "running" | "success" | "error";
type UsageTab = "api" | "claude-code" | "codex" | "gemini-cli" | "claude-desktop" | "opencode" | "openclaw" | "hermes" | "walicode";

const APP_TABS: Array<{ id: UsageTab; label: string }> = [
  { id: "codex", label: "Codex" },
  { id: "claude-code", label: "Claude Code" },
  // { id: "walicode", label: "WaLiCode" }, // 暂时隐藏，配置写入不生效问题待解决
  // { id: "gemini-cli", label: "Gemini CLI" },
  // { id: "claude-desktop", label: "Claude Desktop" },
  { id: "opencode", label: "OpenCode" },
  { id: "openclaw", label: "OpenClaw" },
  { id: "hermes", label: "Hermes" },
];

const platformTabs: Array<{ id: Platform; label: string; icon: Component; color: string; lang: string }> = [
  { id: "curl-mac", label: "cURL Mac/Linux", icon: Terminal, color: "emerald", lang: "bash" },
  { id: "curl-windows", label: "cURL Windows", icon: Terminal, color: "blue", lang: "batch" },
  { id: "javascript", label: "JavaScript", icon: Code2, color: "amber", lang: "javascript" },
  { id: "typescript", label: "TypeScript", icon: Code2, color: "blue", lang: "typescript" },
  { id: "java", label: "Java", icon: Coffee, color: "orange", lang: "java" },
];

const protocolTabs: Array<{ id: Protocol; label: string; endpoint: string; desc: string; icon: Component; accent: string }> = [
  { id: "chat", label: "OpenAI Chat", endpoint: "/v1/chat/completions", desc: "标准 Chat Completions 协议，广泛兼容", icon: MessageSquare, accent: "emerald" },
  { id: "responses", label: "OpenAI Responses", endpoint: "/v1/responses", desc: "Responses API，input/output 格式", icon: Layers, accent: "blue" },
  { id: "anthropic", label: "Anthropic Messages", endpoint: "/v1/messages", desc: "Claude Messages 协议，支持 Claude Code", icon: Sparkles, accent: "violet" },
];

// Accent 色板（语义名 → CSS 色值，亮暗主题下固定彩度）。
const accentColors: Record<string, { main: string; soft: string; text: string }> = {
  emerald: { main: "#10b981", soft: "var(--el-color-success-light-9)", text: "#047857" },
  blue: { main: "#3b82f6", soft: "var(--el-color-primary-light-9)", text: "var(--el-color-primary)" },
  violet: { main: "#8b5cf6", soft: "#f5f3ff", text: "#6d28d9" },
  amber: { main: "#f59e0b", soft: "#fffbeb", text: "#b45309" },
  orange: { main: "#f97316", soft: "#fff7ed", text: "#c2410c" },
};

const router = useRouter();

const channels = ref<Channel[]>([]);
const authAccounts = ref<AuthAccount[]>([]);
const keys = ref<ApiKey[]>([]);
const ss = ref<ServerStatus | null>(null);
const selKey = ref("");
const selModel = ref("");
const copied = ref<string | null>(null);
const testState = ref<TestState>("idle");
const testResult = ref("");
const testLatency = ref<number | null>(null);
const activeTab = ref<Platform>("curl-mac");
const activeProtocol = ref<Protocol>("chat");
const usageTab = ref<UsageTab>("api");

// Persist model & key selection across sessions
const modelStorageKey = "waliapi:usage-model";
const keyStorageKey = "waliapi:usage-key";

let statusTimer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  Promise.all([
    channelApi.getAll().catch(() => []),
    apiKeyApi.getAll().catch(() => []),
    serverApi.getStatus().catch(() => null),
    authApi.accountsList().catch(() => []),
  ]).then(([ch, ks, s, accts]) => {
    channels.value = ch as Channel[];
    keys.value = ks as ApiKey[];
    ss.value = s as ServerStatus | null;
    authAccounts.value = accts as AuthAccount[];

    // Restore persisted key, fallback to first
    // （FIX-19：密钥改存会话级，不再长期落盘 localStorage；
    //   FIX-13：列表只回掩码，选择标识改用 key id）
    const savedKey = sessionStorage.getItem(keyStorageKey);
    const keyList = ks as ApiKey[];
    if (keyList.length > 0) {
      const keyValid = savedKey && keyList.some((k) => k.id === savedKey);
      selKey.value = keyValid ? savedKey! : keyList[0].id;
    }

    // Build model list from active channels + active auth accounts
    const ms: string[] = [];
    (ch as Channel[]).forEach((c) => {
      if (c.status !== 1) return; // skip inactive channels
      c.models.forEach((m) => {
        if (!ms.includes(m)) ms.push(m);
      });
      activeMappingFroms(c.model_mapping, c.model_mapping_disabled).forEach((from) => {
        if (!ms.includes(from)) ms.push(from);
      });
    });
    (accts as AuthAccount[]).forEach((a) => {
      if (a.disabled) return; // skip disabled auth accounts
      a.models.forEach((m) => {
        if (!ms.includes(m.id)) ms.push(m.id);
      });
      if (a.model_mapping) {
        Object.keys(a.model_mapping).forEach((from) => {
          if (!ms.includes(from)) ms.push(from);
        });
      }
    });
    if (ms.length > 0) {
      const savedModel = localStorage.getItem(modelStorageKey);
      selModel.value = savedModel && ms.includes(savedModel) ? savedModel : ms[0];
    }
  });
  statusTimer = setInterval(() => {
    serverApi.getStatus().then((s) => (ss.value = s)).catch(() => {});
  }, 5000);
});
onBeforeUnmount(() => {
  if (statusTimer) clearInterval(statusTimer);
});

function goConfig(path: string) {
  void router.push(path);
}

const baseUrl = computed(() =>
  isTauriRuntime()
    ? ss.value?.running
      ? `${ss.value.url}/v1`
      : "http://127.0.0.1:8777/v1"
    : `${window.location.origin}/v1`,
);

// Find the currently selected API key object.
const selectedApiKey = computed(() => keys.value.find((k) => k.id === selKey.value));

// 完整密钥按选中 Key 自动取回：代码示例直接展示真实 Key，无需手动「载入密钥」；
// 取回失败时示例退回掩码占位。选中变化即清空重取，完整密钥不落盘。
const keyValue = ref("");
const keyValueLoading = ref(false);
watch(
  selKey,
  (v, _old, onCleanup) => {
    let cancelled = false;
    onCleanup(() => {
      cancelled = true;
    });
    keyValue.value = "";
    if (!v) return;
    keyValueLoading.value = true;
    apiKeyApi
      .getFull(v)
      .then((full) => {
        if (!cancelled) keyValue.value = full;
      })
      .catch((e) => {
        console.error("Failed to load full key:", e);
      })
      .finally(() => {
        if (!cancelled) keyValueLoading.value = false;
      });
  },
  { immediate: true },
);

async function loadKeyValue(): Promise<string> {
  if (!selKey.value) return "";
  if (keyValue.value) return keyValue.value;
  if (keyValueLoading.value) return "";
  keyValueLoading.value = true;
  try {
    const full = await apiKeyApi.getFull(selKey.value);
    keyValue.value = full;
    return full;
  } catch (e) {
    console.error("Failed to load full key:", e);
    return "";
  } finally {
    keyValueLoading.value = false;
  }
}

const keyForSamples = computed(() => keyValue.value || "sk-waliapi-****");

// Three categories: API channel models, Auth account models, mapping aliases (unified).
// Filtered by the selected API key's allowed/denied lists.
const modelCategories = computed(() => {
  const { channelAllowed, modelAllowed } = makeKeyGuards(selectedApiKey.value);

  const channelSet = new Set<string>();
  const authSet = new Set<string>();
  const mappingSet = new Set<string>();

  channels.value.filter((c) => c.status === 1).forEach((c) => {
    if (!channelAllowed(c.id)) return;
    c.models.forEach((m) => {
      if (modelAllowed(m)) channelSet.add(m);
    });
    activeMappingFroms(c.model_mapping, c.model_mapping_disabled).forEach((from) => {
      if (modelAllowed(from)) mappingSet.add(from);
    });
  });
  // Auth accounts are exempt from channel-level restrictions (no channel id).
  // Model-level restrictions still apply.
  authAccounts.value.filter((a) => !a.disabled).forEach((a) => {
    a.models.filter((m) => !m.unavailable).forEach((m) => {
      if (modelAllowed(m.id)) authSet.add(m.id);
    });
    if (a.model_mapping) {
      Object.keys(a.model_mapping).forEach((from) => {
        if (modelAllowed(from)) mappingSet.add(from);
      });
    }
  });

  return {
    channel: [...channelSet],
    auth: [...authSet],
    mapping: [...mappingSet],
  };
});

// Flat deduplicated list for localStorage validation.
const models = computed(() => {
  const seen = new Set<string>();
  const all: string[] = [];
  [...modelCategories.value.channel, ...modelCategories.value.auth, ...modelCategories.value.mapping].forEach((m) => {
    if (!seen.has(m)) {
      seen.add(m);
      all.push(m);
    }
  });
  return all;
});

// Reset selModel if it's no longer in the filtered list (e.g. after switching API Key).
watch([models, selModel], () => {
  if (models.value.length > 0 && !models.value.includes(selModel.value)) {
    const fallback = models.value[0];
    selModel.value = fallback;
    localStorage.setItem(modelStorageKey, fallback);
  }
});

function onKeyChange(v: string) {
  selKey.value = v;
  sessionStorage.setItem(keyStorageKey, v);
  // selModel validity will be checked by the models computed + watch above.
}

function onModelChange(v: string) {
  selModel.value = v;
  localStorage.setItem(modelStorageKey, v);
}

const copy = async (text: string, id: string) => {
  await writeClipboard(text);
  copied.value = id;
  ElMessage.success("已复制到剪贴板");
  setTimeout(() => (copied.value = null), 2000);
};

// Protocol-specific endpoints
const endpoints = computed<Record<Protocol, string>>(() => ({
  chat: `${baseUrl.value}/chat/completions`,
  responses: `${baseUrl.value}/responses`,
  anthropic: `${baseUrl.value}/messages`,
}));
// API/SDK examples use the `/v1` base. Claude Code is different: it adds
// `/v1/messages` itself to ANTHROPIC_BASE_URL.
const anthropicClientBaseUrl = computed(() => baseUrl.value.replace(/\/v1\/?$/, ""));

const scripts = computed(() => buildScripts(endpoints.value, keyForSamples.value, selModel.value));

async function handleTest() {
  if (!selKey.value || !selModel.value) return;
  testState.value = "running";
  testResult.value = "";
  testLatency.value = null;
  const startTime = performance.now();
  try {
    // FIX：测试请求头必须用真实密钥。掩码占位塞进 header 会触发
    // 浏览器 "String contains non ISO-8859-1 code point" 直接抛错；未载入时先取回。
    let realKey = keyValue.value;
    if (!realKey) realKey = await loadKeyValue();
    if (!realKey) {
      testState.value = "error";
      testResult.value = "未能载入完整密钥：请确认所选密钥有效后重试。";
      return;
    }

    const isAnthropic = activeProtocol.value === "anthropic";
    const isResponses = activeProtocol.value === "responses";
    const url = endpoints.value[activeProtocol.value];
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (isAnthropic) {
      headers["x-api-key"] = realKey;
      headers["anthropic-version"] = "2023-06-01";
    } else {
      headers.Authorization = `Bearer ${realKey}`;
    }
    let body: string;
    if (isAnthropic) {
      body = JSON.stringify({ model: selModel.value, max_tokens: 1024, stream: false, messages: [{ role: "user", content: "Say hello in one sentence" }] });
    } else if (isResponses) {
      body = JSON.stringify({ model: selModel.value, input: [{ type: "message", role: "user", content: [{ type: "input_text", text: "Say hello in one sentence" }] }] });
    } else {
      body = JSON.stringify({ model: selModel.value, messages: [{ role: "user", content: "Say hello in one sentence" }] });
    }
    const resp = await fetch(url, { method: "POST", headers, body });
    const data = await resp.json();
    const elapsed = Math.round(performance.now() - startTime);
    testLatency.value = elapsed;
    if (resp.ok) {
      testState.value = "success";
      if (isAnthropic) {
        testResult.value = `OK ${resp.status}\n\n${data.content?.[0]?.text || JSON.stringify(data, null, 2)}`;
      } else if (isResponses) {
        testResult.value = `OK ${resp.status}\n\n${data.output?.[0]?.content?.[0]?.text || JSON.stringify(data, null, 2)}`;
      } else {
        testResult.value = `OK ${resp.status}\n\n${data.choices?.[0]?.message?.content || JSON.stringify(data, null, 2)}`;
      }
    } else {
      testState.value = "error";
      testResult.value = `Error ${resp.status} ${resp.statusText}\n\n${JSON.stringify(data, null, 2)}`;
    }
  } catch (e: any) {
    const elapsed = Math.round(performance.now() - startTime);
    testLatency.value = elapsed;
    testState.value = "error";
    testResult.value = `Request failed: ${e.message || String(e)}\n\nCauses:\n1. Server not running\n2. Invalid key\n3. Upstream channel error`;
  }
}

const currentProtocol = computed(() => protocolTabs.find((p) => p.id === activeProtocol.value)!);
const currentAccent = computed(() => accentColors[currentProtocol.value.accent]);
const activePlatform = computed(() => platformTabs.find((t) => t.id === activeTab.value)!);

function accentStyle(accent: string) {
  const c = accentColors[accent];
  return { "--accent-main": c.main, "--accent-soft": c.soft, "--accent-text": c.text };
}

const usageTabColors: Record<string, { activeBg: string; idleBg: string; idleText: string }> = {
  codex: { activeBg: "#10b981", idleBg: "var(--el-color-success-light-9)", idleText: "#047857" },
  "claude-code": { activeBg: "#8b5cf6", idleBg: "#f5f3ff", idleText: "#6d28d9" },
  "gemini-cli": { activeBg: "#3b82f6", idleBg: "var(--el-color-primary-light-9)", idleText: "var(--el-color-primary)" },
  "claude-desktop": { activeBg: "#f97316", idleBg: "#fff7ed", idleText: "#c2410c" },
  opencode: { activeBg: "#f59e0b", idleBg: "#fffbeb", idleText: "#b45309" },
  openclaw: { activeBg: "#14b8a6", idleBg: "#f0fdfa", idleText: "#0f766e" },
  hermes: { activeBg: "#f43f5e", idleBg: "#fff1f2", idleText: "#be123c" },
  walicode: { activeBg: "#6366f1", idleBg: "#eef2ff", idleText: "#4338ca" },
};

function tabStyle(id: string) {
  const c = usageTabColors[id] ?? { activeBg: "#334155", idleBg: "var(--el-fill-color)", idleText: "var(--el-text-color-secondary)" };
  return { "--tab-active": c.activeBg, "--tab-idle-bg": c.idleBg, "--tab-idle-text": c.idleText };
}
</script>

<template>
  <div class="page-shell usage">
    <!-- 标题 + Tab 栏 — sticky 固定 -->
    <div class="usage-head">
      <div class="head-title-row">
        <h1 class="head-title"><BookOpen class="head-icon" /> LLM 使用</h1>
      </div>
      <!-- Tab 栏 — 彩色 pill 风格 -->
      <div class="tab-bar">
        <button
          type="button"
          class="usage-tab api-tab"
          :class="{ active: usageTab === 'api' }"
          @click="usageTab = 'api'"
        >
          API 接口
        </button>
        <div class="tab-divider" />
        <button
          v-for="app in APP_TABS"
          :key="app.id"
          type="button"
          class="usage-tab app-tab"
          :class="{ active: usageTab === app.id }"
          :style="tabStyle(app.id)"
          @click="usageTab = app.id"
        >
          <component :is="getAppIcon(app.id)" :size="12" />
          {{ app.label }}
        </button>
      </div>
    </div>

    <AppConfigPanel v-if="usageTab !== 'api'" :app-name="usageTab" />
    <template v-else>
      <!-- Protocol Cards — 3 张卡片直观展示三种协议 -->
      <div class="protocols">
        <button
          v-for="p in protocolTabs"
          :key="p.id"
          type="button"
          class="protocol-card"
          :class="{ active: activeProtocol === p.id }"
          :style="accentStyle(p.accent)"
          @click="activeProtocol = p.id"
        >
          <!-- Top accent bar -->
          <div class="accent-bar" :class="{ visible: activeProtocol === p.id }" />
          <div class="protocol-top">
            <div class="protocol-icon" :class="{ active: activeProtocol === p.id }">
              <component :is="p.icon" :size="20" />
            </div>
            <span v-if="activeProtocol === p.id" class="check-bubble">
              <Check :size="12" />
            </span>
          </div>
          <div class="protocol-name">{{ p.label }}</div>
          <div class="protocol-desc">{{ p.desc }}</div>
          <div class="protocol-endpoint">
            <code class="endpoint-code">{{ p.endpoint }}</code>
          </div>
        </button>
      </div>

      <!-- Main Grid: Left config + Right test -->
      <div class="main-grid">
        <!-- Left: Config -->
        <div class="card">
          <div class="card-title-row">
            <h2 class="card-title">接入信息</h2>
            <span class="accent-pill" :style="accentStyle(currentProtocol.accent)">{{ currentProtocol.label }}</span>
          </div>

          <!-- Base URL — 突出显示 -->
          <div class="baseurl-box">
            <div class="box-label"><Link2 :size="13" /> Base URL</div>
            <div class="baseurl-row">
              <code class="baseurl-code">{{ activeProtocol === "anthropic" ? anthropicClientBaseUrl : baseUrl }}</code>
              <button
                type="button"
                class="copy-btn"
                title="复制 Base URL"
                @click="copy(activeProtocol === 'anthropic' ? anthropicClientBaseUrl : baseUrl, 'baseurl')"
              >
                <Check v-if="copied === 'baseurl'" :size="16" class="copied" />
                <Copy v-else :size="16" />
              </button>
            </div>
          </div>

          <!-- Protocol Endpoint -->
          <div class="endpoint-box">
            <div class="box-label">协议端点</div>
            <div class="endpoint-row">
              <span class="dot" :style="{ background: currentAccent.main }" />
              <code class="endpoint-full">{{ endpoints[activeProtocol] }}</code>
              <button type="button" class="copy-btn small" title="复制端点" @click="copy(endpoints[activeProtocol], 'endpoint')">
                <Check v-if="copied === 'endpoint'" :size="14" class="copied" />
                <Copy v-else :size="14" />
              </button>
            </div>
          </div>

          <!-- API Key & Model — 并排 -->
          <div class="select-grid">
            <div class="select-box">
              <div class="box-label"><KeyRound :size="13" /> API Key</div>
              <div class="select-row">
                <div class="min-w0 flex1">
                  <el-select :model-value="selKey" filterable placeholder="请先创建密钥" @update:model-value="(v) => onKeyChange(String(v))">
                    <el-option v-for="k in keys" :key="k.id" :value="k.id" :label="`${k.name} (${k.key})`" />
                  </el-select>
                </div>
                <!-- 完整密钥已随选中自动载入，此处一键复制 -->
                <button
                  type="button"
                  class="copy-btn pad"
                  :disabled="!selKey"
                  title="复制完整 Key"
                  @click="loadKeyValue().then((full) => { if (full) void copy(full, 'key'); })"
                >
                  <Check v-if="copied === 'key'" :size="16" class="copied" />
                  <Loader2 v-else-if="keyValueLoading" :size="16" class="spin" />
                  <Copy v-else :size="16" />
                </button>
              </div>
              <div v-if="keys.length === 0" class="missing">
                <AlertCircle :size="12" />
                <span>尚未创建密钥，</span>
                <button type="button" class="link" @click="goConfig('/api-keys')">去配置 →</button>
              </div>
            </div>

            <div class="select-box">
              <div class="box-label"><Bot :size="13" /> Model</div>
              <div class="select-row">
                <div class="min-w0 flex1">
                  <el-select :model-value="selModel" filterable placeholder="请先配置渠道或登录账号" @update:model-value="(v) => onModelChange(String(v))">
                    <el-option v-if="models.length === 0" value="" label="请先配置渠道或登录账号" />
                    <el-option-group v-if="modelCategories.channel.length > 0" label="API 渠道模型">
                      <el-option v-for="m in modelCategories.channel" :key="m" :value="m" :label="m" />
                    </el-option-group>
                    <el-option-group v-if="modelCategories.auth.length > 0" label="Auth 账号模型">
                      <el-option v-for="m in modelCategories.auth" :key="m" :value="m" :label="m" />
                    </el-option-group>
                    <el-option-group v-if="modelCategories.mapping.length > 0" label="映射模型">
                      <el-option v-for="m in modelCategories.mapping" :key="m" :value="m" :label="m" />
                    </el-option-group>
                  </el-select>
                </div>
                <button type="button" class="copy-btn pad" :disabled="!selModel" title="复制 Model" @click="selModel && copy(selModel, 'model')">
                  <Check v-if="copied === 'model'" :size="16" class="copied" />
                  <Copy v-else :size="16" />
                </button>
              </div>
              <div v-if="models.length === 0" class="missing">
                <AlertCircle :size="12" />
                <span>尚未配置可用渠道或登录账号，</span>
                <button type="button" class="link" @click="goConfig('/channels')">去配置 →</button>
              </div>
            </div>
          </div>
        </div>

        <!-- Right: Connection Test -->
        <div class="card">
          <div class="test-head">
            <div class="test-title-row">
              <h2 class="card-title">连接测试</h2>
              <span
                v-if="testLatency !== null && testState !== 'idle'"
                class="latency-pill"
                :class="testState === 'success' ? 'ok' : 'fail'"
              >{{ testLatency }}ms</span>
            </div>
            <el-button
              type="primary"
              :loading="testState === 'running'"
              :disabled="testState === 'running' || !selKey || !selModel"
              @click="handleTest"
            >
              <Play v-if="testState !== 'running'" :size="16" />
              {{ testState === "running" ? "测试中..." : "发送测试请求" }}
            </el-button>
          </div>

          <!-- Test info bar -->
          <div class="test-info">
            <div class="test-info-row">
              <span class="test-info-label">将使用</span>
              <span class="accent-pill" :style="accentStyle(currentProtocol.accent)">{{ currentProtocol.label }}</span>
              <ArrowRight :size="12" class="arrow" />
              <code class="test-path">{{ endpoints[activeProtocol].replace(baseUrl, "...") }}</code>
            </div>
          </div>

          <!-- Test result — idle/running/success/error states -->
          <div v-if="testState === 'idle'" class="test-state idle">
            <Zap :size="32" class="idle-icon" />
            <p>点击上方按钮发起测试请求</p>
          </div>
          <div v-else-if="testState === 'running'" class="test-state running">
            <Loader2 :size="32" class="spin running-icon" />
            <p>正在发送请求...</p>
          </div>
          <div v-else-if="testState === 'success'" class="test-result ok">
            <div class="result-head-line">
              <Check :size="16" />
              连接成功
              <span v-if="testLatency !== null" class="result-latency">· {{ testLatency }}ms</span>
            </div>
            <pre class="result-pre">{{ testResult }}</pre>
          </div>
          <div v-else-if="testState === 'error'" class="test-result fail">
            <div class="result-head-line">
              <span>✗</span>
              连接失败
              <span v-if="testLatency !== null" class="result-latency">· {{ testLatency }}ms</span>
            </div>
            <pre class="result-pre">{{ testResult }}</pre>
          </div>
        </div>
      </div>

      <!-- Code Example Section -->
      <div class="card">
        <div class="code-head">
          <h2 class="card-title">代码示例</h2>
          <div class="code-head-meta">
            <span class="accent-pill" :style="accentStyle(currentProtocol.accent)">{{ currentProtocol.label }}</span>
            <span class="code-head-desc">{{ currentProtocol.desc }}</span>
          </div>
        </div>

        <!-- Platform selector — pill style -->
        <div class="platform-tabs">
          <button
            v-for="t in platformTabs"
            :key="t.id"
            type="button"
            class="platform-btn"
            :class="{ active: activeTab === t.id }"
            :style="accentStyle(t.color)"
            @click="activeTab = t.id"
          >
            <component :is="t.icon" :size="15" />
            {{ t.label }}
          </button>
        </div>

        <!-- Code block with header -->
        <div class="code-window">
          <!-- Code header bar -->
          <div class="code-titlebar">
            <div class="titlebar-left">
              <div class="traffic">
                <span class="tl red" />
                <span class="tl yellow" />
                <span class="tl green" />
              </div>
              <span class="titlebar-label">{{ activePlatform.label }}</span>
            </div>
            <button type="button" class="code-copy" @click="copy(scripts[activeProtocol][activeTab], activeTab)">
              <template v-if="copied === activeTab">
                <Check :size="13" class="copied-dark" /> 已复制
              </template>
              <template v-else>
                <Copy :size="13" /> 复制
              </template>
            </button>
          </div>
          <CodeBlock :code="scripts[activeProtocol][activeTab]" :language="activePlatform.lang" />
        </div>

        <p class="code-tip">建议先在上方「连接测试」中发送测试请求，验证连通后再接入到你的应用中使用。</p>
      </div>
    </template>
  </div>
</template>

<style scoped lang="scss">
.usage {
  display: flex;
  flex-direction: column;
  gap: 24px;
  max-width: 72rem;
}
.usage-head {
  position: sticky;
  top: 0;
  z-index: 30;
  margin: -20px -24px 0;
  padding: 0 24px 8px;
  background: color-mix(in srgb, var(--app-bg) 90%, transparent);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--el-border-color-extra-light);
}
.head-title-row {
  padding: 16px 0 12px;
}
.head-title {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: var(--el-text-color-primary);
}
.head-icon {
  height: 24px;
  width: 24px;
  color: var(--el-color-primary);
}
.tab-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  overflow-x: auto;
  padding-bottom: 8px;
}
.usage-tab {
  flex-shrink: 0;
  border: none;
  border-radius: 999px;
  padding: 6px 12px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s ease;
}
.api-tab {
  background: var(--el-fill-color);
  color: var(--el-text-color-regular);
  &:hover { background: var(--el-fill-color-dark); }
  &.active {
    background: var(--el-color-primary);
    color: #fff;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1);
  }
}
.tab-divider {
  height: 16px;
  width: 1px;
  flex-shrink: 0;
  background: var(--el-border-color);
}
.app-tab {
  display: flex;
  align-items: center;
  gap: 4px;
  background: var(--tab-idle-bg);
  color: var(--tab-idle-text);
  &:hover { filter: brightness(0.97); }
  &.active {
    background: var(--tab-active);
    color: #fff;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1);
  }
}

// 协议卡片
.protocols {
  display: grid;
  grid-template-columns: 1fr;
  gap: 12px;
  @media (min-width: 768px) { grid-template-columns: repeat(3, 1fr); }
}
.protocol-card {
  position: relative;
  overflow: hidden;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 16px;
  box-shadow: var(--app-card-shadow);
  text-align: left;
  cursor: pointer;
  transition: all 0.2s ease;
  &:hover:not(.active) {
    border-color: var(--el-border-color);
    box-shadow: 0 2px 8px rgba(15, 23, 42, 0.06);
  }
  &.active {
    border-color: var(--accent-text);
    background: var(--accent-soft);
    box-shadow: 0 4px 14px rgba(15, 23, 42, 0.06);
  }
}
.accent-bar {
  position: absolute;
  inset: 0 0 auto;
  height: 4px;
  background: var(--accent-main);
  opacity: 0;
  transition: opacity 0.2s ease;
  .protocol-card:hover & { opacity: 0.3; }
  .protocol-card.active & { opacity: 1; }
}
.protocol-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
}
.protocol-icon {
  display: flex;
  height: 40px;
  width: 40px;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background: var(--el-fill-color-light);
  color: var(--el-text-color-secondary);
  .active & {
    background: var(--accent-soft);
    color: var(--accent-text);
  }
}
.check-bubble {
  display: flex;
  height: 20px;
  width: 20px;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  background: var(--accent-main);
  color: #fff;
}
.protocol-name {
  margin-top: 12px;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.protocol-desc {
  margin-top: 4px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.protocol-endpoint {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 12px;
}
.endpoint-code {
  border-radius: 6px;
  background: var(--accent-soft);
  padding: 2px 8px;
  font-family: ui-monospace, monospace;
  font-size: 11px;
  color: var(--accent-text);
}

// 主网格
.main-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 16px;
  @media (min-width: 1280px) { grid-template-columns: 1.1fr 0.9fr; }
}
.card {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 20px;
  box-shadow: var(--app-card-shadow);
}
.card + .card { margin-top: 0; }
.card-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.card-title-row,
.test-head,
.code-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.card-title-row,
.test-head { margin-bottom: 0; }
.code-head { margin-bottom: 16px; }
.test-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.accent-pill {
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  background: var(--accent-soft);
  padding: 2px 8px;
  font-size: 12px;
  font-weight: 500;
  color: var(--accent-text);
}

// 接入信息
.card .card-title-row + .baseurl-box,
.card .card-title-row + .test-info { margin-top: 16px; }
.baseurl-box {
  margin-top: 16px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: linear-gradient(135deg, var(--el-fill-color-lighter), var(--app-surface));
  padding: 16px;
}
.box-label {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  font-size: 12px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--el-text-color-placeholder);
}
.baseurl-row,
.endpoint-row,
.select-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.baseurl-code {
  flex: 1;
  min-width: 0;
  word-break: break-all;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 10px 12px;
  font-family: ui-monospace, monospace;
  font-size: 14px;
  color: var(--el-text-color-primary);
}
.endpoint-box {
  margin-top: 12px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 16px;
}
.endpoint-row {
  font-size: 14px;
}
.dot {
  height: 8px;
  width: 8px;
  flex-shrink: 0;
  border-radius: 999px;
}
.endpoint-full {
  flex: 1;
  min-width: 0;
  word-break: break-all;
  font-family: ui-monospace, monospace;
  color: var(--el-text-color-regular);
}
.copy-btn {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  background: transparent;
  padding: 10px 12px;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  transition: background-color 0.15s ease;
  &:hover:not(:disabled) { background: var(--el-fill-color-light); }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
  &.small { padding: 6px 10px; }
  &.pad { padding: 10px 12px; }
  .copied { color: var(--el-color-success); }
}
.select-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 12px;
  margin-top: 12px;
  @media (min-width: 768px) { grid-template-columns: 1fr 1fr; }
}
.select-box {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 16px;
}
.select-row .min-w0 { min-width: 0; flex: 1; }
.missing {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  font-size: 12px;
  color: var(--el-color-danger-light-3);
  .link {
    border: none;
    background: none;
    padding: 0;
    font-weight: 500;
    color: var(--el-color-danger);
    text-decoration: underline;
    cursor: pointer;
  }
}

// 连接测试
.test-info {
  margin-top: 16px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 14px;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.test-info-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.test-info-label { font-size: 12px; color: var(--el-text-color-placeholder); }
.arrow { color: var(--el-border-color); }
.test-path {
  font-family: ui-monospace, monospace;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.latency-pill {
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 12px;
  font-weight: 500;
  &.ok {
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
  }
  &.fail {
    background: var(--el-color-danger-light-9);
    color: var(--el-color-danger);
  }
}
.test-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  margin-top: 16px;
  border-radius: 12px;
  border: 1px dashed var(--el-border-color);
  padding: 48px 0;
  text-align: center;
  p {
    margin: 8px 0 0;
    font-size: 14px;
    color: var(--el-text-color-placeholder);
  }
  &.running {
    border-color: var(--el-color-primary-light-5);
    background: var(--el-color-primary-light-9);
    p { color: var(--el-color-primary); }
  }
}
.idle-icon { color: var(--el-border-color); }
.running-icon { color: var(--el-color-primary); }
.test-result {
  margin-top: 16px;
  border-radius: 12px;
  border: 1px solid;
  padding: 16px;
  &.ok {
    border-color: var(--el-color-success-light-5);
    background: var(--el-color-success-light-9);
    .result-head-line { color: var(--el-color-success); }
    .result-pre { color: var(--el-color-success-dark-2); }
  }
  &.fail {
    border-color: var(--el-color-danger-light-5);
    background: var(--el-color-danger-light-9);
    .result-head-line { color: var(--el-color-danger); }
    .result-latency { color: var(--el-color-danger-light-3); }
    .result-pre { color: var(--el-color-danger-dark-2); }
  }
}
.result-head-line {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 500;
}
.result-latency { color: inherit; opacity: 0.7; }
.result-pre {
  margin: 12px 0 0;
  max-height: 224px;
  overflow: auto;
  border-radius: 12px;
  background: color-mix(in srgb, var(--app-surface) 60%, transparent);
  padding: 12px;
  font-family: ui-monospace, monospace;
  font-size: 14px;
  line-height: 24px;
  white-space: pre-wrap;
}

// 代码示例
.code-head-meta {
  display: flex;
  align-items: center;
  gap: 8px;
}
.code-head-desc {
  font-size: 14px;
  color: var(--el-text-color-placeholder);
}
.platform-tabs {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  padding-bottom: 4px;
  margin-bottom: 16px;
}
.platform-btn {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 6px;
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 8px 14px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  transition: all 0.15s ease;
  &:hover:not(.active) {
    border-color: var(--el-border-color);
    color: var(--el-text-color-primary);
  }
  &.active {
    border-color: var(--accent-text);
    background: var(--accent-soft);
    color: var(--accent-text);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
  }
}
.code-window {
  overflow: hidden;
  border-radius: 12px;
  border: 1px solid #334155;
  background: #111827;
}
.code-titlebar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid rgba(51, 65, 85, 0.6);
  background: #0f172a;
  padding: 10px 16px;
}
.titlebar-left {
  display: flex;
  align-items: center;
  gap: 8px;
}
.traffic {
  display: flex;
  gap: 6px;
}
.tl {
  height: 12px;
  width: 12px;
  border-radius: 999px;
  &.red { background: #ff5f57; }
  &.yellow { background: #febc2e; }
  &.green { background: #28c840; }
}
.titlebar-label {
  margin-left: 8px;
  font-size: 12px;
  font-weight: 500;
  color: #94a3b8;
}
.code-copy {
  display: flex;
  align-items: center;
  gap: 6px;
  border-radius: 8px;
  border: 1px solid rgba(71, 85, 105, 0.5);
  background: rgba(51, 65, 85, 0.4);
  padding: 6px 10px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  color: #cbd5e1;
  transition: background-color 0.15s ease;
  &:hover { background: rgba(71, 85, 105, 0.4); color: #fff; }
  .copied-dark { color: #34d399; }
}
.code-tip {
  margin: 10px 0 0;
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}

.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
