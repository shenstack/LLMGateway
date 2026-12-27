<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { statsApi } from "../../lib/api";
import type { DashboardStats, ModelStats, TokenTrendPoint, PromptPartStat } from "../../types";
import { formatNumber, formatDuration } from "../../lib/constants";
import {
  Activity, Radio, Key, Zap, TrendingUp, ShieldCheck, Workflow, Plus, BookOpen,
  FileText, Globe, HelpCircle, X, Check, Database, Terminal, Network,
  Puzzle, DatabaseZap,
} from "lucide-vue-next";
import type { Component } from "vue";
import RouteMapCard from "./components/RouteMapCard.vue";
import TokenHeatmap from "./components/TokenHeatmap.vue";
import TokenTrendChart from "./components/TokenTrendChart.vue";
import ModelDistributionTable from "./components/ModelDistributionTable.vue";
import PromptPartComposition from "./components/PromptPartComposition.vue";

const router = useRouter();

const stats = ref<DashboardStats | null>(null);
const modelStats = ref<ModelStats[]>([]);
const tokenTrend = ref<TokenTrendPoint[]>([]);
const partStats = ref<PromptPartStat[]>([]);
const trendHours = ref<24 | 168 | 720>(24);
const showInputToken = ref(true);
const showOutputToken = ref(true);
const showCachedToken = ref(true);
const loadError = ref(false);
const showHelp = ref(false);

let statsTimer: ReturnType<typeof setInterval> | undefined;
let modelTimer: ReturnType<typeof setInterval> | undefined;
let trendTimer: ReturnType<typeof setInterval> | undefined;
let partTimer: ReturnType<typeof setInterval> | undefined;

// 趋势图刷新周期随区间切换重建
function startTrendTimer() {
  if (trendTimer) clearInterval(trendTimer);
  const doLoad = () =>
    statsApi.getTokenTrend(trendHours.value).then((rows) => (tokenTrend.value = rows)).catch(() => {});
  doLoad();
  trendTimer = setInterval(doLoad, 30000);
}

onMounted(() => {
  const loadStats = () =>
    statsApi.getDashboard().then((s) => (stats.value = s)).catch(() => (loadError.value = true));
  loadStats();
  statsTimer = setInterval(loadStats, 10000);

  const loadModels = () =>
    statsApi.getModelStats().then((rows) => (modelStats.value = rows)).catch(() => {});
  loadModels();
  modelTimer = setInterval(loadModels, 10000);

  startTrendTimer();

  // 上下文构成（迁移 048）：近 24h 按消息分类的 token 聚合，与趋势图同节奏刷新。
  const loadParts = () =>
    statsApi.getPromptPartStats(24).then((rows) => (partStats.value = rows)).catch(() => {});
  loadParts();
  partTimer = setInterval(loadParts, 30000);
});

// trendHours 变化时重建趋势轮询（React 版为 useEffect [trendHours]）
watch(trendHours, () => startTrendTimer());

onBeforeUnmount(() => {
  if (statsTimer) clearInterval(statsTimer);
  if (modelTimer) clearInterval(modelTimer);
  if (trendTimer) clearInterval(trendTimer);
  if (partTimer) clearInterval(partTimer);
});

function reload() {
  window.location.reload();
}

function go(path: string) {
  void router.push(path);
}

// 服务可用率 = 可用上游 / 全部上游，上游包含 API 渠道与 Auth 账号两类。
// 字段缺失（旧后端 + 新前端的版本错位）按 0 优雅降级，避免 NaN（NEW-4）。
const availability = computed(() => {
  if (!stats.value) return 0;
  const activeUpstreams = (stats.value.active_channels ?? 0) + (stats.value.active_auth_accounts ?? 0);
  const totalUpstreams = (stats.value.total_channels ?? 0) + (stats.value.total_auth_accounts ?? 0);
  return totalUpstreams > 0 ? Math.round((activeUpstreams / totalUpstreams) * 100) : 0;
});

function cacheRate(cached: number, prompt: number): string {
  return prompt > 0 ? `${Math.round((cached / prompt) * 100)}%` : "0%";
}

