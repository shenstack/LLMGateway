<script setup lang="ts">
import { computed, ref } from "vue";
import type { Channel } from "../../../types";
import type { DeleteLogsInput } from "../../../lib/api";
import { SELECT_EMPTY_VALUES } from "../logHelpers";

/** 全局日志清理表单（全局维度：时间范围 + 请求结果 + 可选目标渠道）。 */
const props = defineProps<{ channels: Channel[] }>();
const emit = defineEmits<{ (e: "confirm", input: DeleteLogsInput): void }>();

const retention = ref("30"); // 保留最近 N 天，空=全部
const isSuccess = ref("");
const channelId = ref(""); // 空=全部渠道
const clearStats = ref(false);

const RETENTION_OPTIONS = [
  { value: "", label: "清理全部日志" },
  { value: "1", label: "保留最近 1 天（清理更早的）" },
  { value: "7", label: "保留最近 7 天（清理更早的）" },
  { value: "30", label: "保留最近 30 天（清理更早的）" },
  { value: "90", label: "保留最近 90 天（清理更早的）" },
];

const RESULT_OPTIONS = [
  { value: "", label: "全部结果" },
  { value: "success", label: "仅成功（2xx）" },
  { value: "failed", label: "仅失败（非 2xx）" },
];

const channelOptions = computed(() => [
  { value: "", label: "全部渠道" },
  ...props.channels.map((ch) => ({ value: ch.id, label: `${ch.name}（${ch.id}）` })),
]);

function onRetention(v: string) { retention.value = v; }
function onIsSuccess(v: string) { isSuccess.value = v; }
function onChannelId(v: string) { channelId.value = v; }
function onClearStatsChange(e: Event) { clearStats.value = (e.target as HTMLInputElement).checked; }

function submit() {
  const input: DeleteLogsInput = {
    keep_recent_days: retention.value ? Number(retention.value) : undefined,
    is_success: isSuccess.value ? isSuccess.value === "success" : undefined,
    channel_id: channelId.value || undefined,
    clear_stats: clearStats.value || undefined,
  };
  emit("confirm", input);
}
</script>

<template>
  <div class="clean-form">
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
    <div>
      <label class="field-label">请求结果（可选）</label>
      <el-select
        :model-value="isSuccess"
        size="small"
        class="full"
        :empty-values="SELECT_EMPTY_VALUES"
        placeholder="请选择"
        @update:model-value="onIsSuccess"
      >
        <el-option v-for="opt in RESULT_OPTIONS" :key="opt.value" :label="opt.label" :value="opt.value" />
      </el-select>
    </div>
    <div>
      <label class="field-label">目标渠道（可选）</label>
      <el-select
        :model-value="channelId"
        size="small"
        class="full"
        :empty-values="SELECT_EMPTY_VALUES"
        placeholder="请选择"
        @update:model-value="onChannelId"
      >
        <el-option v-for="opt in channelOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
      </el-select>
    </div>
    <label class="checkbox-row">
      <input type="checkbox" :checked="clearStats" class="checkbox" @change="onClearStatsChange" />
      <span class="checkbox-text">
        <span class="checkbox-title">同时清除对应的历史统计数据</span>
        <span class="checkbox-desc danger">默认不清除；勾选后对应时间段的调用量与 Token 统计将不可恢复。</span>
      </span>
    </label>

    <el-button type="primary" class="full-btn" @click="submit">下一步：预览影响</el-button>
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
