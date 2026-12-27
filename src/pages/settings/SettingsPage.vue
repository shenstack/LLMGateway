<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import type { Component } from "vue";
import { useRoute } from "vue-router";
import { ElMessage } from "element-plus";
import { settingsApi, serverApi, securityApi, ocrApi, semanticCacheApi, networkApi, type ProxyCandidate, type OcrCacheInfo } from "../../lib/api";
import { isWebRuntime } from "../../lib/web";
import { applyTheme } from "../../lib/theme";
import PanelSettingsSection from "../../components/PanelSettingsSection.vue";
import type { Settings, BuiltinRule, CustomRule } from "../../types";
import {
  Save, RotateCcw, Check, Server, SlidersHorizontal, Palette, RefreshCw,
  ShieldAlert, Plus, Trash2, ListChecks, Pencil, X, AlertCircle, HelpCircle,
  UserRound, ScanText,
} from "lucide-vue-next";

const route = useRoute();

const settings = ref<Settings | null>(null);
const saved = ref(false);
const builtinRules = ref<BuiltinRule[]>([]);
const customRules = ref<CustomRule[]>([]);
const loadError = ref(false);
const showAddRule = ref(false);
const newRule = ref({ rule_type: "blacklist", category: "domain", pattern: "", severity: "medium", action: "warn", description: "" });
const editingBuiltin = ref<string | null>(null);
const editBuiltinData = ref({ severity: "", title: "", description: "" });
const ocrCacheInfo = ref<OcrCacheInfo | null>(null);
// 出站代理（VPN 固定端口）自动探测
const proxyDetecting = ref(false);
const proxyCandidates = ref<ProxyCandidate[] | null>(null);

// 初始 tab 取路由 hash（如从日志页「前往设置」跳转 /settings#server）
const activeTab = ref(route.hash ? route.hash.slice(1) : "security");
watch(
  () => route.hash,
  (hash) => {
    if (hash) activeTab.value = hash.slice(1);
  },
);

onMounted(() => {
  settingsApi.get().then((s) => { settings.value = s; }).catch(() => {});
  securityApi.getBuiltinRules().then((rules) => { builtinRules.value = rules; }).catch(() => {});
  securityApi.getCustomRules().then((rules) => { customRules.value = rules; }).catch(() => {});
  Promise.all([settingsApi.get(), securityApi.getBuiltinRules(), securityApi.getCustomRules()])
    .then(() => { loadError.value = false; })
    .catch(() => { loadError.value = true; });
});

// 切到 OCR 分组时加载缓存占用信息
watch(
  activeTab,
  (tab) => {
    if (tab !== "ocr") return;
    ocrApi.getCacheInfo().then((info) => { ocrCacheInfo.value = info; }).catch(() => { ocrCacheInfo.value = null; });
  },
  { immediate: true },
);

async function handleDetectProxies() {
  proxyDetecting.value = true;
  try {
    const list = await networkApi.detectLocalProxies();
    proxyCandidates.value = list;
    if (list.length > 0) ElMessage.success(`探测到 ${list.length} 个可用代理端口。`);
    else ElMessage.info("未探测到可用的本地代理端口。");
  } catch (e) {
    ElMessage.error(`探测失败: ${e}`);
    proxyCandidates.value = [];
  } finally {
    proxyDetecting.value = false;
  }
}

async function handleClearOcrCache() {
  try {
    await ocrApi.clearCache();
    ocrCacheInfo.value = await ocrApi.getCacheInfo().catch(() => null);
    ElMessage.success("OCR 缓存已清空。");
  } catch (e) {
    ElMessage.error(`清空 OCR 缓存失败: ${e}`);
  }
}

async function handleAddRule() {
  if (!newRule.value.pattern.trim()) return;
  try {
    await securityApi.createCustomRule({
      rule_type: newRule.value.rule_type,
      category: newRule.value.category,
      pattern: newRule.value.pattern,
      severity: newRule.value.severity,
      action: newRule.value.action,
      description: newRule.value.description || undefined,
    });
    customRules.value = await securityApi.getCustomRules();
    newRule.value = { rule_type: "blacklist", category: "domain", pattern: "", severity: "medium", action: "warn", description: "" };
    showAddRule.value = false;
    ElMessage.success("自定义规则已添加。");
  } catch (e) {
    ElMessage.error(`添加失败: ${e}`);
  }
}

async function handleToggleCustomRule(id: string, enabled: boolean) {
  try {
    await securityApi.toggleCustomRule(id, enabled);
    customRules.value = customRules.value.map((r) => (r.id === id ? { ...r, enabled } : r));
  } catch (e) {
    ElMessage.error(`操作失败: ${e}`);
  }
}

async function handleDeleteCustomRule(id: string) {
  try {
    await securityApi.deleteCustomRule(id);
    customRules.value = customRules.value.filter((r) => r.id !== id);
  } catch (e) {
    ElMessage.error(`删除失败: ${e}`);
  }
}

async function handleToggleBuiltin(rule: BuiltinRule) {
  try {
    await securityApi.updateBuiltinRule(rule.id, { enabled: !rule.enabled });
    builtinRules.value = builtinRules.value.map((r) => (r.id === rule.id ? { ...r, enabled: !r.enabled } : r));
  } catch (e) {
    ElMessage.error(`操作失败: ${e}`);
  }
}

