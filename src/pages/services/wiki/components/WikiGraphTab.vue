<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { Loader2, Network } from "lucide-vue-next";
import { wikiApi, type WikiGraphData, type WikiProject } from "../../../../lib/api";

const props = defineProps<{ project: WikiProject }>();

const NODE_COLORS: Record<string, string> = {
  entity: "#3b82f6",
  concept: "#8b5cf6",
  summary: "#10b981",
  index: "#f59e0b",
  log: "#94a3b8",
};
const NODE_COLOR_ENTRIES = Object.entries(NODE_COLORS);
const LEGEND_ENTRIES: Array<{ type: string; label: string }> = [
  { type: "entity", label: "实体" },
  { type: "concept", label: "概念" },
  { type: "summary", label: "摘要" },
  { type: "index", label: "索引" },
  { type: "log", label: "日志" },
];

interface SimNode {
  id: string;
  label: string;
  node_type: string;
  link_count: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fx?: number | null;
  fy?: number | null;
}

const graph = ref<WikiGraphData | null>(null);
const loading = ref(true);
const svgRef = ref<SVGSVGElement | null>(null);
const selectedNode = ref<string | null>(null);

watch(
  () => props.project.id,
  (projectId) => {
    wikiApi
      .getGraph(projectId)
      .then((data) => {
        graph.value = data;
      })
      .catch(() => {})
      .finally(() => {
        loading.value = false;
      });
  },
  { immediate: true },
);

// ── 力导向模拟（对齐原 useForceSimulation）──────────────────────────────
const tick = ref(0);
const hoverId = ref<string | null>(null);
let dragNode: SimNode | null = null;
let animId = 0;
let simNodes: SimNode[] = [];

// 图谱变化时初始化节点：沿椭圆均匀分布 + 少量随机抖动
watch(
  graph,
  (g) => {
    if (!g || g.nodes.length === 0) {
      simNodes = [];
      return;
    }
    const cx = 400;
    const cy = 225;
    simNodes = g.nodes.map((n, i) => {
      const angle = (i / g.nodes.length) * Math.PI * 2;
      return {
        id: n.id,
        label: n.label,
        node_type: n.node_type,
        link_count: n.link_count,
        x: cx + Math.cos(angle) * 180 + (Math.random() - 0.5) * 20,
        y: cy + Math.sin(angle) * 120 + (Math.random() - 0.5) * 20,
        vx: 0,
        vy: 0,
        fx: null,
        fy: null,
      };
    });
    tick.value += 1;
  },
  { immediate: true },
);

// 邻接表（Hover/选中时高亮关联节点）
const adjacency = computed(() => {
  const adj = new Map<string, Set<string>>();
  const g = graph.value;
  if (!g) return adj;
  g.nodes.forEach((n) => adj.set(n.id, new Set()));
  g.edges.forEach((e) => {
    adj.get(e.source)?.add(e.target);
    adj.get(e.target)?.add(e.source);
  });
  return adj;
});

// 动画循环：斥力 + 弹簧引力 + 中心引力 + 阻尼/边界，alpha 衰减至下限后停止
watch(
  [graph, adjacency],
  ([g], _old, onCleanup) => {
    if (!g || g.nodes.length === 0) return;
    const W = 800;
    const H = 450;
    const repulsion = 1500; // 斥力强度
    const linkDistance = 120;
    const linkStrength = 0.08;
    const centerForce = 0.015;
    const damping = 0.82;
    const maxSpeed = 8;

    const edges = g.edges;
    const nodeMap = new Map<string, SimNode>();
    simNodes.forEach((n) => nodeMap.set(n.id, n));

    let running = true;
    let alpha = 1.0;
    const alphaDecay = 0.008;
    const alphaMin = 0.02;

    const step = () => {
      if (!running) return;
      const ns = simNodes;

      // 斥力（库仑定律近似）
      for (let i = 0; i < ns.length; i++) {
        for (let j = i + 1; j < ns.length; j++) {
          const a = ns[i];
          const b = ns[j];
          let dx = a.x - b.x;
          let dy = a.y - b.y;
          let dist2 = dx * dx + dy * dy;
          if (dist2 < 0.01) {
            dist2 = 0.01;
            dx = Math.random() - 0.5;
            dy = Math.random() - 0.5;
          }
          const dist = Math.sqrt(dist2);
          const force = repulsion / dist2;
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;
          a.vx += fx;
          a.vy += fy;
          b.vx -= fx;
          b.vy -= fy;
        }
      }

      // 连线引力（弹簧）
      for (const edge of edges) {
        const s = nodeMap.get(edge.source);
        const t = nodeMap.get(edge.target);
        if (!s || !t) continue;
        const dx = t.x - s.x;
        const dy = t.y - s.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const diff = dist - linkDistance;
        const force = diff * linkStrength * alpha;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        s.vx += fx;
        s.vy += fy;
        t.vx -= fx;
        t.vy -= fy;
      }

      // 中心引力
      for (const n of ns) {
        n.vx += (400 - n.x) * centerForce * alpha;
        n.vy += (225 - n.y) * centerForce * alpha;
      }

      // 应用速度（阻尼 + 边界约束；拖拽中的节点固定在指针位置）
      for (const n of ns) {
        if (n.fx != null) {
          n.x = n.fx;
          n.vx = 0;
        } else {
          n.vx *= damping;
          n.vy *= damping;
          const speed = Math.sqrt(n.vx * n.vx + n.vy * n.vy);
          if (speed > maxSpeed) {
            n.vx = (n.vx / speed) * maxSpeed;
            n.vy = (n.vy / speed) * maxSpeed;
          }
          n.x += n.vx;
          n.y += n.vy;
          n.x = Math.max(30, Math.min(W - 30, n.x));
          n.y = Math.max(30, Math.min(H - 30, n.y));
        }
        if (n.fy != null) {
          n.y = n.fy;
          n.vy = 0;
        }
      }

      alpha = Math.max(alphaMin, alpha - alphaDecay);
      tick.value += 1;

      if (alpha > alphaMin) {
        animId = requestAnimationFrame(step);
      } else {
        running = false;
      }
    };

    animId = requestAnimationFrame(step);
    onCleanup(() => {
      running = false;
      cancelAnimationFrame(animId);
    });
  },
  { immediate: true },
);

