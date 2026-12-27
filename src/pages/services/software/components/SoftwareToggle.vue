<script setup lang="ts">
// 开关（对齐原版内联 Toggle：受控 checked，点击切换并回调 change）
defineProps<{
  checked: boolean;
  disabled?: boolean;
  title?: string;
}>();

const emit = defineEmits<{
  change: [value: boolean];
}>();
</script>

<template>
  <button
    type="button"
    class="sw-toggle"
    :class="{ checked }"
    :disabled="disabled"
    :title="title"
    @click="emit('change', !checked)"
  >
    <span class="knob" :class="{ on: checked }" />
  </button>
</template>

<style scoped lang="scss">
.sw-toggle {
  position: relative;
  height: 20px;
  width: 36px;
  flex-shrink: 0;
  border: none;
  border-radius: 999px;
  background: var(--el-border-color);
  cursor: pointer;
  transition: background-color 0.15s ease;
  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
  &.checked {
    background: var(--el-color-primary);
  }
}
.knob {
  position: absolute;
  top: 2px;
  left: 2px;
  height: 16px;
  width: 16px;
  border-radius: 999px;
  background: #fff;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.2);
  transition: left 0.15s ease;
  &.on {
    left: 18px;
  }
}
</style>
