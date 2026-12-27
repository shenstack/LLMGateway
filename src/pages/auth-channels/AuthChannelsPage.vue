<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { h } from "vue";
import { ElMessageBox } from "element-plus";
import {
  ChevronDown, CircleAlert, FileJson, KeyRound, LayoutGrid, List,
  Loader2, RefreshCw, Upload, X,
} from "lucide-vue-next";
import { authApi } from "../../lib/api";
import { downloadTextFile, isWebRuntime, pickFileAsText } from "../../lib/web";
import type { AuthAccount, AuthMutationResult, AuthProviderInfo } from "../../types";
import AccountCard from "../../components/auth/AccountCard.vue";
import AccountList from "../../components/auth/AccountList.vue";
import EditModal from "../../components/auth/EditModal.vue";
import type { AuthEditInput } from "../../components/auth/authEditInput";
import LoginModal from "../../components/auth/LoginModal.vue";
import ModelSyncModal from "../../components/auth/ModelSyncModal.vue";
import ProviderPills from "../../components/auth/ProviderPills.vue";
import ChannelTabs from "../../components/layout/ChannelTabs.vue";
import ResetCreditDialog from "../../components/auth/ResetCreditDialog.vue";

/// 与后端 `AuthFileFormat` 对齐的导入格式。sub2api 为多账号批量导入。
type ImportFormat = "codex" | "sub2api" | "cpa";

const CODEX_IMPORT_OPTIONS: Array<{ format: ImportFormat; label: string; description: string }> = [
  { format: "codex", label: "Codex auth.json", description: "~/.codex/auth.json（单账号）" },
  { format: "sub2api", label: "sub2api.json", description: "批量导入其中 openai 平台账号" },
  { format: "cpa", label: "cpa.json", description: "CLIProxyAPI 认证文件（type: codex）" },
];

function optionLabel(format: ImportFormat) {
  return CODEX_IMPORT_OPTIONS.find((option) => option.format === format)?.label ?? "凭据文件";
}

function importAccountLabel(account: AuthAccount) {
  return account.email || account.label || account.account_id;
}

function importSuccessMessage(result: AuthMutationResult, fallback: string) {
  const imported = result.imported_accounts ?? [result.account];
  if (imported.length <= 1) return result.notice || fallback;
  const labels = imported.map(importAccountLabel).join("、");
  return `${result.notice || `成功导入 ${imported.length} 个账号。`} 导入账号：${labels}`;
}

