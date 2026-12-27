<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { apiKeyApi, authApi, channelApi, statsApi } from "../../../lib/api";
import type { ApiKey, AuthAccount, Channel, RouteFlow } from "../../../types";
import { formatNumber, formatDuration } from "../../../lib/constants";
import { listen } from "../../../lib/runtime";
import { Activity, Radio, Key, RefreshCw, Boxes, Gauge, ArrowRight } from "lucide-vue-next";
import UpstreamNode, { type MappingPairChip } from "./route-map/UpstreamNode.vue";
import ParticleLayer, { type RouteParticle } from "./route-map/ParticleLayer.vue";

/**
 * 网关路由动态图（可观测性 P4）——嵌入仪表盘的卡片。
 *
 * 三栏布局：左侧调用方（API Key），中间 WaLiAPI 网关，右侧上游渠道。
 * 连线为铺底 SVG 贝塞尔曲线，实时请求粒子沿 Key → 网关 → 渠道路径飞行
 * （数据面事件经 EventSink 桥推到前端）。右侧渠道节点附模型映射摘要与
 * 近 24h 流量（请求数 / 平均首字耗时），状态着色区分健康/探测失败。
 */

interface RouteEventPayload {
  api_key_name?: string | null;
  channel_name?: string | null;
  model?: string | null;
  status?: number | null;
  ts?: number;
}

let particleSeq = 0;

const keys = ref<ApiKey[]>([]);
const channels = ref<Channel[]>([]);
const accounts = ref<AuthAccount[]>([]);
const flow = ref<RouteFlow[]>([]);
const particles = ref<RouteParticle[]>([]);
const loading = ref(true);
const liveEvents = ref(0);

async function load() {
  loading.value = true;
  try {
    const [keysData, channelsData, accountsData, flowData] = await Promise.all([
      apiKeyApi.getAll(),
      channelApi.getAll(),
      authApi.accountsList().catch(() => [] as AuthAccount[]),
      statsApi.getRouteFlow(24).catch(() => [] as RouteFlow[]),
    ]);
    keys.value = keysData;
    channels.value = channelsData;
    accounts.value = accountsData;
    flow.value = flowData;
  } catch {
    // 静默降级：页面仍可展示静态拓扑
  } finally {
    loading.value = false;
  }
}

let flowTimer: ReturnType<typeof setInterval> | undefined;
let unsubs: Array<() => void> = [];

function pushParticle(
  keyName: string | null | undefined,
  channelName: string | null | undefined,
  failed: boolean,
  phase: RouteParticle["phase"] = "inflight",
  modelName?: string | null,
) {
  const p: RouteParticle = {
    id: ++particleSeq,
    keyName: keyName || "未知调用方",
    channelName: channelName || null,
    modelName: modelName ?? null,
    phase,
    startedAt: Date.now(),
    failed,
  };
  particles.value = [...particles.value.slice(-40), p];
  liveEvents.value += 1;
}

onMounted(() => {
  void load();
  // 定时刷新流量数据（30s，与仪表盘同节奏）
  flowTimer = setInterval(() => {
    statsApi.getRouteFlow(24).then((rows) => (flow.value = rows)).catch(() => {});
  }, 30000);

  // 数据面事件订阅：驱动粒子飞行。事件桥在桌面/Web 两种模式统一可用。
  // 后端事件名：gw_request_start / gw_request_done（event_bridge 统一出口）。
  void listen<RouteEventPayload>("gw_request_start", ({ payload }) => {
    pushParticle(payload?.api_key_name, null, false, "inflight", payload?.model);
  }).then((unsub) => unsubs.push(unsub));
  // done 事件直接从出站相位开始：请求已经完成，不该再重放一遍入站动画。
  void listen<RouteEventPayload>("gw_request_done", ({ payload }) => {
    const failed = payload?.status != null && (payload.status < 200 || payload.status >= 300);
    pushParticle(payload?.api_key_name, payload?.channel_name, failed, "outbound", payload?.model);
  }).then((unsub) => unsubs.push(unsub));
});
onBeforeUnmount(() => {
  if (flowTimer) clearInterval(flowTimer);
  unsubs.forEach((unsub) => unsub());
  unsubs = [];
});

