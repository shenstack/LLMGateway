<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { statsApi } from "../../../lib/api";
import type { DailyTokenPoint } from "../../../types";
import { formatNumber } from "../../../lib/constants";
import { Flame } from "lucide-vue-next";

/**
 * Token 消耗热力图（GitHub contributions 风格）。
 *
 * 固定展示近一年多（54 周），拆成上下两半（各 27 周）纵向排布，两半列数
 * 相同、左右对齐，格子宽度自适应铺满卡片。每格代表一天，颜色深浅 = 当日
 * token 消耗的分位档。交互：hover 显示日期/token/请求明细。
 * 数据读 usage_stats 按天聚合。
 */

// 上下两半各 27 周，合计 54 周 ≈ 一年多
const TOTAL_WEEKS = 54;
const HALF_WEEKS = TOTAL_WEEKS / 2;

// 分位档配色（绿色系，与仪表盘缓存命中色一致；0 档为空底）。
const LEVEL_COLORS = ["", "#a7f3d0", "#6ee7b7", "#34d399", "#10b981", "#059669"];
const WEEK_LABELS = ["一", "二", "三", "四", "五", "六", "日"];
const MONTH_LABELS = ["1月", "2月", "3月", "4月", "5月", "6月", "7月", "8月", "9月", "10月", "11月", "12月"];

interface WeekCell {
  day: string; // YYYY-MM-DD
  tokens: number;
  requests: number;
  level: number; // 0-5
  future: boolean; // 未来日期置灰
}

interface HalfData {
  weeks: WeekCell[][];
  marks: Array<{ col: number; label: string }>;
}

const data = ref<DailyTokenPoint[]>([]);
const hover = ref<WeekCell | null>(null);

let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  const doLoad = () =>
    statsApi
      .getDailyTokenStats(TOTAL_WEEKS * 7 + 7)
      .then((rows) => (data.value = rows))
      .catch(() => {});
  doLoad();
  timer = setInterval(doLoad, 60000);
});
onBeforeUnmount(() => clearInterval(timer));

const byDay = computed(() => {
  const map = new Map<string, DailyTokenPoint>();
  for (const row of data.value) map.set(row.day, row);
  return map;
});

// 分位阈值：非零天数四分位切 5 档，保证颜色分布均匀（GitHub 同款思路）。
const thresholds = computed(() => {
  const nonZero = data.value.map((d) => d.total_tokens).filter((t) => t > 0).sort((a, b) => a - b);
  if (nonZero.length === 0) return [1, 2, 3, 4, 5];
  const q = (p: number) => nonZero[Math.min(nonZero.length - 1, Math.floor(nonZero.length * p))];
  return [q(0.2), q(0.4), q(0.6), q(0.8), nonZero[nonZero.length - 1]];
});

