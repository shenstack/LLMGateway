<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import {
  AlertCircle, Box, Calendar, ChevronDown, ChevronRight, Key, Layers, MessageSquare,
  RefreshCw, ScrollText, Search, Server, Timer, Trash2, X,
} from "lucide-vue-next";
import { logApi, channelApi } from "../../lib/api";
import type {
  CleanupChannelInput, CleanupChannelReport, DeleteLogsInput, DeleteLogsReport, GetLogsInput, LogFilterOptions,
} from "../../lib/api";
import type { Channel, RequestLog } from "../../types";
import { formatNumber } from "../../lib/constants";
import LogRow from "./components/LogRow.vue";
import CleanLogsModal from "./components/CleanLogsModal.vue";
import CleanConfirmModal from "./components/CleanConfirmModal.vue";
import { PAGE_SIZE, SELECT_EMPTY_VALUES } from "./logHelpers";

const logs = ref<RequestLog[]>([]);
const details = ref<Record<string, RequestLog>>({});
const detailLoadingId = ref<string | null>(null);
const loading = ref(false);
const loadError = ref(false);
const page = ref(0);
const totalCount = ref(0);
const expandedId = ref<string | null>(null);
const showCleanModal = ref(false);
// 「渠道清理」tab 所需的渠道列表（下拉选择目标渠道）。
const channels = ref<Channel[]>([]);
const showTraceColumn = ref(false);

// Search filters
const showSearch = ref(false);
const keyword = ref("");
const filterApiKey = ref("");
const filterChannel = ref("");
const filterClientName = ref("");
const filterModel = ref("");
const filterDateFrom = ref("");
const filterDateTo = ref("");
const filterTraceId = ref("");
const filterUpstreamType = ref<"" | "channel" | "auth_account">("");

// 快捷筛选 chips 数据源：最近调用来源 + 渠道（近 7 天请求数降序）
const filterOptions = ref<LogFilterOptions>({ clients: [], channels: [] });

const hasActiveFilters = computed(() => Boolean(
  keyword.value
  || filterApiKey.value
  || filterChannel.value
  || filterClientName.value
  || filterModel.value
  || filterDateFrom.value
  || filterDateTo.value
  || filterTraceId.value
  || filterUpstreamType.value,
));

// 请求序号：过滤条件快速变化时只接受最新一次请求的响应，
// 乱序返回的陈旧数据不得覆盖新数据（FIX-15/NEW-2 统一模式）。
let loadSeq = 0;

function load(p: number = 0, silent: boolean = false) {
  if (!silent) loading.value = true;
  const seq = ++loadSeq;
  const input: GetLogsInput = {
    limit: PAGE_SIZE,
    offset: p * PAGE_SIZE,
    keyword: keyword.value || undefined,
    api_key_name: filterApiKey.value || undefined,
    channel_name: filterChannel.value || undefined,
    client_name: filterClientName.value || undefined,
    model: filterModel.value || undefined,
    // created_at 存储为 UTC 完整时间戳（如 2026-07-20T12:34:56.789Z），
    // 需把本地日期转换为覆盖当天 [00:00, 24:00) 的 UTC 时刻，否则
    // "created_at <= 'YYYY-MM-DD'" 的字符串比较会漏掉结束日当天的全部日志
    date_from: filterDateFrom.value ? new Date(`${filterDateFrom.value}T00:00:00`).toISOString() : undefined,
    date_to: filterDateTo.value ? new Date(`${filterDateTo.value}T23:59:59.999`).toISOString() : undefined,
    trace_id: filterTraceId.value || undefined,
    upstream_type: filterUpstreamType.value || undefined,
  };
  logApi.getAll(input)
    .then((items) => { if (seq === loadSeq) logs.value = items; })
    .catch(() => { if (seq === loadSeq) loadError.value = true; })
    .finally(() => { if (!silent && seq === loadSeq) loading.value = false; });
  // 总数查询与列表并行；静默轮询时同样刷新，保证页数与最新数据一致
  const { limit: _limit, offset: _offset, ...countInput } = input;
  void _limit;
  void _offset;
  logApi.count(countInput)
    .then((n) => { if (seq === loadSeq) totalCount.value = n; })
    .catch(() => {});
}