// 粒子相位推进：rAF 按时间戳流转 inflight → outbound → done → 移除。
// 有粒子时持续重绘（粒子位置是时间函数）；done 后额外保留 LINGER_MS。
let phaseRaf = 0;

function stopPhaseLoop() {
  if (phaseRaf) {
    cancelAnimationFrame(phaseRaf);
    phaseRaf = 0;
  }
}

const INFLIGHT_MS = 700;
const OUTBOUND_MS = 900;
const DONE_MS = 600;
const LINGER_MS = 1600;

function tick() {
  const now = Date.now();
  const next: RouteParticle[] = [];
  for (const p of particles.value) {
    const elapsed = now - p.startedAt;
    if (p.phase === "inflight") {
      if (elapsed < INFLIGHT_MS) next.push(p);
      else if (elapsed < INFLIGHT_MS + OUTBOUND_MS) next.push({ ...p, phase: "outbound" });
      else next.push({ ...p, phase: "done" });
    } else if (p.phase === "outbound") {
      if (elapsed < INFLIGHT_MS + OUTBOUND_MS) next.push(p);
      else next.push({ ...p, phase: "done" });
    } else {
      // done：粒子本体立即不可见，仅作为路径高亮信号保留 LINGER_MS
      if (elapsed < INFLIGHT_MS + OUTBOUND_MS + DONE_MS + LINGER_MS) next.push(p);
    }
  }
  particles.value = next;
  if (next.length > 0) phaseRaf = requestAnimationFrame(tick);
  else stopPhaseLoop();
}

watch(
  () => particles.value.length > 0,
  (active) => {
    if (active && !phaseRaf) phaseRaf = requestAnimationFrame(tick);
    if (!active) stopPhaseLoop();
  },
);
onBeforeUnmount(stopPhaseLoop);

const flowByChannel = computed(() => {
  const map = new Map<string, RouteFlow>();
  for (const row of flow.value) map.set(row.channel_id, row);
  return map;
});

// 渠道按调度顺序排序：优先级升序 → 权重降序 → 名称稳定排序。Auth 账号同规则。
const enabledChannels = computed(() =>
  [...channels.value]
    .filter((c) => c.status === 1)
    .sort((a, b) => a.priority - b.priority || b.weight - a.weight || a.name.localeCompare(b.name)),
);
const enabledAccounts = computed(() =>
  [...accounts.value]
    .filter((a) => !a.disabled)
    .sort(
      (a, b) =>
        (b.sort_order ?? 0) - (a.sort_order ?? 0) ||
        a.priority - b.priority ||
        b.weight - a.weight ||
        a.label.localeCompare(b.label),
    ),
);
const upstreamTotal = computed(() => enabledChannels.value.length + enabledAccounts.value.length);

// 最近调用模型（按 API Key）：来自实时事件的 model 字段，会话级状态。
const recentModelByKey = ref(new Map<string, string>());
watch(
  () => particles.value.length,
  () => {
    if (particles.value.length === 0) return;
    const latest = particles.value[particles.value.length - 1];
    if (!latest.modelName) return;
    if (recentModelByKey.value.get(latest.keyName) === latest.modelName) return;
    const next = new Map(recentModelByKey.value);
    next.set(latest.keyName, latest.modelName);
    recentModelByKey.value = next;
  },
);

