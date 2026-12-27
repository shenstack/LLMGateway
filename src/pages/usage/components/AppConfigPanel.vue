<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import {
  Check, Loader2, AlertCircle, RefreshCw, ArrowRight, FolderOpen,
  FileText, KeyRound, Link2, Download, Copy, Lightbulb,
} from "lucide-vue-next";
import { appConfigApi, serverApi, apiKeyApi, channelApi, authApi } from "../../../lib/api";
import type { AppInfo, ConfigContent } from "../../../lib/api";
import type { ServerStatus, Channel, ApiKey, AuthAccount } from "../../../types";
import { makeKeyGuards } from "../../../lib/keyRules";
import { activeMappingFroms } from "../../../lib/modelMappings";
import { getAppIcon } from "./getAppIcon";
import CodeBlock from "./CodeBlock.vue";

/** 单应用配置面板：选择 Key/Model 后一键写入客户端配置文件。 */
const props = defineProps<{ appName: string }>();

const router = useRouter();

const appInfo = ref<AppInfo | null>(null);
const configContent = ref<ConfigContent | null>(null);
const ss = ref<ServerStatus | null>(null);
const keys = ref<ApiKey[]>([]);
const channels = ref<Channel[]>([]);
const authAccounts = ref<AuthAccount[]>([]);
const selKey = ref("");
const selModel = ref("");
const loading = ref(true);

// Storage key for persisting model selection per app
const modelStorageKey = computed(() => `waliapi:codex-model:${props.appName}`);
const keyStorageKey = computed(() => `waliapi:codex-key:${props.appName}`);
const applying = ref(false);
const appliedResult = ref<{ success: boolean; message: string; authWarning?: string | null } | null>(null);
const resultKind = ref<"apply" | "clear" | "reset">("apply");
const copied = ref(false);

async function load() {
  try {
    const [appList, content, status, ks, chs, accts] = await Promise.all([
      appConfigApi.getApps(),
      appConfigApi.getContent(props.appName),
      serverApi.getStatus().catch(() => null),
      apiKeyApi.getAll().catch(() => []),
      channelApi.getAll().catch(() => []),
      authApi.accountsList().catch(() => []),
    ]);
    const info = appList.find((a) => a.name === props.appName);
    appInfo.value = info || null;
    configContent.value = content;
    ss.value = status as ServerStatus | null;
    const keyList = ks as ApiKey[];
    const chList = chs as Channel[];
    const acctList = accts as AuthAccount[];
    keys.value = keyList;
    channels.value = chList;
    authAccounts.value = acctList;

    // Restore persisted key selection, fallback to first key
    // （FIX-19：密钥改存会话级；FIX-13：选择标识改用 key id）
    const savedKey = sessionStorage.getItem(keyStorageKey.value);
    const savedKeyValid = savedKey && keyList.some((k) => k.id === savedKey);
    if (keyList.length > 0 && !selKey.value) {
      selKey.value = savedKeyValid ? savedKey : keyList[0].id;
    }

    // Restore persisted model selection, fallback to first model
    // (filtered by selected key's allowed/denied lists)
    const selectedKeyObj = keyList.find((k) => k.id === (savedKeyValid ? savedKey : keyList[0]?.id));
    const { channelAllowed, modelAllowed } = makeKeyGuards(selectedKeyObj);
    const ms: string[] = [];
    chList.forEach((c) => {
      if (!channelAllowed(c.id)) return;
      c.models.forEach((m) => {
        if (modelAllowed(m) && !ms.includes(m)) ms.push(m);
      });
      activeMappingFroms(c.model_mapping, c.model_mapping_disabled).forEach((from) => {
        if (modelAllowed(from) && !ms.includes(from)) ms.push(from);
      });
    });
    acctList.forEach((a) => {
      if (a.disabled) return;
      a.models.forEach((m) => {
        if (!m.unavailable && modelAllowed(m.id) && !ms.includes(m.id)) ms.push(m.id);
      });
      if (a.model_mapping) {
        Object.keys(a.model_mapping).forEach((from) => {
          if (modelAllowed(from) && !ms.includes(from)) ms.push(from);
        });
      }
    });
    if (ms.length > 0 && !selModel.value) {
      const savedModel = localStorage.getItem(modelStorageKey.value);
      selModel.value = savedModel && ms.includes(savedModel) ? savedModel : ms[0];
    }
  } catch (e) {
    console.error("Failed to load app config:", e);
  } finally {
    loading.value = false;
  }
}

