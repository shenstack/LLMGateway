<script setup lang="ts">
import { h, onMounted, ref } from "vue";
import { ElMessageBox } from "element-plus";
import {
  Plus, Radio, Trash2, Zap, Edit, Download, Upload, Loader2, X, Activity, Clock,
  GripVertical, Eye, EyeOff, Copy, Check, AlertCircle, Terminal, ChevronDown,
} from "lucide-vue-next";
import { channelApi, importExportApi } from "../../lib/api";
import type { ChannelStats } from "../../lib/api";
import type { Channel } from "../../types";
import {
  getProtocolLabel, getChannelProviderLabel, formatTime, formatNumber, formatDuration,
} from "../../lib/constants";
import { downloadTextFile, isWebRuntime } from "../../lib/web";
import { writeClipboard } from "../../lib/runtime";
import { buildChannelCurl } from "../../lib/curl";
import ChannelForm from "./components/ChannelForm.vue";
import KeyStatusPill from "./components/KeyStatusPill.vue";
import ImportDialog from "../../components/ImportDialog.vue";
import MappingChips from "../../components/MappingChips.vue";
import ChannelTabs from "../../components/layout/ChannelTabs.vue";

const RING_C = 2 * Math.PI * 28;

const channels = ref<Channel[]>([]);
const channelStats = ref<Record<string, ChannelStats>>({});
const showForm = ref(false);
const editing = ref<Channel | null>(null);
const duplicating = ref(false);
const testing = ref<string | null>(null);
const testResult = ref<Record<string, { success: boolean; message: string; latency_ms: number }>>({});
const showImport = ref(false);
const exporting = ref(false);
const loadError = ref(false);
const actionError = ref<string | null>(null);
const draggedId = ref<string | null>(null);
const dragOverId = ref<string | null>(null);
const expandedId = ref<string | null>(null);
const showKeyMap = ref<Record<string, boolean>>({});
const fullKeyMap = ref<Record<string, string>>({});
const keyLoading = ref<string | null>(null);
const extraKeyVisibleMap = ref<Record<string, boolean>>({});
const extraKeyFullMap = ref<Record<string, string>>({});
const extraKeyLoading = ref<string | null>(null);
const copiedKey = ref<string | null>(null);
const copiedModel = ref<string | null>(null);
const copiedCurl = ref<string | null>(null);
const primaryKeyLoading = ref<string | null>(null);
const extraKeyToggleLoading = ref<string | null>(null);

function load() {
  channelApi.getAll().then((list) => { channels.value = list; }).catch(() => {});
  channelApi.getStats().then((stats) => {
    const map: Record<string, ChannelStats> = {};
    stats.forEach((s) => { map[s.channel_id] = s; });
    channelStats.value = map;
  }).catch(() => {});
  Promise.all([channelApi.getAll(), channelApi.getStats()])
    .then(() => { loadError.value = false; })
    .catch(() => { loadError.value = true; });
}

onMounted(() => { load(); });

async function handleExport() {
  // 导出内容包含全部渠道的明文 API 密钥（GAP-05）：误点即把密钥落盘到
  // 下载目录，先确认再执行。
  try {
    await ElMessageBox.confirm(
      "导出的 JSON 包含所有渠道的明文 API 密钥，请妥善保管。确定导出？",
      "导出渠道",
      { type: "warning", confirmButtonText: "确定导出", cancelButtonText: "取消" },
    );
  } catch {
    return;
  }
  exporting.value = true;
  try {
    const content = await importExportApi.exportChannels();
    const timestamp = new Date().toISOString().slice(0, 10);
    const filename = `waliapi-export-${timestamp}.json`;
    if (isWebRuntime()) {
      downloadTextFile(content, filename);
    } else {
      await importExportApi.saveExportFile(content, filename);
    }
  } catch (e) {
    console.error("Export failed:", e);
  }
  exporting.value = false;
}

async function handleTest(id: string) {
  testing.value = id;
  try {
    const result = await channelApi.test(id);
    testResult.value = { ...testResult.value, [id]: result };
  } catch (e) {
    testResult.value = { ...testResult.value, [id]: { success: false, message: String(e), latency_ms: 0 } };
  }
  testing.value = null;
}

async function confirmDelete(ch: Channel) {
  try {
    await ElMessageBox.confirm(
      h("div", { class: "channel-delete-confirm" }, [
        h("div", { class: "row" }, [
          h("span", { class: "label" }, "渠道名称"),
          h("span", { class: "value" }, ch.name),
        ]),
        h("div", { class: "row url" }, ch.native_base_url || ch.base_url),
        h("div", { class: "row warn" }, "此操作不可撤销"),
      ]),
      "删除渠道",
      { type: "warning", confirmButtonText: "确认删除", cancelButtonText: "取消" },
    );
  } catch {
    return; // 用户取消
  }
  try {
    await channelApi.delete(ch.id);
    load();
  } catch (e) {
    actionError.value = `删除渠道失败: ${String(e)}`;
  }
}

