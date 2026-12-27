<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { X, Check } from "lucide-vue-next";
import type { UpstreamModelsResult } from "../../types";

// 同步上游模型弹窗（T14）。交互对齐已验收原型 14-model-sync-prototype.html：
// 搜索过滤 / 全选 / 已有标记 / 计数，勾选后 apply(selected) 由父组件合并去重。
// 后端 sync_upstream_models 绝不写库，本弹窗也不写库，只负责选择。
const props = defineProps<{
  result: UpstreamModelsResult;
  channelName: string;
  existingModels: string[];
}>();

const emit = defineEmits<{
  apply: [selected: string[]];
  close: [];
}>();

const existingSet = computed(() => new Set(props.existingModels));

// 已有模型默认勾选；新增的不默认勾选。
const selected = ref<Set<string>>(new Set(props.result.models.filter((m) => existingSet.value.has(m))));
const kw = ref("");

function onKey(e: KeyboardEvent) {
  if (e.key === "Escape") emit("close");
}
onMounted(() => window.addEventListener("keydown", onKey));
onBeforeUnmount(() => window.removeEventListener("keydown", onKey));

const filtered = computed(() => {
  const q = kw.value.trim().toLowerCase();
  return props.result.models.filter((m) => !q || m.toLowerCase().includes(q));
});

const toAddCount = computed(() => [...selected.value].filter((m) => !existingSet.value.has(m)).length);
const allChecked = computed(
  () => props.result.models.length > 0 && selected.value.size === props.result.models.length,
);

function toggle(m: string, checked: boolean) {
  const next = new Set(selected.value);
  if (checked) next.add(m);
  else next.delete(m);
  selected.value = next;
}

function toggleAll(checked: boolean) {
  selected.value = checked ? new Set(props.result.models) : new Set();
}
</script>

<template>
  <Teleport to="body">
    <div class="modal-mask" @click="emit('close')">
      <div class="modal" @click.stop>
        <!-- 头部 -->
        <div class="head">
          <div>
            <h3 class="title">同步上游模型 · {{ channelName }}</h3>
            <p class="sub">
              {{ result.protocol }} 协议 · 已从上游获取 {{ result.models.length }} 个模型 · 已有的默认勾选
            </p>
          </div>
          <button type="button" aria-label="关闭" class="close-btn" @click="emit('close')">
            <X :size="18" />
          </button>
        </div>

        <!-- 工具栏：搜索 + 全选 -->
        <div class="toolbar">
          <input
            v-model="kw"
            class="search"
            placeholder="搜索模型…"
            autofocus
            autocomplete="off"
          />
          <label class="select-all">
            <input
              type="checkbox"
              :checked="allChecked"
              @change="toggleAll(($event.target as HTMLInputElement).checked)"
            />
            全选
          </label>
        </div>

        <!-- 计数 -->
        <p class="count">已选 {{ selected.size }} / {{ result.models.length }}，新增 {{ toAddCount }} 个</p>

        <!-- 列表 -->
        <div class="list">
          <div v-if="filtered.length === 0" class="list-empty">没有匹配的模型</div>
          <label v-for="m in filtered" :key="m" class="item">
            <input
              type="checkbox"
              :checked="selected.has(m)"
              @change="toggle(m, ($event.target as HTMLInputElement).checked)"
            />
            <span class="model-name">{{ m }}</span>
            <span class="item-tag" :class="existingSet.has(m) ? 'exists' : 'new'">
              {{ existingSet.has(m) ? "已有" : "新增" }}
            </span>
          </label>
        </div>

        <!-- 底部 -->
        <div class="footer">
          <button type="button" class="btn-cancel" @click="emit('close')">取消</button>
          <button
            type="button"
            class="btn-apply"
            :disabled="toAddCount === 0"
            @click="emit('apply', [...selected])"
          >
            <Check :size="15" />
            应用到渠道
            <span v-if="toAddCount > 0" class="add-count">+{{ toAddCount }}</span>
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.modal-mask {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(4px);
}
.modal {
  display: flex;
  max-height: 82vh;
  width: 100%;
  max-width: 460px;
  flex-direction: column;
  overflow: hidden;
  background: var(--app-surface);
  border-radius: 20px;
}
.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 20px 20px 0;
}
.title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.sub {
  margin: 4px 0 0;
  font-size: 12px;
  line-height: 20px;
  color: var(--el-text-color-secondary);
}
.close-btn {
  border: none;
  background: none;
  padding: 4px;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: color 0.2s ease;
  &:hover { color: var(--el-text-color-primary); }
}
.toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 16px 20px 0;
}
.search {
  min-width: 0;
  flex: 1;
  border-radius: 11px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 8px 12px;
  font-size: 13px;
  outline: none;
  transition: border-color 0.2s ease;
  &:focus { border-color: var(--el-color-primary); }
}
.select-all {
  display: flex;
  cursor: pointer;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  user-select: none;
  input { accent-color: var(--el-color-primary); }
}
.count {
  padding: 10px 20px 0;
  margin: 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.list {
  max-height: 44vh;
  min-height: 120px;
  flex: 1;
  overflow-y: auto;
  padding: 8px 12px;
}
.list-empty {
  padding: 32px 16px;
  text-align: center;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}
.item {
  display: flex;
  cursor: pointer;
  align-items: center;
  gap: 10px;
  border-radius: 10px;
  padding: 8px 10px;
  transition: background-color 0.15s ease;
  &:hover { background: var(--el-fill-color-light); }
  input { accent-color: var(--el-color-primary); flex-shrink: 0; }
}
.model-name {
  min-width: 0;
  word-break: break-all;
  font-family: ui-monospace, monospace;
  font-size: 13px;
}
.item-tag {
  margin-left: auto;
  flex-shrink: 0;
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 11px;
  &.exists {
    background: var(--el-fill-color);
    color: var(--el-text-color-secondary);
  }
  &.new {
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
  }
}
.footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  border-top: 1px solid var(--el-border-color-lighter);
  padding: 16px 20px;
}
.btn-cancel {
  border: 1px solid var(--el-border-color);
  border-radius: 16px;
  background: var(--app-surface);
  padding: 10px 16px;
  font-size: 14px;
  color: var(--el-text-color-regular);
  cursor: pointer;
  transition: background-color 0.2s ease;
  &:hover { background: var(--el-fill-color-light); }
}
.btn-apply {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border: none;
  border-radius: 16px;
  background: var(--el-color-primary);
  padding: 10px 16px;
  font-size: 14px;
  font-weight: 500;
  color: #fff;
  cursor: pointer;
  transition: background-color 0.2s ease, opacity 0.2s ease;
  &:hover:not(:disabled) { background: var(--el-color-primary-dark-2); }
  &:disabled { opacity: 0.4; cursor: not-allowed; }
}
.add-count {
  font-weight: 600;
}
</style>
