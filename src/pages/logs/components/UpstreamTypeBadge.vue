<script setup lang="ts">
import { computed } from "vue";
import type { RequestLog } from "../../../types";

/** 上游类型小徽标：Auth 账号（紫） / API 渠道（蓝）。 */
const props = defineProps<{ upstreamType: RequestLog["upstream_type"] }>();

const isAuth = computed(() => props.upstreamType === "auth_account");
</script>

<template>
  <span class="upstream-badge" :class="isAuth ? 'auth' : 'api'">
    {{ isAuth ? 'Auth' : 'API' }}
  </span>
</template>

<style scoped lang="scss">
.upstream-badge {
  width: fit-content;
  border-radius: 999px;
  padding: 2px 6px;
  font-size: 10px;
  font-weight: 500;
  white-space: nowrap;
  &.auth {
    background: var(--el-color-primary-light-9);
    color: #6d28d9;
  }
  &.api {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
  }
}
</style>