async function handleToggle(ch: Channel) {
  const newStatus = ch.status === 1 ? 0 : 1;
  try {
    await channelApi.toggle(ch.id, newStatus);
    load();
  } catch (e) {
    console.error("Failed to toggle channel:", e);
    actionError.value = `切换渠道状态失败: ${String(e)}`;
  }
}

// 映射模型 开启/关闭（迁移 041）：乐观更新 + 即时保存，失败回滚
async function handleToggleMapping(ch: Channel, name: string, target: string, currentlyOff: boolean) {
  const current = ch.model_mapping_disabled ?? [];
  const next = currentlyOff
    ? current.filter((d) => !(d[0] === name && d[1] === target))
    : [...current.filter((d) => !(d[0] === name && d[1] === target)), [name, target]];
  channels.value = channels.value.map((c) => (c.id === ch.id ? { ...c, model_mapping_disabled: next } : c));
  try {
    await channelApi.update({ id: ch.id, model_mapping_disabled: next });
  } catch (e) {
    channels.value = channels.value.map((c) => (c.id === ch.id ? { ...c, model_mapping_disabled: current } : c));
    console.error("Failed to toggle mapping:", e);
    actionError.value = `切换映射状态失败: ${String(e)}`;
  }
}

// API Key 显示/隐藏切换
async function handleToggleKey(ch: Channel) {
  const next = !showKeyMap.value[ch.id];
  showKeyMap.value = { ...showKeyMap.value, [ch.id]: next };
  if (next && !fullKeyMap.value[ch.id]) {
    keyLoading.value = ch.id;
    try {
      const fullKey = await channelApi.getApiKey(ch.id);
      fullKeyMap.value = { ...fullKeyMap.value, [ch.id]: fullKey };
    } catch (e) {
      console.error("Failed to get API key:", e);
      showKeyMap.value = { ...showKeyMap.value, [ch.id]: false };
    } finally {
      keyLoading.value = null;
    }
  }
}

// 切换额外 Key 显隐
async function handleToggleExtraKey(keyId: string) {
  const next = !extraKeyVisibleMap.value[keyId];
  extraKeyVisibleMap.value = { ...extraKeyVisibleMap.value, [keyId]: next };
  if (next && !extraKeyFullMap.value[keyId]) {
    extraKeyLoading.value = keyId;
    try {
      const fullKey = await channelApi.getExtraKeyValue(keyId);
      extraKeyFullMap.value = { ...extraKeyFullMap.value, [keyId]: fullKey };
    } catch (e) {
      console.error("Failed to get extra key value:", e);
      extraKeyVisibleMap.value = { ...extraKeyVisibleMap.value, [keyId]: false };
    } finally {
      extraKeyLoading.value = null;
    }
  }
}

// 主 Key 是否参与调度：api_key_enabled（迁移 044，缺省 = 启用）
function primaryKeyEnabled(ch: Channel): boolean {
  return (ch.api_key_enabled ?? 1) !== 0;
}

// 主 Key 启用/禁用（迁移 044 窄列更新，不触碰渠道身份）：乐观更新 + 失败回滚
async function handleTogglePrimaryKey(ch: Channel) {
  const nextEnabled = !primaryKeyEnabled(ch);
  primaryKeyLoading.value = ch.id;
  channels.value = channels.value.map((c) => (c.id === ch.id ? { ...c, api_key_enabled: nextEnabled ? 1 : 0 } : c));
  try {
    await channelApi.togglePrimaryKey(ch.id, nextEnabled);
  } catch (e) {
    channels.value = channels.value.map((c) => (c.id === ch.id ? { ...c, api_key_enabled: nextEnabled ? 0 : 1 } : c));
    console.error("Failed to toggle primary key:", e);
    actionError.value = `切换主 Key 状态失败: ${String(e)}`;
  } finally {
    primaryKeyLoading.value = null;
  }
}

// 额外 Key 启用/禁用（迁移 023 status 字段）：乐观更新 + 失败回滚
async function handleSetExtraKeyStatus(ch: Channel, keyId: string, enable: boolean) {
  const next = enable ? 1 : 0;
  const rollback = () => {
    channels.value = channels.value.map((c) => (c.id === ch.id
      ? { ...c, extra_keys: (c.extra_keys ?? []).map((k) => (k.id === keyId ? { ...k, status: enable ? 0 : 1 } : k)) }
      : c));
  };
  extraKeyToggleLoading.value = keyId;
  channels.value = channels.value.map((c) => (c.id === ch.id
    ? { ...c, extra_keys: (c.extra_keys ?? []).map((k) => (k.id === keyId ? { ...k, status: next } : k)) }
    : c));
  try {
    await channelApi.toggleExtraKey(keyId, next);
  } catch (e) {
    rollback();
    console.error("Failed to toggle extra key status:", e);
    actionError.value = `切换 Key 状态失败: ${String(e)}`;
  } finally {
    extraKeyToggleLoading.value = null;
  }
}

// 复制模型名称
async function handleCopyModel(model: string) {
  try {
    await writeClipboard(model);
    copiedModel.value = model;
    setTimeout(() => { copiedModel.value = null; }, 2000);
  } catch { /* ignore */ }
}