const summary = computed(() => {
  const today = new Date();
  const todayStr = toDateStr(today);
  // 网格共 TOTAL_WEEKS 列：从 (TOTAL_WEEKS-1) 周前的周一开始，
  // 最后一列为当前周（今天之后的日期由 future 置灰）。
  const start = new Date(today);
  // 对齐到本周一（getDay: 0=周日）
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  start.setDate(start.getDate() - (TOTAL_WEEKS - 1) * 7);

  const weeks: WeekCell[][] = [];
  const cursor = new Date(start);
  let totalTokens = 0;
  let totalRequests = 0;
  let activeDays = 0;
  for (let col = 0; col < TOTAL_WEEKS * 7; col++) {
    const dayStr = toDateStr(cursor);
    const row = byDay.value.get(dayStr);
    const tokens = row?.total_tokens ?? 0;
    const requests = row?.request_count ?? 0;
    const future = dayStr > todayStr;
    const level = future || tokens === 0 ? 0 : 1 + thresholds.value.findIndex((th) => tokens <= th);
    const weekIdx = Math.floor(col / 7);
    if (!weeks[weekIdx]) weeks[weekIdx] = [];
    weeks[weekIdx].push({ day: dayStr, tokens, requests, level: Math.min(level, 5), future });
    if (!future) {
      totalTokens += tokens;
      totalRequests += requests;
      if (tokens > 0) activeDays += 1;
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  // 上下两半，各自独立计算月份标记（每列首个不同月份的周一）
  const halves: HalfData[] = [weeks.slice(0, HALF_WEEKS), weeks.slice(HALF_WEEKS)].map((cells) => {
    const marks: Array<{ col: number; label: string }> = [];
    let lastMonth = -1;
    cells.forEach((week, c) => {
      if (!week[0]) return;
      const m = Number(week[0].day.slice(5, 7)) - 1;
      if (m !== lastMonth) {
        marks.push({ col: c, label: MONTH_LABELS[m] });
        lastMonth = m;
      }
    });
    return { weeks: cells, marks };
  });

  return { halves, totalTokens, totalRequests, activeDays };
});

function cellColor(cell: WeekCell): string {
  return cell.future ? "#f8fafc" : (LEVEL_COLORS[cell.level] || "");
}

function toDateStr(d: Date): string {
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return `${y}/${m}/${d}`;
}
</script>

<template>
  <section class="heatmap">
    <!-- 头部：标题 + 汇总 -->
    <h2 class="title"><Flame :size="16" class="flame" /> Token 消耗热力图</h2>
    <div class="summary">
      近一年（{{ TOTAL_WEEKS }} 周）共 <span class="strong">{{ formatNumber(summary.totalTokens) }}</span> tokens ·
      <span class="tab">{{ formatNumber(summary.totalRequests) }}</span> 次请求 ·
      <span class="tab">{{ summary.activeDays }}</span> 天活跃
    </div>

    <!-- 上下两半网格：各 27 周，列对齐、铺满宽度 -->
    <div class="grids">
      <div
        v-for="(half, i) in summary.halves"
        :key="i"
        class="half"
        :style="{ gridTemplateColumns: `1.75rem repeat(${half.weeks.length}, minmax(0, 1fr))` }"
      >
        <!-- 月份标记行（首列为星期标签占位） -->
        <div />
        <div v-for="(_, c) in half.weeks" :key="`m${c}`" class="month-label">
          {{ half.marks.find((m) => m.col === c)?.label || "" }}
        </div>
        <!-- 7 行网格：行标签 + 每周的 7 格 -->
        <template v-for="row in 7" :key="row">
          <div class="week-label">{{ (row - 1) % 2 === 0 ? WEEK_LABELS[row - 1] : "" }}</div>
          <div
            v-for="(week, c) in half.weeks"
            :key="c"
            class="cell"
            :class="{ future: week[row - 1]?.future }"
            :style="{ background: week[row - 1] ? cellColor(week[row - 1]) : 'transparent' }"
            :title="week[row - 1] ? `${formatDay(week[row - 1].day)} · ${formatNumber(week[row - 1].tokens)} tokens` : undefined"
            @mouseenter="week[row - 1] && (hover = week[row - 1])"
            @mouseleave="hover = null"
          />
        </template>
      </div>
    </div>

    <!-- 底部：hover 明细（固定高度防跳动）+ 图例 -->
    <div class="foot">
      <div class="detail">
        <template v-if="hover">
          <span class="detail-day">{{ formatDay(hover.day) }}</span>
          <span class="sep">·</span>
          <span class="tab">{{ formatNumber(hover.tokens) }} tokens</span>
          <span class="sep">·</span>
          <span class="tab">{{ formatNumber(hover.requests) }} 次请求</span>
        </template>
        <span v-else class="hint">悬停方块查看当日明细</span>
      </div>
      <div class="legend">
        少
        <span v-for="(color, i) in LEVEL_COLORS" :key="i" class="legend-cell" :style="{ background: color }" />
        多
      </div>
    </div>
  </section>
</template>

<style scoped lang="scss">
.heatmap {
  display: flex;
  height: 100%;
  flex-direction: column;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 20px;
  box-shadow: var(--app-card-shadow);
}
.title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.flame { color: var(--el-color-success); }
.summary {
  margin-top: 4px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  .strong { font-weight: 600; color: var(--el-text-color-primary); }
  .tab { font-variant-numeric: tabular-nums; }
}
.grids {
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: center;
  gap: 16px;
  margin-top: 16px;
}
.half {
  display: grid;
  gap: 3px;
}
.month-label {
  white-space: nowrap;
  font-size: 10px;
  line-height: 1;
  color: var(--el-text-color-placeholder);
}
.week-label {
  display: flex;
  align-items: center;
  font-size: 10px;
  line-height: 1;
  color: var(--el-text-color-placeholder);
}
.cell {
  aspect-ratio: 1;
  width: 100%;
  border-radius: 3px;
  transition: transform 0.1s ease;
  &:hover:not(.future) {
    transform: scale(1.25);
    box-shadow: 0 0 0 1px var(--el-text-color-placeholder);
  }
  &.future { background: var(--el-fill-color-lighter); }
}
.foot {
  display: flex;
  min-height: 20px;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 16px;
}
.detail {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  .detail-day { font-weight: 500; color: var(--el-text-color-primary); }
  .sep { margin: 0 8px; color: var(--el-border-color); }
  .tab { font-variant-numeric: tabular-nums; }
  .hint { color: var(--el-text-color-placeholder); }
}
.legend {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 10px;
  color: var(--el-text-color-placeholder);
}
.legend-cell {
  height: 11px;
  width: 11px;
  border-radius: 3px;
  border: 1px solid var(--el-border-color-lighter);
}
</style>