// 快捷筛选 chips：进入页面即拉一次（失败静默，chips 直接不显示）。
onMounted(() => {
  logApi.getFilterOptions()
    .then((options) => { filterOptions.value = options; })
    .catch(() => {});
});

// 过滤条件变化防抖 300ms 再重载（FIX-15：此前每个按键直接触发请求）。
const filterSources = [
  keyword, filterApiKey, filterChannel, filterClientName, filterModel,
  filterDateFrom, filterDateTo, filterTraceId, filterUpstreamType,
];
watch(
  filterSources,
  (_newVals, _oldVals, onCleanup) => {
    const timer = setTimeout(() => load(0), 300);
    onCleanup(() => clearTimeout(timer));
  },
  { immediate: true },
);

// 渠道清理 tab 需要渠道清单（仅打开弹窗时按需拉取，避免常驻请求）。
async function loadChannels() {
  try {
    channels.value = await channelApi.getAll();
  } catch (e) {
    console.error("Failed to load channels:", e);
  }
}

// ─── Auto-refresh: poll every 5s when page is visible ───────────────────────
// 默认开启保持既有语义，可关闭（偏好持久化，GAP-06，上游 #28 的跟进）。
// 有日志行展开时不做静默轮询——新日志会把旧行顶出当前页导致详情
// 悄然收起；正在阅读的详情优先（GAP-06）。
const autoRefresh = ref(localStorage.getItem("waliapi:logs-auto-refresh") !== "off");

function toggleAutoRefresh() {
  const prev = autoRefresh.value;
  localStorage.setItem("waliapi:logs-auto-refresh", prev ? "off" : "on");
  autoRefresh.value = !prev;
}

// 原版依赖 [autoRefresh, load]，load 随过滤条件重建；这里把过滤条件一并纳入，
// 等价地在过滤条件变化时重建定时器。
watch(
  [autoRefresh, ...filterSources],
  (_newVals, _oldVals, onCleanup) => {
    if (!autoRefresh.value) return;
    const interval = setInterval(() => {
      if (document.visibilityState === "visible" && expandedId.value === null) {
        load(page.value, true);
      }
    }, 5000);
    onCleanup(() => clearInterval(interval));
  },
  { immediate: true },
);

// 展开行的「置顶」需要表头的实际高度作为 sticky 偏移：Trace 列开关、字体缩放、
// 换行都会改变表头高度，写死像素值会露出下方滚过的内容，故实测后写进 CSS 变量。
const tableWrapRef = ref<HTMLDivElement | null>(null);
let theadObserver: ResizeObserver | null = null;
let theadEl: HTMLElement | null = null;

function applyTheadHeight() {
  const wrap = tableWrapRef.value;
  if (!wrap || !theadEl) return;
  wrap.style.setProperty("--logs-thead-h", `${Math.ceil(theadEl.getBoundingClientRect().height)}px`);
}

function setupTheadObserver() {
  theadObserver?.disconnect();
  theadObserver = null;
  theadEl = null;
  const wrap = tableWrapRef.value;
  const head = wrap?.querySelector("thead") ?? null;
  if (!wrap || !head) return;
  theadEl = head;
  applyTheadHeight();
  if (typeof ResizeObserver === "undefined") return;
  theadObserver = new ResizeObserver(applyTheadHeight);
  theadObserver.observe(head);
}

// 原 useLayoutEffect([showTraceColumn, logs.length])：DOM 更新后同步测量表头高度
watch(
  [showTraceColumn, () => logs.value.length],
  async () => {
    await nextTick();
    setupTheadObserver();
  },
  { flush: "post" },
);
onMounted(() => {
  void nextTick().then(setupTheadObserver);
});
onBeforeUnmount(() => {
  theadObserver?.disconnect();
});

function clearFilters() {
  keyword.value = "";
  filterApiKey.value = "";
  filterChannel.value = "";
  filterClientName.value = "";
  filterModel.value = "";
  filterDateFrom.value = "";
  filterDateTo.value = "";
  filterTraceId.value = "";
  filterUpstreamType.value = "";
  page.value = 0;
}