// 模型 → 渠道名列表 反查表：请求开始时只有模型名（尚未路由），据此点亮
// 所有可能承接该模型的渠道（models 直含 或 model_mapping 的 key/值命中）。
const modelCandidates = computed(() => {
  const map = new Map<string, Set<string>>();
  const addCandidate = (model: string, name: string) => {
    const key = model.trim().toLowerCase();
    if (!key) return;
    if (!map.has(key)) map.set(key, new Set());
    map.get(key)!.add(name);
  };
  const mappingHits = (
    mapping: Record<string, string | string[]> | undefined,
    disabled: unknown,
    name: string,
  ) => {
    if (!mapping) return;
    // 被关闭的映射对不参与反查
    const off = new Set(
      (Array.isArray(disabled) ? disabled : [])
        .map((pair) => (Array.isArray(pair) ? `${pair[0]}\u0000${pair[1]}` : null))
        .filter((v): v is string => v != null),
    );
    for (const [from, to] of Object.entries(mapping)) {
      const toList = Array.isArray(to) ? to : [to];
      for (const t of toList) {
        if (off.has(`${from}\u0000${t}`)) continue;
        addCandidate(from, name);
        addCandidate(t, name);
      }
    }
  };
  for (const c of enabledChannels.value) {
    for (const m of c.models ?? []) addCandidate(m, c.name);
    mappingHits(c.model_mapping, c.model_mapping_disabled, c.name);
  }
  for (const a of enabledAccounts.value) {
    for (const m of a.models ?? []) {
      if (m.status === "available") addCandidate(m.id, a.label);
    }
    mappingHits(a.model_mapping, a.model_mapping_disabled, a.label);
  }
  return map;
});

// 映射开关（乐观更新 + 失败回滚）：与渠道页/Auth 页同一套 API。
async function toggleChannelMapping(channel: Channel, name: string, target: string, currentlyOff: boolean) {
  const current = channel.model_mapping_disabled ?? [];
  const next = currentlyOff
    ? current.filter((d) => !(d[0] === name && d[1] === target))
    : [...current.filter((d) => !(d[0] === name && d[1] === target)), [name, target]];
  channels.value = channels.value.map((c) => (c.id === channel.id ? { ...c, model_mapping_disabled: next } : c));
  try {
    await channelApi.update({ id: channel.id, model_mapping_disabled: next });
  } catch (e) {
    channels.value = channels.value.map((c) =>
      c.id === channel.id ? { ...c, model_mapping_disabled: current } : c,
    );
    console.error("切换映射状态失败:", e);
  }
}

async function toggleAccountMapping(account: AuthAccount, name: string, target: string, currentlyOff: boolean) {
  const current = account.model_mapping_disabled ?? [];
  const next = currentlyOff
    ? current.filter((d) => !(d[0] === name && d[1] === target))
    : [...current.filter((d) => !(d[0] === name && d[1] === target)), [name, target]];
  accounts.value = accounts.value.map((a) => (a.id === account.id ? { ...a, model_mapping_disabled: next } : a));
  try {
    await authApi.updateMappingDisabled(account.id, next);
  } catch (e) {
    accounts.value = accounts.value.map((a) =>
      a.id === account.id ? { ...a, model_mapping_disabled: current } : a,
    );
    console.error("切换映射状态失败:", e);
  }
}

// ── 映射对 chips 构建 ──
const MAPPING_CHIPS_MAX = 4;

function mappingPairsOf(
  mapping: Record<string, string | string[]> | undefined | null,
  disabled: string[][] | undefined,
): MappingPairChip[] | null {
  if (!mapping || typeof mapping !== "object") return null;
  const pairs: MappingPairChip[] = [];
  for (const [from, to] of Object.entries(mapping)) {
    const toList = Array.isArray(to) ? to : [to];
    for (const t of toList) {
      pairs.push({
        text: `${from} → ${t}`,
        off: (disabled ?? []).some((d) => d[0] === from && d[1] === t),
      });
    }
  }
  return pairs.length > 0 ? pairs.slice(0, MAPPING_CHIPS_MAX) : null;
}
</script>

