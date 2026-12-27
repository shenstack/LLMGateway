<script setup lang="ts">
import { computed, ref, watch, type Component } from "vue";
import { FileText, Layers, Network } from "lucide-vue-next";
import { wikiApi, type WikiProject } from "../../../../lib/api";
import WikiTagsBar from "./WikiTagsBar.vue";

const props = defineProps<{
  project: WikiProject;
  onTagClick?: (tag: string) => void;
}>();

const stats = ref<Record<string, unknown> | null>(null);

watch(
  () => props.project.id,
  (projectId) => {
    wikiApi
      .getStats(projectId)
      .then((data) => {
        stats.value = data;
      })
      .catch(() => {});
  },
  { immediate: true },
);

interface Metric {
  label: string;
  display: string;
  icon: Component;
  tone: string;
  color: string;
}

const metrics = computed<Metric[]>(() => [
  {
    label: "页面数",
    display: String(stats.value?.pages ?? props.project.page_count),
    icon: FileText,
    tone: "tone-violet",
    color: "color-violet",
  },
  {
    label: "源资料",
    display: String(stats.value?.sources ?? props.project.source_count),
    icon: Layers,
    tone: "tone-blue",
    color: "color-blue",
  },
  {
    label: "页面类型",
    display: "-",
    icon: Layers,
    tone: "tone-emerald",
    color: "color-emerald",
  },
]);
</script>

<template>
  <div class="overview">
    <div class="metrics-grid">
      <div v-for="metric in metrics" :key="metric.label" class="surface data-card">
        <div class="metric-head">
          <div class="metric-icon" :class="metric.tone">
            <component :is="metric.icon" :size="16" :class="metric.color" />
          </div>
        </div>
        <div class="metric-value">{{ metric.display }}</div>
        <div class="metric-label">{{ metric.label }}</div>
      </div>
    </div>

    <WikiTagsBar :project-id="project.id" :on-tag-click="onTagClick" />

    <div class="surface data-card info-card">
      <div class="info-head">
        <Network :size="16" class="info-head-icon" />
        <h3 class="info-title">项目信息</h3>
      </div>
      <div class="info-rows">
        <div class="info-row">
          <span class="info-label">项目 ID</span>
          <code class="info-value code">{{ project.id.slice(0, 8) }}...</code>
        </div>
        <div class="info-row">
          <span class="info-label">摄入模型</span>
          <span class="info-value">{{ project.ingest_model || "默认路由" }}</span>
        </div>
        <div class="info-row">
          <span class="info-label">查询模型</span>
          <span class="info-value">{{ project.chat_model || "默认路由" }}</span>
        </div>
        <div class="info-row">
          <span class="info-label">MCP 状态</span>
          <span class="info-value mcp" :class="project.mcp_enabled === 1 ? 'on' : 'off'">
            {{ project.mcp_enabled === 1 ? "已暴露" : "未暴露" }}
          </span>
        </div>
        <div class="info-row">
          <span class="info-label">创建时间</span>
          <span class="info-value">{{ project.created_at.slice(0, 19).replace("T", " ") }}</span>
        </div>
        <div v-if="project.last_ingest_at" class="info-row">
          <span class="info-label">最后摄入</span>
          <span class="info-value">{{ project.last_ingest_at.slice(0, 19).replace("T", " ") }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.overview {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.surface {
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
}
.data-card {
  padding: 16px;
}
.metrics-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  @media (min-width: 768px) {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
.metric-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.metric-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  padding: 8px;
  &.tone-violet {
    background: #f5f3ff;
  }
  &.tone-blue {
    background: #eff6ff;
  }
  &.tone-emerald {
    background: #ecfdf5;
  }
}
.color-violet {
  color: #7c3aed;
}
.color-blue {
  color: #2563eb;
}
.color-emerald {
  color: #059669;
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
.info-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}
.info-head-icon {
  color: var(--el-text-color-primary);
}
.info-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.info-rows {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.info-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-light);
  padding: 8px 12px;
}
.info-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
}
.info-value {
  font-size: 12px;
  color: var(--el-text-color-primary);
  &.code {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  &.mcp.on {
    font-weight: 500;
    color: #7c3aed;
  }
  &.mcp.off {
    font-weight: 500;
    color: var(--el-text-color-placeholder);
  }
}
</style>
