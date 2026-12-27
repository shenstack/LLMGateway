<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { ChevronDown, ChevronUp } from "lucide-vue-next";
import type { TokenTrendPoint } from "../../../types";
import { formatNumber } from "../../../lib/constants";

/** Token 使用趋势图（纯 SVG 堆叠柱状图），hover 浮层与图例显隐。 */
const props = defineProps<{
  data: TokenTrendPoint[];
  hours: 24 | 168 | 720;
  showInput: boolean;
  showOutput: boolean;
  showCached: boolean;
}>();

const emit = defineEmits<{
  hoursChange: [h: 24 | 168 | 720];
  toggleInput: [];
  toggleOutput: [];
  toggleCached: [];
}>();

const TREND_LINE_COLORS = [
  { stroke: "#3b82f6", fill: "#3b82f6" }, // blue
  { stroke: "#10b981", fill: "#10b981" }, // emerald
  { stroke: "#8b5cf6", fill: "#8b5cf6" }, // violet
  { stroke: "#f59e0b", fill: "#f59e0b" }, // amber
  { stroke: "#ef4444", fill: "#ef4444" }, // rose
  { stroke: "#06b6d4", fill: "#06b6d4" }, // cyan
  { stroke: "#6366f1", fill: "#6366f1" }, // indigo
  { stroke: "#14b8a6", fill: "#14b8a6" }, // teal
  { stroke: "#d946ef", fill: "#d946ef" }, // fuchsia
  { stroke: "#f97316", fill: "#f97316" }, // orange
];

interface TrendHover {
  x: number;
  y: number;
  hour: string;
  data: Array<{ model: string; input: number; output: number; cached: number }>;
}

const containerRef = ref<HTMLDivElement | null>(null);
const containerW = ref(800);
const hoverBar = ref<TrendHover | null>(null);

function updateWidth() {
  containerW.value = containerRef.value?.clientWidth ?? 800;
}
onMounted(() => {
  updateWidth();
  window.addEventListener("resize", updateWidth);
});
onBeforeUnmount(() => {
  window.removeEventListener("resize", updateWidth);
});

// 按小时聚合数据
const aggregate = computed(() => {
  const data = props.data;
  const hours = props.hours;
  const modelSet = new Set<string>();
  data.forEach((d) => modelSet.add(d.model));
  const modelsArr = Array.from(modelSet);

  // 构建原始数据 map: hour -> model -> point
  const map = new Map<string, Map<string, TokenTrendPoint>>();
  data.forEach((d) => {
    if (!map.has(d.hour)) map.set(d.hour, new Map());
    map.get(d.hour)!.set(d.model, d);
  });

  // 根据查询范围决定聚合粒度
  // 日(24h): 1 小时一个点 → 24 点；周(168h): 3 小时 → 56 点；月(720h): 1 天 → 30 点
  const bucketMs = hours === 24 ? 3600_000 : hours === 168 ? 3 * 3600_000 : 86_400_000;
  const totalBuckets = hours === 24 ? 24 : hours === 168 ? 56 : 30;

  const now = new Date();
  // 对齐到 bucket 起点
  const start = new Date(now);
  if (bucketMs >= 86_400_000) {
    start.setHours(0, 0, 0, 0);
  } else {
    start.setMinutes(0, 0, 0);
    start.setMinutes(start.getMinutes() - (start.getMinutes() % (bucketMs / 60_000)));
  }
  start.setTime(start.getTime() - bucketMs * (totalBuckets - 1));

  const hoursArr: string[] = [];
  for (let i = 0; i < totalBuckets; i++) {
    const d = new Date(start.getTime() + i * bucketMs);
    hoursArr.push(d.toISOString());
  }

  // 将原始数据按 bucket 聚合
  const series = modelsArr.map((m) => ({
    model: m,
    points: hoursArr.map((h) => {
      const bucketStart = new Date(h);
      const bucketEnd = new Date(bucketStart.getTime() + bucketMs);
      let input = 0, output = 0, cached = 0, total = 0, requests = 0;
      for (const [rawHour, modelMap] of map) {
        const rawDate = new Date(rawHour);
        if (rawDate >= bucketStart && rawDate < bucketEnd) {
          const p = modelMap.get(m);
          if (p) {
            input += p.input_tokens;
            output += p.output_tokens;
            cached += p.cached_tokens ?? 0;
            total += p.total_tokens;
            requests += p.request_count;
          }
        }
      }
      return { hour: h, input, output, cached, total, requests };
    }),
  }));

  return { hoursList: hoursArr, modelList: modelsArr, seriesByModel: series };
});