<template>
  <div class="route-map">
    <!-- 路由舞台 -->
    <section class="stage">
      <div class="stage-head">
        <h2 class="stage-title"><Radio :size="16" class="stage-icon" /> 网关路由</h2>
        <div class="stage-actions">
          <span class="events-pill">
            <Activity :size="12" class="events-icon" />
            会话事件 {{ formatNumber(liveEvents) }}
          </span>
          <el-button size="small" :loading="loading" @click="load()">
            <RefreshCw v-if="!loading" :size="13" /> 刷新
          </el-button>
        </div>
      </div>
      <div class="columns">
        <!-- 左栏：调用方（API Key） -->
        <div class="col keys">
          <div class="col-label"><Key :size="12" /> 调用方</div>
          <div v-if="keys.length === 0" class="empty-box">暂无密钥</div>
          <div v-for="k in keys.slice(0, 8)" :key="k.id" :data-particle-source="k.name" class="key-node">
            <div class="key-row">
              <span class="key-icon"><Key :size="12" /></span>
              <span class="key-name" :title="k.name">{{ k.name }}</span>
            </div>
            <div class="key-meta">
              <span class="key-dot" :class="{ on: k.status === 1 }" />
              {{ k.status === 1 ? "启用" : "停用" }}
              <span v-if="(k.quota_limit ?? 0) > 0" class="key-quota">
                {{ formatNumber(k.quota_used ?? 0) }}/{{ formatNumber(k.quota_limit) }}
              </span>
            </div>
            <div v-if="recentModelByKey.get(k.name)" class="key-model" :title="`最近调用模型：${recentModelByKey.get(k.name)}`">
              <ArrowRight :size="9" class="shrink" />
              <span class="model-mono">{{ recentModelByKey.get(k.name) }}</span>
            </div>
          </div>
          <router-link v-if="keys.length > 8" to="/api-keys" class="more-link">
            还有 {{ keys.length - 8 }} 个密钥 →
          </router-link>
        </div>

        <!-- 中栏：网关 -->
        <div class="col hub-col">
          <div data-hub class="hub-glow hub">
            <div class="hub-logo">
              <Radio :size="24" class="hub-logo-icon" />
              <span class="hub-ping">
                <span class="ping-ring" />
                <span class="ping-core" />
              </span>
            </div>
            <div class="hub-name">WaLiAPI</div>
            <div class="hub-sub">网关 · 路由/协议/审计</div>
            <div class="hub-stats">
              <span class="hub-pill">{{ keys.length }} 密钥</span>
              <span class="hub-pill">{{ upstreamTotal }} 上游</span>
            </div>
          </div>
        </div>

        <!-- 右栏：上游渠道 + Auth 账号 -->
        <div class="col upstreams">
          <div class="col-label"><Boxes :size="12" /> 上游 · 渠道 {{ enabledChannels.length }} / Auth {{ enabledAccounts.length }}</div>
          <div v-if="enabledChannels.length === 0" class="empty-box">暂无启用渠道</div>
          <UpstreamNode
            v-for="c in enabledChannels.slice(0, 8)"
            :key="c.id"
            :particle-key="c.name"
            :title="c.name"
            :badge="c.type"
            :probe-failed="c.last_probe_ok === 0"
            :priority="c.priority"
            :weight="c.weight"
            :mapping-pairs="mappingPairsOf(c.model_mapping, c.model_mapping_disabled)"
            :models="c.models ?? []"
            :flow="flowByChannel.get(c.id)"
            @toggle-mapping="(n, t, off) => toggleChannelMapping(c, n, t, off)"
          />
          <router-link v-if="enabledChannels.length > 8" to="/channels" class="more-link">
            还有 {{ enabledChannels.length - 8 }} 个渠道 →
          </router-link>

          <template v-if="enabledAccounts.length > 0">
            <div class="auth-divider">
              <span class="auth-divider-label">Auth 账号（订阅）</span>
              <span class="auth-divider-line" />
            </div>
            <UpstreamNode
              v-for="a in enabledAccounts.slice(0, 6)"
              :key="a.id"
              :particle-key="a.label"
              :title="a.label || a.email || a.provider"
              :badge="a.provider"
              is-auth
              :probe-failed="a.status !== 'active' || Boolean(a.invalidation_reason)"
              :subtitle="a.email && a.label && a.email !== a.label ? a.email : undefined"
              :quota-pct="a.quota?.limits?.[0]?.primary?.used_percent ?? null"
              :priority="a.priority"
              :weight="a.weight"
              :mapping-pairs="mappingPairsOf(a.model_mapping, a.model_mapping_disabled)"
              :models="(a.models ?? []).filter((m) => m.status === 'available').map((m) => m.id)"
              :flow="flowByChannel.get(a.id)"
              @toggle-mapping="(n, t, off) => toggleAccountMapping(a, n, t, off)"
            />
            <router-link v-if="enabledAccounts.length > 6" to="/channels/auth" class="more-link">
              还有 {{ enabledAccounts.length - 6 }} 个账号 →
            </router-link>
          </template>
        </div>

        <!-- 连线 + 粒子层常驻渲染：连线始终可见，无请求时播放空闲流光 -->
        <ParticleLayer
          :particles="particles"
          :has-upstream="upstreamTotal > 0"
          :source-count="keys.length"
          :target-count="upstreamTotal"
          :model-candidates="modelCandidates"
        />
      </div>
    </section>

    <!-- 渠道流量明细 -->
    <section class="flow-section">
      <div class="flow-head">
        <h2 class="stage-title"><Gauge :size="16" class="gauge-icon" /> 渠道流量（近 24 小时）</h2>
        <router-link to="/logs" class="logs-link">查看日志 →</router-link>
      </div>
      <p v-if="flow.length === 0" class="flow-empty">
        暂无流量数据；有请求经过网关后这里会显示各渠道的调用量与首字耗时。
      </p>
      <div v-else class="flow-table-wrap">
        <table class="flow-table">
          <thead>
            <tr class="flow-head-row">
              <th class="left">渠道</th>
              <th class="right">请求数</th>
              <th class="right">失败</th>
              <th class="right">Token</th>
              <th class="right">平均首字</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in flow" :key="row.channel_id" class="flow-row">
              <td class="left name">{{ row.channel_name || row.channel_id }}</td>
              <td class="right">{{ formatNumber(row.request_count) }}</td>
              <td class="right" :class="{ fail: row.fail_count > 0 }">{{ formatNumber(row.fail_count) }}</td>
              <td class="right">{{ formatNumber(row.total_tokens) }}</td>
              <td class="right">{{ row.avg_ttft_ms > 0 ? formatDuration(Math.round(row.avg_ttft_ms)) : "-" }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>

<style scoped lang="scss">
.route-map {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.stage {
  position: relative;
  overflow: hidden;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 20px;
  box-shadow: var(--app-card-shadow);
}
.stage-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 16px;
}
.stage-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.stage-icon { color: var(--el-color-primary); }
.gauge-icon { color: var(--el-color-primary); }
.stage-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.events-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: 999px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 4px 10px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}
.events-icon { color: var(--el-color-primary); }