async function handleDeleteLog(id: string) {
  try {
    await logApi.delete(id);
    logs.value = logs.value.filter((l) => l.id !== id);
    const nextDetails = { ...details.value };
    delete nextDetails[id];
    details.value = nextDetails;
    if (expandedId.value === id) expandedId.value = null;
  } catch (e) {
    console.error("Failed to delete log:", e);
  }
}

async function handleToggleLog(id: string) {
  if (expandedId.value === id) {
    expandedId.value = null;
    return;
  }
  expandedId.value = id;
  if (details.value[id]) return;
  const summary = logs.value.find((log) => log.id === id);
  // 基本模式明确没有正文时无需再请求详情接口；展开直接展示说明。
  if (summary?.detail_available === false || (summary?.detail_level === "basic" && !summary.request_body)) return;
  detailLoadingId.value = id;
  try {
    const detail = await logApi.get(id);
    details.value = { ...details.value, [id]: detail };
  } catch (e) {
    console.error("Failed to load log detail:", e);
  } finally {
    detailLoadingId.value = detailLoadingId.value === id ? null : detailLoadingId.value;
  }
}

interface CleanConfirmState {
  kind: "logs" | "channel";
  input: DeleteLogsInput | CleanupChannelInput;
  preview: DeleteLogsReport | CleanupChannelReport;
  channelName?: string;
}
const cleanConfirm = ref<CleanConfirmState | null>(null);
const cleanRunning = ref(false);

async function handleCleanLogs(input: DeleteLogsInput) {
  // 两步确认：先 dry_run 预览影响行数，展示给用户确认后才真正删除。
  try {
    const preview = await logApi.deleteMany({ ...input, dry_run: true });
    cleanConfirm.value = { kind: "logs", input, preview };
  } catch (e) {
    console.error("Failed to preview clean:", e);
  }
}

async function handleCleanupChannel(input: CleanupChannelInput) {
  try {
    const preview = await logApi.cleanupChannel({ ...input, dry_run: true });
    const ch = channels.value.find((c) => c.id === input.channel_id);
    cleanConfirm.value = { kind: "channel", input, preview, channelName: ch?.name };
  } catch (e) {
    console.error("Failed to preview channel cleanup:", e);
  }
}

async function handleConfirmClean() {
  const current = cleanConfirm.value;
  if (!current) return;
  cleanRunning.value = true;
  try {
    if (current.kind === "logs") {
      await logApi.deleteMany(current.input as DeleteLogsInput);
    } else {
      await logApi.cleanupChannel(current.input as CleanupChannelInput);
    }
    cleanConfirm.value = null;
    showCleanModal.value = false;
    page.value = 0;
    load(0);
  } catch (e) {
    console.error("Failed to clean logs:", e);
  } finally {
    cleanRunning.value = false;
  }
}

// ─── 筛选输入处理 ───────────────────────────────────────────────────────────

function onKeywordInput(v: string) { keyword.value = v; page.value = 0; }
function clearKeyword() { keyword.value = ""; page.value = 0; }
function onApiKeyInput(v: string) { filterApiKey.value = v; page.value = 0; }
function onChannelInput(v: string) { filterChannel.value = v; page.value = 0; }
function onModelInput(v: string) { filterModel.value = v; page.value = 0; }
function onTraceIdInput(v: string) { filterTraceId.value = v; page.value = 0; }
function onUpstreamTypeChange(v: string) {
  filterUpstreamType.value = v as "" | "channel" | "auth_account";
  page.value = 0;
}
function onDateFromInput(e: Event) {
  filterDateFrom.value = (e.target as HTMLInputElement).value;
  page.value = 0;
}
function onDateToInput(e: Event) {
  filterDateTo.value = (e.target as HTMLInputElement).value;
  page.value = 0;
}
function toggleClientChip(name: string) {
  filterClientName.value = filterClientName.value === name ? "" : name;
  page.value = 0;
}
function toggleChannelChip(name: string) {
  filterChannel.value = filterChannel.value === name ? "" : name;
  page.value = 0;
}