onMounted(() => void load());
// 切换应用 Tab 时重新加载（appName 变化）
watch(
  () => props.appName,
  () => {
    loading.value = true;
    selKey.value = "";
    selModel.value = "";
    void load();
  },
);

// Find the currently selected API key object.
const selectedApiKey = computed(() => keys.value.find((k) => k.id === selKey.value));

// 模型列表 — filtered by selected API key's allowed/denied lists
const modelList = computed(() => {
  const { channelAllowed, modelAllowed } = makeKeyGuards(selectedApiKey.value);
  const realSeen = new Set<string>();
  const mappedSeen = new Set<string>();
  const real: string[] = [];
  const mapped: string[] = [];
  channels.value.forEach((c) => {
    if (!channelAllowed(c.id)) return;
    c.models.forEach((m) => {
      if (modelAllowed(m) && !realSeen.has(m)) {
        realSeen.add(m);
        real.push(m);
      }
    });
    if (c.model_mapping) {
      activeMappingFroms(c.model_mapping, c.model_mapping_disabled).forEach((from) => {
        if (modelAllowed(from) && !mappedSeen.has(from)) {
          mappedSeen.add(from);
          mapped.push(from);
        }
      });
    }
  });
  // Auth accounts: exempt from channel-level restrictions
  authAccounts.value.forEach((a) => {
    if (a.disabled) return;
    a.models.forEach((m) => {
      if (!m.unavailable && modelAllowed(m.id) && !realSeen.has(m.id)) {
        realSeen.add(m.id);
        real.push(m.id);
      }
    });
    if (a.model_mapping) {
      Object.keys(a.model_mapping).forEach((from) => {
        if (modelAllowed(from) && !mappedSeen.has(from)) {
          mappedSeen.add(from);
          mapped.push(from);
        }
      });
    }
  });
  return { real, mapped };
});

const allModels = computed(() => [...modelList.value.real, ...modelList.value.mapped]);

// Reset selModel if it's no longer in the filtered list after switching API Key.
watch([allModels, selModel], () => {
  if (allModels.value.length > 0 && !allModels.value.includes(selModel.value)) {
    const fallback = allModels.value[0];
    selModel.value = fallback;
    localStorage.setItem(modelStorageKey.value, fallback);
  }
});

async function handleApply() {
  if (!selKey.value || !selModel.value) return;
  applying.value = true;
  appliedResult.value = null;
  resultKind.value = "apply";
  try {
    // FIX-13：列表只回掩码，写配置前按需取完整密钥。
    const fullKey = await apiKeyApi.getFull(selKey.value);
    const result = await appConfigApi.apply(props.appName, fullKey, selModel.value);
    appliedResult.value = result;
    const [appList, content] = await Promise.all([
      appConfigApi.getApps(),
      appConfigApi.getContent(props.appName),
    ]);
    appInfo.value = appList.find((a) => a.name === props.appName) || null;
    configContent.value = content;
  } catch (e: any) {
    appliedResult.value = { success: false, message: String(e) };
  } finally {
    applying.value = false;
  }
}

async function handleClear() {
  applying.value = true;
  appliedResult.value = null;
  resultKind.value = "clear";
  try {
    const result = await appConfigApi.clear(props.appName);
    appliedResult.value = result;
    const [appList, content] = await Promise.all([
      appConfigApi.getApps(),
      appConfigApi.getContent(props.appName),
    ]);
    appInfo.value = appList.find((a) => a.name === props.appName) || null;
    configContent.value = content;
  } catch (e: any) {
    appliedResult.value = { success: false, message: String(e) };
  } finally {
    applying.value = false;
  }
}

async function handleOpenFolder() {
  try {
    await appConfigApi.openFolder(props.appName);
  } catch (e) {
    console.error("Failed to open folder:", e);
  }
}

// Codex 专用：auth.json 卡在 API Key 模式时，重置为 ChatGPT 登录模式
async function handleResetAuth() {
  applying.value = true;
  resultKind.value = "reset";
  try {
    const result = await appConfigApi.resetCodexAuth();
    appliedResult.value = result;
  } catch (e: any) {
    appliedResult.value = { success: false, message: String(e) };
  } finally {
    applying.value = false;
  }
}