// 图例点击显隐模型（隐藏后曲线/hover/Y轴都不再计入）
const hiddenModels = ref(new Set<string>());
function toggleModel(m: string) {
  const next = new Set(hiddenModels.value);
  if (next.has(m)) next.delete(m);
  else next.add(m);
  hiddenModels.value = next;
}
// 图例折叠：默认只显示前两行（10 个），更多点击展开
const LEGEND_COLLAPSED = 10;
const legendExpanded = ref(false);
const legendModels = computed(() =>
  legendExpanded.value ? aggregate.value.modelList : aggregate.value.modelList.slice(0, LEGEND_COLLAPSED),
);
const legendCanExpand = computed(() => aggregate.value.modelList.length > LEGEND_COLLAPSED);
const visibleSeries = computed(() =>
  aggregate.value.seriesByModel.filter((s) => !hiddenModels.value.has(s.model)),
);

const chartH = 220;
const padding = { top: 20, right: 16, bottom: 36, left: 52 };
const chartW = computed(() => Math.max(containerW.value - padding.left - padding.right, 100));
const stepX = computed(() =>
  aggregate.value.hoursList.length > 1 ? chartW.value / (aggregate.value.hoursList.length - 1) : chartW.value,
);

// 每桶的堆叠柱数据:柱高 = 该桶内各可见模型「选中类型求和」的累计;
// 隐藏的模型不参与堆叠,柱高随之下降。hover 浮层读取的是同一份 visibleSeries。
const stackedBars = computed(() => {
  const { hoursList, modelList } = aggregate.value;
  return hoursList.map((h, i) => {
    const segments: Array<{ model: string; value: number; colorIdx: number }> = [];
    visibleSeries.value.forEach((s) => {
      const p = s.points[i];
      if (!p) return;
      let value = 0;
      if (props.showInput) value += p.input;
      if (props.showOutput) value += p.output;
      if (props.showCached) value += p.cached;
      if (value > 0) {
        segments.push({ model: s.model, value, colorIdx: Math.max(0, modelList.indexOf(s.model)) });
      }
    });
    const total = segments.reduce((a, s) => a + s.value, 0);
    return { hour: h, total, segments };
  });
});

// Y 轴最大值:各桶堆叠总和的峰值,留 15% headroom。
const maxValue = computed(() => {
  let max = 0;
  stackedBars.value.forEach((b) => {
    if (b.total > max) max = b.total;
  });
  return max > 0 ? max * 1.15 : 1;
});

const yTicks = 5;
const yTickValues = computed(() =>
  Array.from({ length: yTicks + 1 }, (_, i) => (maxValue.value / yTicks) * i),
);

const rangeLabel = computed(() =>
  props.hours === 24 ? "最近 24 小时" : props.hours === 168 ? "最近 7 天" : "最近 30 天",
);
const grainLabel = computed(() =>
  props.hours === 24 ? "按小时" : props.hours === 168 ? "按 3 小时" : "按天",
);

