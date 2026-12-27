<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

/**
 * 连线层 + 粒子层（常驻渲染）：铺底贝塞尔连线、空闲流光、请求粒子、
 * 活跃路径高亮。几何从父 section（parentElement）测量。
 */

interface Pt {
  x: number;
  y: number;
}

export interface RouteParticle {
  id: number;
  keyName: string;
  channelName: string | null;
  /** 请求的下游模型名（start/done 事件均有），用于模型映射反查候选渠道。 */
  modelName: string | null;
  /** inflight = Key→网关；outbound = 网关→渠道；done = 完成（路径高亮 lingering 后消失） */
  phase: "inflight" | "outbound" | "done";
  startedAt: number;
  failed: boolean;
}

const INFLIGHT_MS = 700;
const OUTBOUND_MS = 900;
const DONE_MS = 600;
/** done 相位后路径高亮多停留的时间：粒子消失后连线仍点亮，肉眼才追得上。 */
const LINGER_MS = 1600;

const props = defineProps<{
  particles: RouteParticle[];
  hasUpstream: boolean;
  sourceCount: number;
  targetCount: number;
  /** 模型名 → 可能承接的渠道/Auth 名集合（请求未路由前的候选提示用）。 */
  modelCandidates: Map<string, Set<string>>;
}>();

const containerRef = ref<HTMLDivElement | null>(null);
const geometry = ref({
  keyEnds: new Map<string, Pt>(),
  channelStarts: new Map<string, Pt>(),
  hubLeft: { x: 0, y: 0 },
  hubRight: { x: 0, y: 0 },
  width: 0,
  height: 0,
});

// 端点计算：源卡片右缘中心 → hub 左缘中心；hub 右缘中心 → 目标卡片左缘中心。
// 关键：查询与坐标参照都必须用 section 根节点——覆盖层自身是空的绝对定位
// div（只含 SVG），data-hub / 节点卡片是它的兄弟节点，从 container 里查永远
// 查不到（历史 bug：几何恒为 0×0，viewBox "0 0 0 0"，连线/粒子从未渲染过）。
// 覆盖层 inset-0 与 section 完全重合，因此以 section rect 为原点即为覆盖层坐标。
function compute() {
  const container = containerRef.value;
  const root = container?.parentElement;
  if (!container || !root) return;
  const rect = root.getBoundingClientRect();
  const hub = root.querySelector("[data-hub]")?.getBoundingClientRect();
  if (!hub) return;
  const hubY = hub.top + hub.height / 2 - rect.top;
  const keyEnds = new Map<string, Pt>();
  root.querySelectorAll<HTMLElement>("[data-particle-source]").forEach((el) => {
    const r = el.getBoundingClientRect();
    keyEnds.set(el.dataset.particleSource || "", {
      x: r.right - rect.left,
      y: r.top + r.height / 2 - rect.top,
    });
  });
  const channelStarts = new Map<string, Pt>();
  root.querySelectorAll<HTMLElement>("[data-particle-target]").forEach((el) => {
    const r = el.getBoundingClientRect();
    channelStarts.set(el.dataset.particleTarget || "", {
      x: r.left - rect.left,
      y: r.top + r.height / 2 - rect.top,
    });
  });
  geometry.value = {
    keyEnds,
    channelStarts,
    hubLeft: { x: hub.left - rect.left, y: hubY },
    hubRight: { x: hub.right - rect.left, y: hubY },
    width: rect.width,
    height: rect.height,
  };
}

let resizeObserver: ResizeObserver | undefined;
onMounted(() => {
  compute();
  if (typeof ResizeObserver === "undefined") return;
  resizeObserver = new ResizeObserver(compute);
  // 观察 section 根节点：右栏渠道异步加载后 section 高度变化会触发重算
  if (containerRef.value?.parentElement) resizeObserver.observe(containerRef.value.parentElement);
});
onBeforeUnmount(() => resizeObserver?.disconnect());

