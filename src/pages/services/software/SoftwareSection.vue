<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { ElMessageBox } from "element-plus";
import { Activity, AppWindow, CircleHelp, Link as LinkIcon, Plus, RefreshCw, Terminal } from "lucide-vue-next";
import { softwareApi, serverApi } from "../../../lib/api";
import type { SoftwareConnectorInfo, SoftwareInstance, SoftwareToolLog, SoftwareToolPreview } from "../../../types";
import { APPROVAL_OPTIONS, emptyEditor, type EditorState } from "./components/softwareShared";
import SoftwareInstancesPanel from "./components/SoftwareInstancesPanel.vue";
import SoftwareLogsPanel from "./components/SoftwareLogsPanel.vue";
import InstanceLogsModal from "./components/InstanceLogsModal.vue";
import SoftwareHelpModal from "./components/SoftwareHelpModal.vue";
import ConnectorPickerModal from "./components/ConnectorPickerModal.vue";
import ClihubModal from "./components/ClihubModal.vue";
import ScanAppsModal from "./components/ScanAppsModal.vue";
import SoftwareEditorModal from "./components/SoftwareEditorModal.vue";

// Link（软件对接）区块：实例列表 / 近期调用 / 接入与编辑弹窗，全部状态与 API 调用集中在此。
const viewTab = ref<"instances" | "logs">("instances");
const instances = ref<SoftwareInstance[]>([]);
const catalog = ref<SoftwareConnectorInfo[]>([]);
const logs = ref<SoftwareToolLog[]>([]);
const mcpUrl = ref("");
const editor = ref<EditorState | null>(null);
const error = ref("");
const busy = ref(false);
const expandedTools = ref<number | null>(null);
const toolPreviews = ref<Record<number, SoftwareToolPreview[]>>({});

// 接入方式选择弹窗
const pickOpen = ref(false);
// 使用帮助弹窗
const helpOpen = ref(false);
// 实例类型筛选 + 分页
const typeFilter = ref("all");
const page = ref(1);
// 日志分页
const logPage = ref(1);
const PAGE_SIZE = 6;
const LOG_PAGE_SIZE = 20;

// 本机扫描弹窗
const scanOpen = ref(false);
// CLI-Hub（CLI-Anything 社区）目录弹窗
const hubOpen = ref(false);
// 单实例调用日志弹窗
const instLog = ref<{ inst: SoftwareInstance; logs: SoftwareToolLog[] } | null>(null);

async function reload() {
  try {
    const [inst, cat, lg, status] = await Promise.all([
      softwareApi.getInstances(),
      softwareApi.getCatalog(),
      softwareApi.getLogs(undefined, 200),
      serverApi.getStatus().catch(() => null),
    ]);
    instances.value = inst;
    catalog.value = cat;
    logs.value = lg;
    logPage.value = 1;
    if (status?.running && status?.url) mcpUrl.value = `${status.url.replace(/\/$/, "")}/mcp`;
  } catch (e) {
    error.value = String(e);
  }
}

onMounted(() => {
  void reload();
});

// 类型筛选或数据刷新后回到第一页
watch([typeFilter, () => instances.value.length], () => {
  page.value = 1;
});

const connectorLabel = (id: string) => catalog.value.find((c) => c.id === id)?.label ?? id;
const connectorSample = (id: string) =>
  JSON.stringify(catalog.value.find((c) => c.id === id)?.sample_config ?? {}, null, 2);

function openCreate(connectorId: string) {
  error.value = "";
  editor.value = emptyEditor(connectorId, connectorSample(connectorId));
}

function openEdit(inst: SoftwareInstance) {
  error.value = "";
  editor.value = {
    id: inst.id,
    connectorId: inst.connector_id,
    name: inst.name,
    configText: JSON.stringify(inst.config, null, 2),
    approvalMode: inst.approval_mode,
    mcpEnabled: inst.mcp_enabled === 1,
  };
}

async function save() {
  if (!editor.value) return;
  error.value = "";
  let config: Record<string, unknown>;
  try {
    config = JSON.parse(editor.value.configText);
  } catch {
    error.value = "配置不是合法 JSON";
    return;
  }
  busy.value = true;
  try {
    if (editor.value.id === null) {
      await softwareApi.create({
        connector_id: editor.value.connectorId,
        name: editor.value.name,
        config,
        mcp_enabled: editor.value.mcpEnabled,
        approval_mode: editor.value.approvalMode,
      });
    } else {
      await softwareApi.update({
        id: editor.value.id,
        name: editor.value.name,
        config,
        mcp_enabled: editor.value.mcpEnabled,
        approval_mode: editor.value.approvalMode,
      });
    }
    editor.value = null;
    await reload();
  } catch (e) {
    error.value = String(e);
  } finally {
    busy.value = false;
  }
}

async function remove(inst: SoftwareInstance) {
  try {
    await ElMessageBox.confirm(
      `删除软件实例「${inst.name}」？其 MCP 工具将立即下线。`,
      "删除软件实例",
      { type: "warning", confirmButtonText: "确认删除", cancelButtonText: "取消" },
    );
  } catch {
    return; // 用户取消
  }
  await softwareApi.delete(inst.id).catch((e) => {
    error.value = String(e);
  });
  await reload();
}

