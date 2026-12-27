<script setup lang="ts">
import { AppWindow } from "lucide-vue-next";
import type { SoftwareConnectorInfo, SoftwareInstance, SoftwareToolPreview } from "../../../../types";
import SoftwareInstanceCard from "./SoftwareInstanceCard.vue";
import SoftwarePagination from "./SoftwarePagination.vue";
import type { ApprovalOption } from "./softwareShared";

// 「已接入」区块：类型筛选 chips + 空态 + 实例卡片列表 + 分页
const props = defineProps<{
  instances: SoftwareInstance[];
  filteredInstances: SoftwareInstance[];
  pagedInstances: SoftwareInstance[];
  catalog: SoftwareConnectorInfo[];
  typeFilter: string;
  page: number;
  totalPages: number;
  expandedTools: number | null;
  toolPreviews: Record<number, SoftwareToolPreview[]>;
  connectorLabel: (id: string) => string;
  approvalOptions: ApprovalOption[];
}>();

const emit = defineEmits<{
  "update:typeFilter": [value: string];
  "update:page": [p: number];
  "toggle-enabled": [inst: SoftwareInstance, value: boolean];
  "toggle-mcp": [inst: SoftwareInstance, value: boolean];
  "change-approval": [inst: SoftwareInstance, mode: string];
  "show-tools": [inst: SoftwareInstance];
  "show-logs": [inst: SoftwareInstance];
  edit: [inst: SoftwareInstance];
  remove: [inst: SoftwareInstance];
}>();

// 各连接器类型的实例数量（为 0 的类型不显示筛选项）
function countOf(connectorId: string): number {
  return props.instances.filter((i) => i.connector_id === connectorId).length;
}
</script>

<template>
  <div class="instances-panel">
    <!-- 类型筛选（只显示有实例的类型） -->
    <div v-if="instances.length > 0" class="filter-chips">
      <button
        type="button"
        class="chip"
        :class="{ active: typeFilter === 'all' }"
        @click="emit('update:typeFilter', 'all')"
      >
        全部 {{ instances.length }}
      </button>
      <template v-for="c in catalog" :key="c.id">
        <button
          v-if="countOf(c.id) > 0"
          type="button"
          class="chip"
          :class="{ active: typeFilter === c.id }"
          @click="emit('update:typeFilter', c.id)"
        >
          {{ c.label }} {{ countOf(c.id) }}
        </button>
      </template>
    </div>

    <div v-if="instances.length === 0" class="empty-state">
      <AppWindow :size="28" class="empty-icon" />
      <p>还没有接入任何软件。点击右上角「接入软件」选择接入方式开始。</p>
    </div>
    <div v-else-if="filteredInstances.length === 0" class="empty-state">
      <AppWindow :size="28" class="empty-icon" />
      <p>该类型下暂无实例。</p>
    </div>
    <div v-else class="card-list">
      <SoftwareInstanceCard
        v-for="inst in pagedInstances"
        :key="inst.id"
        :inst="inst"
        :label="connectorLabel(inst.connector_id)"
        :expanded="expandedTools === inst.id"
        :tools="toolPreviews[inst.id] ?? []"
        :approval-options="approvalOptions"
        @toggle-enabled="(v) => emit('toggle-enabled', inst, v)"
        @toggle-mcp="(v) => emit('toggle-mcp', inst, v)"
        @change-approval="(mode) => emit('change-approval', inst, mode)"
        @show-tools="emit('show-tools', inst)"
        @show-logs="emit('show-logs', inst)"
        @edit="emit('edit', inst)"
        @remove="emit('remove', inst)"
      />
    </div>

    <!-- 实例分页 -->
    <SoftwarePagination
      v-if="totalPages > 1"
      :page="page"
      :total-pages="totalPages"
      :total="filteredInstances.length"
      @page="(p) => emit('update:page', p)"
    />
  </div>
</template>

<style scoped lang="scss">
.instances-panel {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.filter-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.chip {
  border-radius: 999px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 4px 12px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: color 0.15s ease, background-color 0.15s ease, border-color 0.15s ease;
  &:hover {
    color: var(--el-text-color-primary);
  }
  &.active {
    border-color: var(--el-color-primary-light-7);
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
  }
}
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  border-radius: 12px;
  border: 1px dashed var(--el-border-color);
  background: var(--app-surface);
  padding: 40px 24px;
  text-align: center;
  p {
    margin: 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }
}
.empty-icon {
  margin-bottom: 8px;
  color: var(--el-text-color-placeholder);
}
.card-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
</style>