function goConfig(path: string) {
  void router.push(path);
}

async function copyConfig() {
  if (!configContent.value?.content) return;
  await navigator.clipboard.writeText(configContent.value.content);
  copied.value = true;
  setTimeout(() => (copied.value = false), 2000);
}

function onKeyChange(v: string) {
  selKey.value = v;
  sessionStorage.setItem(keyStorageKey.value, v);
}

const Icon = computed(() => getAppIcon(props.appName));
const gatewayUrl = computed(() => (ss.value?.running ? ss.value.url : "http://127.0.0.1:8777"));
const codeLang = computed(() =>
  props.appName === "codex" ? "toml" : props.appName === "gemini-cli" ? "bash" : "json",
);
const resultTitle = computed(() => {
  if (!appliedResult.value) return "";
  if (appliedResult.value.success) {
    return resultKind.value === "apply" ? "配置已写入" : resultKind.value === "clear" ? "已恢复原始配置" : "已重置登录方式";
  }
  return resultKind.value === "apply" ? "写入失败" : resultKind.value === "clear" ? "恢复失败" : "重置失败";
});
const applyTip = computed(() => {
  if (!appliedResult.value?.success || resultKind.value !== "apply") return "";
  return props.appName === "claude-code"
    ? "配置已写入，尚未代表客户端对话验证成功。请重启 Claude Code 后发送一条短消息；若出现 Not logged in 或发送失败，请按网关日志中的认证/上游错误排查。"
    : `建议重启 ${appInfo.value?.label} 以避免缓存导致仍使用旧模型。重启后可在「日志」页面查看实际调用的模型。`;
});
</script>