function handleStartEditBuiltin(rule: BuiltinRule) {
  editingBuiltin.value = rule.id;
  editBuiltinData.value = { severity: rule.severity, title: rule.title, description: rule.description || "" };
}

async function handleSaveEditBuiltin(id: string) {
  try {
    await securityApi.updateBuiltinRule(id, {
      severity: editBuiltinData.value.severity,
      title: editBuiltinData.value.title,
      description: editBuiltinData.value.description,
    });
    builtinRules.value = builtinRules.value.map((r) =>
      r.id === id
        ? {
            ...r,
            severity: editBuiltinData.value.severity,
            title: editBuiltinData.value.title,
            description: editBuiltinData.value.description,
          }
        : r,
    );
    editingBuiltin.value = null;
    ElMessage.success("内置规则已更新。");
  } catch (e) {
    ElMessage.error(`更新失败: ${e}`);
  }
}

async function handleDeleteBuiltin(id: string) {
  try {
    await securityApi.deleteBuiltinRule(id);
    builtinRules.value = builtinRules.value.filter((r) => r.id !== id);
    ElMessage.success("内置规则已删除。");
  } catch (e) {
    ElMessage.error(`删除失败: ${e}`);
  }
}

async function handleResetBuiltin() {
  try {
    builtinRules.value = await securityApi.resetBuiltinRules();
    ElMessage.success("内置规则已恢复默认。");
  } catch (e) {
    ElMessage.error(`重置失败: ${e}`);
  }
}

async function handleSave() {
  if (!settings.value) return;
  await settingsApi.save(settings.value);
  await settingsApi.applyTheme(settings.value.ui_theme);
  // Web 版无系统自启能力，跳过（开关在 Web 下已隐藏，保持默认值）
  if (!isWebRuntime()) {
    await settingsApi.setAutoStart(settings.value.auto_start);
  }
  applyTheme(settings.value.ui_theme || "dark");
  document.documentElement.lang = settings.value.ui_language || "zh-CN";
  saved.value = true;
  ElMessage.success("设置已保存，主题与桌面行为已应用。");
  setTimeout(() => { saved.value = false; }, 2000);
}

async function handleRestart() {
  await serverApi.restart();
  ElMessage.success("服务已触发重启，请稍候查看状态。");
}

// 数字输入字段统一处理（原版 parseInt || fallback 语义）
function setNum(key: string, v: string | number, fallback: number) {
  if (!settings.value) return;
  const n = parseInt(String(v), 10);
  (settings.value as Record<string, unknown>)[key] = Number.isNaN(n) ? fallback : n;
}

// 动态布尔字段（子开关循环绑定）
function setBool(key: string, value: boolean | string | number) {
  if (!settings.value) return;
  (settings.value as Record<string, unknown>)[key] = Boolean(value);
}

function reloadPage() {
  window.location.reload();
}

async function handleClearSemanticCache() {
  try {
    const n = await semanticCacheApi.clear();
    ElMessage.success(`已清空 ${n} 条缓存`);
  } catch (e) {
    ElMessage.error(`清空失败：${e}`);
  }
}

// Tab 配置（面板设置为 Web 版专属，桌面端不展示）
const TABS: Array<{ id: string; label: string; icon: Component }> = [
  { id: "security", label: "安全审计", icon: ShieldAlert },
  { id: "server", label: "服务配置", icon: Server },
  { id: "general", label: "通用设置", icon: SlidersHorizontal },
  { id: "appearance", label: "界面设置", icon: Palette },
  { id: "retry", label: "重试策略", icon: RefreshCw },
  { id: "ocr", label: "OCR", icon: ScanText },
  ...(isWebRuntime() ? [{ id: "panel", label: "面板设置", icon: UserRound }] : []),
];

const SECURITY_SUB_SWITCHES = [
  ["Unicode 隐写检测", "security_scan_unicode"],
  ["工具/命令风险检测", "security_scan_tools"],
  ["外联/追踪风险检测", "security_scan_network"],
  ["响应侧安全扫描", "security_scan_response"],
  ["请求脱敏转发", "security_redact_secrets"],
  ["严重风险强制阻断", "security_block_on_critical"],
] as const;

