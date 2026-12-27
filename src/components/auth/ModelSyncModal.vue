<script setup lang="ts">
import { onBeforeUnmount, ref } from "vue";
import { Check, Loader2, X } from "lucide-vue-next";
import { authApi } from "../../lib/api";
import type { AuthAccount, AuthModelState } from "../../types";

/** Auth 账号模型同步弹窗：打开即同步（只读展示上游 /models 返回）。 */
const props = defineProps<{ account: AuthAccount }>();

const emit = defineEmits<{
  close: [];
  synced: [models: AuthModelState[]];
}>();

const models = ref<AuthModelState[]>(props.account.models);
const error = ref<string | null>(null);
const syncing = ref(true);

let mounted = true;
authApi
  .syncModels(props.account.id)
  .then((next) => {
    if (mounted) {
      models.value = next.models;
      emit("synced", next.models);
    }
  })
  .catch(() => {
    if (mounted) error.value = "模型同步失败，请稍后重试";
  })
  .finally(() => {
    if (mounted) syncing.value = false;
  });
onBeforeUnmount(() => {
  mounted = false;
});

const unavailableCount = () => models.value.filter((m) => m.unavailable).length;
</script>

<template>
  <Teleport to="body">
    <div class="mask" role="dialog" aria-modal="true" aria-label="同步模型">
      <div class="panel">
        <div class="head">
          <div>
            <h2 class="title">同步模型 · {{ account.label }}</h2>
            <p class="sub">来自上游 /models 实时返回 · 登录/12h 自动同步 · 全量支持（只读）</p>
          </div>
          <button type="button" aria-label="关闭同步模型弹窗" class="close-btn" @click="emit('close')">
            <X :size="18" />
          </button>
        </div>

        <div class="body">
          <p v-if="syncing" class="state"><Loader2 :size="16" class="spin" />同步中…</p>
          <p v-else-if="error" class="state error" role="alert">{{ error }}</p>
          <div v-else-if="models.length">
            <p class="count-line">
              共 {{ models.length }} 个模型<template v-if="models.some((model) => model.unavailable)">，其中 {{ unavailableCount() }} 个暂不可用</template>
            </p>
            <div class="model-grid">
              <p
                v-for="model in models"
                :key="model.id"
                class="model-item"
                :class="{ off: model.unavailable }"
                :title="model.unavailable ? `${model.id}（暂不可用）` : model.id"
              >
                <Check :size="12" :class="model.unavailable ? 'check-off' : 'check-ok'" />
                <span class="model-name">{{ model.id }}</span>
              </p>
            </div>
          </div>
          <p v-else class="state">上游未返回可用模型。</p>
        </div>

        <div class="actions">
          <el-button @click="emit('close')">关闭</el-button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.mask {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(0, 0, 0, 0.35);
}
.panel {
  width: 100%;
  max-width: 512px;
  border-radius: 24px;
  background: var(--app-surface);
  padding: 24px;
  box-shadow: 0 25px 50px rgba(0, 0, 0, 0.25);
}
.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
}
.title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.sub {
  margin: 4px 0 0;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.close-btn {
  display: flex;
  border: none;
  background: none;
  border-radius: 8px;
  padding: 4px;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  &:hover { background: var(--el-fill-color); }
}
.body {
  margin-top: 20px;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-light);
  padding: 16px;
}
.state {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 112px;
  margin: 0;
  font-size: 14px;
  color: var(--el-text-color-secondary);
  &.error { color: var(--el-color-danger); }
}
.count-line {
  margin: 0 0 12px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.model-grid {
  display: grid;
  max-height: 256px;
  grid-template-columns: 1fr;
  gap: 6px;
  overflow-y: auto;
  padding-right: 4px;
  @media (min-width: 640px) { grid-template-columns: repeat(3, 1fr); }
}
.model-item {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  margin: 0;
  overflow: hidden;
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 4px 8px;
  font-size: 12px;
  &.off { color: var(--el-text-color-secondary); }
}
.check-ok { flex-shrink: 0; color: var(--el-color-success); }
.check-off { flex-shrink: 0; color: var(--el-text-color-secondary); }
.model-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 24px;
}

.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
