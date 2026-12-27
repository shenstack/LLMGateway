<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import type { Channel } from "../../../types";
import type { CleanupChannelInput, DeleteLogsInput } from "../../../lib/api";
import CleanLogsForm from "./CleanLogsForm.vue";
import CleanChannelForm from "./CleanChannelForm.vue";

/** 清理弹窗第一步：条件选择，含「全局日志 / 渠道日志」双 tab。 */
const props = defineProps<{ channels: Channel[] }>();
const emit = defineEmits<{
  (e: "load-channels"): void;
  (e: "confirm-logs", input: DeleteLogsInput): void;
  (e: "confirm-channel", input: CleanupChannelInput): void;
  (e: "cancel"): void;
}>();

const tab = ref<"logs" | "channel">("logs");

// 渠道下拉两个 tab 都用（全局日志的目标渠道 / 渠道日志的渠道选择），
// 弹窗一挂载即拉取；channels 非空则跳过，避免重复请求。
onMounted(() => {
  if (props.channels.length === 0) emit("load-channels");
});
watch(
  () => props.channels.length,
  (len) => {
    if (len === 0) emit("load-channels");
  },
);
</script>

<template>
  <div class="modal-mask" @click="emit('cancel')">
    <div class="modal-panel" @click.stop>
      <h3 class="modal-title">清理</h3>
      <p class="modal-desc">下一步将显示预计影响并二次确认。</p>

      <!-- 双 tab：全局日志（全局维度）/ 渠道日志（按渠道维度） -->
      <div class="tab-switch">
        <button type="button" class="tab-btn" :class="{ active: tab === 'logs' }" @click="tab = 'logs'">全局日志</button>
        <button type="button" class="tab-btn" :class="{ active: tab === 'channel' }" @click="tab = 'channel'">渠道日志</button>
      </div>

      <CleanLogsForm v-if="tab === 'logs'" :channels="channels" @confirm="emit('confirm-logs', $event)" />
      <CleanChannelForm v-else :channels="channels" @confirm="emit('confirm-channel', $event)" />

      <div class="modal-footer">
        <el-button class="full-btn" @click="emit('cancel')">取消</el-button>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.modal-mask {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.3);
  backdrop-filter: blur(4px);
}
.modal-panel {
  width: 100%;
  max-width: 32rem;
  margin: 0 16px;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 24px;
  box-shadow: 0 20px 50px rgba(15, 23, 42, 0.2);
}
.modal-title {
  margin: 0 0 4px;
  font-size: 18px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.modal-desc {
  margin: 0 0 16px;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.tab-switch {
  display: flex;
  margin-bottom: 16px;
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-light);
  padding: 2px;
}
.tab-btn {
  flex: 1;
  border: none;
  border-radius: 8px;
  background: transparent;
  padding: 8px 16px;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: all 0.2s ease;
  &:hover {
    color: var(--el-text-color-regular);
  }
  &.active {
    background: var(--app-surface);
    color: var(--el-text-color-primary);
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
  }
}
.modal-footer {
  margin-top: 20px;
}
.full-btn {
  width: 100%;
}
</style>