const formatBytes = (bytes: number) => {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

const severityClass = (severity: string) => `sev-${SEVERITY_CLASS_MAP[severity] ?? "info"}`;
const SEVERITY_CLASS_MAP: Record<string, string> = {
  critical: "critical",
  high: "high",
  medium: "medium",
  low: "low",
  info: "info",
};
</script>

<template>
  <div class="page-shell settings-page">
    <!-- 头部：标题 + 保存 + Tab（吸顶） -->
    <div class="settings-head">
      <div class="page-header">
        <div>
          <h1 class="page-title">设置</h1>
          <p class="page-subtitle">分类管理服务、安全、界面与重试策略</p>
        </div>
        <el-button type="primary" @click="handleSave">
          <Check v-if="saved" :size="16" />
          <Save v-else :size="16" />
          {{ saved ? "已保存" : "保存设置" }}
        </el-button>
      </div>

      <el-tabs v-model="activeTab" class="settings-tabs">
        <el-tab-pane v-for="tab in TABS" :key="tab.id" :name="tab.id" lazy>
          <template #label>
            <span class="tab-label"><component :is="tab.icon" :size="15" /> {{ tab.label }}</span>
          </template>
        </el-tab-pane>
      </el-tabs>
    </div>

    <!-- 加载失败 -->
    <div v-if="!settings && loadError" class="state-block">
      <AlertCircle :size="40" class="state-icon" />
      <p>设置加载失败，请检查服务是否已启动。</p>
      <el-button type="primary" size="small" @click="reloadPage">重新加载</el-button>
    </div>

    <!-- 加载中 -->
    <div v-else-if="!settings" class="state-block loading">加载中...</div>

    <template v-else>
      <!-- ══ 安全审计 ══ -->
      <div v-if="activeTab === 'security'" class="settings-card">
        <div class="card-head">
          <div class="card-icon"><ShieldAlert :size="18" /></div>
          <div>
            <h2 class="card-title">安全审计中心</h2>
            <p class="card-sub">检测请求中的凭证泄露、敏感路径、工具外联、Unicode 隐写与追踪风险</p>
          </div>
        </div>

        <!-- 启用 + 模式 -->
        <div class="security-mode-row">
          <label class="switch-card">
            <span class="switch-label">启用安全审计</span>
            <el-switch v-model="settings.security_enabled" />
          </label>
          <div class="mode-field">
            <span class="field-label">安全模式</span>
            <el-select v-model="settings.security_mode">
              <el-option value="audit" label="只审计 — 记录风险，不影响请求" />
              <el-option value="warn" label="警告 — 中高风险标记告警" />
              <el-option value="redact" label="脱敏 — 高风险自动脱敏后转发" />
              <el-option value="block" label="阻断 — 高风险直接阻断" />
            </el-select>
          </div>
        </div>

        <!-- 子开关 -->
        <div class="sub-switch-grid">
          <label v-for="[label, key] in SECURITY_SUB_SWITCHES" :key="key" class="switch-card">
            <span class="switch-label">{{ label }}</span>
            <el-switch
              :model-value="Boolean((settings as Record<string, unknown>)[key])"
              @update:model-value="(v) => setBool(key, v)"
            />
          </label>
        </div>
        <p class="field-tip">
          「请求脱敏转发」开启后，请求体中的 API Key、Token、私钥等敏感信息会在转发上游前被替换为脱敏值。
          「响应侧安全扫描」开启后，上游返回内容（非流式、流式与原生 Anthropic 路径均覆盖）也会被扫描并记录风险；扫描为尽力而为，不影响响应转发。
        </p>

        <!-- 内置规则 + 自定义规则 -->
        <div class="rules-grid">
          <div class="rules-col">
            <div class="rules-head">
              <div class="rules-title"><ListChecks :size="15" /> 内置规则 ({{ builtinRules.length }} 条)</div>
              <el-button size="small" @click="handleResetBuiltin">
                <RotateCcw :size="12" /> 恢复默认
              </el-button>
            </div>
            <div class="rule-list">
              <div
                v-for="rule in builtinRules"
                :key="rule.id"
                class="rule-item"
                :class="{ off: !rule.enabled }"
              >
                <!-- 编辑模式 -->
                <div v-if="editingBuiltin === rule.id" class="rule-edit">
                  <div class="rule-edit-row">
                    <el-select
                      :model-value="editBuiltinData.severity"
                      size="small"
                      class="sev-select"
                      @update:model-value="(v) => (editBuiltinData.severity = String(v))"
                    >
                      <el-option value="info" label="提示" />
                      <el-option value="low" label="低" />
                      <el-option value="medium" label="中" />
                      <el-option value="high" label="高" />
                      <el-option value="critical" label="严重" />
                    </el-select>
                    <el-input
                      :model-value="editBuiltinData.title"
                      size="small"
                      class="title-input"
                      @update:model-value="(v) => (editBuiltinData.title = String(v))"
                    />
                  </div>
                  <el-input
                    :model-value="editBuiltinData.description"
                    size="small"
                    placeholder="规则描述"
                    @update:model-value="(v) => (editBuiltinData.description = String(v))"
                  />
                  <div class="rule-edit-row">
                    <el-button type="primary" size="small" @click="handleSaveEditBuiltin(rule.id)">
                      <Check :size="11" /> 保存
                    </el-button>
                    <el-button size="small" @click="editingBuiltin = null">
                      <X :size="11" /> 取消
                    </el-button>
                    <span class="rule-id">{{ rule.rule_id }}</span>
                  </div>
                </div>
                <!-- 展示模式 -->
                <div v-else class="rule-row">
                  <el-switch
                    size="small"
                    :model-value="rule.enabled"
                    @update:model-value="() => handleToggleBuiltin(rule)"
                  />
                  <span class="sev-badge" :class="severityClass(rule.severity)">{{ rule.severity }}</span>
                  <span class="rule-category">{{ rule.category }}</span>
                  <div class="rule-main">
                    <span class="rule-name">{{ rule.title }}</span>
                    <span v-if="rule.description" class="rule-desc">{{ rule.description }}</span>
                  </div>
                  <button type="button" class="icon-btn" title="编辑" @click="handleStartEditBuiltin(rule)">
                    <Pencil :size="12" />
                  </button>
                  <button type="button" class="icon-btn danger" title="删除" @click="handleDeleteBuiltin(rule.id)">
                    <Trash2 :size="12" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div class="rules-col">
            <div class="rules-head">
              <div class="rules-title"><Plus :size="15" /> 自定义规则 ({{ customRules.length }} 条)</div>
              <el-button size="small" @click="showAddRule = !showAddRule">
                <Plus :size="14" /> 添加规则
              </el-button>
            </div>

            <div v-if="showAddRule" class="add-rule-panel">
              <div class="add-rule-grid">
                <div>
                  <span class="mini-label">类型</span>
                  <el-select v-model="newRule.rule_type" size="small">
                    <el-option value="blacklist" label="黑名单" />
                    <el-option value="whitelist" label="白名单" />
                  </el-select>
                </div>
                <div>
                  <span class="mini-label">分类</span>
                  <el-select v-model="newRule.category" size="small">
                    <el-option value="domain" label="域名" />
                    <el-option value="tool" label="工具名" />
                    <el-option value="path" label="文件路径" />
                    <el-option value="keyword" label="关键词" />
                  </el-select>
                </div>
                <div>
                  <span class="mini-label">严重程度</span>
                  <el-select v-model="newRule.severity" size="small">
                    <el-option value="info" label="提示" />
                    <el-option value="low" label="低" />
                    <el-option value="medium" label="中" />
                    <el-option value="high" label="高" />
                    <el-option value="critical" label="严重" />
                  </el-select>
                </div>
              </div>
              <div>
                <span class="mini-label">匹配模式</span>
                <el-input
                  v-model="newRule.pattern"
                  placeholder="如 example.com / curl / ~/.ssh"
                  class="mono-input"
                />
              </div>
              <div>
                <span class="mini-label">描述（可选）</span>
                <el-input v-model="newRule.description" placeholder="规则说明" />
              </div>
              <div class="add-rule-actions">
                <el-button type="primary" size="small" @click="handleAddRule">
                  <Check :size="13" /> 确认添加
                </el-button>
                <el-button size="small" @click="showAddRule = false">取消</el-button>
              </div>
            </div>

            <div v-if="customRules.length > 0" class="rule-list">
              <div
                v-for="rule in customRules"
                :key="rule.id"
                class="rule-item rule-row"
                :class="{ off: !rule.enabled }"
              >
                <el-switch
                  size="small"
                  :model-value="rule.enabled"
                  @update:model-value="(v) => handleToggleCustomRule(rule.id, Boolean(v))"
                />
                <span class="type-badge" :class="rule.rule_type === 'blacklist' ? 'black' : 'white'">
                  {{ rule.rule_type === "blacklist" ? "黑名单" : "白名单" }}
                </span>
                <span class="rule-category narrow">{{ rule.category }}</span>
                <span class="rule-pattern">{{ rule.pattern }}</span>
                <span v-if="rule.description" class="rule-desc hidden-md">{{ rule.description }}</span>
                <span class="sev-badge" :class="severityClass(rule.severity)">{{ rule.severity }}</span>
                <button type="button" class="icon-btn danger" @click="handleDeleteCustomRule(rule.id)">
                  <Trash2 :size="13" />
                </button>
              </div>
            </div>
            <p v-else class="field-tip">暂无自定义规则。可添加域名黑名单、工具白名单等。</p>
          </div>
        </div>

        <p class="field-tip">默认建议使用「只审计」模式：先在审计日志中展示风险证据；需要强防护时再切换到「脱敏」或「阻断」。</p>
      </div>

      <!-- ══ 服务配置 ══ -->
      <div v-else-if="activeTab === 'server'" class="settings-card">
        <div class="card-head">
          <div class="card-icon"><Server :size="18" /></div>
          <div>
            <h2 class="card-title">服务配置</h2>
            <p class="card-sub">控制本地网关监听地址与服务重启</p>
          </div>
        </div>
        <div class="server-grid">
          <div>
            <span class="field-label">监听地址</span>
            <el-input v-model="settings.server_host" class="mono-input" />
          </div>
          <div>
            <span class="field-label">端口 (0=随机)</span>
            <el-input
              type="number"
              :model-value="settings.server_port"
              @update:model-value="(v) => setNum('server_port', v, 0)"
            />
          </div>
          <div class="align-end">
            <el-button class="full" @click="handleRestart">
              <RotateCcw :size="16" /> 重启服务
            </el-button>
          </div>
        </div>

        <div class="proxy-block">
          <h3 class="section-title">出站代理（VPN 固定转发端口）</h3>
          <p class="field-tip block">
            开启后，所有「跟随全局」的上游请求经该代理转发；保存即刻生效，无需重启。渠道可单独改为直连或自定义代理。
          </p>
          <div class="server-grid">
            <label class="switch-card">
              <span class="switch-label">启用出站代理</span>
              <el-switch v-model="settings.proxy_enabled" />
            </label>
            <div>
              <span class="field-label">代理地址（如 http://127.0.0.1:7890）</span>
              <el-input
                v-model="settings.proxy_url"
                placeholder="http://127.0.0.1:7890"
                :disabled="!settings.proxy_enabled"
                class="mono-input"
              />
            </div>
            <div class="align-end">
              <el-button class="full" :disabled="proxyDetecting || !settings.proxy_enabled" @click="handleDetectProxies">
                <RefreshCw :size="16" :class="{ spin: proxyDetecting }" />
                {{ proxyDetecting ? "探测中…" : "自动探测端口" }}
              </el-button>
            </div>
          </div>
          <div v-if="settings.proxy_enabled && proxyCandidates !== null" class="proxy-candidates">
            <p v-if="proxyCandidates.length === 0" class="field-tip">
              未探测到可用端口，请确认 VPN/代理客户端已开启「允许局域网连接」。
            </p>
            <button
              v-for="c in proxyCandidates"
              :key="c.url"
              type="button"
              class="proxy-item"
              @click="settings.proxy_url = c.url"
            >
              <span class="mono">{{ c.url }}</span>
              <span class="proxy-meta">
                <span>{{ c.label }}</span>
                <span :class="{ ok: c.latency_ms !== null && c.latency_ms < 500 }">
                  {{ c.latency_ms !== null ? `${c.latency_ms} ms` : "超时" }}
                </span>
                <Check v-if="settings.proxy_url === c.url" :size="14" class="checked" />
              </span>
            </button>
          </div>
        </div>
      </div>

      <!-- ══ 通用设置 ══ -->
      <div v-else-if="activeTab === 'general'" class="settings-card">
        <div class="card-head">
          <div class="card-icon"><SlidersHorizontal :size="18" /></div>
          <div>
            <h2 class="card-title">通用设置</h2>
            <p class="card-sub">桌面端交互习惯与启动行为</p>
          </div>
        </div>

        <div>
          <h3 class="section-title">桌面行为</h3>
          <div class="switch-grid-3">
            <template v-if="!isWebRuntime()">
              <label class="switch-card">
                <span class="switch-label">最小化到托盘</span>
                <el-switch v-model="settings.minimize_to_tray" />
              </label>
              <label class="switch-card">
                <span class="switch-label">关闭到托盘</span>
                <el-switch v-model="settings.close_to_tray" />
              </label>
              <label class="switch-card">
                <span class="switch-label">开机自启</span>
                <el-switch v-model="settings.auto_start" />
              </label>
            </template>
          </div>
        </div>

        <div>
          <h3 class="section-title">审计日志</h3>
          <div class="field-grid-2">
            <div>
              <span class="field-label">日志级别</span>
              <el-select v-model="settings.log_detail_level">
                <el-option value="basic" label="基本" />
                <el-option value="brief" label="简要" />
                <el-option value="detailed" label="详情" />
              </el-select>
              <p class="field-tip">基本模式只保存请求状态与用量摘要；简要模式保存完整响应正文，但请求的消息列表只保留最新 3 条（Agent 长对话下可省下绝大部分空间）；详情模式保存完整请求与响应正文，可能显著增加数据库大小。三种模式的调用次数、成功率与 Token 用量统计完全一致。</p>
            </div>
            <div>
              <span class="field-label">日志保留期</span>
              <el-select
                :model-value="String(settings.log_retention_days)"
                @update:model-value="(v) => setNum('log_retention_days', v, 30)"
              >
                <el-option value="1" label="1 天" />
                <el-option value="7" label="7 天" />
                <el-option value="30" label="30 天" />
                <el-option value="90" label="90 天" />
                <el-option value="0" label="永久保留" />
              </el-select>
              <p class="field-tip">过期审计日志会由服务自动清理；清理日志不影响已统计的调用量与 Token 用量（统计数据独立持久化）。如需重置统计数据，请在日志页清理时勾选「同时清除统计数据」（会二次确认并要求先备份）。删除后数据库文件需单独压缩才会缩小。</p>
            </div>
          </div>
        </div>

        <div>
          <h3 class="section-title">OTLP 导出</h3>
          <div class="field-grid-2">
            <label class="switch-card tall">
              <div>
                <div class="switch-strong">启用 OTLP 导出</div>
                <p class="field-tip">把请求日志增量导出为 OTLP span（Langfuse 等 OTLP 兼容端可直接接入）；默认关闭，关闭时零后台流量。</p>
              </div>
              <el-switch v-model="settings.otlp_enabled" />
            </label>
            <div>
              <span class="field-label">OTLP/HTTP 端点</span>
              <el-input
                v-model="settings.otlp_endpoint"
                placeholder="https://langfuse.example.com/api/public/otel/v1/traces"
              />
              <p class="field-tip">OTLP/HTTP JSON 端点地址；导出失败自动退避重试，不影响请求主链路。</p>
            </div>
            <div>
              <span class="field-label">附加请求头（JSON）</span>
              <el-input v-model="settings.otlp_headers" placeholder='{"Authorization": "Basic …"}' />
              <p class="field-tip">JSON 对象字符串，鉴权头仅保存在本地设置存储中。</p>
            </div>
            <div class="num-pair">
              <div>
                <span class="field-label">导出间隔（秒）</span>
                <el-input
                  type="number"
                  :min="5"
                  :model-value="settings.otlp_interval_secs"
                  @update:model-value="(v) => setNum('otlp_interval_secs', v, 5)"
                />
              </div>
              <div>
                <span class="field-label">每批条数</span>
                <el-input
                  type="number"
                  :min="1"
                  :model-value="settings.otlp_batch_size"
                  @update:model-value="(v) => setNum('otlp_batch_size', v, 1)"
                />
              </div>
            </div>
          </div>
        </div>

        <div>
          <h3 class="section-title">渠道健康探测</h3>
          <div class="field-grid-2">
            <label class="switch-card tall">
              <div>
                <div class="switch-strong">启用主动探测</div>
                <p class="field-tip">后台定期对启用渠道发 GET /models 廉价探测；失败渠道候选排序沉底（不剔除）；关闭时零后台流量。Auth 账号渠道永不探测。</p>
              </div>
              <el-switch v-model="settings.probe_enabled" />
            </label>
            <div>
              <span class="field-label">探测间隔（秒）</span>
              <el-input
                type="number"
                :min="30"
                :model-value="settings.probe_interval_secs"
                @update:model-value="(v) => setNum('probe_interval_secs', v, 30)"
              />
              <p class="field-tip">默认 300 秒；最短 30 秒。探测请求记入请求日志（is_probe 标记），不计入用量统计。</p>
            </div>
          </div>
        </div>

        <div>
          <h3 class="section-title">语义缓存</h3>
          <div class="field-grid-2">
            <label class="switch-card tall">
              <div>
                <div class="switch-strong">启用语义缓存</div>
                <p class="field-tip">相同/同义请求直接返回缓存答案（响应头 X-Cache: hit）。带工具调用、高温采样、安全审计命中的请求永不入缓存。默认关闭。</p>
              </div>
              <el-switch v-model="settings.cache_enabled" />
            </label>
            <div>
              <span class="field-label">嵌入模型（语义层）</span>
              <el-input
                v-model="settings.cache_embedding_model"
                placeholder="留空 = 仅精确匹配层"
              />
              <p class="field-tip">填写渠道中的 Embedding 模型名以启用语义相似命中（阈值默认 0.95，保守）。</p>
            </div>
            <div>
              <span class="field-label">缓存 TTL（秒）</span>
              <el-input
                type="number"
                :min="60"
                :model-value="settings.cache_ttl_secs"
                @update:model-value="(v) => setNum('cache_ttl_secs', v, 60)"
              />
              <p class="field-tip">默认 86400（24 小时），过期自动不命中并由后台清理。</p>
            </div>
            <div>
              <span class="field-label">手动清空缓存</span>
              <el-button @click="handleClearSemanticCache">
                清空全部缓存条目
              </el-button>
            </div>
          </div>
        </div>

        <div>
          <h3 class="section-title">路由设置</h3>
          <div class="switch-grid-3">
            <label class="switch-card">
              <span class="switch-label">
                Auth 账号优先
                <el-tooltip
                  content="开启后，支持该模型的 Auth 账号会优先于普通渠道；若同时开启同协议优先，则同协议 Auth 账号最优先。"
                  placement="top"
                >
                  <HelpCircle :size="14" class="help-icon" />
                </el-tooltip>
              </span>
              <el-switch v-model="settings.routing_prefer_auth_accounts" />
            </label>
            <label class="switch-card">
              <span class="switch-label">
                同协议优先
                <el-tooltip
                  content="开启后，优先选择无需协议转换的候选；没有同协议候选时再使用跨协议转换候选。"
                  placement="top"
                >
                  <HelpCircle :size="14" class="help-icon" />
                </el-tooltip>
              </span>
              <el-switch v-model="settings.routing_prefer_same_protocol" />
            </label>
          </div>
        </div>
      </div>

      <!-- ══ 界面设置 ══ -->
      <div v-else-if="activeTab === 'appearance'" class="settings-card">
        <div class="card-head">
          <div class="card-icon"><Palette :size="18" /></div>
          <div>
            <h2 class="card-title">界面设置</h2>
            <p class="card-sub">外观与语言偏好</p>
          </div>
        </div>
        <div class="field-grid-2">
          <div>
            <span class="field-label">主题</span>
            <el-select v-model="settings.ui_theme">
              <el-option value="dark" label="深色" />
              <el-option value="light" label="浅色" />
              <el-option value="system" label="跟随系统" />
            </el-select>
          </div>
          <div>
            <span class="field-label">语言</span>
            <el-select v-model="settings.ui_language">
              <el-option value="zh-CN" label="简体中文" />
              <el-option value="en" label="English" />
            </el-select>
          </div>
        </div>
      </div>

      <!-- ══ 重试策略 ══ -->
      <div v-else-if="activeTab === 'retry'" class="settings-card">
        <div class="card-head">
          <div class="card-icon"><RefreshCw :size="18" /></div>
          <div>
            <h2 class="card-title">重试策略</h2>
            <p class="card-sub">请求失败后的自动恢复行为</p>
          </div>
        </div>
        <div class="retry-row">
          <label class="switch-card">
            <span class="switch-label">启用自动重试</span>
            <el-switch v-model="settings.retry_enabled" />
          </label>
          <div v-if="settings.retry_enabled">
            <span class="field-label">重试次数</span>
            <el-input
              type="number"
              :min="0"
              :model-value="settings.retry_times"
              @update:model-value="(v) => settings && (settings.retry_times = Math.max(0, parseInt(String(v)) || 0))"
            />
          </div>
        </div>
      </div>

      <!-- ══ OCR ══ -->
      <div v-else-if="activeTab === 'ocr'" class="settings-card">
        <div class="card-head">
          <div class="card-icon"><ScanText :size="18" /></div>
          <div>
            <h2 class="card-title">LLM OCR</h2>
            <p class="card-sub">识别知识库中的扫描版 PDF（无文字层），逐页渲染后调用视觉模型转录为文本</p>
          </div>
        </div>

        <label class="switch-card tall">
          <span class="switch-label">
            启用 LLM OCR
            <span class="field-tip">识别扫描版 PDF 会调用配置的视觉模型，产生 API 费用</span>
          </span>
          <el-switch v-model="settings.ocr_enabled" />
        </label>

        <!-- 关闭总开关时，以下配置项整体置灰 -->
        <div class="ocr-config" :class="{ muted: !settings.ocr_enabled }">
          <div class="field-grid-3">
            <div>
              <span class="field-label">页数上限</span>
              <el-input
                type="number"
                :min="1"
                :disabled="!settings.ocr_enabled"
                :model-value="settings.ocr_max_pages"
                @update:model-value="(v) => setNum('ocr_max_pages', v, 200)"
              />
              <p class="field-tip">单文档超过该页数将跳过 OCR，默认 200</p>
            </div>
            <div>
              <span class="field-label">并发数</span>
              <el-input
                type="number"
                :min="1"
                :max="4"
                :disabled="!settings.ocr_enabled"
                :model-value="settings.ocr_concurrency"
                @update:model-value="(v) => setNum('ocr_concurrency', v, 2)"
              />
              <p class="field-tip">同时识别的页数，范围 1–4，默认 2</p>
            </div>
            <div>
              <span class="field-label">渲染 DPI</span>
              <el-input
                type="number"
                :min="150"
                :max="300"
                :step="10"
                :disabled="!settings.ocr_enabled"
                :model-value="settings.ocr_dpi"
                @update:model-value="(v) => setNum('ocr_dpi', v, 200)"
              />
              <p class="field-tip">页面渲染精度，范围 150–300，默认 200</p>
            </div>
          </div>

          <div class="switch-card cache-row">
            <span class="switch-label">
              OCR 缓存
              <span class="cache-info">
                {{ ocrCacheInfo ? `占用 ${formatBytes(ocrCacheInfo.total_bytes)} · ${ocrCacheInfo.doc_count} 个文档` : "占用信息加载中..." }}
              </span>
            </span>
            <el-button size="small" :disabled="!settings.ocr_enabled" @click="handleClearOcrCache">
              <Trash2 :size="13" /> 清空缓存
            </el-button>
          </div>
        </div>

        <p class="field-tip">
          关闭总开关后，所有 PDF（含扫描件）按原有逻辑解析入库，不做扫描判定、不产生 LLM 调用；已生成的 OCR 缓存保留，重新开启后仍可命中。OCR 视觉模型在各知识库的设置中单独配置。
        </p>
      </div>

      <!-- Web 管理面板专属：登录账号/密码（桌面端不渲染） -->
      <PanelSettingsSection v-else-if="activeTab === 'panel' && isWebRuntime()" />
    </template>
  </div>
</template>

<style scoped lang="scss">
.settings-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.settings-head {
  position: sticky;
  top: 0;
  z-index: 30;
  margin: -20px -24px 0;
  padding: 20px 24px 0;
  background: color-mix(in srgb, var(--app-bg) 92%, transparent);
  backdrop-filter: blur(8px);
}
.page-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.page-subtitle {
  margin: 2px 0 0;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}
.tab-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

// 卡片容器
.settings-card {
  background: var(--app-surface);
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  padding: 20px;
  box-shadow: var(--app-card-shadow);
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.card-head {
  display: flex;
  align-items: center;
  gap: 12px;
}
.card-icon {
  display: flex;
  border-radius: 10px;
  background: var(--el-fill-color-light);
  padding: 10px;
  color: var(--el-color-primary);
}
.card-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.card-sub {
  margin: 2px 0 0;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

// 开关卡片
.switch-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border-radius: 10px;
  background: var(--el-fill-color-lighter);
  padding: 12px 16px;
  cursor: pointer;
  &.tall { align-items: flex-start; }
}
.switch-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  color: var(--el-text-color-primary);
}
.switch-strong {
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.sub-switch-grid,
.switch-grid-3 {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
}

// 字段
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
  line-height: 1.6;
  color: var(--el-text-color-secondary);
  &.block { margin: 0 0 12px; }
}
.field-grid-2 {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 16px;
  align-items: start;
}
.field-grid-3 {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 16px;
}
.num-pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}
.section-title {
  margin: 0 0 12px;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
}
.help-icon {
  color: var(--el-text-color-secondary);
  cursor: help;
}

