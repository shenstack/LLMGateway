<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { authApi } from "../../lib/api";
import type { AuthProviderInfo } from "../../types";

const iconFor = (key: string): string => {
  if (key === "codex") return "⌘";
  if (key === "moonshot") return "☾";
  if (key === "google") return "G";
  if (key === "grok") return "✦";
  if (key === "workbuddy") return "W";
  if (key === "qoder") return "Q";
  return "◎";
};

const props = defineProps<{
  selected: string | null;
  /** 各 provider 下的账号数量（由页面基于全量账号列表统计传入） */
  counts?: Record<string, number>;
}>();

const emit = defineEmits<{ select: [providerId: string] }>();

const providers = ref<AuthProviderInfo[]>([]);
let disposed = false;

onMounted(() => {
  authApi
    .providersList()
    .then((list) => {
      if (!disposed) providers.value = list;
    })
    .catch(() => {});
});
onBeforeUnmount(() => {
  disposed = true;
});

const clickable = computed(() => providers.value.filter((p) => p.loginMode !== "planning"));
const planned = [
  { name: "Claude", key: "planned-0" },
  { name: "Kiro", key: "planned-1" },
];
</script>

<template>
  <div class="pills" role="group" aria-label="Auth 提供商">
    <button
      v-for="provider in clickable"
      :key="provider.id"
      type="button"
      class="pill"
      :class="{ active: selected === provider.id }"
      :aria-pressed="selected === provider.id"
      :title="provider.loginMode === 'device_code' ? '设备码授权登录' : '浏览器 OAuth 授权登录'"
      @click="emit('select', provider.id)"
    >
      <span>{{ iconFor(provider.iconKey) }}</span>
      {{ provider.displayName }}
      <span
        v-if="(props.counts?.[provider.id] ?? 0) > 0"
        class="count"
        :title="`${provider.displayName} 已配置 ${props.counts?.[provider.id]} 个账号`"
      >
        {{ props.counts?.[provider.id] }}
      </span>
      <span v-if="selected === provider.id" class="active-dot" aria-hidden="true" />
    </button>
    <span class="divider" aria-hidden="true" />
    <span v-for="{ name, key } in planned" :key="key" class="pill planned">
      {{ name }}
      <span class="planned-tag">规划中</span>
    </span>
  </div>
</template>

<style scoped lang="scss">
.pills {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: 999px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-light);
  padding: 6px 12px;
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover:not(.planned) {
    color: var(--el-text-color-primary);
  }
  &.active {
    background: var(--el-color-success);
    border-color: var(--el-color-success);
    color: #fff;
  }
  &.planned { cursor: default; }
}
.count {
  display: inline-flex;
  height: 16px;
  min-width: 16px;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  padding: 0 4px;
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  .active & {
    background: rgba(255, 255, 255, 0.25);
    color: #fff;
  }
}
.active-dot {
  height: 6px;
  width: 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.9);
}
.divider {
  margin: 0 4px;
  height: 20px;
  width: 1px;
  background: var(--el-border-color);
}
.planned-tag {
  border-radius: 999px;
  background: var(--app-surface);
  padding: 2px 6px;
  font-size: 10px;
}
</style>