async function toggleEnabled(inst: SoftwareInstance, v: boolean) {
  instances.value = instances.value.map((i) => (i.id === inst.id ? { ...i, enabled: v ? 1 : 0 } : i));
  await softwareApi.toggle(inst.id, v).catch((e) => {
    error.value = String(e);
  });
  await reload();
}

async function toggleMcp(inst: SoftwareInstance, v: boolean) {
  instances.value = instances.value.map((i) =>
    i.id === inst.id ? { ...i, mcp_enabled: v ? 1 : 0 } : i,
  );
  await softwareApi.update({ id: inst.id, mcp_enabled: v }).catch((e) => {
    error.value = String(e);
  });
  await reload();
}

async function changeApproval(inst: SoftwareInstance, mode: string) {
  instances.value = instances.value.map((i) => (i.id === inst.id ? { ...i, approval_mode: mode } : i));
  await softwareApi.update({ id: inst.id, approval_mode: mode }).catch((e) => {
    error.value = String(e);
  });
}

async function showTools(inst: SoftwareInstance) {
  if (expandedTools.value === inst.id) {
    expandedTools.value = null;
    return;
  }
  expandedTools.value = inst.id;
  if (!toolPreviews.value[inst.id]) {
    const tools = await softwareApi.getTools(inst.id).catch(() => []);
    toolPreviews.value = { ...toolPreviews.value, [inst.id]: tools };
  }
}

/** 打开单实例调用日志弹窗 */
async function showInstanceLogs(inst: SoftwareInstance) {
  instLog.value = { inst, logs: [] };
  const lg = await softwareApi.getLogs(inst.id, 50).catch(() => []);
  instLog.value = { inst, logs: lg };
}

// ── 弹窗联动（子组件只负责展示，状态流转统一在此处理）──────────────────────

/** 选择弹窗 → 打开 CLI-Hub 目录弹窗 */
function onPickClihub() {
  pickOpen.value = false;
  hubOpen.value = true;
}

/** 选择弹窗 → 进入新建配置 */
function onPickConnector(id: string) {
  pickOpen.value = false;
  openCreate(id);
}

/** 选择弹窗 → 打开本机扫描弹窗（挂载即开始扫描） */
function onPickScan() {
  pickOpen.value = false;
  scanOpen.value = true;
}

function onInstancesUpdated(list: SoftwareInstance[]) {
  instances.value = list;
}

function onSetError(msg: string) {
  error.value = msg;
}

function onEditorUpdate(next: EditorState) {
  editor.value = next;
}

function onTypeFilter(v: string) {
  typeFilter.value = v;
}

function onPage(p: number) {
  page.value = p;
}

function onLogPage(p: number) {
  logPage.value = p;
}

// 派生：类型筛选 + 分页（实例与日志各自独立分页）
const filteredInstances = computed(() =>
  typeFilter.value === "all"
    ? instances.value
    : instances.value.filter((i) => i.connector_id === typeFilter.value),
);
const totalPages = computed(() => Math.max(1, Math.ceil(filteredInstances.value.length / PAGE_SIZE)));
const currentPage = computed(() => Math.min(page.value, totalPages.value));
const pagedInstances = computed(() =>
  filteredInstances.value.slice((currentPage.value - 1) * PAGE_SIZE, currentPage.value * PAGE_SIZE),
);
const logTotalPages = computed(() => Math.max(1, Math.ceil(logs.value.length / LOG_PAGE_SIZE)));
const currentLogPage = computed(() => Math.min(logPage.value, logTotalPages.value));
const pagedLogs = computed(() =>
  logs.value.slice((currentLogPage.value - 1) * LOG_PAGE_SIZE, currentLogPage.value * LOG_PAGE_SIZE),
);
</script>