<template>
  <div v-if="loading" class="loading">
    <Loader2 :size="24" class="spin" />
  </div>
  <div v-else-if="!appInfo" class="error-box">应用信息加载失败</div>
  <div v-else class="panel">
    <!-- 应用信息卡片 -->
    <div class="card">
      <div class="app-head">
        <div class="app-icon"><component :is="Icon" :size="20" /></div>
        <div class="flex1">
          <div class="app-badges">
            <h2 class="app-name">{{ appInfo.label }}</h2>
            <span v-if="appInfo.applied" class="pill ok">
              <Check :size="11" /> {{ appName === "codex" ? "已切换到网关" : "已配置" }}
            </span>
            <span v-if="appInfo.available" class="pill ok">已安装</span>
            <span v-else class="pill warn">未检测到</span>
            <!-- 下载链接协议白名单（FIX-24）：配置来源不可信，只渲染 http(s)，防 javascript: 等协议注入 -->
            <a
              v-if="appInfo.download_url && /^https?:\/\//i.test(appInfo.download_url)"
              :href="appInfo.download_url"
              target="_blank"
              rel="noopener noreferrer"
              class="pill download"
              :title="`下载 ${appInfo.label}`"
            >
              <Download :size="11" />下载
            </a>
          </div>
          <p class="app-desc">{{ appInfo.description }}</p>
        </div>
        <button type="button" class="icon-btn" title="刷新" @click="load()">
          <RefreshCw :size="14" />
        </button>
      </div>

      <!-- 网关地址 + 配置文件路径 -->
      <div class="info-grid">
        <div class="info-box">
          <div class="info-label"><Link2 :size="11" /> 网关地址</div>
          <div class="mono">{{ gatewayUrl }}</div>
        </div>
        <div class="info-box">
          <div class="info-label">配置文件</div>
          <div class="mono">{{ appInfo.config_path }}</div>
        </div>
      </div>

      <!-- API Key & Model 选择 — 和 API 接口页一致 -->
      <div class="info-grid">
        <div class="info-box">
          <div class="info-label"><KeyRound :size="11" /> API Key</div>
          <el-select
            v-model="selKey"
            filterable
            placeholder="请先创建密钥"
            @update:model-value="(v) => onKeyChange(String(v))"
          >
            <el-option v-for="k in keys" :key="k.id" :value="k.id" :label="`${k.name} (${k.key})`" />
          </el-select>
          <div v-if="keys.length === 0" class="missing">
            <AlertCircle :size="12" />
            <span>尚未创建密钥，</span>
            <button type="button" class="link" @click="goConfig('/api-keys')">去配置 →</button>
          </div>
        </div>

        <div class="info-box">
          <div class="info-label">Model</div>
          <el-select v-model="selModel" filterable placeholder="请先配置渠道">
            <el-option v-if="allModels.length === 0" value="" label="请先配置渠道" />
            <el-option-group v-if="modelList.real.length > 0" label="实际模型">
              <el-option v-for="m in modelList.real" :key="m" :value="m" :label="m" />
            </el-option-group>
            <el-option-group v-if="modelList.mapped.length > 0" label="映射模型">
              <el-option v-for="m in modelList.mapped" :key="m" :value="m" :label="m" />
            </el-option-group>
          </el-select>
          <div v-if="allModels.length === 0" class="missing">
            <AlertCircle :size="12" />
            <span>尚未配置渠道，</span>
            <button type="button" class="link" @click="goConfig('/channels')">去配置 →</button>
          </div>
        </div>
      </div>

      <!-- 操作按钮 -->
      <div class="actions">
        <el-button type="primary" :loading="applying" :disabled="!selKey || !selModel" @click="handleApply">
          <ArrowRight v-if="!applying" :size="15" />写入网关配置
        </el-button>
        <el-button
          v-if="appInfo.applied"
          :disabled="applying"
          :title="appName === 'codex' ? '恢复 ~/.codex/config.toml 原始配置，auth.json 中的账号不会被改动' : undefined"
          @click="handleClear"
        >
          {{ appName === "codex" ? "切回原账号" : "恢复原始配置" }}
        </el-button>
      </div>

      <!-- 操作结果 -->
      <div v-if="appliedResult" class="result" :class="appliedResult.success ? 'ok' : 'fail'">
        <Check v-if="appliedResult.success" :size="16" class="shrink mt2" />
        <AlertCircle v-else :size="16" class="shrink mt2" />
        <div class="flex1">
          <div class="result-title">{{ resultTitle }}</div>
          <div class="result-msg">{{ appliedResult.message }}</div>
          <div v-if="resultKind === 'apply' && appliedResult.success" class="tip-box">
            <Lightbulb :size="13" class="shrink mt2" />
            <span>{{ applyTip }}</span>
          </div>
          <div v-if="appliedResult.success && appliedResult.authWarning && appName === 'codex'" class="auth-warn">
            <AlertCircle :size="13" class="shrink mt2" />
            <div class="flex1">
              <div class="auth-warn-title">auth.json 仍处于 API Key 模式，无法回到 ChatGPT 账号</div>
              <div class="auth-warn-desc">
                {{ appliedResult.authWarning }}（通常由其他切换工具写入）。可重置登录方式后重新 codex login，或手动删除 ~/.codex/auth.json。
              </div>
              <el-button size="small" class="auth-warn-btn" :loading="applying" @click="handleResetAuth">
                {{ applying ? "重置中..." : "重置为 ChatGPT 登录" }}
              </el-button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 配置文件内容预览 -->
    <div class="card">
      <div class="preview-head">
        <div class="preview-title">
          <FileText :size="15" class="shrink" />
          <h3 class="preview-name">配置文件</h3>
          <code class="preview-path">{{ appInfo.config_path }}</code>
        </div>
        <div class="preview-actions">
          <el-button size="small" title="在文件管理器中打开" @click="handleOpenFolder">
            <FolderOpen :size="13" />打开
          </el-button>
          <el-button
            size="small"
            :disabled="!configContent?.content"
            title="复制配置内容"
            @click="copyConfig"
          >
            <Check v-if="copied" :size="13" />
            <Copy v-else :size="13" />
            {{ copied ? "已复制" : "复制" }}
          </el-button>
          <button type="button" class="icon-btn" title="刷新" @click="load()">
            <RefreshCw :size="13" />
          </button>
        </div>
      </div>
      <CodeBlock
        v-if="configContent?.exists"
        :code="configContent.content || '(空文件)'"
        :language="codeLang"
        max-height="20rem"
      />
      <div v-else-if="configContent?.error" class="preview-error">{{ configContent.error }}</div>
      <div v-else class="preview-empty">
        配置文件尚未创建，选择 API Key 和 Model 后点击"写入网关配置"即可自动生成
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.loading {
  display: flex;
  min-height: 300px;
  align-items: center;
  justify-content: center;
  color: var(--el-text-color-placeholder);
}
.error-box {
  display: flex;
  min-height: 300px;
  align-items: center;
  justify-content: center;
  border-radius: 16px;
  background: var(--app-surface);
  font-size: 14px;
  color: var(--el-text-color-placeholder);
}
.panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.card {
  border-radius: 16px;
  background: var(--app-surface);
  padding: 20px;
}
.app-head {
  display: flex;
  align-items: center;
  gap: 16px;
  border-bottom: 1px solid var(--el-border-color-extra-light);
  padding-bottom: 16px;
  margin-bottom: 16px;
}
.app-icon {
  display: flex;
  height: 44px;
  width: 44px;
  align-items: center;
  justify-content: center;
  border-radius: 16px;
  background: linear-gradient(135deg, var(--el-color-primary-light-9), var(--el-color-primary-light-8));
  color: var(--el-color-primary);
}
.flex1 {
  flex: 1;
  min-width: 0;
}
.app-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.app-name {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: var(--el-text-color-primary);
}
.pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 500;
  text-decoration: none;
  &.ok {
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
  }
  &.warn {
    background: var(--el-color-warning-light-9);
    color: var(--el-color-warning);
  }
  &.download {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
    &:hover { background: var(--el-color-primary-light-8); }
  }
}
.app-desc {
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.icon-btn {
  display: flex;
  border: none;
  background: none;
  border-radius: 8px;
  padding: 8px;
  cursor: pointer;
  color: var(--el-text-color-placeholder);
  &:hover { background: var(--el-fill-color); color: var(--el-text-color-secondary); }
}
.info-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 12px;
  margin-bottom: 16px;
  @media (min-width: 768px) { grid-template-columns: 1fr 1fr; }
}
.info-box {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-extra-light);
  background: var(--el-fill-color-lighter);
  padding: 12px 16px;
}
.info-label {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--el-text-color-placeholder);
}
.mono {
  font-family: ui-monospace, monospace;
  font-size: 12px;
  word-break: break-all;
  color: var(--el-text-color-secondary);
}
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
.actions {
  display: flex;
  align-items: center;
  gap: 12px;
}
.result {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-top: 12px;
  border-radius: 12px;
  border: 1px solid;
  padding: 12px 16px;
  font-size: 14px;
  &.ok {
    border-color: var(--el-color-success-light-5);
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
  }
  &.fail {
    border-color: var(--el-color-danger-light-5);
    background: var(--el-color-danger-light-9);
    color: var(--el-color-danger);
  }
}
.mt2 { margin-top: 2px; }
.result-title { font-weight: 500; }
.result-msg {
  margin-top: 2px;
  font-size: 12px;
  opacity: 0.8;
}
.tip-box {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-top: 8px;
  border-radius: 8px;
  background: var(--el-color-primary-light-9);
  padding: 6px 10px;
  font-size: 12px;
  color: var(--el-color-primary);
}
.auth-warn {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 8px;
  border-radius: 8px;
  border: 1px solid var(--el-color-warning-light-5);
  background: var(--el-color-warning-light-9);
  padding: 8px 10px;
  font-size: 12px;
  color: var(--el-color-warning);
}
.auth-warn-title { font-weight: 500; }
.auth-warn-desc {
  margin-top: 2px;
  opacity: 0.8;
}
.auth-warn-btn {
  margin-top: 6px;
  border-color: var(--el-color-warning-light-5);
  background: var(--app-surface);
  color: var(--el-color-warning);
}

.preview-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.preview-title {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 8px;
}
.preview-name {
  margin: 0;
  flex-shrink: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-regular);
}
.preview-path {
  font-family: ui-monospace, monospace;
  font-size: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--el-text-color-placeholder);
}
.preview-actions {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 8px;
}
.shrink { flex-shrink: 0; }
.preview-error {
  border-radius: 12px;
  border: 1px solid var(--el-color-danger-light-5);
  background: var(--el-color-danger-light-9);
  padding: 12px 16px;
  font-size: 12px;
  color: var(--el-color-danger);
}
.preview-empty {
  border-radius: 12px;
  border: 1px dashed var(--el-border-color);
  padding: 32px 16px;
  text-align: center;
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}

.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
