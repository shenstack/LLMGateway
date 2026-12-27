<script setup lang="ts">
import { AppWindow, Globe, History, Pencil, Terminal, Trash2 } from "lucide-vue-next";
import type { SoftwareInstance, SoftwareToolPreview } from "../../../../types";
import SoftwareToggle from "./SoftwareToggle.vue";
import { riskColor, type ApprovalOption } from "./softwareShared";

// 单个软件实例卡片：启用开关、MCP 开关、审批策略、工具预览与操作按钮
defineProps<{
  inst: SoftwareInstance;
  label: string;
  expanded: boolean;
  tools: SoftwareToolPreview[];
  approvalOptions: ApprovalOption[];
}>();

const emit = defineEmits<{
  "toggle-enabled": [value: boolean];
  "toggle-mcp": [value: boolean];
  "change-approval": [mode: string];
  "show-tools": [];
  "show-logs": [];
  edit: [];
  remove: [];
}>();
</script>

<template>
  <div class="instance-card">
    <div class="card-row">
      <span class="conn-icon">
        <Globe v-if="inst.connector_id === 'generic_http'" :size="17" class="icon-blue" />
        <AppWindow v-else-if="inst.connector_id === 'wechat'" :size="17" class="icon-emerald" />
        <Terminal v-else :size="17" class="icon-teal" />
      </span>
      <div class="card-main">
        <div class="name-row">
          <span class="name">{{ inst.name }}</span>
          <span class="badge">{{ label }}</span>
          <span v-if="inst.enabled !== 1" class="badge muted">已停用</span>
        </div>
        <div class="inst-id">实例 #{{ inst.id }}</div>
      </div>

      <label class="inline-field">
        实例
        <SoftwareToggle :checked="inst.enabled === 1" @change="(v) => emit('toggle-enabled', v)" />
      </label>
      <label class="inline-field" title="开启后该实例工具出现在 /mcp tools/list">
        MCP
        <SoftwareToggle :checked="inst.mcp_enabled === 1" @change="(v) => emit('toggle-mcp', v)" />
      </label>
      <el-select
        class="approval-select"
        size="small"
        aria-label="审批策略"
        :model-value="inst.approval_mode"
        @update:model-value="(v) => emit('change-approval', String(v))"
      >
        <el-option v-for="o in approvalOptions" :key="o.value" :value="o.value" :label="o.label" />
      </el-select>
      <el-button size="small" @click="emit('show-tools')">
        {{ expanded ? "收起工具" : "工具" }}
      </el-button>
      <button type="button" class="icon-btn" title="该实例的调用日志" @click="emit('show-logs')">
        <History :size="14" />
      </button>
      <button type="button" class="icon-btn" title="编辑" @click="emit('edit')">
        <Pencil :size="14" />
      </button>
      <button type="button" class="icon-btn danger" title="删除" @click="emit('remove')">
        <Trash2 :size="14" />
      </button>
    </div>

    <!-- 展开：该实例生成的 MCP 工具预览 -->
    <div v-if="expanded" class="tools-box">
      <div v-for="t in tools" :key="t.name" class="tool-row">
        <span class="risk-badge" :class="riskColor(t.risk)">{{ t.risk_label }}</span>
        <code class="tool-name">{{ t.mcp_name }}</code>
        <span class="tool-desc">{{ t.description }}</span>
      </div>
      <div v-if="tools.length === 0" class="tools-empty">无工具（检查配置）</div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.instance-card {
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 16px;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
}
.card-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}
.conn-icon {
  display: flex;
  height: 40px;
  width: 40px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
}
.icon-blue {
  color: var(--el-color-primary);
}
.icon-emerald {
  color: var(--el-color-success);
}
.icon-teal {
  color: #0d9488;
}
.card-main {
  min-width: 0;
  flex: 1;
}
.name-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.name {
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.badge {
  border-radius: 999px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 2px 8px;
  font-size: 10px;
  color: var(--el-text-color-secondary);
  &.muted {
    background: var(--el-fill-color-light);
  }
}
.inst-id {
  margin-top: 2px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}
.inline-field {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.approval-select {
  width: 144px;
}
.icon-btn {
  display: flex;
  height: 32px;
  width: 32px;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: color 0.15s ease, border-color 0.15s ease;
  &:hover {
    border-color: var(--el-color-primary-light-7);
    color: var(--el-color-primary);
  }
  &.danger:hover {
    border-color: var(--el-color-danger-light-5);
    color: var(--el-color-danger);
  }
}
.tools-box {
  margin-top: 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 12px;
}
.tool-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 12px;
}
.risk-badge {
  flex-shrink: 0;
  border-radius: 999px;
  border: 1px solid;
  padding: 2px 6px;
  font-size: 10px;
  &.risk-high {
    border-color: var(--el-color-danger-light-5);
    background: var(--el-color-danger-light-9);
    color: var(--el-color-danger);
  }
  &.risk-low {
    border-color: var(--el-color-warning-light-5);
    background: var(--el-color-warning-light-9);
    color: var(--el-color-warning);
  }
  &.risk-safe {
    border-color: var(--el-color-success-light-5);
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
  }
}
.tool-name {
  flex-shrink: 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  color: var(--el-text-color-regular);
}
.tool-desc {
  min-width: 0;
  flex: 1;
  color: var(--el-text-color-secondary);
}
.tools-empty {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>
