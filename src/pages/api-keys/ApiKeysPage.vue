<script setup lang="ts">
import { h, onMounted, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { apiKeyApi } from "../../lib/api";
import type { ApiKey, ApiKeyStats } from "../../types";
import { formatNumber, formatTime } from "../../lib/constants";
import { writeClipboard } from "../../lib/runtime";
import {
  Plus, Key, Trash2, Power, Check, Copy, CalendarClock,
  Database, BookOpen, Activity, Clock, Zap, Pencil,
} from "lucide-vue-next";
import SuccessRateRing from "./components/SuccessRateRing.vue";
import LatencyBar from "./components/LatencyBar.vue";
import ApiKeyForm from "./components/ApiKeyForm.vue";
import KnowledgeAccessDialog from "./components/KnowledgeAccessDialog.vue";
import WikiAccessDialog from "./components/WikiAccessDialog.vue";

const keys = ref<ApiKey[]>([]);
const stats = ref<Record<string, ApiKeyStats>>({});
// 各密钥的知识库 / Wiki 授权数量，用于卡片右侧图标的数字角标。
const kbCounts = ref<Record<string, number>>({});
const wikiCounts = ref<Record<string, number>>({});
const showForm = ref(false);
const knowledgeKey = ref<ApiKey | null>(null);
const wikiKey = ref<ApiKey | null>(null);
const editKey = ref<ApiKey | null>(null);
const copied = ref<string | null>(null);

async function load() {
  const [ks, st] = await Promise.all([
    apiKeyApi.getAll().catch(() => []),
    apiKeyApi.getStats().catch(() => []),
  ]);
  keys.value = ks;
  stats.value = Object.fromEntries(st.map((s) => [s.api_key_id, s]));
  // 并行拉取每个密钥的知识库 / Wiki 授权列表，角标展示已授权数量。
  const [kbLists, wikiLists] = await Promise.all([
    Promise.all(ks.map((k) => apiKeyApi.getKnowledgeAccess(k.id).catch(() => [] as string[]))),
    Promise.all(ks.map((k) => apiKeyApi.getWikiAccess(k.id).catch(() => [] as string[]))),
  ]);
  kbCounts.value = Object.fromEntries(ks.map((k, i) => [k.id, kbLists[i].length]));
  wikiCounts.value = Object.fromEntries(ks.map((k, i) => [k.id, wikiLists[i].length]));
}

onMounted(() => {
  void load();
});

async function handleDelete(target: ApiKey) {
  try {
    await apiKeyApi.delete(target.id);
    void load();
  } catch (e) {
    ElMessage.error(`删除失败: ${e}`);
  }
}

async function confirmDelete(target: ApiKey) {
  try {
    await ElMessageBox.confirm(
      h("div", { class: "key-delete-confirm" }, [
        h("div", { class: "row" }, [
          h("span", { class: "label" }, "密钥名称"),
          h("span", { class: "value" }, target.name),
        ]),
        h("div", { class: "row key" }, target.key),
      ]),
      "删除密钥",
      {
        type: "warning",
        confirmButtonText: "确认删除",
        cancelButtonText: "取消",
      },
    );
    await handleDelete(target);
  } catch {
    /* 用户取消 */
  }
}

async function handleToggle(k: ApiKey) {
  await apiKeyApi.update({ id: k.id, status: k.status === 1 ? 0 : 1 });
  void load();
}

// FIX-13：列表只回掩码；复制前按 id 取完整密钥，复制出的永远是可用密钥。
async function copyKey(id: string) {
  try {
    const full = await apiKeyApi.getFull(id);
    void writeClipboard(full);
    copied.value = id;
    setTimeout(() => {
      copied.value = null;
    }, 2000);
  } catch (e) {
    console.error("Failed to load full key:", e);
  }
}

function successRate(s: ApiKeyStats): number {
  return s.success_calls + s.failed_calls > 0
    ? (s.success_calls / (s.success_calls + s.failed_calls)) * 100
    : 0;
}

function cacheRate(s: ApiKeyStats): number {
  return s.prompt_tokens > 0 ? (s.cached_tokens / s.prompt_tokens) * 100 : 0;
}

function lastCallText(s: ApiKeyStats | undefined): string {
  return s?.last_call_at ? formatTime(s.last_call_at) : "";
}
</script>

<template>
  <div class="page-shell keys-page">
    <div class="page-header">
      <div>
        <h1 class="page-title">密钥管理</h1>
        <p class="page-subtitle">为下游应用生成访问凭证，并跟踪配额与有效期</p>
      </div>
      <el-button type="primary" @click="showForm = true">
        <Plus :size="16" /> 新建密钥
      </el-button>
    </div>

    <!-- 空态 -->
    <div v-if="keys.length === 0" class="empty-state">
      <Key :size="48" class="empty-icon" />
      <p class="empty-title">还没有创建任何密钥</p>
      <p class="empty-desc">创建后即可让客户端通过 OpenAI 兼容协议接入 WaLiAPI</p>
    </div>

    <!-- 密钥卡片列表 -->
    <div v-else class="cards">
      <div v-for="k in keys" :key="k.id" class="key-card">
        <div class="card-body">
          <div class="name-row">
            <span class="status-dot" :class="{ on: k.status === 1 }" />
            <button type="button" class="name-btn" title="点击复制密钥" @click="copyKey(k.id)">
              <h3 class="key-name">{{ k.name }}</h3>
              <Check v-if="copied === k.id" :size="13" class="copied-icon" />
              <Copy v-else :size="13" class="copy-icon" />
            </button>
          </div>

          <div class="key-box">
            <code class="key-mono">{{ k.key }}</code>
            <button type="button" class="copy-btn" title="复制完整密钥" @click="copyKey(k.id)">
              <Check v-if="copied === k.id" :size="14" class="copied-icon" />
              <Copy v-else :size="14" />
            </button>
          </div>

          <!-- 元信息行 -->
          <div class="meta-row">
            <span class="pill" :class="k.status === 1 ? 'on' : 'off'">
              <span class="pill-dot" :class="{ on: k.status === 1 }" />
              {{ k.status === 1 ? "已启用" : "已禁用" }}
            </span>
            <span class="pill neutral">
              <Zap :size="11" />
              Token 配额：{{ k.quota_limit > 0 ? `${k.quota_used} / ${k.quota_limit}` : "不限" }}
            </span>
            <span v-if="k.expires_at" class="pill warn">
              <CalendarClock :size="11" />
              {{ formatTime(k.expires_at) }}
            </span>
            <span class="pill faint">{{ formatTime(k.created_at) }}</span>
          </div>

          <!-- 使用量统计 -->
          <div v-if="stats[k.id]" class="stats-box">
            <div class="stats-head">
              <span class="stats-title"><Activity :size="12" /> 使用统计</span>
              <span v-if="lastCallText(stats[k.id])" class="stats-last">
                最后调用 {{ lastCallText(stats[k.id]) }}
              </span>
            </div>
            <div class="stats-body">
              <div class="ring-col">
                <SuccessRateRing :rate="successRate(stats[k.id])" />
                <span class="ring-label">成功率</span>
              </div>
              <div class="v-divider" />
              <div class="metrics">
                <div class="metric">
                  <div class="metric-label"><Activity :size="11" /> 调用</div>
                  <div class="metric-value">{{ formatNumber(stats[k.id].total_calls) }}</div>
                  <div class="metric-sub">
                    成功 {{ formatNumber(stats[k.id].success_calls) }} / 失败 {{ formatNumber(stats[k.id].failed_calls) }}
                  </div>
                </div>
                <div class="metric">
                  <div class="metric-label"><Zap :size="11" /> Token</div>
                  <div class="metric-value">{{ formatNumber(stats[k.id].total_tokens) }}</div>
                  <div class="metric-sub">
                    ↑{{ formatNumber(stats[k.id].prompt_tokens) }} ↓{{ formatNumber(stats[k.id].completion_tokens) }}
                  </div>
                  <div class="metric-cache" title="命中上游缓存的 prompt token 量及占输入比">
                    缓存 {{ formatNumber(stats[k.id].cached_tokens) }} · {{ cacheRate(stats[k.id]).toFixed(1) }}%
                  </div>
                </div>
                <div class="metric">
                  <div class="metric-label"><Clock :size="11" /> 延迟</div>
                  <div class="latency-slot">
                    <LatencyBar :latency-ms="stats[k.id].avg_latency_ms" />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- 允许的模型 -->
          <div v-if="k.allowed_models.length > 0" class="models-row">
            <span v-for="model in k.allowed_models" :key="model" class="model-tag">{{ model }}</span>
          </div>
        </div>

        <!-- 右侧操作列 -->
        <div class="actions-col">
          <button
            type="button"
            class="action-btn"
            :title="k.status === 1 ? '禁用' : '启用'"
            @click="handleToggle(k)"
          >
            <Power :size="16" :class="k.status === 1 ? 'power-on' : 'power-off'" />
          </button>
          <button
            type="button"
            class="action-btn relative"
            title="知识库查询权限"
            :aria-label="`配置 ${k.name} 的知识库查询权限，已授权 ${kbCounts[k.id] ?? 0} 个知识库`"
            @click="knowledgeKey = k"
          >
            <Database :size="16" />
            <span v-if="(kbCounts[k.id] ?? 0) > 0" class="badge" :title="`已授权 ${kbCounts[k.id]} 个知识库`">
              {{ kbCounts[k.id]! > 99 ? "99+" : kbCounts[k.id] }}
            </span>
          </button>
          <button
            type="button"
            class="action-btn relative"
            title="Wiki 查询权限"
            :aria-label="`配置 ${k.name} 的 Wiki 查询权限，已授权 ${wikiCounts[k.id] ?? 0} 个 Wiki 项目`"
            @click="wikiKey = k"
          >
            <BookOpen :size="16" />
            <span v-if="(wikiCounts[k.id] ?? 0) > 0" class="badge" :title="`已授权 ${wikiCounts[k.id]} 个 Wiki 项目`">
              {{ wikiCounts[k.id]! > 99 ? "99+" : wikiCounts[k.id] }}
            </span>
          </button>
          <button type="button" class="action-btn" title="编辑" @click="editKey = k">
            <Pencil :size="16" />
          </button>
          <button type="button" class="action-btn danger" title="删除" @click="confirmDelete(k)">
            <Trash2 :size="16" />
          </button>
        </div>
      </div>
    </div>

    <ApiKeyForm v-if="showForm" @close="showForm = false" @saved="showForm = false; load()" />
    <ApiKeyForm
      v-if="editKey"
      :edit-key="editKey"
      @close="editKey = null"
      @saved="editKey = null; load()"
    />
    <KnowledgeAccessDialog
      v-if="knowledgeKey"
      :api-key="knowledgeKey"
      @close="knowledgeKey = null; load()"
    />
    <WikiAccessDialog v-if="wikiKey" :api-key="wikiKey" @close="wikiKey = null; load()" />
  </div>
</template>

<style scoped lang="scss">
.keys-page {
  display: flex;
  flex-direction: column;
  gap: 24px;
}
.page-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.page-subtitle {
  margin: 2px 0 0;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

// 空态
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  border-radius: 24px;
  background: var(--app-surface);
  padding: 48px 24px;
}
.empty-icon { color: var(--el-text-color-placeholder); }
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

// 卡片列表
.cards {
  display: grid;
  grid-template-columns: 1fr;
  gap: 16px;
  @media (min-width: 1280px) {
    grid-template-columns: 1fr 1fr;
  }
}
.key-card {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  border-radius: 24px;
  background: var(--app-surface);
  padding: 20px;
}
.card-body {
  min-width: 0;
  flex: 1;
}
.name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}
.status-dot {
  height: 10px;
  width: 10px;
  flex-shrink: 0;
  border-radius: 999px;
  background: var(--el-text-color-disabled);
  &.on {
    background: var(--el-color-success);
    box-shadow: 0 0 16px rgba(52, 211, 153, 0.8);
  }
}
.name-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  border: none;
  background: none;
  padding: 0;
  cursor: pointer;
  text-align: left;
}
.key-name {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--el-text-color-primary);
  transition: color 0.15s ease;
}
.name-btn:hover .key-name { color: var(--el-color-primary); }
.copied-icon { color: var(--el-color-success); }
.copy-icon {
  color: transparent;
  .name-btn:hover & { color: var(--el-text-color-secondary); }
}
.key-box {
  display: flex;
  align-items: center;
  gap: 8px;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-dark);
  padding: 12px;
}
.key-mono {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: ui-monospace, monospace;
  font-size: 12px;
  color: var(--el-text-color-primary);
}
.copy-btn {
  flex-shrink: 0;
  display: flex;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
  background: transparent;
  padding: 8px 12px;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  transition: background-color 0.15s ease;
  &:hover { background: var(--el-fill-color-light); }
}

