<script setup lang="ts">
import { computed, ref } from "vue";
import type { Channel } from "../../../types";
import type { CleanupChannelInput } from "../../../lib/api";
import { SELECT_EMPTY_VALUES } from "../logHelpers";

/** 渠道清理表单（按渠道维度：清日志 / 清统计 / 重置失败计数）。 */
const props = defineProps<{ channels: Channel[] }>();
const emit = defineEmits<{ (e: "confirm", input: CleanupChannelInput): void }>();

const channelId = ref("");
const retention = ref(""); // 空=全部
const clearLogs = ref(true);
const clearStats = ref(false);
const resetFail = ref(false);

const canSubmit = computed(() => channelId.value !== "");

const RETENTION_OPTIONS = [
  { value: "", label: "全部时间" },
  { value: "1", label: "保留最近 1 天（清理更早的）" },
  { value: "7", label: "保留最近 7 天（清理更早的）" },
  { value: "30", label: "保留最近 30 天（清理更早的）" },
  { value: "90", label: "保留最近 90 天（清理更早的）" },
];

const channelOptions = computed(() =>
  props.channels.map((ch) => ({ value: ch.id, label: `${ch.name}（${ch.id}）` })),
);

function onChannelId(v: string) { channelId.value = v; }
function onRetention(v: string) { retention.value = v; }
function onClearLogsChange(e: Event) { clearLogs.value = (e.target as HTMLInputElement).checked; }
function onClearStatsChange(e: Event) { clearStats.value = (e.target as HTMLInputElement).checked; }
function onResetFailChange(e: Event) { resetFail.value = (e.target as HTMLInputElement).checked; }

function submit() {
  if (!canSubmit.value) return;
  emit("confirm", {
    channel_id: channelId.value,
    keep_recent_days: retention.value ? Number(retention.value) : undefined,
    clear_logs: clearLogs.value || undefined,
    clear_stats: clearStats.value || undefined,
    reset_fail: resetFail.value || undefined,
  });
}
</script>

<template>
  <div class="clean-form">
    <div>
      <label class="field-label">目标渠道</label>
      <el-select
        :model-value="channelId"
        size="small"
        class="full"
        placeholder="请选择渠道…"
        @update:model-value="onChannelId"
      >
        <el-option v-for="opt in channelOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
      </el-select>
    </div>
    <div>
      <label class="field-label">时间范围</label>
      <el-select
        :model-value="retention"
        size="small"
        class="full"
        :empty-values="SELECT_EMPTY_VALUES"
        placeholder="请选择"
        @update:model-value="onRetention"
      >
        <el-option v-for="opt in RETENTION_OPTIONS" :key="opt.value" :label="opt.label" :value="opt.value" />
      </el-select>
    </div>
    <div class="checkbox-group">
      <label class="checkbox-row">
        <input type="checkbox" :checked="clearLogs" class="checkbox" @change="onClearLogsChange" />
        <span class="checkbox-text">
          <span class="checkbox-title">清理该渠道的日志</span>
          <span class="checkbox-desc">删除该渠道的审计日志（含流式内容段），不影响统计。</span>
        </span>
      </label>
      <label class="checkbox-row">
        <input type="checkbox" :checked="clearStats" class="checkbox" @change="onClearStatsChange" />
        <span class="checkbox-text">
          <span class="checkbox-title">清除该渠道的统计数据</span>
          <span class="checkbox-desc danger">删除该渠道的调用量、成功/失败、Token 统计，不可恢复。</span>
        </span>
      </label>
      <label class="checkbox-row">
        <input type="checkbox" :checked="resetFail" class="checkbox" @change="onResetFailChange" />
        <span class="checkbox-text">
          <span class="checkbox-title">重置失败计数（恢复成功率）</span>
          <span class="checkbox-desc">仅把该渠道的失败计数清零，请求数/成功数/Token 不动；成功率恢复为 ~100%。</span>
        </span>
      </label>
    </div>

    <el-button type="primary" class="full-btn" :disabled="!canSubmit" @click="submit">下一步：预览影响</el-button>
  </div>
</template>

<style scoped lang="scss">
.clean-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.field-label {
  display: block;
  margin-bottom: 4px;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-regular);
}
.full {
  width: 100%;
}
.checkbox-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.checkbox-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-light);
  padding: 10px 12px;
  cursor: pointer;
}
.checkbox {
  margin-top: 2px;
}
.checkbox-text {
  display: flex;
  flex-direction: column;
  font-size: 14px;
}
.checkbox-title {
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.checkbox-desc {
  display: block;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  &.danger {
    color: var(--el-color-danger);
  }
}
.full-btn {
  width: 100%;
}
</style>
