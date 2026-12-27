<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, type Component } from "vue";
import { useRoute, useRouter } from "vue-router";
import { BookOpen, Network, Link, Terminal, Puzzle, FileText } from "lucide-vue-next";
import type { ServiceTab as RouteTab } from "../../router";

// 内部子模块键（与路由段区分：knowledge ↔ knowledge-base）。
type ServiceTab = "knowledge" | "wiki" | "mcp" | "software" | "skills" | "prompts";

const serviceTabs: { key: ServiceTab; label: string; icon: Component }[] = [
  { key: "knowledge", label: "RAG", icon: BookOpen },
  { key: "wiki", label: "Wiki", icon: Network },
  { key: "software", label: "Link", icon: Link },
  { key: "mcp", label: "MCP", icon: Terminal },
  { key: "skills", label: "Skills", icon: Puzzle },
  { key: "prompts", label: "Prompt 模板", icon: FileText },
];

/** 内部子模块键 → 路由段（与 router/index.ts 的 SERVICE_TABS 一一对应）。 */
const ROUTE_SEGMENT: Record<ServiceTab, RouteTab> = {
  knowledge: "knowledge-base",
  wiki: "wiki",
  mcp: "mcp",
  software: "software",
  skills: "skills",
  prompts: "prompts",
};

/** 路由段 → 内部子模块键；无 tab 段或非法值兜底 knowledge（对齐原版 pathname 推导）。 */
function tabFromRoute(tab: string | undefined): ServiceTab {
  if (tab === "knowledge-base") return "knowledge";
  if (tab === "wiki" || tab === "mcp" || tab === "software" || tab === "skills" || tab === "prompts") {
    return tab;
  }
  return "knowledge";
}

// 六个子模块全部懒加载（各自独立分包）。
const sectionMap: Record<ServiceTab, Component> = {
  knowledge: defineAsyncComponent(() => import("./knowledge/KnowledgeSection.vue")),
  wiki: defineAsyncComponent(() => import("./wiki/WikiSection.vue")),
  mcp: defineAsyncComponent(() => import("./mcp/McpSection.vue")),
  software: defineAsyncComponent(() => import("./software/SoftwareSection.vue")),
  skills: defineAsyncComponent(() => import("./skills/SkillsSection.vue")),
  prompts: defineAsyncComponent(() => import("./prompts/PromptTemplatesSection.vue")),
};

const route = useRoute();
const router = useRouter();

// URL 为唯一来源：浏览器前进/后退与子模块自动同步。
const serviceTab = computed<ServiceTab>(() => {
  const raw = route.params.tab;
  const tab = Array.isArray(raw) ? raw[0] : raw;
  return tabFromRoute(tab);
});

const activeSection = computed(() => sectionMap[serviceTab.value]);

function selectTab(key: ServiceTab) {
  if (key === serviceTab.value) return;
  void router.replace(`/services/${ROUTE_SEGMENT[key]}`);
}

// 实时测量 page-header 高度 → CSS 变量 --wali-page-header-h。
// 详情页（RAG/Wiki）子菜单用 sticky top:var(...) 做吸顶阈值，与 header 实际高度
// 精确一致（窗口缩放/字体变化时 ResizeObserver 同步），避免吸顶后"先跟随滚动一小段"。
const headerRef = ref<HTMLDivElement | null>(null);
let ro: ResizeObserver | null = null;

onMounted(() => {
  const el = headerRef.value;
  if (!el) return;
  const apply = () => {
    document.documentElement.style.setProperty("--wali-page-header-h", `${el.offsetHeight}px`);
  };
  apply();
  ro = new ResizeObserver(apply);
  ro.observe(el);
});

onBeforeUnmount(() => {
  ro?.disconnect();
});
</script>

<template>
  <div class="page-shell services-page">
    <!-- Page Header -->
    <div ref="headerRef" class="services-head">
      <div class="head-main">
        <h1 class="head-title">服务</h1>
        <p class="head-sub">本地 RAG 知识库 · Wiki 知识图谱 · Link · MCP · Prompt 模板 · 支持 AI Agent 对接</p>
      </div>
      <div class="tab-group" role="tablist" aria-label="服务子模块">
        <template v-for="tab in serviceTabs" :key="tab.key">
          <button
            type="button"
            role="tab"
            class="tab-btn"
            :class="{ active: serviceTab === tab.key }"
            :aria-selected="serviceTab === tab.key"
            :title="tab.key === 'software' ? '测试功能 · 开发迭代中' : undefined"
            @click="selectTab(tab.key)"
          >
            <component :is="tab.icon" :size="16" />
            {{ tab.label }}
            <span v-if="tab.key === 'software'" class="beta-badge">Beta</span>
          </button>
          <!-- Software 属测试功能：分割线与其后「对外能力」类入口（MCP / Skills / Prompt 模板）分组 -->
          <div v-if="tab.key === 'software'" aria-hidden="true" class="tab-divider" />
        </template>
      </div>
    </div>

    <div>
      <component :is="activeSection" />
    </div>
  </div>
</template>

<style scoped lang="scss">
.services-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.services-head {
  position: sticky;
  top: 0;
  z-index: 30;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: -20px -24px 0;
  padding: 16px 24px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  background: color-mix(in srgb, var(--app-bg) 90%, transparent);
  backdrop-filter: blur(8px);
}
.head-main { min-width: 0; }
.head-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.head-sub {
  margin: 2px 0 0;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}
.tab-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.tab-btn {
  display: inline-flex;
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
  transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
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
.beta-badge {
  border-radius: 999px;
  background: var(--el-color-warning-light-9);
  padding: 2px 6px;
  font-size: 10px;
  font-weight: 600;
  line-height: 1;
  color: var(--el-color-warning);
}
.tab-divider {
  height: 24px;
  width: 1px;
  flex-shrink: 0;
  margin: 0 4px;
  background: var(--el-border-color);
}
</style>