// ─── 分页 ───────────────────────────────────────────────────────────────────

const totalPages = computed(() => Math.max(1, Math.ceil(totalCount.value / PAGE_SIZE)));
const currentPage = computed(() => Math.min(page.value, totalPages.value - 1));
// 生成可点击页码：首尾页 + 当前页附近 ±2，其余折叠为省略号
const pageItems = computed<Array<number | "…">>(() => {
  const total = totalPages.value;
  const current = currentPage.value;
  const items: Array<number | "…"> = [];
  for (let i = 0; i < total; i++) {
    if (i === 0 || i === total - 1 || Math.abs(i - current) <= 2) {
      items.push(i);
    } else if (items[items.length - 1] !== "…") {
      items.push("…");
    }
  }
  return items;
});

function pageKey(item: number | "…", idx: number): string {
  return item === "…" ? `ellipsis-${idx}` : String(item);
}
function pageText(item: number | "…"): string {
  return item === "…" ? "…" : String(item + 1);
}

function goto(p: number | "…") {
  if (typeof p !== "number") return;
  const target = Math.min(Math.max(0, p), totalPages.value - 1);
  page.value = target;
  load(target);
}
</script>

<template>
  <div class="page-shell logs-page">
    <!-- Header -->
    <div class="logs-header">
      <div>
        <h1 class="page-title">审计日志</h1>
        <p class="logs-subtitle">查看请求结果、Token 消耗、工具调用与网关路由详情</p>
      </div>
      <div class="header-actions">
        <button
          type="button"
          class="action-secondary"
          :class="{ active: hasActiveFilters }"
          title="搜索"
          @click="showSearch = !showSearch"
        >
          <Search :size="16" />
          <span v-if="hasActiveFilters" class="filtering-text">筛选中</span>
        </button>
        <button type="button" class="action-secondary danger" @click="showCleanModal = true">
          <Trash2 :size="16" /> 清理
        </button>
        <button
          type="button"
          class="action-secondary"
          :class="{ active: autoRefresh }"
          :title="autoRefresh ? '自动刷新开启中（每 5 秒；展开详情或离开页面时暂停），点击关闭' : '自动刷新已关闭，点击开启'"
          @click="toggleAutoRefresh"
        >
          <Timer :size="16" /> 自动刷新{{ autoRefresh ? '·开' : '·关' }}
        </button>
        <button type="button" class="action-secondary" :disabled="loading" @click="load(page)">
          <RefreshCw :size="16" :class="{ spinning: loading }" /> 刷新
        </button>
      </div>
    </div>

    <!-- Quick filter chips + search panel -->
    <div class="filter-area">
      <!-- 快捷筛选 chips：最近调用来源 / 渠道，一键筛选（再点一次取消）。
           紧凑精致风：小号胶囊、计数用纯文本小字，选中态用浅色底 + 主题色描边。 -->
      <div v-if="filterOptions.clients.length > 0 || filterOptions.channels.length > 0" class="chips-card">
        <div v-if="filterOptions.clients.length > 0" class="chip-row">
          <span class="chip-row-label"><MessageSquare :size="10" /> 来源</span>
          <div class="chip-list">
            <button
              v-for="c in filterOptions.clients"
              :key="'client-' + c.name"
              type="button"
              class="chip chip-client"
              :class="{ active: filterClientName === c.name }"
              :title="filterClientName === c.name ? `取消筛选「${c.name}」` : `只看来自 ${c.name} 的调用`"
              @click="toggleClientChip(c.name)"
            >
              <span class="chip-name">{{ c.name }}</span>
              <span class="chip-count">{{ formatNumber(c.count) }}</span>
              <X v-if="filterClientName === c.name" :size="9" class="chip-x" />
            </button>
          </div>
        </div>
        <div v-if="filterOptions.channels.length > 0" class="chip-row">
          <span class="chip-row-label"><Layers :size="10" /> 渠道</span>
          <div class="chip-list">
            <button
              v-for="ch in filterOptions.channels"
              :key="'channel-' + ch.name"
              type="button"
              class="chip chip-channel"
              :class="{ active: filterChannel === ch.name }"
              :title="filterChannel === ch.name ? `取消筛选「${ch.name}」` : `只看 ${ch.name} 的日志`"
              @click="toggleChannelChip(ch.name)"
            >
              <span class="chip-name">{{ ch.name }}</span>
              <span class="chip-count">{{ formatNumber(ch.count) }}</span>
              <X v-if="filterChannel === ch.name" :size="9" class="chip-x" />
            </button>
          </div>
        </div>
      </div>

      <!-- 搜索面板：主关键词一行 + 高级条件区 -->
      <div v-if="showSearch" class="search-panel">
        <div class="search-main">
          <el-input
            class="keyword-input"
            :model-value="keyword"
            placeholder="搜索关键词：密钥 / 渠道 / 模型 / 日志 ID…"
            @update:model-value="onKeywordInput"
          >
            <template #prefix><Search :size="15" /></template>
            <template v-if="keyword" #suffix>
              <button type="button" class="keyword-clear" title="清空关键词" @click="clearKeyword">
                <X :size="14" />
              </button>
            </template>
          </el-input>
          <button v-if="hasActiveFilters" type="button" class="clear-all" @click="clearFilters">
            <X :size="13" /> 清除全部筛选
          </button>
          <button type="button" class="collapse-search" title="收起搜索" @click="showSearch = false">
            <ChevronDown :size="16" />
          </button>
        </div>
        <div class="search-grid">
          <!-- API Key filter -->
          <el-input :model-value="filterApiKey" placeholder="密钥名称" @update:model-value="onApiKeyInput">
            <template #prefix><Key :size="13" /></template>
          </el-input>
          <!-- Channel filter -->
          <el-input :model-value="filterChannel" placeholder="渠道名称" @update:model-value="onChannelInput">
            <template #prefix><Server :size="13" /></template>
          </el-input>
          <!-- Model filter -->
          <el-input :model-value="filterModel" placeholder="模型名称" @update:model-value="onModelInput">
            <template #prefix><Box :size="13" /></template>
          </el-input>
          <!-- Upstream type -->
          <el-select
            :model-value="filterUpstreamType"
            class="upstream-select"
            aria-label="来源类型"
            :empty-values="SELECT_EMPTY_VALUES"
            @update:model-value="onUpstreamTypeChange"
          >
            <el-option label="全部上游类型" value="" />
            <el-option label="API 渠道" value="channel" />
            <el-option label="Auth 账号" value="auth_account" />
          </el-select>
          <!-- Trace ID filter -->
          <el-input :model-value="filterTraceId" placeholder="Trace ID" @update:model-value="onTraceIdInput">
            <template #prefix><Search :size="13" /></template>
          </el-input>
          <!-- Date from -->
          <div class="date-field">
            <Calendar :size="13" class="date-icon" />
            <input
              type="date"
              aria-label="开始日期"
              class="date-input"
              :value="filterDateFrom"
              @input="onDateFromInput"
            />
          </div>
          <!-- Date to -->
          <div class="date-field">
            <Calendar :size="13" class="date-icon" />
            <input
              type="date"
              aria-label="结束日期"
              class="date-input"
              :value="filterDateTo"
              @input="onDateToInput"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- Table area — fills remaining height, scrolls internally -->
    <div class="table-area">
      <div class="table-card">
        <!-- 加载中（无数据） -->
        <div v-if="loading && logs.length === 0" class="state-box">
          <RefreshCw :size="40" class="spinning state-icon" />
          <p class="state-title">正在加载审计日志…</p>
        </div>
        <!-- 空态 / 加载失败 -->
        <div v-else-if="logs.length === 0" class="state-box">
          <template v-if="loadError">
            <AlertCircle :size="48" class="state-icon error" />
            <p class="state-title">日志加载失败</p>
            <p class="state-desc">请检查服务是否已启动</p>
            <button type="button" class="retry-btn" @click="load(page)">重新加载</button>
          </template>
          <template v-else>
            <ScrollText :size="48" class="state-icon" />
            <p class="state-title">暂无审计日志</p>
            <p class="state-desc">当有模型请求经过网关后，这里会显示调用记录</p>
          </template>
        </div>
        <template v-else>
          <!-- 固定表格布局 + 百分比列宽：列宽只由 colgroup 决定，展开行的
               colSpan 大块内容不再能把「模型」列撑长、也不再让表头错位；
               总和 <100% 时余量全部给「模型」列，故永远不会出现横向滚动条。 -->
          <div ref="tableWrapRef" class="table-wrap">
            <table class="logs-table">
              <colgroup>
                <col style="width: 4%" />
                <col style="width: 5%" />
                <col style="width: 10%" />
                <col v-if="showTraceColumn" style="width: 8%" />
                <col style="width: 8%" />
                <col style="width: 7%" />
                <col style="width: 10%" />
                <col />
                <col style="width: 8%" />
                <col style="width: 7%" />
                <col style="width: 7%" />
                <col style="width: 9%" />
                <col style="width: 7%" />
                <col style="width: 6%" />
              </colgroup>
              <thead>
                <tr>
                  <th class="th"></th>
                  <th class="th">#</th>
                  <th class="th">时间</th>
                  <th v-if="showTraceColumn" class="th">Trace ID</th>
                  <th class="th">密钥</th>
                  <th class="th">来源</th>
                  <th class="th">上游</th>
                  <th class="th">模型</th>
                  <th class="th">推理档位</th>
                  <th class="th">状态</th>
                  <th class="th th-right">安全</th>
                  <th class="th th-right">Token</th>
                  <th class="th th-right">耗时</th>
                  <th class="th th-more">
                    <button
                      type="button"
                      class="more-btn"
                      :class="{ on: showTraceColumn }"
                      :title="showTraceColumn ? '隐藏 Trace ID 列' : '显示 Trace ID 列'"
                      @click="showTraceColumn = !showTraceColumn"
                    >
                      <ChevronDown v-if="showTraceColumn" :size="13" />
                      <ChevronRight v-else :size="13" />
                      <span>更多</span>
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                <LogRow
                  v-for="log in logs"
                  :key="log.id"
                  :log="log"
                  :expanded="expandedId === log.id"
                  :detail="details[log.id]"
                  :detail-loading="detailLoadingId === log.id"
                  :show-trace-column="showTraceColumn"
                  @toggle="handleToggleLog(log.id)"
                  @delete="handleDeleteLog(log.id)"
                />
              </tbody>
            </table>
          </div>

          <!-- Pagination — fixed at bottom of table card -->
          <div class="pagination">
            <span class="page-info">
              共 {{ formatNumber(totalCount) }} 条 · 第 {{ currentPage + 1 }} / {{ totalPages }} 页
            </span>
            <div class="page-controls">
              <button
                type="button"
                class="action-secondary page-step"
                :disabled="currentPage === 0 || loading"
                @click="goto(currentPage - 1)"
              >
                上一页
              </button>
              <template v-for="(item, idx) in pageItems" :key="pageKey(item, idx)">
                <span v-if="item === '…'" class="page-ellipsis">…</span>
                <button
                  v-else
                  type="button"
                  class="page-num"
                  :class="{ active: item === currentPage }"
                  :disabled="loading"
                  @click="goto(item)"
                >
                  {{ pageText(item) }}
                </button>
              </template>
              <button
                type="button"
                class="action-secondary page-step"
                :disabled="currentPage >= totalPages - 1 || loading"
                @click="goto(currentPage + 1)"
              >
                下一页
              </button>
            </div>
          </div>
        </template>
      </div>
    </div>

    <!-- Clean modal（第一步：条件选择，含「清理日志 / 渠道清理」双 tab） -->
    <CleanLogsModal
      v-if="showCleanModal"
      :channels="channels"
      @load-channels="loadChannels"
      @confirm-logs="handleCleanLogs"
      @confirm-channel="handleCleanupChannel"
      @cancel="showCleanModal = false"
    />

    <!-- 清理确认（第二步：预览影响 + 备份提醒 + 二次确认） -->
    <CleanConfirmModal
      v-if="cleanConfirm"
      :kind="cleanConfirm.kind"
      :channel-name="cleanConfirm.channelName"
      :preview="cleanConfirm.preview"
      :running="cleanRunning"
      @confirm="handleConfirmClean"
      @cancel="cleanConfirm = null"
    />
  </div>
