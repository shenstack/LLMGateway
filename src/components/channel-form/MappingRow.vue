<script setup lang="ts">
import { computed, ref } from "vue";
import { X, Plus, Check, ArrowRight, ChevronDown, Power } from "lucide-vue-next";

// 模型映射行：支持重复 from（例如 auto -> model-a, auto -> model-b）。
// 行为与旧版 ChannelForm 完全一致，仅作组件抽取。
// showToggle=true 时显示开启/关闭按钮（渠道映射开关，迁移 041）。
const props = withDefaults(
  defineProps<{
    from: string;
    to: string;
    enabled?: boolean;
    showToggle?: boolean;
    availableTargets: string[];
    existingFroms: string[];
  }>(),
  { enabled: true, showToggle: false },
);

const emit = defineEmits<{
  remove: [];
  change: [field: "from" | "to", value: string];
  toggle: [];
}>();

const showFromPicker = ref(false);
const showToPicker = ref(false);
const fromInput = ref("");

// Target options: currently selected + available
const targetOptions = computed(() => {
  const opts = [...props.availableTargets];
  if (props.to && !opts.includes(props.to)) opts.unshift(props.to);
  return opts;
});

function onFromKeydown(e: KeyboardEvent) {
  // IME 组合输入中的回车不提交（与 React 版 isComposing/keyCode 229 检查等价）
  if (e.key === "Enter" && !e.isComposing && e.keyCode !== 229) {
    e.preventDefault();
    e.stopPropagation();
    if (fromInput.value.trim()) {
      emit("change", "from", fromInput.value.trim());
      fromInput.value = "";
      showFromPicker.value = false;
    }
  }
}

function addFrom() {
  if (fromInput.value.trim()) {
    emit("change", "from", fromInput.value.trim());
    fromInput.value = "";
    showFromPicker.value = false;
  }
}
</script>

<template>
  <div class="mapping-row" :class="{ disabled: !enabled }">
    <!-- Left: mapping model name (what client requests) — input + dropdown -->
    <div class="cell">
      <input
        :value="from"
        class="cell-input"
        placeholder="映射模型名"
        @input="emit('change', 'from', ($event.target as HTMLInputElement).value)"
        @blur="() => { if (from !== from.trim()) emit('change', 'from', from.trim()); }"
        @focus="showFromPicker = true"
      />
      <template v-if="showFromPicker">
        <div class="picker-mask" @click="showFromPicker = false" />
        <div class="picker">
          <div class="picker-title">已配置映射名</div>
          <div v-if="existingFroms.length === 0" class="picker-empty">暂无已配置映射名</div>
          <button
            v-for="m in existingFroms"
            :key="m"
            type="button"
            class="picker-item"
            :class="{ selected: from === m }"
            @click="() => { emit('change', 'from', m); showFromPicker = false; }"
          >
            {{ m }}
            <Check v-if="from === m" :size="14" />
          </button>
          <!-- Add new mapping name -->
          <div class="picker-add">
            <input
              v-model="fromInput"
              class="add-input"
              placeholder="新映射名"
              @keydown="onFromKeydown"
            />
            <button type="button" class="add-btn" @click="addFrom">
              <Plus :size="14" />
            </button>
          </div>
        </div>
      </template>
    </div>

    <!-- Arrow -->
    <div class="arrow"><ArrowRight :size="16" /></div>

    <!-- Right: actual channel model — dropdown -->
    <div class="cell">
      <button type="button" class="cell-select" @click="showToPicker = !showToPicker">
        <span :class="to ? 'cell-value' : 'cell-placeholder'">{{ to || "选择渠道模型" }}</span>
        <ChevronDown :size="14" class="chev" />
      </button>

      <template v-if="showToPicker">
        <div class="picker-mask" @click="showToPicker = false" />
        <div class="picker">
          <div class="picker-title">渠道模型</div>
          <button
            v-for="m in targetOptions"
            :key="m"
            type="button"
            class="picker-item"
            :class="{ selected: to === m }"
            @click="() => { emit('change', 'to', m); showToPicker = false; }"
          >
            {{ m }}
            <Check v-if="to === m" :size="14" />
          </button>
        </div>
      </template>
    </div>

    <!-- Enable/disable toggle (channel mappings only) -->
    <button
      v-if="showToggle"
      type="button"
      class="row-btn toggle"
      :class="{ on: enabled }"
      :title="enabled ? '点击关闭此映射' : '点击开启此映射'"
      @click="emit('toggle')"
    >
      <Power :size="15" />
    </button>

    <!-- Remove button -->
    <button type="button" class="row-btn remove" title="删除此映射" @click="emit('remove')">
      <X :size="16" />
    </button>
  </div>