<template>
  <div class="software-section">
    <!-- Section 头 -->
    <div class="section-head">
      <div class="head-main">
        <h2 class="section-title">
          <LinkIcon :size="16" class="title-icon" /> Link 链接
          <button type="button" class="help-btn" title="怎么使用？" @click="helpOpen = true">
            <CircleHelp :size="14" />
          </button>
        </h2>
        <p class="section-desc">
          通过本机软件、HTTP、微信等多种连接器，把操作能力封装为 MCP 工具，AI Agent 连接 /mcp 即可操作
        </p>
      </div>
      <el-button @click="reload">
        <RefreshCw :size="14" /> 刷新
      </el-button>
      <el-button v-if="catalog.length > 0" type="primary" @click="pickOpen = true">
        <Plus :size="14" /> 接入软件
      </el-button>
    </div>

    <!-- Agent 连接端点 -->
    <div v-if="mcpUrl" class="mcp-banner">
      <Terminal :size="14" class="title-icon" />
      <span>Agent 连接端点</span>
      <code class="mcp-code">{{ mcpUrl }}</code>
      <span>（需 MCP Token 鉴权，工具名以 software__ 开头）</span>
    </div>

    <!-- 错误横幅 -->
    <div v-if="error" class="error-banner">{{ error }}</div>

    <!-- 双 Tab：已接入 / 近期调用 -->
    <div class="tab-bar">
      <button
        type="button"
        class="tab-btn"
        :class="{ active: viewTab === 'instances' }"
        @click="viewTab = 'instances'"
      >
        <AppWindow :size="15" />
        已接入
        <span class="tab-count">{{ instances.length }}</span>
      </button>
      <button
        type="button"
        class="tab-btn"
        :class="{ active: viewTab === 'logs' }"
        @click="viewTab = 'logs'"
      >
        <Activity :size="15" />
        近期调用
        <span v-if="logs.length > 0" class="tab-count">{{ logs.length }}</span>
      </button>
    </div>

    <!-- 已接入实例 -->
    <SoftwareInstancesPanel
      v-if="viewTab === 'instances'"
      :instances="instances"
      :filtered-instances="filteredInstances"
      :paged-instances="pagedInstances"
      :catalog="catalog"
      :type-filter="typeFilter"
      :page="currentPage"
      :total-pages="totalPages"
      :expanded-tools="expandedTools"
      :tool-previews="toolPreviews"
      :connector-label="connectorLabel"
      :approval-options="APPROVAL_OPTIONS"
      @update:type-filter="onTypeFilter"
      @update:page="onPage"
      @toggle-enabled="toggleEnabled"
      @toggle-mcp="toggleMcp"
      @change-approval="changeApproval"
      @show-tools="showTools"
      @show-logs="showInstanceLogs"
      @edit="openEdit"
      @remove="remove"
    />

    <!-- 近期调用 -->
    <SoftwareLogsPanel
      v-if="viewTab === 'logs'"
      :logs="logs"
      :paged-logs="pagedLogs"
      :page="currentLogPage"
      :total-pages="logTotalPages"
      @update:page="onLogPage"
    />

    <!-- 单实例调用日志弹窗 -->
    <InstanceLogsModal
      v-if="instLog"
      :inst="instLog.inst"
      :logs="instLog.logs"
      @close="instLog = null"
    />

    <!-- 使用帮助弹窗 -->
    <SoftwareHelpModal v-if="helpOpen" @close="helpOpen = false" />

    <!-- 接入方式选择弹窗 -->
    <ConnectorPickerModal
      v-if="pickOpen"
      :catalog="catalog"
      @close="pickOpen = false"
      @pick-clihub="onPickClihub"
      @pick-connector="onPickConnector"
      @scan="onPickScan"
    />

    <!-- CLI-Hub 社区目录弹窗 -->
    <ClihubModal
      v-if="hubOpen"
      @close="hubOpen = false"
      @instances-updated="onInstancesUpdated"
    />

    <!-- 扫描结果弹窗 -->
    <ScanAppsModal
      v-if="scanOpen"
      :instances="instances"
      :reload="reload"
      @close="scanOpen = false"
      @set-error="onSetError"
    />

    <!-- 新建/编辑弹窗 -->
    <SoftwareEditorModal
      v-if="editor"
      :editor="editor"
      :connector-label="connectorLabel(editor.connectorId)"
      :sample="connectorSample(editor.connectorId)"
      :busy="busy"
      :error="error"
      @update:editor="onEditorUpdate"
      @set-error="onSetError"
      @save="save"
      @cancel="editor = null"
    />
  </div>
</template>

<style scoped lang="scss">
.software-section {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  :deep(.el-button > span) {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
}
.head-main {
  min-width: 0;
  flex: 1;
}
.section-title {
  margin: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.title-icon {
  color: var(--el-color-primary);
}
.help-btn {
  display: flex;
  height: 20px;
  width: 20px;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 999px;
  background: none;
  padding: 0;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover {
    background: var(--el-fill-color-light);
    color: var(--el-color-primary);
  }
}
.section-desc {
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.mcp-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 12px 16px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.mcp-code {
  border-radius: 8px;
  background: var(--app-surface);
  padding: 2px 8px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  color: var(--el-text-color-regular);
}
.error-banner {
  border-radius: 16px;
  border: 1px solid var(--el-color-danger-light-5);
  background: var(--el-color-danger-light-9);
  padding: 12px 16px;
  font-size: 14px;
  color: var(--el-color-danger);
}
.tab-bar {
  display: flex;
  align-items: center;
  gap: 6px;
}
.tab-btn {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
  border-radius: 12px;
  border: 1px solid transparent;
  background: none;
  padding: 8px 12px;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
  &:hover {
    background: color-mix(in srgb, var(--app-surface) 70%, transparent);
    color: var(--el-text-color-primary);
  }
  &.active {
    border-color: var(--el-color-primary-light-8);
    background: var(--app-surface);
    color: var(--el-text-color-primary);
    box-shadow: 0 8px 18px rgba(15, 23, 42, 0.05);
  }
}
.tab-count {
  border-radius: 999px;
  background: var(--el-fill-color);
  padding: 2px 6px;
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  color: var(--el-text-color-secondary);
}
</style>