/** 三次贝塞尔曲线上 t 处的点（同步纯函数）：改为纯数学插值后每帧同步定位。 */
function cubicPointAt(from: Pt, to: Pt, t: number): Pt {
  const dx = Math.max(Math.abs(to.x - from.x) * 0.45, 40);
  const c1 = { x: from.x + dx, y: from.y };
  const c2 = { x: to.x - dx, y: to.y };
  const u = 1 - t;
  return {
    x: u * u * u * from.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * to.x,
    y: u * u * u * from.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * to.y,
  };
}

/** 粒子目标端点：仅按渠道名精确匹配，找不到返回 undefined（禁止兜底到第一个渠道）。 */
function targetOf(name: string | null): Pt | undefined {
  if (name && geometry.value.channelStarts.has(name)) return geometry.value.channelStarts.get(name);
  return undefined;
}

/** 缓入缓出，粒子运动更有弹性。 */
function easeInOut(t: number): number {
  const clamped = Math.min(Math.max(t, 0), 1);
  return clamped < 0.5 ? 2 * clamped * clamped : 1 - Math.pow(-2 * clamped + 2, 2) / 2;
}

function wireD(from: Pt, to: Pt): string {
  const dx = Math.max(Math.abs(to.x - from.x) * 0.45, 40);
  return `M ${from.x} ${from.y} C ${from.x + dx} ${from.y}, ${to.x - dx} ${to.y}, ${to.x} ${to.y}`;
}

// 空闲流光动画：无粒子时连线上也有缓慢流动的光斑（rAF 全局时钟，~3s 周期）。
const idleFlow = computed(() => props.particles.length === 0 && props.hasUpstream);
const clock = ref(0);
let clockRaf = 0;
onMounted(() => {
  const loop = () => {
    clock.value = (clock.value + 1) % 100000;
    clockRaf = requestAnimationFrame(loop);
  };
  clockRaf = requestAnimationFrame(loop);
});
onBeforeUnmount(() => cancelAnimationFrame(clockRaf));

const idleT = computed(() => (clock.value % 180) / 180); // ~3s 一个来回周期
const pingpong = computed(() => (idleT.value < 0.5 ? idleT.value * 2 : 2 - idleT.value * 2));

// 高亮路径：最近 1 条活跃请求（含 done 后的 LINGER 停留期）覆盖的两段连线。
// 粒子是时间函数，需要每帧刷新位置——重绘时钟复用 clock rAF（始终运行）。
const activeParticle = computed(() =>
  props.particles.length > 0 ? props.particles[props.particles.length - 1] : null,
);

// 模板中便捷引用
const particles = computed(() => props.particles);

const highlight = computed(() => {
  const active = activeParticle.value;
  if (!active) return null;
  void clock.value; // 依赖全局时钟：粒子寿命到期后随帧失效
  const now = Date.now();
  const keyEnd = geometry.value.keyEnds.get(active.keyName) ?? [...geometry.value.keyEnds.values()][0];
  const target = targetOf(active.channelName);
  const inboundAge = now - active.startedAt;
  // done 后粒子已消失但路径仍在 LINGER 停留期内 → 持续点亮
  const lit = inboundAge < INFLIGHT_MS + OUTBOUND_MS + DONE_MS + LINGER_MS;
  if (!lit) return null;
  // 尚未拿到确切渠道名（start 阶段）：按模型反查点亮所有候选渠道的淡色虚线
  const candidateNames =
    target || !active.modelName
      ? []
      : [...(props.modelCandidates.get(active.modelName.trim().toLowerCase()) ?? [])];
  return { active, keyEnd, target, candidateNames, color: active.failed ? "#f87171" : "#3b82f6" };
});

interface FlyingDotView {
  id: number;
  head: Pt;
  trail: Array<{ p: Pt; o: number }>;
  color: string;
}

