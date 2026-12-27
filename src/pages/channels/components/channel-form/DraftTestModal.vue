<script setup lang="ts">
import { onBeforeUnmount, onMounted } from "vue";
import { Loader2, X, Check, AlertTriangle, SkipForward } from "lucide-vue-next";
import type { DraftChannelTestResult } from "../../../../types";
import { ENDPOINT_LABELS, ENDPOINT_TEST_CATEGORY_LABELS } from "../../../../lib/constants";

// 保存前草稿测试结果弹窗（T07 消费端）。
// phase "running" = 正在逐端点测试；"failed" = 至少一个端点失败/skipped，
// 用户需选择「修改配置」或「仍然保存」。
const props = defineProps<{
  phase: "running" | "failed";
  result: DraftChannelTestResult | null;
  saving: boolean;
  saveError?: string | null;
}>();

const emit = defineEmits<{
  modify: [];
  forceSave: [];
}>();

// Q4：失败/skipped 结果页支持 Escape 返回表单（running 阶段无取消路径）。
function onKey(e: KeyboardEvent) {
  if (props.phase === "failed" && e.key === "Escape") emit("modify");
}
onMounted(() => window.addEventListener("keydown", onKey));
onBeforeUnmount(() => window.removeEventListener("keydown", onKey));

const results = () => props.result?.results ?? [];

const responsesUnsupported = () =>
  results().some((r) => r.endpoint === "responses" && r.status === "failed" && r.category === "endpoint_unsupported");

function resultClass(status: string): string {
  return status === "passed" ? "r-pass" : status === "failed" ? "r-fail" : "r-skip";
}
</script>