// 元信息
.meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 16px;
}
.pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border-radius: 999px;
  padding: 4px 10px;
  font-size: 12px;
  font-weight: 500;
  &.on {
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
  }
  &.off {
    background: var(--el-fill-color);
    color: var(--el-text-color-secondary);
  }
  &.neutral {
    background: var(--el-fill-color);
    color: var(--el-text-color-regular);
  }
  &.warn {
    background: var(--el-color-warning-light-9);
    color: var(--el-color-warning);
  }
  &.faint {
    background: var(--el-fill-color);
    color: var(--el-text-color-placeholder);
  }
}
.pill-dot {
  height: 6px;
  width: 6px;
  border-radius: 999px;
  background: var(--el-text-color-disabled);
  &.on { background: var(--el-color-success); }
}

// 统计卡
.stats-box {
  margin-top: 16px;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 16px;
}
.stats-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}
.stats-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--el-text-color-placeholder);
}
.stats-last {
  font-size: 11px;
  color: var(--el-text-color-placeholder);
}
.stats-body {
  display: flex;
  align-items: center;
  gap: 16px;
}
.ring-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}
.ring-label {
  font-size: 10px;
  font-weight: 500;
  color: var(--el-text-color-placeholder);
}
.v-divider {
  height: 56px;
  width: 1px;
  flex-shrink: 0;
  background: var(--el-border-color-lighter);
}
.metrics {
  flex: 1;
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 10px;
}
.metric-label {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--el-text-color-placeholder);
}
.metric-value {
  font-size: 18px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--el-text-color-primary);
}
.metric-sub {
  font-size: 10px;
  color: var(--el-text-color-placeholder);
}
.metric-cache {
  font-size: 10px;
  color: var(--el-color-success);
}
.latency-slot { margin-top: 4px; }