</template>

<style scoped lang="scss">
.logs-page {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
.logs-header {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 16px;
}
.logs-page .page-title {
  margin: 0;
  font-size: 28px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.02em;
  color: var(--el-text-color-primary);
}
.logs-subtitle {
  margin: 6px 0 0;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.header-actions {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 8px;
}
.action-secondary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 8px 12px;
  font-size: 13px;
  font-weight: 500;
  color: var(--el-text-color-regular);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
  &:hover:not(:disabled) {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-primary);
  }
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  &.active {
    border-color: var(--el-color-primary-light-7);
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
  }
  &.danger {
    color: var(--el-color-danger);
  }
}
.filtering-text {
  margin-left: 4px;
  font-size: 12px;
}
.spinning {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.filter-area {
  flex-shrink: 0;
  margin-bottom: 16px;
}
.chips-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 10px 14px;
}
.chip-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.chip-row-label {
  display: flex;
  flex-shrink: 0;
  width: 40px;
  align-items: center;
  gap: 4px;
  font-size: 10px;
  font-weight: 500;
  letter-spacing: 0.02em;
  color: var(--el-text-color-placeholder);
}
.chip-list {
  display: flex;
  min-width: 0;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}
.chip {
  display: inline-flex;
  max-width: 100%;
  align-items: center;
  gap: 4px;
  border-radius: 999px;
  border: 1px solid transparent;
  background: var(--el-fill-color-light);
  padding: 3px 8px;
  font-size: 11px;
  line-height: 1;
  color: var(--el-text-color-regular);
  cursor: pointer;
  transition: all 0.15s ease;
}
.chip-name {
  max-width: 150px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.chip-count {
  flex-shrink: 0;
  font-size: 10px;
  color: var(--el-text-color-placeholder);
  font-variant-numeric: tabular-nums;
}
.chip-x {
  flex-shrink: 0;
}
.chip-client {
  &:hover {
    border-color: color-mix(in srgb, #14b8a6 45%, transparent);
    background: color-mix(in srgb, #14b8a6 10%, transparent);
    color: #0f766e;
  }
  &.active {
    border-color: color-mix(in srgb, #14b8a6 60%, transparent);
    background: color-mix(in srgb, #14b8a6 12%, transparent);
    font-weight: 500;
    color: #0f766e;
    box-shadow: 0 0 0 1px color-mix(in srgb, #14b8a6 25%, transparent);
    .chip-count,
    .chip-x {
      color: #14b8a6;
    }
  }
}
:global(html.dark) .chip-client:hover,
:global(html.dark) .chip-client.active {
  color: #5eead4;
}
.chip-channel {
  &:hover {
    border-color: var(--el-color-primary-light-7);
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
  }
  &.active {
    border-color: rgba(47, 111, 237, 0.6);
    background: var(--el-color-primary-light-9);
    font-weight: 500;
    color: var(--el-color-primary);
    box-shadow: 0 0 0 1px rgba(47, 111, 237, 0.25);
    .chip-count,
    .chip-x {
      color: var(--el-color-primary);
    }
  }
}

.search-panel {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  box-shadow: var(--app-card-shadow);
  padding: 16px;
}
.search-main {
  display: flex;
  align-items: center;
  gap: 12px;
}
.keyword-input {
  flex: 1;
  min-width: 0;
}
.keyword-clear {
  display: flex;
  border: none;
  background: none;
  padding: 0;
  color: var(--el-text-color-placeholder);
  cursor: pointer;
  &:hover {
    color: var(--el-text-color-secondary);
  }
}
.clear-all {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 4px;
  border: none;
  border-radius: 8px;
  background: none;
  padding: 8px 10px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  &:hover {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-primary);
  }
}
.collapse-search {
  display: flex;
  flex-shrink: 0;
  border: none;
  border-radius: 8px;
  background: none;
  padding: 8px;
  color: var(--el-text-color-placeholder);
  cursor: pointer;
  &:hover {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-regular);
  }
}
.search-grid {
  display: grid;
  grid-template-columns: repeat(1, minmax(0, 1fr));
  gap: 12px;
  margin-top: 12px;
  border-top: 1px solid var(--el-border-color-extra-light);
  padding-top: 12px;
  @media (min-width: 640px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  @media (min-width: 1024px) {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
.upstream-select {
  width: 100%;
}
.date-field {
  position: relative;
  display: flex;
  align-items: center;
}
.date-icon {
  position: absolute;
  left: 12px;
  pointer-events: none;
  color: var(--el-text-color-placeholder);
}
.date-input {
  box-sizing: border-box;
  width: 100%;
  border-radius: 8px;
  border: 1px solid transparent;
  background: var(--el-fill-color-light);
  padding: 8px 12px 8px 32px;
  font-size: 13px;
  color: var(--el-text-color-regular);
  outline: none;
  transition: border-color 0.15s ease, background-color 0.15s ease, box-shadow 0.15s ease;
  &:focus {
    border-color: var(--el-color-primary);
    background: var(--app-surface);
    box-shadow: 0 0 0 2px var(--el-color-primary-light-8);
  }
}

.table-area {
  display: flex;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
.table-card {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  overflow: hidden;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
}
.state-box {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  text-align: center;
}
.state-icon {
  color: var(--el-text-color-placeholder);
  &.error {
    color: var(--el-color-danger);
    opacity: 0.7;
  }
}
.state-title {
  margin: 0;
  font-size: 16px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.state-desc {
  margin: 0;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.retry-btn {
  margin-top: 4px;
  border: none;
  border-radius: 8px;
  background: var(--el-color-primary);
  padding: 8px 16px;
  font-size: 12px;
  font-weight: 500;
  color: #fff;
  cursor: pointer;
  &:hover {
    background: var(--el-color-primary-dark-2);
  }
}
.table-wrap {
  flex: 1;
  min-height: 0;
  overflow: auto;
}
.logs-table {
  width: 100%;
  table-layout: fixed;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 14px;
}
.logs-table thead th {
  position: sticky;
  top: 0;
  z-index: 20;
  border-bottom: 1px solid var(--el-border-color-lighter);
  background: color-mix(in srgb, var(--app-surface) 90%, transparent);
  backdrop-filter: blur(6px);
  color: var(--el-text-color-secondary);
}
.th {
  overflow: hidden;
  padding: 12px 8px;
  text-align: left;
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.th-right {
  text-align: right;
}
.th-more {
  padding: 12px 8px;
}
.more-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  border: none;
  background: none;
  padding: 0;
  font-size: 11px;
  font-weight: 500;
  white-space: nowrap;
  color: var(--el-text-color-placeholder);
  cursor: pointer;
  transition: color 0.15s ease;
  &:hover {
    color: var(--el-text-color-regular);
  }
  &.on {
    color: var(--el-color-primary);
  }
}
.pagination {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border-top: 1px solid var(--el-border-color-lighter);
  background: color-mix(in srgb, var(--app-surface) 60%, transparent);
  padding: 10px 16px;
}
.page-info {
  font-size: 14px;
  color: var(--el-text-color-secondary);
  white-space: nowrap;
}
.page-controls {
  display: flex;
  align-items: center;
  gap: 4px;
}
.page-step {
  padding: 6px 12px;
  font-size: 13px;
}
.page-ellipsis {
  padding: 0 6px;
  font-size: 14px;
  color: var(--el-text-color-secondary);
  user-select: none;
}
.page-num {
  min-width: 30px;
  border: none;
  border-radius: 6px;
  background: none;
  padding: 4px 6px;
  font-size: 13px;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover:not(:disabled) {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-primary);
  }
  &:disabled {
    cursor: not-allowed;
  }
  &.active {
    background: var(--el-color-primary);
    font-weight: 500;
    color: #fff;
  }
}
</style>
