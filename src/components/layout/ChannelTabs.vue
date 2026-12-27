<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { CircleDot, KeyRound } from "lucide-vue-next";
import { authApi, channelApi } from "../../lib/api";

const props = defineProps<{ refreshKey?: number }>();

/**
 * 渠道管理页顶部 API / Auth 双 Tab（对齐 prototype 的 underline tab-bar）：
 * 全宽底边框 + 图标 + 完整标签 + 数量徽标，路由 /channels 与 /channels/auth。
 * 数量自行轻量拉取，保证两个 tab 徽标在任何页面都显示。
 */
const channelCount = ref<number | null>(null);
const authCount = ref<number | null>(null);

function refreshCounts() {
  channelApi.getAll().then((cs) => (channelCount.value = cs.length)).catch(() => {});
  authApi.accountsList().then((as) => (authCount.value = as.length)).catch(() => {});
}

onMounted(refreshCounts);
watch(() => props.refreshKey, refreshCounts);

const route = useRoute();
</script>

<template>
  <nav class="channel-tabs" aria-label="渠道视图切换">
    <router-link to="/channels" exact-active-class="active" class="tab">
      <CircleDot :size="15" />
      API 渠道
      <span v-if="channelCount !== null" class="count">{{ channelCount }}</span>
    </router-link>
    <router-link to="/channels/auth" active-class="active" class="tab">
      <KeyRound :size="15" />
      Auth 账号
      <span v-if="authCount !== null" class="count">{{ authCount }}</span>
    </router-link>
  </nav>
</template>

<style scoped lang="scss">
.channel-tabs {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 4px;
  overflow-x: auto;
  overflow-y: hidden;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
  margin-bottom: -1px;
  border-bottom: 2px solid transparent;
  padding: 6px 12px;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
  text-decoration: none;
  transition: color 0.2s ease, border-color 0.2s ease;
  &:hover {
    color: var(--el-text-color-primary);
    border-bottom-color: var(--el-border-color);
  }
  &.active {
    color: var(--el-color-primary);
    border-bottom-color: var(--el-color-primary);
  }
}
.count {
  border-radius: 999px;
  background: var(--el-color-primary-light-9);
  padding: 0 6px;
  font-size: 10px;
  font-weight: 700;
  line-height: 16px;
  color: var(--el-color-primary);
  font-variant-numeric: tabular-nums;
}
</style>