// 状态块
.state-block {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 80px 0;
  font-size: 14px;
  color: var(--el-text-color-secondary);
  &.loading { padding: 40px 0; }
}
.state-icon { color: var(--el-color-danger-light-5); }

// ── 安全审计 ──
.security-mode-row {
  display: grid;
  grid-template-columns: minmax(220px, 1fr) 2.5fr;
  gap: 16px;
  align-items: start;
  @media (max-width: 900px) {
    grid-template-columns: 1fr;
  }
}
.mode-field {
  .field-label { margin-bottom: 8px; }
}

// 规则列表
.rules-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 20px;
  @media (min-width: 1280px) {
    grid-template-columns: 1fr 1fr;
  }
}
.rules-col {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.rules-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.rules-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.rule-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.rule-item {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 10px 12px;
  font-size: 12px;
  transition: opacity 0.2s ease;
  &.off { opacity: 0.6; }
}
.rule-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.rule-category {
  flex-shrink: 0;
  min-width: 56px;
  color: var(--el-text-color-secondary);
  &.narrow { min-width: 48px; }
}
.rule-main {
  min-width: 0;
  flex: 1;
}
.rule-name {
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.rule-desc {
  margin-left: 8px;
  color: var(--el-text-color-secondary);
  &.hidden-md {
    @media (max-width: 768px) { display: none; }
  }
}
.rule-pattern {
  font-family: ui-monospace, monospace;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--el-text-color-primary);
}
.rule-id {
  margin-left: auto;
  font-family: ui-monospace, monospace;
  font-size: 10px;
  color: var(--el-text-color-placeholder);
}
.rule-edit {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.rule-edit-row {
  display: flex;
  align-items: center;
  gap: 8px;
  .sev-select { width: 110px; flex-shrink: 0; }
  .title-input { flex: 1; min-width: 0; }
}
.icon-btn {
  flex-shrink: 0;
  border: none;
  background: none;
  padding: 4px;
  cursor: pointer;
  color: var(--el-text-color-placeholder);
  transition: color 0.15s ease;
  &:hover { color: var(--el-color-primary); }
  &.danger:hover { color: var(--el-color-danger); }
}

// 严重程度徽章
.sev-badge {
  flex-shrink: 0;
  border-radius: 999px;
  padding: 1px 8px;
  font-size: 10px;
  font-weight: 500;
  &.sev-critical {
    background: var(--el-color-danger);
    color: #fff;
  }
  &.sev-high {
    background: var(--el-color-danger-light-9);
    color: var(--el-color-danger);
  }
  &.sev-medium {
    background: var(--el-color-warning-light-9);
    color: var(--el-color-warning);
  }
  &.sev-low {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
  }
  &.sev-info {
    background: var(--el-fill-color);
    color: var(--el-text-color-secondary);
  }
}
.type-badge {
  flex-shrink: 0;
  border-radius: 999px;
  padding: 1px 8px;
  font-size: 10px;
  font-weight: 500;
  &.black {
    background: var(--el-color-danger-light-9);
    color: var(--el-color-danger);
  }
  &.white {
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
  }
}

// 添加规则面板
.add-rule-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  border-radius: 12px;
  background: var(--el-fill-color-lighter);
  padding: 16px;
}
.add-rule-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 12px;
}
.mini-label {
  display: block;
  margin-bottom: 4px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}
