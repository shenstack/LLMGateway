<script setup lang="ts">
import { Plus, Power, Trash2 } from "lucide-vue-next";
import type { RequestHeaderItem } from "./types";

// 自定义上游请求头：仅启用的请求头会随请求发送。
const props = defineProps<{
  headers: RequestHeaderItem[];
  onAdd: () => void;
  onUpdate: (id: string, field: "name" | "value" | "enabled", value: string | boolean) => void;
  onRemove: (id: string) => void;
}>();
</script>

<template>
  <div class="headers-panel">
    <div class="headers-head">
      <div>
        <span class="field-label">自定义上游请求头</span>
        <p class="field-tip">可选；仅启用的请求头会随请求发送，Authorization 等受保护请求头不会覆盖系统鉴权。</p>
      </div>
      <el-button class="add-btn" @click="props.onAdd">
        <Plus :size="13" /> 添加请求头
      </el-button>
    </div>

    <div v-if="props.headers.length > 0" class="headers-list">
      <div
        v-for="(h, idx) in props.headers"
        :key="h.id"
        class="header-row"
        :class="{ off: !h.enabled }"
      >
        <span class="header-idx">#{{ idx + 1 }}</span>
        <el-input
          :model-value="h.name"
          placeholder="请求头名称，如 X-Project-ID"
          class="h-name"
          @update:model-value="(v) => props.onUpdate(h.id, 'name', String(v))"
        />
        <el-input
          :model-value="h.value"
          type="password"
          placeholder="请求头值"
          autocomplete="off"
          class="h-value"
          @update:model-value="(v) => props.onUpdate(h.id, 'value', String(v))"
        />
        <button
          type="button"
          class="icon-btn"
          :class="{ on: h.enabled }"
          :title="h.enabled ? '关闭' : '开启'"
          @click="props.onUpdate(h.id, 'enabled', !h.enabled)"
        >
          <Power :size="14" />
        </button>
        <button type="button" class="icon-btn danger" title="删除" @click="props.onRemove(h.id)">
          <Trash2 :size="14" />
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.headers-panel {
  margin-top: 16px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 12px 14px;
}
.headers-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
}
.field-label {
  display: block;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.field-tip {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.add-btn { flex-shrink: 0; }
.headers-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.header-row {
  display: flex;
  align-items: center;
  gap: 8px;
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 8px 10px;
  &.off { opacity: 0.6; }
}
.header-idx {
  width: 20px;
  flex-shrink: 0;
  text-align: center;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.h-name { min-width: 0; flex: 1; }
.h-value { min-width: 0; flex: 1.5; }
.icon-btn {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border: none;
  background: none;
  border-radius: 8px;
  padding: 6px;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  transition: color 0.15s ease, background-color 0.15s ease;
  &:hover { background: var(--el-fill-color-light); color: var(--el-text-color-primary); }
  &.on { color: var(--el-color-success); }
  &.danger:hover { color: var(--el-color-danger); }
}
</style>