function exportFileName(account: AuthAccount) {
  const base = (account.label || account.email || account.account_id || "codex-auth")
    .replace(/[\\/:*?"<>|]/g, "-")
    .trim();
  return `${base || "codex-auth"}.json`;
}

function providerMark(provider: AuthProviderInfo) {
  if (provider.id === "kimi" || provider.iconKey === "moonshot") return "☾";
  if (provider.id === "gemini" || provider.iconKey === "google") return "G";
  if (provider.id === "grok" || provider.iconKey === "grok") return "✦";
  if (provider.id === "workbuddy" || provider.iconKey === "workbuddy") return "W";
  if (provider.id === "qoder" || provider.iconKey === "qoder") return "Q";
  return "⌘";
}

function providerHint(provider: AuthProviderInfo) {
  return provider.id === "kimi"
    ? "设备码授权：在浏览器确认后返回。"
    : provider.id === "gemini"
      ? "通过 Antigravity OAuth 完成 Google 授权；旧 Gemini CLI 凭据需重新登录"
      : provider.id === "grok"
        ? "设备码授权：在浏览器确认后返回。"
        : provider.id === "workbuddy"
          ? "打开 WorkBuddy 登录页，在浏览器确认授权后返回。"
          : provider.id === "qoder"
            ? "设备码授权：在浏览器完成 Qoder 登录后返回；也可导入 pt- 个人令牌。"
            : "浏览器 OAuth 登录（PKCE）或从本机 ~/.codex/auth.json 导入";
}

// ── 状态 ──
const accounts = ref<AuthAccount[]>([]);
const providers = ref<AuthProviderInfo[]>([]);
const selectedProvider = ref<string>("codex");
const loading = ref(true);
const pendingId = ref<string | null>(null);
const quotaPendingIds = ref(new Set<string>());
const batchQuotaRefreshing = ref(false);
const viewMode = ref<"list" | "card">((() => {
  try {
    return localStorage.getItem("waliapi:auth-channel-view") === "card" ? "card" : "list";
  } catch {
    return "list";
  }
})());
const showLogin = ref(false);
const reloginAccount = ref<AuthAccount | null>(null);
const editAccount = ref<AuthAccount | null>(null);
const syncAccount = ref<AuthAccount | null>(null);
const notice = ref<{ kind: "success" | "error" | "warning"; message: string } | null>(null);
const channelTabRefreshKey = ref(0);
const resetAccount = ref<AuthAccount | null>(null);

let providersDisposed = false;
onMounted(() => {
  authApi
    .providersList()
    .then((list) => {
      if (!providersDisposed) providers.value = list;
    })
    .catch(() => {});
});
onBeforeUnmount(() => {
  providersDisposed = true;
});

// 各 provider 的账号数量徽标：按全量账号列表统计（不含已删除账号）
const providerCounts = computed(() => {
  const counts: Record<string, number> = {};
  for (const account of accounts.value) counts[account.provider] = (counts[account.provider] ?? 0) + 1;
  return counts;
});

const activeProvider = computed<AuthProviderInfo>(() =>
  providers.value.find((p) => p.id === selectedProvider.value) ?? {
    id: selectedProvider.value,
    displayName:
      selectedProvider.value === "kimi"
        ? "Kimi Code"
        : selectedProvider.value === "gemini"
          ? "Antigravity"
          : selectedProvider.value === "grok"
            ? "Grok"
            : selectedProvider.value === "workbuddy"
              ? "WorkBuddy"
              : selectedProvider.value === "qoder"
                ? "Qoder"
                : "Codex",
    iconKey:
      selectedProvider.value === "kimi"
        ? "moonshot"
        : selectedProvider.value === "gemini"
          ? "google"
          : selectedProvider.value === "grok"
            ? "grok"
            : selectedProvider.value === "workbuddy"
              ? "workbuddy"
              : selectedProvider.value === "qoder"
                ? "qoder"
                : "codex",
    loginMode:
      selectedProvider.value === "kimi" ||
      selectedProvider.value === "grok" ||
      selectedProvider.value === "workbuddy" ||
      selectedProvider.value === "qoder"
        ? "device_code"
        : "browser_callback",
    loginMethods:
      selectedProvider.value === "kimi" ||
      selectedProvider.value === "grok" ||
      selectedProvider.value === "workbuddy" ||
      selectedProvider.value === "qoder"
        ? ["device_code" as const]
        : selectedProvider.value === "gemini"
          ? ["browser_callback" as const]
          : ["browser_callback" as const, "device_code" as const],
    supportsImport: selectedProvider.value === "codex" || selectedProvider.value === "qoder",
    supportsExport: selectedProvider.value === "codex",
    supportsQuota: selectedProvider.value === "codex" || selectedProvider.value === "gemini",
  },
);

// The pill selects which provider's accounts are shown.  `load()` re-fetches
// the full list after every mutation, so a newly added account of the
// currently selected provider appears here (kimi-auth.md §Verification:
// "Provider filter 不隐藏新增账号后的刷新结果").
const visibleAccounts = computed(() =>
  accounts.value
    .filter((a) => a.provider === selectedProvider.value)
    .map((account, index) => ({ account, index }))
    .sort((a, b) => {
      const availability = (account: AuthAccount) =>
        account.status !== "invalid" && !account.disabled && !account.quota?.exceeded ? 1 : 0;
      return (
        availability(b.account) - availability(a.account) ||
        b.account.priority - a.account.priority ||
        b.account.weight - a.account.weight ||
        a.index - b.index
      );
    })
    .map(({ account }) => account),
);

async function load(showLoading = true) {
  if (showLoading) loading.value = true;
  try {
    accounts.value = await authApi.accountsList();
  } catch {
    notice.value = { kind: "error", message: "Auth 账号加载失败，请检查本地服务后重试。" };
  } finally {
    if (showLoading) loading.value = false;
  }
}

onMounted(() => {
  void load();
});

async function runFor(id: string, success: string, work: () => Promise<void>) {
  pendingId.value = id;
  try {
    await work();
    notice.value = { kind: "success", message: success };
    await load(false);
  } catch {
    notice.value = { kind: "error", message: "操作失败，请稍后重试。" };
  } finally {
    pendingId.value = null;
  }
}

async function refreshQuota(id: string) {
  quotaPendingIds.value = new Set(quotaPendingIds.value).add(id);
  try {
    await authApi.refreshQuota(id);
    notice.value = { kind: "success", message: "额度刷新完成。" };
    await load(false);
  } catch {
    notice.value = { kind: "error", message: "额度刷新失败，已保留上次额度数据。" };
  } finally {
    const next = new Set(quotaPendingIds.value);
    next.delete(id);
    quotaPendingIds.value = next;
  }
}

async function refreshVisibleQuotas() {
  const eligible = visibleAccounts.value.filter(
    (account) => activeProvider.value.supportsQuota && account.status !== "invalid" && !account.disabled,
  );
  if (eligible.length === 0 || batchQuotaRefreshing.value) return;
  batchQuotaRefreshing.value = true;
  quotaPendingIds.value = new Set(eligible.map((account) => account.id));
  try {
    const results = await Promise.allSettled(eligible.map((account) => authApi.refreshQuota(account.id)));
    await load(false);
    const succeeded = results.filter((result) => result.status === "fulfilled").length;
    const failed = results.length - succeeded;
    notice.value = {
      kind: failed === 0 ? "success" : "warning",
      message:
        failed === 0
          ? `额度刷新完成，${succeeded} 个账号已更新。`
          : `额度刷新完成，${succeeded} 个成功，${failed} 个失败。`,
    };
  } catch {
    notice.value = { kind: "error", message: "额度刷新失败，已保留上次额度数据。" };
  } finally {
    quotaPendingIds.value = new Set();
    batchQuotaRefreshing.value = false;
  }
}

function setAuthViewMode(mode: "list" | "card") {
  viewMode.value = mode;
  try {
    localStorage.setItem("waliapi:auth-channel-view", mode);
  } catch {
    /* 存储不可用时忽略 */
  }
}

async function handleReorder(orderedIds: string[]) {
  // 乐观更新本地顺序
  const next = orderedIds
    .map((id) => accounts.value.find((a) => a.id === id))
    .filter((a): a is AuthAccount => !!a);
  accounts.value = next;
  try {
    await authApi.reorder(orderedIds);
  } catch {
    notice.value = { kind: "error", message: "排序保存失败，已恢复原有顺序。" };
    await load(false);
  }
}

// 映射对快捷开启/关闭（迁移 042）：乐观更新 + 即时保存，失败回滚
async function handleToggleMapping(account: AuthAccount, name: string, target: string, currentlyOff: boolean) {
  const current = account.model_mapping_disabled ?? [];
  const next = currentlyOff
    ? current.filter((d) => !(d[0] === name && d[1] === target))
    : [...current.filter((d) => !(d[0] === name && d[1] === target)), [name, target]];
  accounts.value = accounts.value.map((a) => (a.id === account.id ? { ...a, model_mapping_disabled: next } : a));
  try {
    await authApi.updateMappingDisabled(account.id, next);
  } catch {
    accounts.value = accounts.value.map((a) =>
      a.id === account.id ? { ...a, model_mapping_disabled: current } : a,
    );
    notice.value = { kind: "error", message: "切换映射状态失败，已恢复原状。" };
  }
}

function completeLogin(result: AuthMutationResult) {
  showLogin.value = false;
  reloginAccount.value = null;
  const displayName = activeProvider.value.displayName;
  notice.value = result.warning
    ? { kind: "warning", message: "账号已保存但暂不参与路由：模型同步失败。" }
    : { kind: "success", message: `${displayName} 账号登录完成。` };
  void load(false);
}

async function importAuth(format: ImportFormat) {
  // Web 版：浏览器文件选择器读取内容后按内容导入
  if (isWebRuntime()) {
    const content = await pickFileAsText(".json,application/json");
    if (content === null) return; // 用户取消 → 静默 no-op
    pendingId.value = "import";
    notice.value = { kind: "success", message: "正在导入 …" };
    try {
      const result = await authApi.loginImportContent(selectedProvider.value, content, format);
      notice.value = result.warning
        ? { kind: "warning", message: "账号已保存但暂不参与路由：模型同步失败。" }
        : { kind: "success", message: importSuccessMessage(result, "已导入账号。") };
      await load(false);
      channelTabRefreshKey.value += 1;
    } catch {
      notice.value = { kind: "error", message: `导入失败，请确认所选文件是有效的${optionLabel(format)}。` };
    } finally {
      pendingId.value = null;
    }
    return;
  }
  let path: string | null = null;
  try {
    const { open } = await import("@tauri-apps/plugin-dialog");
    let defaultPath: string | undefined;
    if (format === "codex") {
      try {
        defaultPath = await authApi.defaultImportPath("codex");
      } catch {
        // 默认路径解析失败(无 home)时回退为不带 defaultPath 弹框,仍可手动选文件
      }
    }
    const fileLabel = optionLabel(format);
    path = await open({
      title: format === "codex" ? "选择 Codex auth.json 文件" : `选择 ${fileLabel} 文件`,
      filters: [{ name: fileLabel, extensions: ["json"] }],
      multiple: false,
      defaultPath,
    });
  } catch {
    // 对话框不可用,忽略(保持旧行为直接读默认路径)
  }
  if (path === null) return; // 用户取消 → 静默 no-op
  const label = path; // 实际选中路径
  pendingId.value = "import";
  notice.value = { kind: "success", message: `正在读取 ${label} …` };
  try {
    const result = await authApi.loginImport(selectedProvider.value, path, format);
    notice.value = result.warning
      ? { kind: "warning", message: "账号已保存但暂不参与路由：模型同步失败。" }
      : { kind: "success", message: importSuccessMessage(result, `已从 ${label} 导入账号。`) };
    await load(false);
    channelTabRefreshKey.value += 1;
  } catch {
    notice.value = { kind: "error", message: `导入失败，请确认所选文件是有效的${optionLabel(format)}。` };
  } finally {
    pendingId.value = null;
  }
}

async function exportAuth(account: AuthAccount) {
  // Web 版：后端返回文件内容，浏览器直接下载
  if (isWebRuntime()) {
    pendingId.value = account.id;
    try {
      const content = await authApi.exportJsonContent(account.id);
      downloadTextFile(content, exportFileName(account));
      notice.value = { kind: "success", message: "已导出 auth.json。" };
    } catch {
      notice.value = { kind: "error", message: "导出失败，请稍后重试。" };
    } finally {
      pendingId.value = null;
    }
    return;
  }
  let path: string | null = null;
  try {
    const { save } = await import("@tauri-apps/plugin-dialog");
    path = await save({
      title: "导出 Codex auth JSON",
      filters: [{ name: "Codex auth JSON", extensions: ["json"] }],
      defaultPath: exportFileName(account),
    });
  } catch {
    notice.value = { kind: "error", message: "无法打开保存位置选择器，请稍后重试。" };
    return;
  }
  if (path === null) return;
  pendingId.value = account.id;
  try {
    const result = await authApi.exportJson(account.id, path);
    const backup = result.backup_path ? `；已备份原文件：${result.backup_path}` : "";
    notice.value = { kind: "success", message: `已导出到 ${result.path}${backup}` };
    await load(false);
  } catch {
    notice.value = { kind: "error", message: "导出失败，请稍后重试。" };
  } finally {
    pendingId.value = null;
  }
}

async function onDelete(account: AuthAccount) {
  try {
    await ElMessageBox.confirm(
      h("div", { class: "auth-delete-confirm" }, [
        h("p", { class: "target" }, account.label),
        h("p", { class: "desc" }, "是否删除该账号？删除后此账号不再参与路由。仅从本应用移除，不影响对应 CLI 的登录态。"),
      ]),
      "删除 Auth 账号",
      { type: "warning", confirmButtonText: "确认删除", cancelButtonText: "取消" },
    );
  } catch {
    return; // 用户取消
  }
  pendingId.value = account.id;
  try {
    await authApi.logout(account.id);
    notice.value = { kind: "success", message: "账号已删除。" };
    await load(false);
  } catch {
    notice.value = { kind: "error", message: "操作失败，请稍后重试。" };
  } finally {
    pendingId.value = null;
  }
}

function openLogin(account: AuthAccount | null) {
  reloginAccount.value = account;
  if (account) selectedProvider.value = account.provider;
  showLogin.value = true;
}

async function onEditSave(input: AuthEditInput) {
  await runFor(input.id, "账号配置已保存。", () => authApi.update(input).then(() => undefined));
  editAccount.value = null;
}

const allQuotaPendingOrUnavailable = () =>
  visibleAccounts.value.every((account) => account.status === "invalid" || account.disabled);
</script>

<template>
  <div class="page-shell auth-page">
    <!-- 吸顶头部 -->
    <div class="auth-head">
      <div class="head-row">
        <div>
          <h1 class="page-title">渠道管理</h1>
          <p class="page-subtitle">登录各厂商订阅账号，作为上游路由候选</p>
        </div>
        <div class="head-actions">
          <el-button type="primary" :disabled="pendingId === 'import'" @click="openLogin(null)">
            <KeyRound :size="16" />登录账号
          </el-button>
          <el-dropdown
            v-if="activeProvider.supportsImport"
            trigger="click"
            @command="(format) => importAuth(format as ImportFormat)"
          >
            <el-button :loading="pendingId === 'import'">
              <Upload v-if="pendingId !== 'import'" :size="16" />导入<ChevronDown :size="14" class="chev" />
            </el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item v-for="option in CODEX_IMPORT_OPTIONS" :key="option.format" :command="option.format">
                  <div class="import-option">
                    <span class="opt-label"><FileJson :size="15" />{{ option.label }}</span>
                    <span class="opt-desc">{{ option.description }}</span>
                  </div>
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </div>
      <ChannelTabs :refresh-key="channelTabRefreshKey" />
    </div>

    <!-- 提示横幅 -->
    <div v-if="notice" class="notice" :class="notice.kind" role="status">
      <span>{{ notice.message }}</span>
      <button type="button" aria-label="关闭提示" @click="notice = null"><X /></button>
    </div>

    <ProviderPills :selected="selectedProvider" @select="(id) => (selectedProvider = id)" :counts="providerCounts" />

    <!-- 工具行 -->
    <div class="toolbar">
      <p class="toolbar-hint">登录后作为路由候选并消耗订阅额度；开启 Auth 账号优先后，将优先使用。</p>
      <div class="toolbar-actions">
        <el-button
          v-if="activeProvider.supportsQuota"
          :loading="batchQuotaRefreshing"
          :disabled="allQuotaPendingOrUnavailable()"
          @click="refreshVisibleQuotas"
        >
          <RefreshCw v-if="!batchQuotaRefreshing" :size="16" />
          {{ batchQuotaRefreshing ? `刷新额度 ${quotaPendingIds.size}/${visibleAccounts.length}` : "刷新全部额度" }}
        </el-button>
        <div class="view-switch" aria-label="账号视图切换">
          <button
            type="button"
            class="view-btn"
            :class="{ active: viewMode === 'list' }"
            title="列表视图"
            aria-label="列表视图"
            :aria-pressed="viewMode === 'list'"
            @click="setAuthViewMode('list')"
          >
            <List :size="16" />
          </button>
          <button
            type="button"
            class="view-btn"
            :class="{ active: viewMode === 'card' }"
            title="卡片视图"
            aria-label="卡片视图"
            :aria-pressed="viewMode === 'card'"
            @click="setAuthViewMode('card')"
          >
            <LayoutGrid :size="16" />
          </button>
        </div>
      </div>
    </div>

    <!-- 风险提示 -->
    <div class="risk">
      <CircleAlert class="risk-icon" :size="16" />
      <p>⚠️ 风险提示：此提供商使用的订阅 / OAuth 会话未获官方授权用于代理 / 路由器使用。账户可能被限制或封禁。使用风险自负。</p>
    </div>

    <!-- 内容区 -->
    <div v-if="loading" class="loading"><Loader2 :size="18" class="spin" />加载 Auth 账号…</div>
    <section
      v-else-if="visibleAccounts.length === 0"
      class="empty-slot"
    >
      <div class="slot-mark">{{ providerMark(activeProvider) }}</div>
      <h2 class="slot-title">＋ 登录 {{ activeProvider.displayName }} 账号</h2>
      <p class="slot-hint">{{ providerHint(activeProvider) }}</p>
      <div class="slot-actions">
        <el-button type="primary" :disabled="pendingId === 'import'" @click="openLogin(null)">
          <KeyRound :size="16" />登录
        </el-button>
        <el-dropdown
          v-if="activeProvider.supportsImport"
          trigger="click"
          @command="(format) => importAuth(format as ImportFormat)"
        >
          <el-button :loading="pendingId === 'import'">
            <Upload v-if="pendingId !== 'import'" :size="16" />导入<ChevronDown :size="14" class="chev" />
          </el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item v-for="option in CODEX_IMPORT_OPTIONS" :key="option.format" :command="option.format">
                <div class="import-option">
                  <span class="opt-label"><FileJson :size="15" />{{ option.label }}</span>
                  <span class="opt-desc">{{ option.description }}</span>
                </div>
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </div>
    </section>
    <AccountList
      v-else-if="viewMode === 'list'"
      :accounts="visibleAccounts"
      :pending-id="pendingId"
      :quota-pending-ids="[...quotaPendingIds]"
      :on-reorder="handleReorder"
      @edit="(a) => (editAccount = a)"
      @toggle="(a) => runFor(a.id, a.disabled ? '账号已启用。' : '账号已停用。', () => authApi.toggle(a.id, !a.disabled).then(() => undefined))"
      @remove="onDelete"
      @refresh="(a) => runFor(a.id, '令牌刷新完成。', () => authApi.refreshToken(a.id).then(() => undefined))"
      @refresh-quota="(a) => refreshQuota(a.id)"
      @sync="(a) => (syncAccount = a)"
      @export="exportAuth"
      @relogin="openLogin"
      @toggle-mapping="handleToggleMapping"
      @reset="(a) => (resetAccount = a)"
    />
    <div v-else class="card-grid">
      <AccountCard
        v-for="account in visibleAccounts"
        :key="account.id"
        :account="account"
        :pending="pendingId === account.id || quotaPendingIds.has(account.id)"
        :quota-pending="quotaPendingIds.has(account.id)"
        @edit="editAccount = account"
        @toggle="runFor(account.id, account.disabled ? '账号已启用。' : '账号已停用。', () => authApi.toggle(account.id, !account.disabled).then(() => undefined))"
        @remove="onDelete(account)"
        @refresh="runFor(account.id, '令牌刷新完成。', () => authApi.refreshToken(account.id).then(() => undefined))"
        @refresh-quota="refreshQuota(account.id)"
        @sync="syncAccount = account"
        @export="exportAuth(account)"
        @relogin="openLogin(account)"
        @toggle-mapping="(from, to, off) => handleToggleMapping(account, from, to, off)"
        @reset="resetAccount = account"
      />
    </div>

    <!-- 弹窗挂载 -->
    <ResetCreditDialog
      v-if="resetAccount"
      :account="resetAccount"
      :list-credits="authApi.listResetCredits"
      :consume-credit="authApi.consumeResetCredit"
      @close="resetAccount = null"
      @completed="load(false)"
    />
    <LoginModal
      v-if="showLogin"
      :provider="activeProvider"
      :replace-account-id="reloginAccount?.id"
      @close="showLogin = false; reloginAccount = null"
      @completed="completeLogin"
    />
    <EditModal
      v-if="editAccount"
      :account="editAccount"
      :pending="pendingId === editAccount.id"
      @close="editAccount = null"
      @save="onEditSave"
    />
    <ModelSyncModal
      v-if="syncAccount"
      :account="syncAccount"
      @close="syncAccount = null"
      @synced="() => { void load(false); notice = { kind: 'success', message: '模型同步完成。' }; }"
    />
  </div>
</template>

<style scoped lang="scss">
.auth-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.auth-head {
  position: sticky;
  top: 0;
  z-index: 30;
  margin: -20px -24px 0;
  padding: 12px 24px 0;
  background: color-mix(in srgb, var(--app-bg) 90%, transparent);
  backdrop-filter: blur(8px);
}
.head-row {
  display: flex;
  width: 100%;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 6px;
}
.page-subtitle {
  margin: 2px 0 0;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}
.head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  .chev { opacity: 0.6; }
}
.import-option {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 4px 0;
}
.opt-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.opt-desc {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

// 提示横幅
.notice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border-radius: 16px;
  border: 1px solid;
  padding: 12px 16px;
  font-size: 14px;
  button {
    display: flex;
    border: none;
    background: none;
    padding: 2px;
    cursor: pointer;
    color: inherit;
  }
  &.success {
    border-color: var(--el-color-success-light-5);
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
  }
  &.error {
    border-color: var(--el-color-danger-light-5);
    background: var(--el-color-danger-light-9);
    color: var(--el-color-danger);
  }
  &.warning {
    border-color: var(--el-color-warning-light-5);
    background: var(--el-color-warning-light-9);
    color: var(--el-color-warning);
  }
}

// 工具行
.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.toolbar-hint {
  margin: 0;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.view-switch {
  display: flex;
  align-items: center;
  border: 1px solid var(--el-border-color);
  border-radius: 12px;
  background: var(--app-surface);
  padding: 4px;
}
.view-btn {
  display: flex;
  border: none;
  background: none;
  border-radius: 8px;
  padding: 6px;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover { background: var(--el-fill-color); color: var(--el-text-color-primary); }
  &.active {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
  }
}

// 风险提示
.risk {
  display: flex;
  gap: 8px;
  border-radius: 16px;
  border: 1px solid var(--el-color-danger-light-5);
  background: var(--el-color-danger-light-9);
  padding: 12px 16px;
  font-size: 12px;
  line-height: 20px;
  color: var(--el-color-danger);
}
.risk-icon {
  margin-top: 2px;
  flex-shrink: 0;
}
.risk p { margin: 0; }

// 加载
.loading {
  display: flex;
  min-height: 256px;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}

// 空状态卡片
.empty-slot {
  display: flex;
  min-height: 320px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border-radius: 24px;
  border: 1px dashed var(--el-border-color);
  background: var(--el-fill-color-lighter);
  padding: 24px;
  text-align: center;
}
.slot-mark {
  display: flex;
  height: 48px;
  width: 48px;
  align-items: center;
  justify-content: center;
  border-radius: 16px;
  background: var(--el-color-success-light-9);
  font-size: 20px;
  font-weight: 700;
  color: var(--el-color-success);
}
.slot-title {
  margin: 16px 0 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.slot-hint {
  margin: 8px 0 0;
  max-width: 20rem;
  font-size: 14px;
  line-height: 24px;
  color: var(--el-text-color-secondary);
}
.slot-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-top: 20px;
  .chev { opacity: 0.6; }
}

// 卡片视图
.card-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 20px;
  @media (min-width: 1280px) { grid-template-columns: 1fr 1fr; }
}

.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>

<style lang="scss">
// ElMessageBox 自定义内容（非 scoped：弹窗挂 body 下）
.auth-delete-confirm {
  .target {
    margin: 0 0 4px;
    font-weight: 600;
    color: var(--el-text-color-primary);
  }
  .desc {
    margin: 0;
    font-size: 13px;
    line-height: 20px;
    color: var(--el-text-color-secondary);
  }
}
</style>
