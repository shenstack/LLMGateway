<script setup lang="ts">
import { computed } from "vue";
import type { CleanupChannelReport, DeleteLogsReport } from "../../../lib/api";
import { formatNumber } from "../../../lib/constants";

/** 清理弹窗第二步：预览影响行数 + 备份提醒 + 二次确认（支持日志 / 渠道两种形态）。 */
const props = defineProps<{
  kind: "logs" | "channel";
  channelName?: string;
  preview: DeleteLogsReport | CleanupChannelReport;
  running: boolean;
}>();
const emit = defineEmits<{
  (e: "confirm"): void;
  (e: "cancel"): void;
}>();

const p = computed(() => props.preview as DeleteLogsReport & CleanupChannelReport);

function onMaskClick() {
  if (props.running) return;
  emit("cancel");
}
</script>

<template>
  <div class="modal-mask" @click="onMaskClick">
    <div class="modal-panel" @click.stop>
      <h3 class="modal-title">确认清理？</h3>
      <p class="modal-desc">此操作不可撤销</p>

      <div class="summary-box">
        <div v-if="kind === 'channel' && channelName" class="summary-row">
          <span class="summary-label">目标渠道</span>
          <span class="summary-value">{{ channelName }}</span>
        </div>
        <div v-if="kind === 'logs'" class="summary-row">
          <span class="summary-label">将清理日志</span>
          <span class="summary-value">{{ formatNumber(p.matched_logs) }} 条</span>
        </div>
        <div v-if="kind === 'logs' && p.matched_stats > 0" class="summary-row">
          <span class="summary-label">将同步清除统计数据</span>
          <span class="summary-value danger">{{ formatNumber(p.matched_stats) }} 行</span>
        </div>
        <div v-if="kind === 'channel' && p.matched_logs > 0" class="summary-row">
          <span class="summary-label">将清理该渠道日志</span>
          <span class="summary-value">{{ formatNumber(p.matched_logs) }} 条</span>
        </div>
        <div v-if="kind === 'channel' && p.matched_stats > 0" class="summary-row">
          <span class="summary-label">将清除该渠道统计数据</span>
          <span class="summary-value danger">{{ formatNumber(p.matched_stats) }} 行</span>
        </div>
        <div v-if="kind === 'channel' && p.reset_fail_rows > 0" class="summary-row">
          <span class="summary-label">将重置失败计数</span>
          <span class="summary-value warning">{{ formatNumber(p.reset_fail_rows) }} 行</span>
        </div>
      </div>

      <div class="backup-note">
        清理前建议先备份数据库：应用启动迁移时会自动生成 <code class="mono">waliapi.db.pre-upgrade-*</code> 快照，也可手动复制数据库文件备份。清理后日志不可恢复；若勾选了清除统计数据，对应统计同样不可恢复。
      </div>

      <div class="modal-actions">
        <el-button class="flex-1" :disabled="running" @click="emit('cancel')">取消</el-button>
        <el-button type="danger" class="flex-1" :disabled="running" @click="emit('confirm')">
          {{ running ? '清理中…' : '确认清理' }}
        </el-button>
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
  max-width: 28rem;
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
  color: var(--el-color-danger);
}
.modal-desc {
  margin: 0 0 16px;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.summary-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-light);
  padding: 16px;
  font-size: 14px;
}
.summary-row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}
.summary-label {
  color: var(--el-text-color-secondary);
}
.summary-value {
  font-weight: 600;
  color: var(--el-text-color-primary);
  &.danger {
    color: var(--el-color-danger);
  }
  &.warning {
    color: var(--el-color-warning);
  }
}
.backup-note {
  margin-top: 12px;
  border-radius: 12px;
  border: 1px solid var(--el-color-warning-light-7);
  background: var(--el-color-warning-light-9);
  padding: 12px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-color-warning);
}
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.modal-actions {
  display: flex;
  gap: 8px;
  margin-top: 20px;
}
.flex-1 {
  flex: 1;
}
</style>