<template>
  <Teleport to="body">
    <!-- running 态 -->
    <div v-if="phase === 'running'" class="mask">
      <div class="panel sm" @click.stop>
        <div class="head">
          <h3 class="title">正在测试渠道端点</h3>
          <span class="nodb-tag">不落库</span>
        </div>
        <div class="running-box">
          <Loader2 :size="20" class="spin primary" />
          <div class="running-text">正在逐个端点发送最小推理请求（stream: false）…</div>
        </div>
        <p class="foot-note">
          测试可能产生极少上游费用。结果仅用于本次保存前验证，不写入生产请求日志或配额。
        </p>
      </div>
    </div>

    <!-- failed 态 -->
    <div v-else class="mask">
      <div class="panel lg" @click.stop>
        <div class="head">
          <h3 class="title">端点测试结果</h3>
          <span class="warn-tag"><AlertTriangle :size="12" /> 连接未验证</span>
        </div>

        <div class="results">
          <div v-if="results().length === 0" class="no-results">没有可测试的端点</div>
          <div v-for="(r, i) in results()" :key="i" class="result-item" :class="resultClass(r.status)">
            <div class="result-row">
              <Check v-if="r.status === 'passed'" :size="15" class="shrink pass-icon" />
              <X v-else-if="r.status === 'failed'" :size="15" class="shrink fail-icon" />
              <SkipForward v-else :size="15" class="shrink skip-icon" />
              <span class="result-name">{{ ENDPOINT_LABELS[r.endpoint] ?? r.endpoint }}</span>
              <span v-if="r.category" class="category-tag">
                {{ ENDPOINT_TEST_CATEGORY_LABELS[r.category] ?? r.category }}
              </span>
              <span class="latency">{{ r.latency_ms > 0 ? `${r.latency_ms}ms` : "—" }}</span>
            </div>
            <p class="result-msg">{{ r.message }}</p>
            <div class="result-meta">
              <span class="meta-chip mono">探测模型：{{ r.tested_model ?? "未指定" }}</span>
              <span class="meta-chip">{{ r.cost_possible ? "可能产生极少费用" : "无费用" }}</span>
            </div>
          </div>
        </div>

        <p v-if="responsesUnsupported()" class="responses-tip">
          该上游不支持或未开通 Responses：建议回表单取消勾选 /responses 后重试；若仍要保留两个端点，请选择「仍然保存」。
        </p>

        <p v-if="saveError" class="save-error">{{ saveError }}</p>

        <p class="foot-note">
          测试可能产生极少上游费用。API Key 不会出现在返回、错误文本或日志中。强制保存会把本次测试结果写入渠道的「最近测试」。
        </p>

        <div class="actions">
          <el-button type="primary" :disabled="saving" @click="emit('modify')">
            <X :size="16" /> 修改配置
          </el-button>
          <el-button class="danger-btn" :loading="saving" :disabled="saving" @click="emit('forceSave')">
            <AlertTriangle v-if="!saving" :size="16" />仍然保存
          </el-button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.mask {
  position: fixed;
  inset: 0;
  z-index: 70;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(4px);
}
.panel {
  width: 100%;
  max-height: 85vh;
  overflow: auto;
  border-radius: 28px;
  background: var(--app-surface);
  padding: 24px;
  &.sm { max-width: 448px; }
  &.lg { max-width: 512px; }
}
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.nodb-tag {
  border-radius: 999px;
  background: var(--el-fill-color);
  padding: 2px 8px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.warn-tag {
  display: flex;
  align-items: center;
  gap: 4px;
  border-radius: 999px;
  background: var(--el-color-warning-light-9);
  padding: 2px 8px;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-color-warning);
}
.running-box {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 16px;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 16px;
}
.running-text {
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.primary { color: var(--el-color-primary); }
.foot-note {
  margin: 12px 0 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.results {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 16px;
}
.no-results {
  border-radius: 16px;
  border: 1px dashed var(--el-border-color);
  background: var(--el-fill-color-lighter);
  padding: 20px 16px;
  text-align: center;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.result-item {
  border-radius: 16px;
  border: 1px solid;
  padding: 12px 16px;
  &.r-pass {
    border-color: var(--el-color-success-light-5);
    background: var(--el-color-success-light-9);
    .pass-icon { color: var(--el-color-success); }
  }
  &.r-fail {
    border-color: var(--el-color-danger-light-5);
    background: var(--el-color-danger-light-9);
    .fail-icon { color: var(--el-color-danger); }
  }
  &.r-skip {
    border-color: var(--el-color-warning-light-5);
    background: var(--el-color-warning-light-9);
    .skip-icon { color: var(--el-color-warning); }
  }
}
.result-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.result-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.category-tag {
  border-radius: 999px;
  background: color-mix(in srgb, var(--app-surface) 70%, transparent);
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
}
.latency {
  margin-left: auto;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--el-text-color-secondary);
}
.result-msg {
  margin: 4px 0 0;
  font-size: 12px;
  line-height: 20px;
  color: var(--el-text-color-secondary);
}
.result-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}
.meta-chip {
  border-radius: 4px;
  background: color-mix(in srgb, var(--app-surface) 70%, transparent);
  padding: 2px 6px;
  &.mono { font-family: ui-monospace, monospace; }
}
.responses-tip {
  margin: 12px 0 0;
  border-radius: 12px;
  background: var(--el-color-primary-light-9);
  padding: 8px 12px;
  font-size: 12px;
  color: var(--el-color-primary);
}
.save-error {
  margin: 12px 0 0;
  border-radius: 12px;
  border: 1px solid var(--el-color-danger-light-5);
  background: var(--el-color-danger-light-9);
  padding: 8px 12px;
  font-size: 12px;
  color: var(--el-color-danger);
}
.actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 20px;
}
.danger-btn {
  background: var(--el-color-danger);
  border-color: var(--el-color-danger);
  color: #fff;
  &:hover:not(:disabled) {
    background: var(--el-color-danger-dark-2);
    border-color: var(--el-color-danger-dark-2);
    color: #fff;
  }
}

.shrink { flex-shrink: 0; }
.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