// 上 5：请求与渠道 | 下 5：知识服务
const topMetrics = computed(() => {
  const s = stats.value;
  if (!s) return [];
  return [
    { label: "今日请求", value: formatNumber(s.today_requests), icon: Activity, tone: "t-blue" },
    { label: "今日 Token", value: formatNumber(s.today_total_tokens), icon: Zap, tone: "t-amber" },
    { label: "今日缓存命中", value: cacheRate(s.today_cached_tokens, s.today_prompt_tokens), sub: `节省 ${formatNumber(s.today_cached_tokens)} tokens`, icon: DatabaseZap, tone: "t-emerald" },
    { label: "平均延迟", value: formatDuration(Math.round(s.avg_latency_ms)), sub: s.avg_ttft_ms > 0 ? `首字 ${formatDuration(Math.round(s.avg_ttft_ms))}` : undefined, icon: Workflow, tone: "t-violet" },
    { label: "活跃上游", value: `${(s.active_channels ?? 0) + (s.active_auth_accounts ?? 0)}/${(s.total_channels ?? 0) + (s.total_auth_accounts ?? 0)}`, sub: `渠道 ${s.active_channels}/${s.total_channels} · 账号 ${s.active_auth_accounts}/${s.total_auth_accounts}`, icon: Radio, tone: "t-teal" },
    { label: "累计 Token", value: formatNumber(s.total_tokens), sub: `${formatNumber(s.total_requests)} 次请求`, icon: TrendingUp, tone: "t-indigo" },
  ] as Array<{ label: string; value: string; sub?: string; icon: Component; tone: string }>;
});

const quickActions = [
  { title: "新建渠道", icon: Plus, action: () => go("/channels") },
  { title: "管理密钥", icon: Key, action: () => go("/api-keys") },
  { title: "创建 RAG", icon: Database, action: () => go("/services/knowledge-base") },
  { title: "Wiki 知识库", icon: Network, action: () => go("/services/wiki") },
  { title: "Skills", icon: Puzzle, action: () => go("/services/skills") },
  { title: "接入示例", icon: BookOpen, action: () => go("/usage") },
  { title: "审计日志", icon: FileText, action: () => go("/logs") },
  { title: "安全设置", icon: ShieldCheck, action: () => go("/settings") },
  { title: "渠道管理", icon: Globe, action: () => go("/channels") },
  { title: "MCP", icon: Terminal, action: () => go("/services/mcp") },
];

const HELP_STEPS = [
  {
    num: "1",
    required: true,
    title: "添加上游渠道",
    desc: "进入「渠道管理」页面，点击「新建渠道」，填写名称、Base URL、API Key 和支持的模型，保存即可。",
    route: "/channels",
    routeLabel: "前往渠道管理",
  },
  {
    num: "2",
    required: true,
    title: "创建本地密钥",
    desc: "进入「API 密钥」页面，点击「新建密钥」生成 `sk-waliapi-*` 格式的本地访问令牌，用于下游客户端调用。",
    route: "/api-keys",
    routeLabel: "前往 API 密钥",
  },
  {
    num: "3",
    required: true,
    title: "查看接入示例",
    desc: "进入「接入示例」页面，复制 cURL / Python / Node.js 代码，将 `base_url` 指向 `http://127.0.0.1:8777/v1`，使用本地密钥即可调用。",
    route: "/usage",
    routeLabel: "前往接入示例",
  },
  {
    num: "4",
    required: false,
    title: "配置服务与重试",
    desc: "在「设置 → 服务配置」中调整监听地址与端口；在「重试策略」中开启失败自动重试，提升服务稳定性。",
    route: "/settings",
    routeLabel: "前往设置",
  },
  {
    num: "5",
    required: false,
    title: "开启安全审计",
    desc: "在「设置 → 安全审计」中启用请求风险检测，自动识别凭证泄露、敏感路径、工具外联与 Unicode 隐写。",
    route: "/settings",
    routeLabel: "前往安全设置",
  },
];

function goFromHelp(route: string) {
  go(route);
  showHelp.value = false;
}

const availTone = computed(() =>
  availability.value >= 80 ? "ok" : availability.value >= 50 ? "mid" : "bad",
);
</script>

