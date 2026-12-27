<script setup lang="ts">
import { Loader2, Power } from "lucide-vue-next";

/** Key 启用/停用状态胶囊：主 Key 与额外 Keys 共用同一组件，保证样式永远一致。 */
defineProps<{
  enabled: boolean;
  loading: boolean;
}>();

const emit = defineEmits<{ toggle: [] }>();
</script>

<template>
  <button
    type="button"
    class="key-pill"
    :class="{ on: enabled }"
    :disabled="loading"
    :title="enabled ? '停用（不参与负载均衡）' : '启用'"
    @click="emit('toggle')"
  >
    <Loader2 v-if="loading" :size="11" class="spin" />
    <template v-else>
      <Power :size="9" />
      {{ enabled ? "启用" : "已停用" }}
    </template>
  </button>
</template>

<style scoped lang="scss">
.key-pill {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  gap: 2px;
  border: none;
  border-radius: 999px;
  background: var(--el-fill-color);
  padding: 2px 6px;
  font-size: 10px;
  font-weight: 500;
  line-height: 1;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
  &:disabled { opacity: 0.5; cursor: not-allowed; }
  &.on {
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
  }
}
.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