// 每帧通过 tick 生成新数组触发重渲染（节点对象仍为同一份，拖拽/点击拿到真实节点）
const nodes = computed<SimNode[]>(() => {
  void tick.value;
  return simNodes.slice();
});

function handleDragStart(node: SimNode) {
  dragNode = node;
  node.fx = node.x;
  node.fy = node.y;
}

function handleDragMove(node: SimNode, x: number, y: number) {
  if (dragNode === node) {
    node.fx = x;
    node.fy = y;
    tick.value += 1;
  }
}

function handleDragEnd(node: SimNode) {
  dragNode = null;
  node.fx = null;
  node.fy = null;
  // 重新加热
  for (const n of simNodes) {
    n.vx += (Math.random() - 0.5) * 2;
    n.vy += (Math.random() - 0.5) * 2;
  }
}

function setHover(id: string | null) {
  hoverId.value = id;
}

function toggleSelect(id: string) {
  selectedNode.value = selectedNode.value === id ? null : id;
}

function handleNodeMouseDown(node: SimNode, e: MouseEvent) {
  e.preventDefault();
  handleDragStart(node);
  const moveHandler = (ev: MouseEvent) => {
    const svg = svgRef.value;
    if (!svg) return;
    const pt = svg.createSVGPoint();
    pt.x = ev.clientX;
    pt.y = ev.clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return;
    const transformed = pt.matrixTransform(ctm.inverse());
    handleDragMove(node, transformed.x, transformed.y);
  };
  const upHandler = () => {
    handleDragEnd(node);
    document.removeEventListener("mousemove", moveHandler);
    document.removeEventListener("mouseup", upHandler);
  };
  document.addEventListener("mousemove", moveHandler);
  document.addEventListener("mouseup", upHandler);
}

const maxLinks = computed(() => {
  const g = graph.value;
  return g ? Math.max(...g.nodes.map((n) => n.link_count), 1) : 1;
});

const nodeCount = computed(() => graph.value?.nodes.length ?? 0);
const edgeCount = computed(() => graph.value?.edges.length ?? 0);
const edgeTypeCount = computed(() => new Set((graph.value?.edges ?? []).map((e) => e.edge_type)).size);

function isHighlighted(id: string): boolean {
  if (!hoverId.value && !selectedNode.value) return false;
  const active = hoverId.value || selectedNode.value;
  if (id === active) return true;
  return adjacency.value.get(active || "")?.has(id) ?? false;
}

function isEdgeHighlighted(edge: { source: string; target: string }): boolean {
  if (!hoverId.value && !selectedNode.value) return false;
  const active = hoverId.value || selectedNode.value;
  return edge.source === active || edge.target === active;
}

interface EdgeView {
  key: number;
  d: string;
  stroke: string;
  strokeWidth: number;
  markerEnd: string;
  opacity: number;
}