<template>
  <div class="page-shell dash">
    <!-- 数据加载失败 / 加载中 -->
    <div v-if="loadError && !stats" class="state">
      <p>数据加载失败，请检查服务是否已启动。</p>
      <el-button type="primary" size="small" @click="reload">重新加载</el-button>
    </div>
    <div v-else-if="!stats" class="state loading">加载中...</div>

    <template v-else>
      <!-- 顶部：欢迎 + 快速操作 -->
      <section class="hero">
        <div class="hero-row">
          <div class="hero-main">
            <div class="hero-badge"><Workflow class="badge-icon" /> 控制台首页</div>
            <div class="hero-title-row">
              <h1 class="hero-title">欢迎使用 WaLiAPI</h1>
              <button type="button" class="help-btn" title="使用帮助" @click="showHelp = true">
                <HelpCircle :size="16" />
              </button>
            </div>
            <p class="hero-desc">
              在一个统一入口中管理上游模型渠道、下游密钥、请求统计与故障切换，让本地 LLM 网关更稳定、更清晰、更易运维。
            </p>

            <!-- 快速操作按钮 -->
            <div class="quick-actions">
              <button v-for="qa in quickActions" :key="qa.title" type="button" class="quick-btn" @click="qa.action()">
                <component :is="qa.icon" :size="14" />
                {{ qa.title }}
              </button>
            </div>
          </div>

          <!-- 健康度徽章 -->
          <div class="avail-wrap">
            <div class="avail" :class="availTone">
              <ShieldCheck :size="20" class="avail-icon" />
              <div>
                <div class="avail-label">服务可用率</div>
                <div class="avail-value">{{ availability }}%</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- 指标卡片 — 单排核心指标 -->
      <div class="metrics">
        <div v-for="m in topMetrics" :key="m.label" class="metric-card">
          <div class="metric-icon-wrap" :class="m.tone">
            <component :is="m.icon" :size="16" />
          </div>
          <div class="metric-value">{{ m.value }}</div>
          <div class="metric-label">{{ m.label }}</div>
          <div v-if="m.sub" class="metric-sub">{{ m.sub }}</div>
        </div>
      </div>

      <!-- 知识服务一行小卡（从指标区降级，弱化视觉重量） -->
      <div class="kb-strip">
        <span class="kb-title"><Database :size="14" class="kb-icon" /> 知识服务</span>
        <span>RAG <b>{{ stats.total_knowledge_bases }}</b> 库 · {{ stats.total_kb_documents }} 文档 · {{ stats.total_kb_chunks }} 切片</span>
        <span>Wiki <b>{{ stats.total_wiki_projects }}</b> 项目 · {{ stats.total_wiki_pages }} 页面</span>
        <span>缓存命中 <b>{{ cacheRate(stats.total_cached_tokens, stats.total_prompt_tokens) }}</b>（累计节省 {{ formatNumber(stats.total_cached_tokens) }} tokens）</span>
      </div>

      <!-- 网关路由动态图（调用方 → 网关 → 渠道，可观测性 P4） -->
      <RouteMapCard />

      <!-- Token 趋势（左）+ Token 热力图（右）：宽屏左右分栏（1:1），窄屏纵向堆叠 -->
      <div class="charts">
        <div class="min-w0">
          <TokenTrendChart
            :data="tokenTrend"
            :hours="trendHours"
            :show-input="showInputToken"
            :show-output="showOutputToken"
            :show-cached="showCachedToken"
            @hours-change="(h) => (trendHours = h)"
            @toggle-input="showInputToken = !showInputToken"
            @toggle-output="showOutputToken = !showOutputToken"
            @toggle-cached="showCachedToken = !showCachedToken"
          />
        </div>
        <div class="min-w0">
          <TokenHeatmap />
        </div>
      </div>

      <!-- 模型分布（通栏紧凑列表） -->
      <ModelDistributionTable :data="modelStats" />

      <!-- 上下文构成（近 24h 按消息分类的 token 聚合，紧凑单行） -->
      <PromptPartComposition :data="partStats" />

      <!-- 运维建议 -->
      <section class="advice">
        <div class="advice-head">
          <div>
            <h2 class="advice-title">运维建议</h2>
            <p class="advice-sub">根据当前系统状态给出的运维参考</p>
          </div>
          <TrendingUp class="advice-icon" :size="20" />
        </div>
        <div class="advice-grid">
          <div class="advice-card">
            <div class="advice-card-head"><Radio :size="16" class="ai-emerald" /><span>渠道健康度</span></div>
            <p class="advice-text">
              {{ availability >= 80
                ? "当前上游运行正常，渠道与账号线路可用。"
                : availability >= 50
                  ? "部分上游不可用，建议检查渠道与 Auth 账号并启用备用线路。"
                  : "活跃上游较少，请前往渠道/Auth 账号页测试并启用。" }}
            </p>
          </div>
          <div class="advice-card">
            <div class="advice-card-head"><Key :size="16" class="ai-indigo" /><span>密钥配额</span></div>
            <p class="advice-text">
              {{ stats.total_api_keys > 0
                ? `共 ${stats.total_api_keys} 个密钥，定期检查配额使用情况。`
                : "尚未创建密钥，请前往 API 密钥页创建。" }}
            </p>
          </div>
          <div class="advice-card">
            <div class="advice-card-head"><Activity :size="16" class="ai-blue" /><span>性能监控</span></div>
            <p class="advice-text">
              {{ stats.avg_latency_ms < 2000
                ? `平均延迟 ${formatDuration(Math.round(stats.avg_latency_ms))}，响应正常。`
                : `平均延迟 ${formatDuration(Math.round(stats.avg_latency_ms))}，建议查看日志排查慢请求。` }}
            </p>
          </div>
          <div class="advice-card">
            <div class="advice-card-head"><Network :size="16" class="ai-fuchsia" /><span>知识服务</span></div>
            <p class="advice-text">
              {{ stats.total_knowledge_bases > 0 || stats.total_wiki_projects > 0
                ? `${stats.total_knowledge_bases} 个 RAG · ${stats.total_wiki_projects} 个 Wiki，向量与投影正常运行。`
                : "尚未创建 RAG / Wiki，点击上方「创建 RAG」开始。" }}
            </p>
          </div>
        </div>
      </section>

      <!-- 使用帮助弹窗 -->
      <Teleport to="body">
        <div v-if="showHelp" class="help-mask" @click="showHelp = false">
          <div class="help-panel" @click.stop>
            <button type="button" class="help-close" aria-label="关闭帮助" @click="showHelp = false">
              <X :size="20" />
            </button>

            <div class="help-head">
              <div class="help-head-icon"><HelpCircle :size="20" /></div>
              <div>
                <h2 class="help-title">快速上手指南</h2>
                <p class="help-sub">几步完成本地 LLM 网关配置</p>
              </div>
            </div>

            <div class="help-steps">
              <div v-for="step in HELP_STEPS" :key="step.num" class="help-step">
                <div class="help-step-row">
                  <div class="help-num" :class="{ optional: !step.required }">{{ step.num }}</div>
                  <div class="flex1">
                    <div class="help-step-title-row">
                      <span class="help-step-title">{{ step.title }}</span>
                      <span v-if="step.required" class="req-tag"><Check :size="10" />必选</span>
                      <span v-else class="opt-tag">可选</span>
                    </div>
                    <p class="help-step-desc">{{ step.desc }}</p>
                    <button type="button" class="help-link" @click="goFromHelp(step.route)">
                      {{ step.routeLabel }}<span aria-hidden>→</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div class="help-log-tip">
              <div class="help-log-row">
                <FileText :size="16" class="help-log-icon" />
                <div>
                  <div class="help-log-title">调用后可查看审计日志</div>
                  <p class="help-log-desc">
                    发起请求后，进入「审计日志」页面查看每次调用的状态码、Token 消耗、工具调用、安全风险等级与上游路由详情。
                  </p>
                  <button type="button" class="help-link green" @click="goFromHelp('/logs')">
                    前往审计日志<span aria-hidden>→</span>
                  </button>
                </div>
              </div>
            </div>

            <div class="help-foot">
              <span class="help-foot-text">
                <b>1、2、3</b> 为必选步骤 · <b>4、5</b> 为可选增强
              </span>
              <el-button size="small" type="primary" round @click="showHelp = false">我知道了</el-button>
            </div>
          </div>
        </div>
      </Teleport>
    </template>
  </div>