// 复制 API Key
async function handleCopyKey(ch: Channel) {
  try {
    // 列表里的 api_key 是掩码（****/前4后4），直接复制没有意义；
    // 未加载过全量时按需取一次再复制（FIX-24），缓存供后续显隐复用。
    let keyToCopy = fullKeyMap.value[ch.id];
    if (!keyToCopy) {
      keyToCopy = await channelApi.getApiKey(ch.id);
      fullKeyMap.value = { ...fullKeyMap.value, [ch.id]: keyToCopy };
    }
    await writeClipboard(keyToCopy);
    copiedKey.value = ch.id;
    setTimeout(() => { copiedKey.value = null; }, 2000);
  } catch (e) {
    console.error("Failed to copy:", e);
    actionError.value = "复制失败：无法获取完整密钥";
  }
}

// 复制测试 curl：按渠道协议/URL/模型生成可直接执行的 curl 命令（含真实 Key）
async function handleCopyCurl(ch: Channel) {
  try {
    let keyToCopy = fullKeyMap.value[ch.id];
    if (!keyToCopy) {
      keyToCopy = await channelApi.getApiKey(ch.id);
      fullKeyMap.value = { ...fullKeyMap.value, [ch.id]: keyToCopy };
    }
    const curl = buildChannelCurl({
      protocol: ch.protocol,
      baseUrl: ch.native_base_url || ch.base_url,
      models: ch.models,
      apiKey: keyToCopy,
      extraHeaders: (ch.request_headers ?? [])
        .filter((h) => h.status === 1)
        .map((h) => ({ name: h.name, value: h.value })),
    });
    await writeClipboard(curl);
    copiedCurl.value = ch.id;
    setTimeout(() => { copiedCurl.value = null; }, 2000);
  } catch (e) {
    console.error("Failed to copy curl:", e);
    actionError.value = "复制 curl 失败：无法获取完整密钥";
  }
}

// 拖拽排序
function handleDragStart(e: DragEvent, id: string) {
  draggedId.value = id;
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", id);
  }
}

function handleDragEnd() {
  draggedId.value = null;
  dragOverId.value = null;
}

function handleDragOver(e: DragEvent, id: string) {
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
  if (id !== draggedId.value) dragOverId.value = id;
}

async function handleDrop(e: DragEvent, targetId: string) {
  e.preventDefault();
  if (!draggedId.value || draggedId.value === targetId) return;
  const fromIdx = channels.value.findIndex((c) => c.id === draggedId.value);
  const toIdx = channels.value.findIndex((c) => c.id === targetId);
  if (fromIdx === -1 || toIdx === -1) return;
  const next = [...channels.value];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  channels.value = next;
  draggedId.value = null;
  dragOverId.value = null;
  try {
    await channelApi.reorder(next.map((c) => c.id));
  } catch (err) {
    console.error("reorder failed:", err);
    load(); // revert on failure
  }
}

function toggleExpand(id: string) {
  expandedId.value = expandedId.value === id ? null : id;
}

function displayBaseUrl(ch: Channel): string {
  return ch.native_base_url || ch.base_url;
}

function openCreate() {
  editing.value = null;
  duplicating.value = false;
  showForm.value = true;
}

function openEdit(ch: Channel) {
  editing.value = ch;
  duplicating.value = false;
  showForm.value = true;
}

function openDuplicate(ch: Channel) {
  editing.value = ch;
  duplicating.value = true;
  showForm.value = true;
}

function closeForm() {
  showForm.value = false;
  editing.value = null;
  duplicating.value = false;
}

function onSaved() {
  closeForm();
  load();
}

function onImportCommand(cmd: string | number | object) {
  if (cmd === "import") showImport.value = true;
}

// ── 统计辅助（模板中避免对可能为 undefined 的 stats 做多次断言）──────────
function hasCalls(ch: Channel): boolean {
  return (channelStats.value[ch.id]?.total_calls ?? 0) > 0;
}
function totalCallsOf(ch: Channel): number {
  return channelStats.value[ch.id]?.total_calls ?? 0;
}
function successCallsOf(ch: Channel): number {
  return channelStats.value[ch.id]?.success_calls ?? 0;
}
function failedCallsOf(ch: Channel): number {
  return channelStats.value[ch.id]?.failed_calls ?? 0;
}
function totalTokensOf(ch: Channel): number {
  return channelStats.value[ch.id]?.total_tokens ?? 0;
}
function promptTokensOf(ch: Channel): number {
  return channelStats.value[ch.id]?.prompt_tokens ?? 0;
}
function completionTokensOf(ch: Channel): number {
  return channelStats.value[ch.id]?.completion_tokens ?? 0;
}
function avgLatencyOf(ch: Channel): number {
  return channelStats.value[ch.id]?.avg_latency_ms ?? 0;
}
function rateOf(ch: Channel): number {
  const s = channelStats.value[ch.id];
  if (!s) return 0;
  const total = s.success_calls + s.failed_calls;
  return total > 0 ? (s.success_calls / total) * 100 : 0;
}
function rateColorOf(ch: Channel): string {
  const rate = rateOf(ch);
  return rate >= 95 ? "#10b981" : rate >= 80 ? "#f59e0b" : "#ef4444";
}
function latColorOf(ch: Channel): string {
  const ms = avgLatencyOf(ch);
  return ms < 500 ? "#10b981" : ms < 2000 ? "#f59e0b" : "#ef4444";
}
function latPctOf(ch: Channel): number {
  return Math.min(avgLatencyOf(ch) / 3000, 1) * 100;
}
function ringDashOffset(ch: Channel): number {
  return RING_C - (rateOf(ch) / 100) * RING_C;
}
function lastCallText(ch: Channel): string {
  const at = channelStats.value[ch.id]?.last_call_at;
  return at ? `最后调用 ${formatTime(at)}` : "";
}
function resultOf(ch: Channel) {
  return testResult.value[ch.id] ?? null;
}
</script>