const edgeViews = computed<EdgeView[]>(() => {
  const g = graph.value;
  if (!g) return [];
  const ns = nodes.value;
  const active = hoverId.value || selectedNode.value;
  const views: EdgeView[] = [];
  g.edges.forEach((edge, i) => {
    const s = ns.find((n) => n.id === edge.source);
    const t = ns.find((n) => n.id === edge.target);
    if (!s || !t) return;
    const highlighted = isEdgeHighlighted(edge);
    const dimmed = Boolean(active && !highlighted);
    // 缩短连线两端，避免压到节点圆上
    const dx = t.x - s.x;
    const dy = t.y - s.y;
    const dist = Math.sqrt(dx * dx + dy * dy) || 1;
    const sRadius = 10 + (s.link_count / maxLinks.value) * 16;
    const tRadius = 10 + (t.link_count / maxLinks.value) * 16;
    const x1 = s.x + (dx / dist) * sRadius;
    const y1 = s.y + (dy / dist) * sRadius;
    const x2 = t.x - (dx / dist) * (tRadius + 4);
    const y2 = t.y - (dy / dist) * (tRadius + 4);
    // 二次贝塞尔控制点：沿垂直方向偏移，视觉更自然
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const curveOffset = Math.min(dist * 0.12, 20);
    const cx = mx + (-dy / dist) * curveOffset;
    const cy = my + (dx / dist) * curveOffset;
    views.push({
      key: i,
      d: `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`,
      stroke: highlighted ? "rgba(59, 130, 246, 0.7)" : "rgba(99, 102, 241, 0.35)",
      strokeWidth: highlighted ? Math.max(2, edge.weight * 2.5) : Math.max(1.2, edge.weight * 1.5),
      markerEnd: highlighted ? "url(#arrow-active)" : "url(#arrow)",
      opacity: dimmed ? 0.12 : 1,
    });
  });
  return views;
});

interface NodeView {
  node: SimNode;
  radius: number;
  color: string;
  highlighted: boolean;
  dimmed: boolean;
  isSelected: boolean;
  showLabel: boolean;
  label: string;
}

const nodeViews = computed<NodeView[]>(() => {
  const g = graph.value;
  const ns = nodes.value;
  const showAll = (g?.nodes.length ?? 0) <= 25;
  const active = hoverId.value || selectedNode.value;
  return ns.map((node) => {
    const highlighted = isHighlighted(node.id);
    const dimmed = Boolean(active && !highlighted);
    const isSelected = selectedNode.value === node.id;
    return {
      node,
      radius: 10 + (node.link_count / maxLinks.value) * 16,
      color: NODE_COLORS[node.node_type] || "#64748b",
      highlighted,
      dimmed,
      isSelected,
      showLabel: highlighted || isSelected || showAll,
      label: node.label.length > 16 ? node.label.slice(0, 14) + "…" : node.label,
    };
  });
});

function labelStyle(active: boolean, dimmed: boolean): Record<string, string | number> {
  return {
    "font-size": active ? "14px" : "11px",
    "font-weight": active ? 700 : 500,
    "pointer-events": "none",
    "paint-order": "stroke",
    stroke: "white",
    "stroke-width": 3,
    opacity: dimmed ? 0.3 : 1,
    transition: "opacity 0.2s",
  };
}
</script>