function flyingDots(): FlyingDotView[] {
  const out: FlyingDotView[] = [];
  for (const p of particles.value) {
    const keyEnd = geometry.value.keyEnds.get(p.keyName) ?? [...geometry.value.keyEnds.values()][0];
    if (!keyEnd) continue;
    const target = targetOf(p.channelName);
    if (p.phase === "inflight") {
      const t = easeInOut((Date.now() - p.startedAt) / INFLIGHT_MS);
      const color = "#60a5fa";
      out.push({
        id: p.id,
        head: cubicPointAt(keyEnd, geometry.value.hubLeft, t),
        trail: [0.06, 0.12, 0.19].map((back, i) => ({
          p: cubicPointAt(keyEnd, geometry.value.hubLeft, Math.max(t - back, 0)),
          o: [0.5, 0.3, 0.15][i],
        })),
        color,
      });
    } else if (p.phase === "outbound" && target) {
      const t = easeInOut((Date.now() - p.startedAt - INFLIGHT_MS) / OUTBOUND_MS);
      const color = p.failed ? "#f87171" : "#3b82f6";
      out.push({
        id: p.id,
        head: cubicPointAt(geometry.value.hubRight, target, t),
        trail: [0.06, 0.12, 0.19].map((back, i) => ({
          p: cubicPointAt(geometry.value.hubRight, target, Math.max(t - back, 0)),
          o: [0.5, 0.3, 0.15][i],
        })),
        color,
      });
    }
  }
  return out;
}

const dots = computed(flyingDots);

interface EndPulseView {
  id: number;
  at: Pt;
  color: string;
}

const pulses = computed<EndPulseView[]>(() => {
  const out: EndPulseView[] = [];
  for (const p of particles.value) {
    if (p.phase !== "done") continue;
    const target = targetOf(p.channelName);
    if (target) out.push({ id: p.id, at: target, color: p.failed ? "#f87171" : "#34d399" });
  }
  return out;
});
</script>