function formatHourLabel(h: string) {
  const d = new Date(h);
  if (props.hours === 720) return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:00`;
}

function formatHourShort(h: string) {
  const d = new Date(h);
  if (props.hours === 24) return `${String(d.getHours()).padStart(2, "0")}:00`;
  if (props.hours === 168) return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}h`;
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function formatTick(v: number) {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
  return String(Math.round(v));
}

const labelInterval = computed(() => Math.max(1, Math.floor(aggregate.value.hoursList.length / 10)));

// hover 十字线 x 坐标 → 最近的数据点索引
const clampedHoverIndex = computed(() => {
  if (!hoverBar.value) return -1;
  const idx = Math.round((hoverBar.value.x - padding.left) / stepX.value);
  return Math.max(0, Math.min(idx, aggregate.value.hoursList.length - 1));
});

// tooltip 位置：边缘翻转（浮窗预估宽 220px）
const tooltipLeft = computed(() => {
  if (!hoverBar.value) return 0;
  const w = 220;
  const preferRight = hoverBar.value.x + 16 + w <= containerW.value;
  const left = preferRight ? hoverBar.value.x + 16 : hoverBar.value.x - 16 - w;
  return Math.max(8, Math.min(left, containerW.value - w - 8));
});

const inputTotal = computed(() =>
  visibleSeries.value.reduce((a, s) => a + s.points.reduce((x, p) => x + p.input, 0), 0),
);
const outputTotal = computed(() =>
  visibleSeries.value.reduce((a, s) => a + s.points.reduce((x, p) => x + p.output, 0), 0),
);
const cachedTotal = computed(() =>
  visibleSeries.value.reduce((a, s) => a + s.points.reduce((x, p) => x + p.cached, 0), 0),
);

function colorIdxOf(model: string): number {
  return aggregate.value.modelList.indexOf(model);
}

function onMove(e: MouseEvent) {
  if (props.data.length === 0 || !containerRef.value) return;
  const rect = containerRef.value.getBoundingClientRect();
  const mx = e.clientX - rect.left;
  const my = e.clientY - rect.top;
  // 只在图表区域内触发
  if (mx < padding.left || mx > containerW.value - padding.right) {
    hoverBar.value = null;
    return;
  }
  const hi = Math.max(0, Math.min(Math.round((mx - padding.left) / stepX.value), aggregate.value.hoursList.length - 1));
  const hour = aggregate.value.hoursList[hi];
  const hd = visibleSeries.value
    .filter((s) => {
      const p = s.points[hi];
      return p && (p.input > 0 || p.output > 0 || p.cached > 0);
    })
    .map((s) => ({ model: s.model, input: s.points[hi].input, output: s.points[hi].output, cached: s.points[hi].cached }));
  hoverBar.value = { x: mx, y: my, hour, data: hd };
}

// 数据源清空时收起 hover
watch(
  () => props.data.length,
  () => {
    if (props.data.length === 0) hoverBar.value = null;
  },
);

const trendOptions = [
  { v: 24 as const, label: "日" },
  { v: 168 as const, label: "周" },
  { v: 720 as const, label: "月" },
];
const metricOptions = computed(() => [
  { label: "输入", dot: "#38bdf8", active: props.showInput, toggle: () => emit("toggleInput") },
  { label: "输出", dot: "#a78bfa", active: props.showOutput, toggle: () => emit("toggleOutput") },
  { label: "缓存", dot: "#34d399", active: props.showCached, toggle: () => emit("toggleCached") },
]);
</script>

<template>
  <section class="trend">
    <!-- 头部：标题 + 日/周/月切换 -->
    <div class="head">
      <div>
        <h2 class="title">Token 使用趋势</h2>
        <p class="sub">{{ rangeLabel }} · {{ grainLabel }}粒度 · 按模型颜色堆叠</p>
      </div>
      <div class="range-switch">
        <button
          v-for="opt in trendOptions"
          :key="opt.v"
          type="button"
          class="range-btn"
          :class="{ active: hours === opt.v }"
          @click="emit('hoursChange', opt.v)"
        >
          {{ opt.label }}
        </button>
      </div>
    </div>

    <!-- 图例：默认前 10 个，更多折叠进「展开」按钮 -->
    <div v-if="aggregate.modelList.length > 0" class="legend">
      <button
        v-for="(m, i) in legendModels"
        :key="m"
        type="button"
        class="legend-btn"
        :class="{ hidden: hiddenModels.has(m) }"
        :title="hiddenModels.has(m) ? '点击显示该模型' : '点击隐藏该模型'"
        @click="toggleModel(m)"
      >
        <span class="legend-line" :style="{ background: TREND_LINE_COLORS[i % TREND_LINE_COLORS.length].stroke }" />
        <span class="legend-model">{{ m }}</span>
      </button>
      <button
        v-if="legendCanExpand"
        type="button"
        class="legend-expand"
        :title="legendExpanded ? '收起图例' : '展开全部图例'"
        @click="legendExpanded = !legendExpanded"
      >
        <ChevronUp v-if="legendExpanded" :size="12" />
        <ChevronDown v-else :size="12" />
        {{ legendExpanded ? "收起" : `展开更多（${aggregate.modelList.length - LEGEND_COLLAPSED}）` }}
      </button>
    </div>

    <!-- 图表 -->
    <div
      ref="containerRef"
      class="chart"
      :style="{ minHeight: `${chartH + padding.top + padding.bottom}px` }"
      @mousemove="onMove"
      @mouseleave="hoverBar = null"
    >
      <div v-if="data.length === 0" class="empty">暂无趋势数据</div>
      <svg v-else :width="containerW" :height="chartH + padding.top + padding.bottom" class="svg">
        <!-- Y 轴网格线 + 标签 -->
        <g v-for="(v, i) in yTickValues" :key="`y${i}`">
          <line
            :x1="padding.left"
            :y1="padding.top + chartH - (v / maxValue) * chartH"
            :x2="containerW - padding.right"
            :y2="padding.top + chartH - (v / maxValue) * chartH"
            stroke="#f1f5f9"
            stroke-width="1"
          />
          <text
            :x="padding.left - 10"
            :y="padding.top + chartH - (v / maxValue) * chartH + 4"
            text-anchor="end"
            class="tick-text"
          >{{ formatTick(v) }}</text>
        </g>

        <!-- 堆叠柱(按模型颜色分段叠加) -->
        <template v-for="(bar, bi) in stackedBars" :key="`bar${bi}`">
          <rect
            v-for="(seg, si) in bar.segments"
            :key="`bar${bi}-${si}`"
            :x="padding.left + bi * stepX - Math.max(Math.min(stepX * 0.7, 42), 3) / 2"
            :y="padding.top + chartH - ((bar.segments.slice(0, si).reduce((a, s) => a + s.value, 0) + seg.value) / maxValue) * chartH"
            :width="Math.max(Math.min(stepX * 0.7, 42), 3)"
            :height="Math.max((seg.value / maxValue) * chartH, 0)"
            :fill="TREND_LINE_COLORS[seg.colorIdx % TREND_LINE_COLORS.length].fill"
          />
        </template>

        <!-- Hover:整根柱高亮 + 柱顶基准线 -->
        <g v-if="hoverBar && clampedHoverIndex >= 0 && clampedHoverIndex < aggregate.hoursList.length">
          <rect
            :x="Math.max(padding.left + clampedHoverIndex * stepX - stepX / 2, padding.left)"
            :y="padding.top"
            :width="stepX"
            :height="chartH"
            fill="#3b82f6"
            opacity="0.08"
            pointer-events="none"
          />
          <line
            :x1="Math.max(padding.left + clampedHoverIndex * stepX - stepX / 2, padding.left)"
            :y1="padding.top + chartH - ((stackedBars[clampedHoverIndex]?.total ?? 0) / maxValue) * chartH"
            :x2="Math.min(padding.left + clampedHoverIndex * stepX + stepX / 2, containerW - padding.right)"
            :y2="padding.top + chartH - ((stackedBars[clampedHoverIndex]?.total ?? 0) / maxValue) * chartH"
            stroke="#64748b"
            stroke-width="1"
            stroke-dasharray="3 3"
          />
        </g>

        <!-- X 轴标签 -->
        <template v-for="(h, i) in aggregate.hoursList" :key="h">
          <text v-if="i % labelInterval === 0" :x="padding.left + i * stepX" :y="padding.top + chartH + 20" text-anchor="middle" class="tick-text">
            {{ formatHourShort(h) }}
          </text>
        </template>

        <!-- X 轴基线 -->
        <line
          :x1="padding.left"
          :y1="padding.top + chartH"
          :x2="containerW - padding.right"
          :y2="padding.top + chartH"
          stroke="#e2e8f0"
          stroke-width="1"
        />
      </svg>

      <!-- Hover Tooltip -->
      <div
        v-if="hoverBar"
        class="tooltip"
        :style="{ left: `${tooltipLeft}px`, top: `${Math.max(hoverBar.y - 90, 8)}px` }"
      >
        <div class="tooltip-title">{{ formatHourLabel(hoverBar.hour) }}</div>
        <div class="tooltip-body">
          <div v-if="hoverBar.data.length === 0" class="tooltip-empty">无数据</div>
          <template v-else>
            <div class="tooltip-head">
              <span class="swatch-slot" />
              <span class="flex1">模型</span>
              <span v-if="showInput" class="w-num">输入</span>
              <span v-if="showOutput" class="w-num">输出</span>
              <span v-if="showCached" class="w-num">缓存</span>
            </div>
            <div v-for="d in hoverBar.data" :key="d.model" class="tooltip-row">
              <span class="swatch" :style="{ background: TREND_LINE_COLORS[colorIdxOf(d.model) % TREND_LINE_COLORS.length].stroke }" />
              <span class="flex1 model-name">{{ d.model }}</span>
              <span v-if="showInput" class="w-num val">{{ formatNumber(d.input) }}</span>
              <span v-if="showOutput" class="w-num val">{{ formatNumber(d.output) }}</span>
              <span v-if="showCached" class="w-num val">{{ formatNumber(d.cached) }}</span>
            </div>
            <div class="tooltip-total">
              <span>合计</span>
              <span class="total-nums">
                <span v-if="showInput" class="w-num strong">{{ formatNumber(hoverBar.data.reduce((a, d) => a + d.input, 0)) }}</span>
                <span v-if="showOutput" class="w-num strong">{{ formatNumber(hoverBar.data.reduce((a, d) => a + d.output, 0)) }}</span>
                <span v-if="showCached" class="w-num strong">{{ formatNumber(hoverBar.data.reduce((a, d) => a + d.cached, 0)) }}</span>
              </span>
            </div>
          </template>
        </div>
      </div>
    </div>

    <!-- 底部工具栏：指标开关（左）+ 区间汇总（右） -->
    <div class="toolbar">
      <div class="metric-switches">
        <button
          v-for="opt in metricOptions"
          :key="opt.label"
          type="button"
          class="metric-btn"
          :class="{ active: opt.active }"
          @click="opt.toggle()"
        >
          <span class="metric-dot" :style="{ background: opt.active ? opt.dot : 'var(--el-border-color)' }" />
          {{ opt.label }}
        </button>
      </div>
      <div class="totals">
        <span v-if="showInput" class="total-item"><span class="total-dot" style="background:#38bdf8" />输入 <b>{{ formatNumber(inputTotal) }}</b></span>
        <span v-if="showOutput" class="total-item"><span class="total-dot" style="background:#a78bfa" />输出 <b>{{ formatNumber(outputTotal) }}</b></span>
        <span v-if="showCached" class="total-item"><span class="total-dot" style="background:#34d399" />缓存 <b>{{ formatNumber(cachedTotal) }}</b></span>
      </div>
    </div>
  </section>
</template>

<style scoped lang="scss">
.trend {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 20px;
  box-shadow: var(--app-card-shadow);
}
.head {
  display: flex;
  flex-direction: column;
  gap: 12px;
  @media (min-width: 640px) {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }
}
.title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.sub {
  margin: 4px 0 0;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.range-switch {
  display: flex;
  align-items: center;
  gap: 2px;
  border-radius: 999px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 2px;
}
.range-btn {
  white-space: nowrap;
  border: none;
  border-radius: 999px;
  background: transparent;
  padding: 4px 14px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover { color: var(--el-text-color-primary); }
  &.active {
    background: var(--el-text-color-primary);
    color: var(--app-surface);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1);
  }
}

.legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 12px;
}
.legend-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  border: none;
  background: none;
  border-radius: 6px;
  padding: 2px 6px;
  cursor: pointer;
  transition: background-color 0.15s ease;
  &:hover { background: var(--el-fill-color-light); }
  &.hidden { opacity: 0.4; }
}
.legend-line {
  height: 2px;
  width: 16px;
  border-radius: 999px;
}
.legend-model {
  font-size: 12px;
  color: var(--el-text-color-regular);
  .hidden & {
    color: var(--el-text-color-placeholder);
    text-decoration: line-through;
  }
}
.legend-expand {
  display: flex;
  align-items: center;
  gap: 4px;
  border: none;
  background: none;
  border-radius: 6px;
  padding: 2px 6px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  color: var(--el-text-color-placeholder);
  &:hover { background: var(--el-fill-color-light); color: var(--el-text-color-secondary); }
}