<template>
  <div class="page-shell channels-page">
    <!-- 吸顶头部 -->
    <div class="channels-head">
      <div class="head-row">
        <div>
          <h1 class="page-title">渠道管理</h1>
          <p class="page-subtitle">配置上游 API 供应商与调度优先级</p>
        </div>
        <div class="head-actions">
          <el-button :loading="exporting" @click="handleExport">
            <Upload v-if="!exporting" :size="16" />导出
          </el-button>
          <el-dropdown trigger="click" @command="onImportCommand">
            <el-button>
              <Download :size="16" />导入<ChevronDown :size="14" class="chev" />
            </el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="import">
                  <div class="import-option">
                    <span class="opt-label"><Upload :size="15" />导入渠道</span>
                    <span class="opt-desc">WaLiAPI 导出 / 扫描本地 / WaLiCode 备份</span>
                  </div>
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
          <el-button type="primary" @click="openCreate">
            <Plus :size="16" />新建渠道
          </el-button>
        </div>
      </div>
      <ChannelTabs />
    </div>

    <!-- 操作错误横幅 -->
    <div v-if="actionError" class="error-banner" role="alert">
      <span>{{ actionError }}</span>
      <button type="button" aria-label="关闭提示" @click="actionError = null"><X :size="16" /></button>
    </div>

    <!-- 空态 -->
    <div v-if="channels.length === 0" class="empty-state">
      <template v-if="loadError">
        <AlertCircle :size="48" class="empty-icon error" />
        <p class="empty-title">数据加载失败</p>
        <p class="empty-desc">请检查服务是否已启动，或点击下方按钮重试</p>
        <el-button type="primary" size="small" @click="load()">重新加载</el-button>
      </template>
      <template v-else>
        <Radio :size="48" class="empty-icon" />
        <p class="empty-title">还没有配置任何渠道</p>
        <p class="empty-desc">先添加一个上游服务商，即可开始分发请求</p>
      </template>
    </div>

    <!-- 渠道卡片列表 -->
    <div v-else class="channel-list">
      <div
        v-for="(ch, idx) in channels"
        :key="ch.id"
        class="channel-card"
        :class="{ dragging: draggedId === ch.id, dragover: dragOverId === ch.id }"
        draggable="true"
        @dragstart="handleDragStart($event, ch.id)"
        @dragend="handleDragEnd"
        @dragover="handleDragOver($event, ch.id)"
        @drop="handleDrop($event, ch.id)"
      >
        <div class="card-head" @click="toggleExpand(ch.id)">
          <!-- 拖拽手柄 -->
          <div class="drag-handle" @click.stop><GripVertical :size="18" /></div>

          <!-- 排序序号 -->
          <div class="order-idx">{{ idx + 1 }}</div>

          <!-- 状态点 -->
          <span class="status-dot" :class="{ on: ch.status === 1 }" />

          <!-- 名称 + 双标签（[协议] [提供商]）+ 规范 Base URL -->
          <div class="card-main">
            <div class="card-title-row">
              <h3 class="card-name">{{ ch.name }}</h3>
              <span class="tag proto">[{{ getProtocolLabel(ch.protocol) }}]</span>
              <span class="tag provider">[{{ getChannelProviderLabel(ch.provider) }}]</span>
            </div>
            <div class="card-url" :title="displayBaseUrl(ch)">{{ displayBaseUrl(ch) }}</div>
          </div>

          <!-- 快速统计 -->
          <div v-if="hasCalls(ch)" class="quick-stats">
            <div class="quick-item">
              <Activity :size="11" class="quick-icon" />
              <span class="quick-num">{{ formatNumber(totalCallsOf(ch)) }}</span>
            </div>
            <div class="quick-item">
              <span class="quick-label">成功率</span>
              <span class="quick-num" :style="{ color: rateColorOf(ch) }">{{ rateOf(ch).toFixed(0) }}%</span>
            </div>
            <div class="quick-item">
              <Clock :size="11" class="quick-icon" />
              <span class="quick-num">{{ formatDuration(avgLatencyOf(ch)) }}</span>
            </div>
          </div>

          <!-- 调度信息 -->
          <div class="dispatch-info">
            <span class="dispatch-pill">P{{ ch.priority }}</span>
            <span class="dispatch-pill">W{{ ch.weight }}</span>
          </div>

          <!-- 操作按钮 -->
          <div class="card-actions" @click.stop>
            <button
              type="button"
              class="icon-btn"
              :disabled="testing === ch.id"
              title="测试连接"
              @click="handleTest(ch.id)"
            >
              <Loader2 v-if="testing === ch.id" :size="15" class="spin" />
              <Zap v-else :size="15" />
            </button>
            <button
              type="button"
              class="icon-btn"
              title="复制测试 curl 命令（含真实 API Key，粘贴到终端即可直接请求该渠道）"
              @click="handleCopyCurl(ch)"
            >
              <Check v-if="copiedCurl === ch.id" :size="15" class="ok-icon" />
              <Terminal v-else :size="15" />
            </button>
            <button type="button" class="icon-btn" title="编辑" @click="openEdit(ch)">
              <Edit :size="15" />
            </button>
            <button type="button" class="icon-btn" title="复制" @click="openDuplicate(ch)">
              <Copy :size="15" />
            </button>
            <el-switch
              :model-value="ch.status === 1"
              size="small"
              class="status-switch"
              :title="ch.status === 1 ? '禁用' : '启用'"
              @change="() => handleToggle(ch)"
            />
            <button type="button" class="icon-btn danger" title="删除" @click="confirmDelete(ch)">
              <Trash2 :size="15" />
            </button>
            <button
              type="button"
              class="icon-btn"
              :title="expandedId === ch.id ? '收起' : '展开'"
              @click="toggleExpand(ch.id)"
            >
              <ChevronDown :size="15" class="chev" :class="{ rotated: expandedId === ch.id }" />
            </button>
          </div>
        </div>

        <!-- 测试结果行（紧凑） -->
        <div v-if="resultOf(ch)" class="test-result" :class="resultOf(ch)?.success ? 'ok' : 'fail'">
          <template v-if="resultOf(ch)?.success">
            <span class="tr-icon">✓</span> 连接成功
          </template>
          <template v-else>
            <span class="tr-icon">✗</span> {{ resultOf(ch)?.message }}
          </template>
          <span class="tr-latency">({{ (resultOf(ch)?.latency_ms ?? 0).toFixed(2) }}ms)</span>
        </div>

        <!-- 展开区域 -->
        <div v-if="expandedId === ch.id" class="expand-area">
          <!-- 可用模型 -->
          <div>
            <div class="expand-title">可用模型 ({{ ch.models.length }})</div>
            <div class="model-chips">
              <button
                v-for="m in ch.models"
                :key="m"
                type="button"
                class="model-chip"
                :class="{ copied: copiedModel === m }"
                title="点击复制"
                @click="handleCopyModel(m)"
              >
                {{ m }}
                <Check v-if="copiedModel === m" :size="9" class="chip-check" />
              </button>
            </div>
          </div>

          <!-- 映射模型（与 Auth 账号共用 MappingChips，样式/交互一致） -->
          <div v-if="ch.model_mapping && Object.keys(ch.model_mapping).length > 0">
            <div class="expand-title">映射模型</div>
            <MappingChips
              :mapping="ch.model_mapping"
              :disabled-pairs="ch.model_mapping_disabled"
              :on-toggle="(name, t, isOff) => handleToggleMapping(ch, name, t, isOff)"
            />
          </div>

          <!-- API Key -->
          <div>
            <div class="key-head">
              <span class="expand-title">API Key</span>
              <div class="key-actions">
                <KeyStatusPill
                  :enabled="primaryKeyEnabled(ch)"
                  :loading="primaryKeyLoading === ch.id"
                  @toggle="handleTogglePrimaryKey(ch)"
                />
                <button type="button" class="mini-btn" title="复制" @click="handleCopyKey(ch)">
                  <Check v-if="copiedKey === ch.id" :size="12" class="ok-icon" />
                  <Copy v-else :size="12" />
                </button>
                <button
                  type="button"
                  class="mini-btn"
                  :disabled="keyLoading === ch.id"
                  :title="showKeyMap[ch.id] ? '隐藏' : '显示'"
                  @click="handleToggleKey(ch)"
                >
                  <Loader2 v-if="keyLoading === ch.id" :size="12" class="spin" />
                  <EyeOff v-else-if="showKeyMap[ch.id]" :size="12" />
                  <Eye v-else :size="12" />
                </button>
              </div>
            </div>
            <div class="key-box" :class="{ off: !primaryKeyEnabled(ch) }">
              <span class="key-text">{{ showKeyMap[ch.id] ? (fullKeyMap[ch.id] || ch.api_key) : ch.api_key }}</span>
              <span v-if="!primaryKeyEnabled(ch)" class="key-tag">已停用</span>
              <span v-if="showKeyMap[ch.id] && fullKeyMap[ch.id]" class="key-tag">
                {{ fullKeyMap[ch.id].length }} chars
              </span>
            </div>
            <div v-if="copiedKey === ch.id" class="copied-tip">✓ 已复制到剪贴板</div>
          </div>

          <!-- 额外 Keys（多 Key 负载均衡） -->
          <div v-if="ch.extra_keys && ch.extra_keys.length > 0">
            <div class="key-head">
              <span class="expand-title">额外 Keys（负载均衡）</span>
              <span class="count-pill">{{ ch.extra_keys.length }} 个</span>
            </div>
            <div class="extra-keys">
              <div
                v-for="(ek, ekIdx) in ch.extra_keys"
                :key="ek.id"
                class="extra-key-row"
                :class="{ off: ek.status !== 1 }"
              >
                <span class="ek-idx">#{{ ekIdx + 2 }}</span>
                <span class="key-text">
                  {{ extraKeyVisibleMap[ek.id] ? (extraKeyFullMap[ek.id] || ek.api_key) : ek.api_key }}
                </span>
                <button
                  type="button"
                  class="mini-btn"
                  :disabled="extraKeyLoading === ek.id"
                  :title="extraKeyVisibleMap[ek.id] ? '隐藏' : '显示'"
                  @click="handleToggleExtraKey(ek.id)"
                >
                  <Loader2 v-if="extraKeyLoading === ek.id" :size="11" class="spin" />
                  <EyeOff v-else-if="extraKeyVisibleMap[ek.id]" :size="11" />
                  <Eye v-else :size="11" />
                </button>
                <span class="weight-pill">w:{{ ek.weight }}</span>
                <KeyStatusPill
                  :enabled="ek.status === 1"
                  :loading="extraKeyToggleLoading === ek.id"
                  @toggle="handleSetExtraKeyStatus(ch, ek.id, ek.status !== 1)"
                />
              </div>
            </div>
            <p class="extra-tip">主 Key + 额外 Keys 按权重负载均衡，点击右侧状态可停用/启用，失效 Key 自动降级</p>
          </div>

          <!-- 详细统计仪表盘 -->
          <div v-if="hasCalls(ch)" class="stat-dashboard">
            <div class="stat-head">
              <span class="stat-title"><Activity :size="12" /> 调用统计</span>
              <span v-if="lastCallText(ch)" class="stat-last">{{ lastCallText(ch) }}</span>
            </div>
            <div class="stat-body">
              <div class="ring-wrap">
                <div class="ring-box">
                  <svg class="ring" viewBox="0 0 70 70">
                    <circle cx="35" cy="35" r="28" fill="none" stroke="currentColor" stroke-width="5" class="ring-bg" />
                    <circle
                      cx="35"
                      cy="35"
                      r="28"
                      fill="none"
                      :stroke="rateColorOf(ch)"
                      stroke-width="5"
                      stroke-linecap="round"
                      :stroke-dasharray="RING_C"
                      :stroke-dashoffset="ringDashOffset(ch)"
                      class="ring-fg"
                    />
                  </svg>
                  <span class="ring-num" :style="{ color: rateColorOf(ch) }">{{ rateOf(ch).toFixed(0) }}%</span>
                </div>
                <span class="ring-label">成功率</span>
              </div>
              <div class="stat-divider" />
              <div class="stat-grid">
                <div>
                  <div class="stat-k">调用</div>
                  <div class="stat-v">{{ formatNumber(totalCallsOf(ch)) }}</div>
                  <div class="stat-sub">
                    成功 {{ formatNumber(successCallsOf(ch)) }} / 失败 {{ formatNumber(failedCallsOf(ch)) }}
                  </div>
                </div>
                <div>
                  <div class="stat-k">Token</div>
                  <div class="stat-v">{{ formatNumber(totalTokensOf(ch)) }}</div>
                  <div class="stat-sub">
                    ↑{{ formatNumber(promptTokensOf(ch)) }} ↓{{ formatNumber(completionTokensOf(ch)) }}
                  </div>
                </div>
                <div>
                  <div class="stat-k">延迟</div>
                  <div class="lat-row">
                    <div class="lat-bar">
                      <div
                        class="lat-fill"
                        :style="{ width: latPctOf(ch) + '%', backgroundColor: latColorOf(ch) }"
                      />
                    </div>
                    <span class="lat-num" :style="{ color: latColorOf(ch) }">
                      {{ formatDuration(avgLatencyOf(ch)) }}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div v-else class="no-stats">暂无调用记录</div>

          <!-- 健康探测 -->
          <div v-if="ch.last_probe_ok !== null" class="probe-row">
            <span class="row-label">健康探测:</span>
            <span
              class="probe-dot"
              :class="{ ok: !!ch.last_probe_ok }"
              :title="ch.last_probe_ok ? '探测正常' : '探测失败（候选排序沉底）'"
            />
            <span>{{ ch.last_probe_ok ? "正常" : "异常" }}</span>
            <span v-if="ch.probe_latency_ms !== null" class="row-muted">{{ ch.probe_latency_ms }}ms</span>
            <span v-if="ch.last_probe_at">{{ formatTime(ch.last_probe_at) }}</span>
          </div>

          <!-- 最近测试 -->
          <div v-if="ch.last_test_at" class="probe-row">
            <span class="row-label">最近测试:</span>
            <span>{{ formatTime(ch.last_test_at) }}</span>
            <span v-if="ch.last_test_ok !== null" class="test-ok-pill" :class="{ ok: !!ch.last_test_ok }">
              {{ ch.last_test_ok ? "✓ 成功" : "✗ 失败" }}
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- 渠道表单弹窗 -->
    <ChannelForm
      v-if="showForm"
      :editing="editing"
      :duplicate="duplicating"
      @close="closeForm"
      @saved="onSaved"
    />

    <!-- 导入弹窗 -->
    <ImportDialog v-if="showImport" @close="showImport = false" @imported="load" />
  </div>