<template>
  <div v-if="loading" class="surface empty-state">
    <Loader2 :size="32" class="spin placeholder-icon" />
  </div>
  <div v-else-if="!graph || graph.nodes.length === 0" class="surface empty-state">
    <Network :size="40" class="placeholder-icon" />
    <p class="empty-title">还没有知识图谱</p>
    <p class="empty-hint">摄入文档并生成页面后，图谱会自动构建</p>
  </div>
  <div v-else class="graph-tab">
    <div class="stats-grid">
      <div class="surface data-card">
        <div class="stat-value">{{ nodeCount }}</div>
        <div class="stat-label">节点</div>
      </div>
      <div class="surface data-card">
        <div class="stat-value">{{ edgeCount }}</div>
        <div class="stat-label">边</div>
      </div>
      <div class="surface data-card">
        <div class="stat-value">{{ edgeTypeCount }}</div>
        <div class="stat-label">边类型</div>
      </div>
    </div>
    <div class="surface graph-card">
      <div class="graph-head">
        <Network :size="16" class="graph-head-icon" />
        <h3 class="graph-title">知识图谱</h3>
        <span class="graph-hint">力导向布局 · 拖拽节点 · Hover 高亮关联</span>
      </div>
      <svg ref="svgRef" viewBox="0 0 800 450" class="graph-svg">
        <defs>
          <radialGradient
            v-for="[type, color] in NODE_COLOR_ENTRIES"
            :id="'grad-' + type"
            :key="type"
            cx="35%"
            cy="35%"
          >
            <stop offset="0%" :stop-color="color" stop-opacity="1" />
            <stop offset="100%" :stop-color="color" stop-opacity="0.6" />
          </radialGradient>
          <marker
            id="arrow"
            viewBox="0 0 10 10"
            refX="10"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" fill="rgba(99, 102, 241, 0.5)" />
          </marker>
          <marker
            id="arrow-active"
            viewBox="0 0 10 10"
            refX="10"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" fill="rgba(59, 130, 246, 0.9)" />
          </marker>
        </defs>
        <!-- 边 -->
        <path
          v-for="edge in edgeViews"
          :key="edge.key"
          :d="edge.d"
          fill="none"
          :stroke="edge.stroke"
          :stroke-width="edge.strokeWidth"
          :marker-end="edge.markerEnd"
          :opacity="edge.opacity"
          class="graph-edge"
        />
        <!-- 节点 -->
        <g
          v-for="nv in nodeViews"
          :key="nv.node.id"
          class="node-group"
          @mousedown="handleNodeMouseDown(nv.node, $event)"
          @mouseenter="setHover(nv.node.id)"
          @mouseleave="setHover(null)"
          @click.stop="toggleSelect(nv.node.id)"
        >
          <!-- 高亮环 -->
          <circle
            v-if="nv.highlighted || nv.isSelected"
            :cx="nv.node.x"
            :cy="nv.node.y"
            :r="nv.radius + 4"
            fill="none"
            :stroke="nv.color"
            stroke-width="2"
            opacity="0.3"
            class="ring-pulse"
          />
          <!-- 节点光晕 -->
          <circle
            :cx="nv.node.x"
            :cy="nv.node.y"
            :r="nv.radius + 2"
            :fill="nv.color"
            :opacity="nv.dimmed ? 0.05 : 0.15"
            class="node-glow"
          />
          <circle
            :cx="nv.node.x"
            :cy="nv.node.y"
            :r="nv.radius"
            :fill="'url(#grad-' + nv.node.node_type + ')'"
            :opacity="nv.dimmed ? 0.3 : 0.92"
            :stroke="nv.dimmed ? 'rgba(148, 163, 184, 0.2)' : 'rgba(255, 255, 255, 0.8)'"
            stroke-width="1.5"
            class="node-circle"
          />
          <!-- 标签：节点较少时常显，否则仅在 Hover/选中时显示 -->
          <text
            v-if="nv.showLabel"
            :x="nv.node.x"
            :y="nv.node.y - nv.radius - 5"
            text-anchor="middle"
            class="node-label"
            :class="nv.highlighted || nv.isSelected ? 'active' : 'normal'"
            :style="labelStyle(nv.highlighted || nv.isSelected, nv.dimmed)"
          >
            {{ nv.label }}
          </text>
          <title>{{ nv.node.label }} ({{ nv.node.link_count }} links)</title>
        </g>
      </svg>
      <!-- 图例 -->
      <div class="legend">
        <span v-for="item in LEGEND_ENTRIES" :key="item.type" class="legend-item">
          <span class="legend-dot" :class="'dot-' + item.type" />
          {{ item.label }}
        </span>
        <span class="legend-hint">点击节点高亮 · 拖拽节点调整布局</span>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.surface {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
}
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 56px 16px;
  text-align: center;
}
.placeholder-icon {
  color: var(--el-text-color-placeholder);
}
.empty-title {
  margin: 0;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.empty-hint {
  margin: 0;
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}
.graph-tab {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.stats-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
.data-card {
  padding: 16px;
}
.stat-value {
  font-size: 24px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.stat-label {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.graph-card {
  padding: 24px;
}
.graph-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}
.graph-head-icon {
  color: var(--el-text-color-primary);
}
.graph-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.graph-hint {
  margin-left: auto;
  font-size: 11px;
  color: var(--el-text-color-placeholder);
}
.graph-svg {
  display: block;
  width: 100%;
  height: 420px;
  margin: 0 auto;
  cursor: default;
  user-select: none;
}
.graph-edge {
  transition: opacity 0.2s, stroke 0.2s, stroke-width 0.2s;
}
.node-group {
  cursor: grab;
}
.ring-pulse {
  animation: pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;
}
.node-glow,
.node-circle {
  transition: opacity 0.2s;
}
.node-label {
  &.active {
    fill: var(--el-text-color-primary);
  }
  &.normal {
    fill: var(--el-text-color-regular);
  }
}
.legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 12px;
}
.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}
.legend-dot {
  width: 10px;
  height: 10px;
  border-radius: 999px;
  &.dot-entity {
    background: #3b82f6;
  }
  &.dot-concept {
    background: #8b5cf6;
  }
  &.dot-summary {
    background: #10b981;
  }
  &.dot-index {
    background: #f59e0b;
  }
  &.dot-log {
    background: #94a3b8;
  }
}
.legend-hint {
  margin-left: auto;
  font-size: 11px;
  color: var(--el-text-color-placeholder);
}
.spin {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
@keyframes pulse {
  50% {
    opacity: 0.5;
  }
}
</style>