.columns {
  position: relative;
  display: grid;
  grid-template-columns: 1fr;
  gap: 24px;
  @media (min-width: 768px) {
    grid-template-columns: 1fr auto 1.4fr;
  }
}
.col {
  z-index: 10;
}
.keys {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.col-label {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 12px;
  font-size: 11px;
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--el-text-color-placeholder);
}
.empty-box {
  border-radius: 12px;
  border: 1px dashed var(--el-border-color);
  padding: 16px;
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}

// Key 节点
.key-node {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 12px 16px;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
  &:hover {
    border-color: var(--el-color-primary-light-7);
    box-shadow: 0 4px 14px rgba(47, 111, 237, 0.1);
  }
}
.key-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.key-icon {
  display: flex;
  height: 24px;
  width: 24px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}
.key-name {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.key-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  padding-left: 32px;
  font-size: 10px;
  color: var(--el-text-color-placeholder);
}
.key-dot {
  height: 6px;
  width: 6px;
  border-radius: 999px;
  background: var(--el-border-color);
  &.on { background: var(--el-color-success); }
}
.key-quota {
  margin-left: auto;
  font-variant-numeric: tabular-nums;
}
.key-model {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 4px;
  padding-left: 32px;
  font-size: 10px;
  color: var(--el-color-primary);
  .shrink { flex-shrink: 0; }
  .model-mono {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: ui-monospace, monospace;
  }
}