<template>
  <div ref="containerRef" class="particle-layer">
    <svg class="svg" :viewBox="`0 0 ${geometry.width} ${geometry.height}`">
      <defs>
        <linearGradient id="wire-grad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#94a3b8" stop-opacity="0.55" />
          <stop offset="50%" stop-color="#64748b" stop-opacity="0.4" />
          <stop offset="100%" stop-color="#94a3b8" stop-opacity="0.55" />
        </linearGradient>
      </defs>

      <!-- 静态连线：Key → hub 与 hub → 目标，常驻可见（中性灰虚线） -->
      <path
        v-for="([name, end], i) in [...geometry.keyEnds.entries()]"
        :key="`k-${name}-${i}`"
        :d="wireD(end, geometry.hubLeft)"
        class="wire idle"
        fill="none"
        stroke="url(#wire-grad)"
        stroke-width="1.5"
        stroke-linecap="round"
        opacity="0.8"
      />
      <path
        v-for="([name, start], i) in [...geometry.channelStarts.entries()]"
        :key="`c-${name}-${i}`"
        :d="wireD(geometry.hubRight, start)"
        class="wire idle"
        fill="none"
        stroke="url(#wire-grad)"
        stroke-width="1.5"
        stroke-linecap="round"
        opacity="0.8"
      />

      <!-- 高亮路径层：调用发生时对应连线加粗点亮 + 虚线快速流动 -->
      <template v-if="highlight">
        <path
          v-if="highlight.keyEnd"
          :d="wireD(highlight.keyEnd, geometry.hubLeft)"
          class="wire active"
          fill="none"
          :stroke="highlight.color"
          stroke-width="2.5"
          stroke-linecap="round"
          opacity="0.95"
        />
        <path
          v-if="highlight.target"
          :d="wireD(geometry.hubRight, highlight.target)"
          class="wire active"
          fill="none"
          :stroke="highlight.color"
          stroke-width="2.5"
          stroke-linecap="round"
          opacity="0.95"
        />
        <path
          v-for="name in highlight.candidateNames"
          v-show="geometry.channelStarts.get(name)"
          :key="`cand-${name}`"
          :d="wireD(geometry.hubRight, geometry.channelStarts.get(name)!)"
          class="wire candidate"
          fill="none"
          stroke="#60a5fa"
          stroke-width="2"
          stroke-linecap="round"
          opacity="0.5"
        />
      </template>

      <!-- 空闲流光 -->
      <template v-if="idleFlow">
        <circle
          v-for="(end, i) in [...geometry.keyEnds.values()]"
          :key="`f${i}`"
          :cx="cubicPointAt(end, geometry.hubLeft, (pingpong + i * 0.37) % 1).x"
          :cy="cubicPointAt(end, geometry.hubLeft, (pingpong + i * 0.37) % 1).y"
          r="2"
          fill="#93c5fd"
          opacity="0.55"
        />
        <circle
          v-for="(start, i) in [...geometry.channelStarts.values()]"
          :key="`g${i}`"
          :cx="cubicPointAt(geometry.hubRight, start, (pingpong + i * 0.29) % 1).x"
          :cy="cubicPointAt(geometry.hubRight, start, (pingpong + i * 0.29) % 1).y"
          r="2"
          fill="#93c5fd"
          opacity="0.55"
        />
      </template>

      <!-- 请求粒子。outbound 仅在渠道名精确匹配时渲染——start 事件无渠道信息，不猜线。 -->
      <template v-for="dot in dots" :key="dot.id">
        <circle v-for="(s, i) in dot.trail" :key="`t${i}`" :cx="s.p.x" :cy="s.p.y" :r="2.6 - i * 0.5" :fill="dot.color" :opacity="s.o" />
        <circle :cx="dot.head.x" :cy="dot.head.y" r="5.5" :fill="dot.color" opacity="0.25" />
        <circle :cx="dot.head.x" :cy="dot.head.y" r="3.2" :fill="dot.color" stroke="white" stroke-width="1.2" />
      </template>

      <!-- 完成脉冲：终点双环扩散一次（CSS animate） -->
      <template v-for="pulse in pulses" :key="`p${pulse.id}`">
        <circle :cx="pulse.at.x" :cy="pulse.at.y" r="3" :fill="pulse.color" stroke="white" stroke-width="1.2" />
        <circle :cx="pulse.at.x" :cy="pulse.at.y" r="6" fill="none" :stroke="pulse.color" stroke-width="1.5" class="pulse-ring" />
      </template>
    </svg>
  </div>
</template>

<style scoped lang="scss">
.particle-layer {
  pointer-events: none;
  position: absolute;
  inset: 0;
  z-index: 0;
}
.svg {
  position: absolute;
  inset: 0;
  height: 100%;
  width: 100%;
}

/* 静态连线：虚线缓慢流动，暗示「链路是活的」 */
.wire.idle {
  stroke-dasharray: 5 6;
  animation: wire-flow 1.6s linear infinite;
}
/* 高亮连线（调用发生时点亮）：虚线快速流动，视觉上「数据正在跑」 */
.wire.active {
  stroke-dasharray: 7 5;
  animation: wire-flow-active 0.55s linear infinite;
}
/* 候选连线（按模型反查）：淡蓝中虚线、缓慢流动 */
.wire.candidate {
  stroke-dasharray: 4 6;
  animation: wire-flow 1.6s linear infinite;
}
@keyframes wire-flow {
  to { stroke-dashoffset: -20; }
}
@keyframes wire-flow-active {
  to { stroke-dashoffset: -24; }
}

/* 完成脉冲：终点光环扩散一次后淡出 */
.pulse-ring {
  transform-box: fill-box;
  transform-origin: center;
  animation: end-pulse 0.6s ease-out forwards;
}
@keyframes end-pulse {
  0% {
    transform: scale(0.6);
    opacity: 0.9;
  }
  100% {
    transform: scale(1.8);
    opacity: 0;
  }
}
</style>