</template>

<style scoped lang="scss">
.channels-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.channels-head {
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

.error-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border-radius: 12px;
  border: 1px solid var(--el-color-danger-light-5);
  background: var(--el-color-danger-light-9);
  padding: 12px 16px;
  font-size: 14px;
  color: var(--el-color-danger);
  button {
    display: flex;
    flex-shrink: 0;
    border: none;
    background: none;
    padding: 2px;
    cursor: pointer;
    color: inherit;
    opacity: 0.7;
    &:hover { opacity: 1; }
  }
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 48px 24px;
  text-align: center;
}
.empty-icon {
  color: var(--el-text-color-placeholder);
  &.error { color: var(--el-color-danger); opacity: 0.7; }
}
.empty-title {
  margin: 0;
  font-size: 16px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.empty-desc {
  margin: 0;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}

.channel-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.channel-card {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 16px;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
  transition: box-shadow 0.15s ease, transform 0.15s ease, opacity 0.15s ease;
  &.dragging {
    opacity: 0.4;
    transform: scale(0.98);
  }
  &.dragover {
    box-shadow: 0 0 0 2px var(--el-color-primary-light-5);
  }
}
.card-head {
  display: flex;
  align-items: center;
  gap: 12px;
  cursor: pointer;
}
.drag-handle {
  display: flex;
  cursor: grab;
  color: var(--el-text-color-placeholder);
  transition: color 0.15s ease;
  &:hover { color: var(--el-text-color-secondary); }
  &:active { cursor: grabbing; }
}
.order-idx {
  display: flex;
  height: 24px;
  width: 24px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background: var(--el-fill-color);
  font-size: 12px;
  font-weight: 700;
  color: var(--el-text-color-secondary);
}
.status-dot {
  height: 8px;
  width: 8px;
  flex-shrink: 0;
  border-radius: 999px;
  background: var(--el-text-color-placeholder);
  &.on {
    background: #34d399;
    box-shadow: 0 0 8px rgba(52, 211, 153, 0.6);
  }
}
.card-main {
  min-width: 0;
  flex: 1;
}
.card-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.card-name {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--el-text-color-primary);
}
.tag {
  flex-shrink: 0;
  border-radius: 999px;
  border: 1px solid;
  padding: 2px 8px;
  font-size: 10px;
  font-weight: 600;
  &.proto {
    border-color: var(--el-color-primary-light-7);
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
  }
  &.provider {
    border-color: color-mix(in srgb, #8b5cf6 30%, transparent);
    background: color-mix(in srgb, #8b5cf6 10%, transparent);
    color: #7c3aed;
  }
}
:global(html.dark) .tag.provider { color: #c4b5fd; }
.card-url {
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: ui-monospace, monospace;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.quick-stats {
  display: none;
  align-items: center;
  gap: 12px;
  @media (min-width: 1024px) { display: flex; }
}
.quick-item {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
}
.quick-icon,
.quick-label { color: var(--el-text-color-secondary); }
.quick-num {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--el-text-color-primary);
}
.dispatch-info {
  display: none;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  @media (min-width: 768px) { display: flex; }
}
.dispatch-pill {
  border-radius: 6px;
  background: var(--el-fill-color);
  padding: 2px 6px;
}

.card-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}
.icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: none;
  border-radius: 8px;
  padding: 6px;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover:not(:disabled) {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-primary);
  }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
  &.danger:hover:not(:disabled) {
    background: var(--el-color-danger-light-9);
    color: var(--el-color-danger);
  }
}
.status-switch { margin: 0 2px; }
.chev {
  transition: transform 0.15s ease;
  &.rotated { transform: rotate(180deg); }
}
.ok-icon { color: var(--el-color-success); }
.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