// 中栏 Hub
.hub-col {
  display: flex;
  align-items: center;
  justify-content: center;
  @media (min-width: 768px) { width: 192px; }
}
.hub {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  border-radius: 12px;
  border: 2px solid var(--el-color-primary-light-7);
  background: linear-gradient(to bottom, var(--el-color-primary-light-9), var(--app-surface));
  padding: 24px 28px;
}
.hub-glow {
  animation: hub-glow 2.4s ease-in-out infinite;
}
@keyframes hub-glow {
  0%, 100% { box-shadow: 0 8px 24px rgba(47, 111, 237, 0.12); }
  50% { box-shadow: 0 8px 32px rgba(47, 111, 237, 0.28); }
}
.hub-logo {
  position: relative;
  display: flex;
  height: 56px;
  width: 56px;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  background: linear-gradient(135deg, var(--el-color-primary), var(--el-color-primary-dark-2));
  box-shadow: 0 10px 15px rgba(47, 111, 237, 0.2);
}
.hub-logo-icon { color: #fff; }
.hub-ping {
  position: absolute;
  top: -4px;
  right: -4px;
  display: flex;
  height: 12px;
  width: 12px;
}
.ping-ring {
  position: absolute;
  display: inline-flex;
  height: 100%;
  width: 100%;
  border-radius: 999px;
  background: var(--el-color-primary-light-3);
  opacity: 0.6;
  animation: ping 1.2s cubic-bezier(0, 0, 0.2, 1) infinite;
}
.ping-core {
  position: relative;
  display: inline-flex;
  height: 12px;
  width: 12px;
  border-radius: 999px;
  background: var(--el-color-primary);
  box-shadow: 0 0 0 2px #fff;
}
@keyframes ping {
  75%, 100% { transform: scale(2); opacity: 0; }
}
.hub-name {
  font-size: 14px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--el-text-color-primary);
}
.hub-sub {
  font-size: 10px;
  line-height: 16px;
  color: var(--el-text-color-placeholder);
}
.hub-stats {
  display: flex;
  gap: 6px;
  margin-top: 4px;
  font-size: 10px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
}
.hub-pill {
  border-radius: 999px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 2px 8px;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
}

// 右栏
.upstreams {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.more-link {
  display: block;
  border-radius: 12px;
  border: 1px dashed var(--el-border-color);
  padding: 8px 14px;
  text-align: center;
  font-size: 12px;
  color: var(--el-text-color-placeholder);
  text-decoration: none;
  &:hover { color: var(--el-text-color-secondary); }
}
.auth-divider {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-top: 8px;
}
.auth-divider-label {
  font-size: 10px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--el-color-primary);
}
.auth-divider-line {
  height: 1px;
  flex: 1;
  background: linear-gradient(to right, var(--el-color-primary-light-7), transparent);
}

// 流量明细
.flow-section {
  border-radius: 12px;
  background: var(--app-surface);
  padding: 24px;
}
.flow-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.logs-link {
  font-size: 12px;
  color: var(--el-color-primary);
  text-decoration: none;
  &:hover { text-decoration: underline; }
}
.flow-empty {
  margin: 16px 0 0;
  font-size: 14px;
  color: var(--el-text-color-placeholder);
}
.flow-table-wrap {
  margin-top: 16px;
  overflow-x: auto;
}
.flow-table {
  width: 100%;
  font-size: 14px;
  border-collapse: collapse;
}
.flow-head-row {
  border-bottom: 1px solid var(--el-border-color-lighter);
  text-align: left;
  font-size: 12px;
  color: var(--el-text-color-placeholder);
  th {
    padding-bottom: 8px;
    font-weight: 500;
  }
}
.flow-row {
  border-bottom: 1px solid var(--el-border-color-extra-light);
  &:last-child { border-bottom: 0; }
  td { padding: 10px 0; }
}
.left { text-align: left; }
.right {
  text-align: right;
  font-variant-numeric: tabular-nums;
  color: var(--el-text-color-secondary);
}
.name {
  font-weight: 500;
  color: var(--el-text-color-regular);
}
.fail { color: var(--el-color-danger); }
</style>
