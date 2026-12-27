<script setup lang="ts">
import { computed } from "vue";

// 分页条（与「审计日志」页同款）：左侧计数，右侧 上一页/页码/下一页
const props = defineProps<{
  page: number;
  totalPages: number;
  total: number;
  /** 紧凑样式（调用日志列表用：小圆角 + 上间距） */
  compact?: boolean;
}>();

const emit = defineEmits<{
  page: [p: number];
}>();

// 可点击页码：首尾页 + 当前页 ±2，其余折叠为省略号
const items = computed<Array<number | "…">>(() => {
  const list: Array<number | "…"> = [];
  for (let i = 1; i <= props.totalPages; i++) {
    if (i === 1 || i === props.totalPages || Math.abs(i - props.page) <= 2) {
      list.push(i);
    } else if (list[list.length - 1] !== "…") {
      list.push("…");
    }
  }
  return list;
});

function goPage(p: number) {
  emit("page", p);
}

function goItem(item: number | "…") {
  if (item !== "…") emit("page", item);
}
</script>

<template>
  <div class="pagination" :class="{ compact }">
    <span class="summary">共 {{ total }} 条 · 第 {{ page }} / {{ totalPages }} 页</span>
    <div class="nav">
      <button type="button" class="goto" :disabled="page <= 1" @click="goPage(page - 1)">上一页</button>
      <template v-for="(item, idx) in items" :key="item === '…' ? 'ellipsis-' + idx : item">
        <span v-if="item === '…'" class="ellipsis">…</span>
        <button
          v-else
          type="button"
          class="page-btn"
          :class="{ current: item === page }"
          @click="goItem(item)"
        >
          {{ item }}
        </button>
      </template>
      <button type="button" class="goto" :disabled="page >= totalPages" @click="goPage(page + 1)">下一页</button>
    </div>
  </div>
</template>

<style scoped lang="scss">
.pagination {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 12px;
  background: color-mix(in srgb, var(--app-surface) 60%, transparent);
  padding: 10px 16px;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
  &.compact {
    margin-top: 12px;
    border-radius: 12px;
    box-shadow: none;
  }
}
.summary {
  white-space: nowrap;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.nav {
  display: flex;
  align-items: center;
  gap: 4px;
}
.goto {
  border: 1px solid var(--el-border-color);
  border-radius: 8px;
  background: var(--app-surface);
  padding: 6px 12px;
  font-size: 13px;
  color: var(--el-text-color-regular);
  cursor: pointer;
  transition: color 0.15s ease, border-color 0.15s ease;
  &:hover:not(:disabled) {
    border-color: var(--el-color-primary-light-5);
    color: var(--el-color-primary);
  }
  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
}
.page-btn {
  min-width: 30px;
  border: none;
  border-radius: 6px;
  background: none;
  padding: 4px 6px;
  font-size: 13px;
  color: var(--el-text-color-regular);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-primary);
  }
  &.current {
    background: var(--el-color-primary);
    font-weight: 500;
    color: #fff;
  }
}
.ellipsis {
  user-select: none;
  padding: 0 6px;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
</style>