.test-result {
  margin-top: 8px;
  display: flex;
  align-items: center;
  gap: 8px;
  border-radius: 8px;
  padding: 6px 12px;
  font-size: 12px;
  &.ok {
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
  }
  &.fail {
    background: var(--el-color-danger-light-9);
    color: var(--el-color-danger);
  }
}
.tr-icon { font-weight: 700; }
.tr-latency { opacity: 0.85; }

.expand-area {
  margin-top: 12px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  border-top: 1px solid var(--el-border-color-lighter);
  padding-top: 12px;
}
.expand-title {
  margin-bottom: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-secondary);
}

.model-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.model-chip {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  border: none;
  border-radius: 999px;
  background: var(--el-fill-color);
  padding: 0 6px;
  font-size: 11px;
  font-weight: 500;
  line-height: 20px;
  color: var(--el-text-color-regular);
  cursor: pointer;
  transition: background-color 0.15s ease, transform 0.1s ease;
  &:hover { background: var(--el-fill-color-dark); }
  &:active { transform: scale(0.95); }
  &.copied {
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
  }
}
.chip-check { color: var(--el-color-success); }

.key-head {
  margin-bottom: 6px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  .expand-title { margin-bottom: 0; }
}
.key-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}
.mini-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: none;
  border-radius: 6px;
  padding: 4px;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover:not(:disabled) {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-primary);
  }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
}
.key-box {
  display: flex;
  align-items: center;
  gap: 8px;
  border-radius: 8px;
  background: var(--el-fill-color-lighter);
  padding: 8px 12px;
  font-family: ui-monospace, monospace;
  font-size: 12px;
  color: var(--el-text-color-regular);
  &.off { opacity: 0.6; }
}
.key-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.key-tag {
  flex-shrink: 0;
  border-radius: 999px;
  background: var(--el-fill-color);
  padding: 2px 6px;
  font-family: var(--el-font-family);
  font-size: 10px;
  color: var(--el-text-color-secondary);
}
.copied-tip {
  margin-top: 4px;
  font-size: 11px;
  color: var(--el-color-success);
}
.count-pill {
  border-radius: 999px;
  background: var(--el-fill-color);
  padding: 2px 8px;
  font-size: 10px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
}
.extra-keys {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.extra-key-row {
  display: flex;
  align-items: center;
  gap: 8px;
  border-radius: 8px;
  background: var(--el-fill-color-lighter);
  padding: 8px 12px;
  font-family: ui-monospace, monospace;
  font-size: 12px;
  color: var(--el-text-color-regular);
  &.off { opacity: 0.6; }
}
.ek-idx {
  flex-shrink: 0;
  color: var(--el-text-color-secondary);
}
.weight-pill {
  margin-left: auto;
  flex-shrink: 0;
  border-radius: 999px;
  background: var(--el-fill-color);
  padding: 2px 6px;
  font-size: 10px;
  color: var(--el-text-color-secondary);
}
.extra-tip {
  margin: 4px 0 0;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}

.stat-dashboard {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: linear-gradient(135deg, var(--el-fill-color-lighter), var(--app-surface));
  padding: 12px;
}
.stat-head {
  margin-bottom: 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.stat-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--el-text-color-secondary);
}
.stat-last {
  font-size: 11px;
  color: var(--el-text-color-secondary);
}
.stat-body {
  display: flex;
  align-items: center;
  gap: 16px;
}
.ring-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}
.ring-box {
  position: relative;
  display: flex;
  height: 56px;
  width: 56px;
  align-items: center;
  justify-content: center;
}
.ring {
  height: 56px;
  width: 56px;
  transform: rotate(-90deg);
}
.ring-bg { color: var(--el-fill-color-darker); }
.ring-fg { transition: stroke-dashoffset 0.6s ease; }
.ring-num {
  position: absolute;
  font-size: 12px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.ring-label {
  font-size: 10px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
}
.stat-divider {
  height: 48px;
  width: 1px;
  background: var(--el-border-color-lighter);
}
.stat-grid {
  flex: 1;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}
.stat-k {
  font-size: 11px;
  color: var(--el-text-color-secondary);
}
.stat-v {
  font-size: 16px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--el-text-color-primary);
}
.stat-sub {
  font-size: 10px;
  color: var(--el-text-color-secondary);
}
.lat-row {
  margin-top: 4px;
  display: flex;
  align-items: center;
  gap: 6px;
}
.lat-bar {
  height: 6px;
  flex: 1;
  overflow: hidden;
  border-radius: 999px;
  background: var(--el-fill-color-darker);
}
.lat-fill {
  height: 100%;
  border-radius: 999px;
  transition: width 0.6s ease;
}
.lat-num {
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.no-stats {
  border-radius: 12px;
  border: 1px dashed var(--el-border-color);
  padding: 8px 12px;
  text-align: center;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.probe-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--el-text-color-regular);
}
.row-label { color: var(--el-text-color-secondary); }
.row-muted { color: var(--el-text-color-secondary); }
.probe-dot {
  display: inline-block;
  height: 8px;
  width: 8px;
  border-radius: 999px;
  background: var(--el-color-danger);
  &.ok { background: var(--el-color-success); }
}
.test-ok-pill {
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 12px;
  font-weight: 500;
  background: var(--el-color-danger-light-9);
  color: var(--el-color-danger);
  &.ok {
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
  }
}
</style>

<!-- ElMessageBox 内容经 Teleport 渲染到 body，需非 scoped 样式 -->
<style lang="scss">
.channel-delete-confirm {
  .row {
    display: flex;
    gap: 8px;
    align-items: baseline;
    & + .row { margin-top: 6px; }
  }
  .label { color: var(--el-text-color-secondary); font-size: 13px; }
  .value { font-weight: 600; color: var(--el-text-color-primary); }
  .url {
    font-family: ui-monospace, monospace;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    word-break: break-all;
  }
  .warn { font-size: 12px; color: var(--el-color-danger); }
}
</style>