</template>

<style scoped lang="scss">
.mapping-row {
  display: flex;
  align-items: center;
  gap: 8px;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 10px 12px;
  transition: opacity 0.2s ease;
  &.disabled {
    opacity: 0.45;
  }
}
.cell {
  position: relative;
  flex: 1;
  min-width: 0;
}
.cell-input {
  width: 100%;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 10px 12px;
  font-size: 14px;
  font-family: ui-monospace, monospace;
  color: var(--el-text-color-primary);
  outline: none;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
  &:focus {
    border-color: var(--el-color-primary);
    box-shadow: 0 0 0 2px var(--el-color-primary-light-8);
  }
}
.cell-select {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 10px 12px;
  font-size: 14px;
  font-family: ui-monospace, monospace;
  cursor: pointer;
  outline: none;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
  &:focus {
    border-color: var(--el-color-primary);
    box-shadow: 0 0 0 2px var(--el-color-primary-light-8);
  }
}
.cell-value {
  color: var(--el-text-color-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cell-placeholder {
  color: var(--el-text-color-placeholder);
}
.chev {
  flex-shrink: 0;
  color: var(--el-text-color-placeholder);
}
.arrow {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: var(--el-text-color-placeholder);
}
.picker-mask {
  position: fixed;
  inset: 0;
  z-index: 40;
}
.picker {
  position: absolute;
  left: 0;
  right: 0;
  top: 100%;
  z-index: 50;
  margin-top: 6px;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 8px;
  box-shadow: 0 20px 25px -5px rgba(15, 23, 42, 0.1), 0 8px 10px -6px rgba(15, 23, 42, 0.1);
  max-height: 260px;
  overflow: auto;
}
.picker-title {
  padding: 6px 8px;
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--el-text-color-placeholder);
}
.picker-empty {
  padding: 8px;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.picker-item {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  border-radius: 12px;
  border: none;
  background: none;
  padding: 10px 12px;
  font-size: 14px;
  font-family: ui-monospace, monospace;
  color: var(--el-text-color-primary);
  cursor: pointer;
  text-align: left;
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover {
    background: var(--el-fill-color-light);
  }
  &.selected {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
    font-weight: 600;
  }
}
.picker-add {
  margin-top: 4px;
  border-top: 1px solid var(--el-border-color-lighter);
  padding-top: 4px;
}
.add-input {
  min-width: 0;
  flex: 1;
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 6px 8px;
  font-size: 12px;
  font-family: ui-monospace, monospace;
  outline: none;
  transition: border-color 0.2s ease;
  &:focus {
    border-color: var(--el-color-primary);
  }
}
.add-btn {
  flex-shrink: 0;
  border: none;
  border-radius: 8px;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  padding: 6px;
  display: flex;
  align-items: center;
  cursor: pointer;
  transition: background-color 0.2s ease;
  &:hover {
    background: var(--el-color-primary-light-8);
  }
}
.picker-add {
  display: flex;
  align-items: center;
  gap: 4px;
  padding-left: 4px;
  padding-right: 4px;
}
.row-btn {
  flex-shrink: 0;
  border: none;
  background: none;
  border-radius: 12px;
  padding: 8px;
  display: flex;
  align-items: center;
  cursor: pointer;
  transition: background-color 0.2s ease, color 0.2s ease;
}
.toggle {
  color: var(--el-text-color-placeholder);
  &.on {
    color: var(--el-color-success);
    &:hover { background: var(--el-color-success-light-9); }
  }
  &:not(.on):hover {
    background: var(--el-fill-color);
    color: var(--el-text-color-secondary);
  }
}
.remove {
  color: var(--el-text-color-placeholder);
  &:hover {
    color: var(--el-color-danger);
    background: var(--el-color-danger-light-9);
  }
}
</style>