.add-rule-actions {
  display: flex;
  gap: 8px;
}
.mono-input {
  :deep(.el-input__inner),
  :deep(textarea) {
    font-family: ui-monospace, monospace;
  }
}

// ── 服务配置 ──
.server-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 16px;
  align-items: end;
}
.align-end {
  display: flex;
  align-items: flex-end;
  .full { width: 100%; }
}
.proxy-block {
  border-top: 1px solid var(--el-border-color-lighter);
  padding-top: 20px;
}
.proxy-candidates {
  margin-top: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.proxy-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  text-align: left;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 10px 16px;
  font-size: 13px;
  cursor: pointer;
  transition: border-color 0.15s ease;
  &:hover { border-color: var(--el-color-primary-light-5); }
}
.proxy-meta {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  .ok { color: var(--el-color-success); }
  .checked { color: var(--el-color-primary); }
}
.mono { font-family: ui-monospace, monospace; font-size: 12px; }

// ── 重试 / OCR ──
.retry-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 16px;
  align-items: end;
}
.ocr-config {
  display: flex;
  flex-direction: column;
  gap: 20px;
  &.muted {
    opacity: 0.5;
    pointer-events: none;
  }
}
.cache-row {
  cursor: default;
}
.cache-info {
  margin-left: 8px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.spin {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  to { transform: rotate(360deg); }
}

// el-tabs 视觉微调：与吸顶头部融合
.settings-tabs {
  :deep(.el-tabs__header) {
    margin-bottom: 0;
  }
  :deep(.el-tabs__nav-wrap::after) {
    height: 1px;
  }
}
</style>