// 模型标签
.models-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 16px;
}
.model-tag {
  border-radius: 999px;
  background: var(--el-color-primary-light-9);
  padding: 4px 10px;
  font-size: 12px;
  color: var(--el-color-primary);
}

// 操作列
.actions-col {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex-shrink: 0;
}
.action-btn {
  position: relative;
  display: flex;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
  background: transparent;
  padding: 8px 12px;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover { background: var(--el-fill-color-light); color: var(--el-text-color-primary); }
  &.danger {
    color: var(--el-color-danger-light-3);
    &:hover { color: var(--el-color-danger); }
  }
}
.power-on { color: var(--el-color-success-light-3); }
.power-off { color: var(--el-text-color-placeholder); }
.badge {
  position: absolute;
  top: -6px;
  right: -6px;
  display: flex;
  height: 18px;
  min-width: 18px;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  background: var(--el-color-primary);
  padding: 0 4px;
  font-size: 10px;
  font-weight: 600;
  line-height: 1;
  color: #fff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1);
}
</style>

<style lang="scss">
// ElMessageBox 自定义内容（非 scoped：弹窗挂 body 下）
.key-delete-confirm {
  .row {
    display: flex;
    gap: 8px;
    align-items: baseline;
    & + .row { margin-top: 6px; }
  }
  .label { color: var(--el-text-color-secondary); font-size: 13px; }
  .value { font-weight: 600; color: var(--el-text-color-primary); }
  .key {
    font-family: ui-monospace, monospace;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    word-break: break-all;
  }
}
</style>