.chart {
  position: relative;
  margin-top: 16px;
}
.svg { overflow: visible; }
.tick-text {
  fill: var(--el-text-color-placeholder);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}
.empty {
  display: flex;
  height: 100%;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  color: var(--el-text-color-placeholder);
}

.tooltip {
  pointer-events: none;
  position: absolute;
  z-index: 10;
  min-width: 180px;
  max-width: 20rem;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: color-mix(in srgb, var(--app-surface) 95%, transparent);
  padding: 12px;
  box-shadow: var(--app-pop-shadow);
  backdrop-filter: blur(4px);
}
.tooltip-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.tooltip-body { margin-top: 6px; }
.tooltip-empty {
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}
.tooltip-head,
.tooltip-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.tooltip-head {
  font-size: 10px;
  color: var(--el-text-color-placeholder);
}
.tooltip-row {
  font-size: 12px;
  & + .tooltip-row { margin-top: 4px; }
}
.swatch-slot { height: 8px; width: 8px; }
.swatch {
  height: 8px;
  width: 8px;
  border-radius: 999px;
}
.flex1 { flex: 1; }
.model-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--el-text-color-secondary);
}
.w-num {
  width: 64px;
  flex-shrink: 0;
  text-align: right;
}
.val {
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: var(--el-text-color-primary);
}
.tooltip-total {
  display: flex;
  justify-content: space-between;
  margin-top: 6px;
  border-top: 1px solid var(--el-border-color-lighter);
  padding-top: 6px;
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}
.total-nums { display: flex; gap: 12px; }
.strong {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--el-text-color-primary);
}

.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 16px;
  border-top: 1px solid var(--el-border-color-lighter);
  padding-top: 12px;
}
.metric-switches {
  display: flex;
  align-items: center;
  gap: 6px;
}
.metric-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
  border-radius: 999px;
  border: 1px solid transparent;
  background: transparent;
  padding: 4px 12px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  color: var(--el-text-color-placeholder);
  transition: all 0.15s ease;
  &:hover { color: var(--el-text-color-secondary); }
  &.active {
    border-color: var(--el-border-color-lighter);
    background: var(--app-surface);
    color: var(--el-text-color-primary);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
  }
}
.metric-dot {
  height: 8px;
  width: 8px;
  border-radius: 999px;
}
.totals {
  display: flex;
  align-items: center;
  gap: 16px;
  font-size: 11px;
  color: var(--el-text-color-placeholder);
}
.total-item {
  display: flex;
  align-items: center;
  gap: 6px;
  b {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--el-text-color-primary);
  }
}
.total-dot {
  height: 8px;
  width: 8px;
  border-radius: 999px;
}
</style>