</template>

<style scoped lang="scss">
.dash {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.state {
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

// 顶部欢迎区
.hero {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 20px;
  box-shadow: var(--app-card-shadow);
  @media (min-width: 768px) { padding: 24px; }
}
.hero-row {
  display: flex;
  flex-direction: column;
  gap: 20px;
  @media (min-width: 1280px) {
    flex-direction: row;
    align-items: flex-start;
    justify-content: space-between;
  }
}
.hero-main {
  max-width: 42rem;
}
.hero-badge {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border-radius: 999px;
  border: 1px solid var(--el-color-primary-light-7);
  background: var(--el-color-primary-light-9);
  padding: 4px 12px;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-color-primary);
}
.badge-icon { height: 14px; width: 14px; }
.hero-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}
.hero-title {
  margin: 0;
  font-size: 24px;
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--el-text-color-primary);
}
.help-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-light);
  padding: 4px;
  cursor: pointer;
  color: var(--el-text-color-placeholder);
  transition: all 0.15s ease;
  &:hover {
    border-color: var(--el-color-primary-light-7);
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
  }
}
.hero-desc {
  margin: 8px 0 0;
  font-size: 14px;
  line-height: 22px;
  color: var(--el-text-color-secondary);
}
.quick-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 16px;
}
.quick-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: 999px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-light);
  padding: 6px 12px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  color: var(--el-text-color-regular);
  transition: all 0.15s ease;
  &:hover {
    border-color: var(--el-color-primary-light-7);
    background: var(--app-surface);
    color: var(--el-color-primary);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
  }
}
.avail-wrap {
  display: flex;
  gap: 12px;
}
.avail {
  display: flex;
  align-items: center;
  gap: 10px;
  border-radius: 12px;
  border: 1px solid;
  padding: 12px 16px;
  &.ok {
    border-color: var(--el-color-success-light-5);
    background: var(--el-color-success-light-9);
    .avail-icon, .avail-value { color: var(--el-color-success); }
  }
  &.mid {
    border-color: var(--el-color-warning-light-5);
    background: var(--el-color-warning-light-9);
    .avail-icon, .avail-value { color: var(--el-color-warning); }
  }
  &.bad {
    border-color: var(--el-color-danger-light-5);
    background: var(--el-color-danger-light-9);
    .avail-icon, .avail-value { color: var(--el-color-danger); }
  }
}
.avail-icon { width: 20px; height: 20px; }
.avail-label {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.avail-value {
  font-size: 18px;
  font-weight: 600;
}

// 指标卡片
.metrics {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
  @media (min-width: 768px) { grid-template-columns: repeat(3, 1fr); }
  @media (min-width: 1024px) { grid-template-columns: repeat(6, 1fr); }
}
.metric-card {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 16px;
  box-shadow: var(--app-card-shadow);
}
.metric-icon-wrap {
  display: inline-flex;
  border-radius: 10px;
  padding: 8px;
  &.t-blue { background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
  &.t-amber { background: var(--el-color-warning-light-9); color: var(--el-color-warning); }
  &.t-emerald { background: var(--el-color-success-light-9); color: var(--el-color-success); }
  &.t-violet { background: var(--el-color-primary-light-9); color: #7c3aed; }
  &.t-teal { background: var(--el-color-success-light-9); color: #0d9488; }
  &.t-indigo { background: var(--el-color-primary-light-9); color: #4f46e5; }
}
.metric-value {
  margin-top: 12px;
  font-size: 24px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--el-text-color-primary);
}
.metric-label {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.metric-sub {
  margin-top: 2px;
  font-size: 11px;
  color: var(--el-text-color-placeholder);
}

// 知识服务小条
.kb-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: 24px;
  row-gap: 8px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: color-mix(in srgb, var(--app-surface) 60%, transparent);
  padding: 10px 16px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  b { font-weight: 600; color: var(--el-text-color-primary); }
}
.kb-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 500;
  color: var(--el-text-color-regular);
}
.kb-icon { color: #06b6d4; }

// 图表区
.charts {
  display: grid;
  grid-template-columns: 1fr;
  gap: 16px;
  @media (min-width: 1280px) { grid-template-columns: 1fr 1fr; }
}
.min-w0 { min-width: 0; }

// 运维建议
.advice {
  border-radius: 12px;
  background: var(--app-surface);
  padding: 24px;
}
.advice-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.advice-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.advice-sub {
  margin: 4px 0 0;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.advice-icon { color: var(--el-text-color-placeholder); }
.advice-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 12px;
  margin-top: 20px;
  @media (min-width: 768px) { grid-template-columns: repeat(2, 1fr); }
  @media (min-width: 1280px) { grid-template-columns: repeat(4, 1fr); }
}
.advice-card {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 16px;
}
.advice-card-head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.ai-emerald { color: var(--el-color-success); }
.ai-indigo { color: #4f46e5; }
.ai-blue { color: var(--el-color-primary); }
.ai-fuchsia { color: #d946ef; }
.advice-text {
  margin: 6px 0 0;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}

// 帮助弹窗
.help-mask {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow-y: auto;
  padding: 16px;
  background: rgba(0, 0, 0, 0.4);
  backdrop-filter: blur(4px);
}
.help-panel {
  position: relative;
  width: 100%;
  max-width: 32rem;
  max-height: 85vh;
  overflow-y: auto;
  margin: auto 0;
  border-radius: 14px;
  background: var(--app-surface);
  padding: 24px;
  box-shadow: var(--app-pop-shadow);
}
.help-close {
  position: absolute;
  top: 20px;
  right: 20px;
  display: flex;
  border: none;
  background: none;
  border-radius: 999px;
  padding: 4px;
  cursor: pointer;
  color: var(--el-text-color-placeholder);
  &:hover { background: var(--el-fill-color); color: var(--el-text-color-secondary); }
}
.help-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.help-head-icon {
  display: flex;
  border-radius: 8px;
  border: 1px solid var(--el-color-primary-light-7);
  background: var(--el-color-primary-light-9);
  padding: 10px;
  color: var(--el-color-primary);
}
.help-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.help-sub {
  margin: 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.help-steps {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin-top: 20px;
}
.help-step {
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 16px;
}
.help-step-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}
.help-num {
  display: flex;
  height: 24px;
  width: 24px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  color: #fff;
  background: var(--el-color-primary);
  &.optional { background: var(--el-text-color-placeholder); }
}
.flex1 { flex: 1; min-width: 0; }
.help-step-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.help-step-title {
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.req-tag {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  border-radius: 999px;
  background: var(--el-color-primary-light-9);
  padding: 2px 6px;
  font-size: 10px;
  font-weight: 500;
  color: var(--el-color-primary);
}
.opt-tag {
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  background: var(--el-fill-color);
  padding: 2px 6px;
  font-size: 10px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
}
.help-step-desc {
  margin: 4px 0 0;
  font-size: 14px;
  line-height: 20px;
  color: var(--el-text-color-secondary);
}
.help-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 8px;
  border: none;
  background: none;
  padding: 0;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  color: var(--el-color-primary);
  &:hover { color: var(--el-color-primary-dark-2); }
  &.green { color: var(--el-color-success); &:hover { color: var(--el-color-success-dark-2); } }
}
.help-log-tip {
  margin-top: 20px;
  border-radius: 12px;
  border: 1px solid var(--el-color-success-light-5);
  background: var(--el-color-success-light-9);
  padding: 16px;
}
.help-log-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}
.help-log-icon {
  margin-top: 2px;
  flex-shrink: 0;
  color: var(--el-color-success);
}
.help-log-title {
  font-size: 14px;
  font-weight: 500;
  color: var(--el-color-success-dark-2);
}
.help-log-desc {
  margin: 4px 0 0;
  font-size: 12px;
  line-height: 20px;
  color: var(--el-color-success);
}
.help-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 16px;
  border-radius: 12px;
  background: var(--el-fill-color);
  padding: 12px 16px;
}
.help-foot-text {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  b { font-weight: 600; color: var(--el-text-color-primary); }
}
</style>
