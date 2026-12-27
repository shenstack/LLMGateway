<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { Save, X } from "lucide-vue-next";
import type { AuthAccount } from "../../types";
import MappingSection from "../MappingSection.vue";
import type { ModelMapping } from "../../lib/modelMappings";
import type { AuthEditInput } from "./authEditInput";

const props = defineProps<{
  account: AuthAccount;
  pending: boolean;
}>();

const emit = defineEmits<{
  close: [];
  save: [input: AuthEditInput];
}>();

const label = ref(props.account.label);
const priority = ref(String(props.account.priority));
const weight = ref(String(props.account.weight));
const modelMapping = ref<ModelMapping>(props.account.model_mapping ?? {});
// 被关闭的映射对（迁移 042）：随编辑弹窗内行开关实时变化
const mappingDisabled = ref<string[][]>(props.account.model_mapping_disabled ?? []);
const error = ref<string | null>(null);

function onKey(event: KeyboardEvent) {
  if (event.key === "Escape") emit("close");
}
onMounted(() => document.addEventListener("keydown", onKey));
onBeforeUnmount(() => document.removeEventListener("keydown", onKey));

async function submit() {
  const nextPriority = Number(priority.value);
  const nextWeight = Number(weight.value);
  if (!label.value.trim()) {
    error.value = "账号名称不能为空";
    return;
  }
  if (!Number.isInteger(nextPriority) || nextPriority < 0) {
    error.value = "优先级必须是不小于 0 的整数";
    return;
  }
  if (!Number.isInteger(nextWeight) || nextWeight < 1) {
    error.value = "权重必须是不小于 1 的整数";
    return;
  }

  error.value = null;
  // MappingSection 序列化时会剔除已关闭的映射对；这里把它们合并回
  // model_mapping，保证之后重新开启时目标仍存在（disabled 列表单独存）。
  const merged: ModelMapping = { ...modelMapping.value };
  for (const [from, to] of mappingDisabled.value) {
    if (!from || !to) continue;
    const existing = merged[from];
    if (existing === undefined) merged[from] = to;
    else if (Array.isArray(existing)) {
      if (!existing.includes(to)) merged[from] = [...existing, to];
    } else if (existing !== to) merged[from] = [existing, to];
  }
  // 清理指向已删除映射名的残留 disabled 对
  const nextDisabled = mappingDisabled.value.filter(([from]) => merged[from] !== undefined);
  emit("save", {
    id: props.account.id,
    label: label.value.trim(),
    priority: nextPriority,
    weight: nextWeight,
    model_mapping: merged,
    model_mapping_disabled: nextDisabled,
  });
}

// Available target models = auth account's synced models
const availableTargets = props.account.models.map((m) => m.id);
</script>

<template>
  <Teleport to="body">
    <div class="mask" role="dialog" aria-modal="true" aria-label="编辑 Auth 账号">
      <form class="panel" @submit.prevent="submit">
        <div class="head">
          <div>
            <h2 class="title">编辑 Auth 账号</h2>
            <p class="sub">{{ account.email || account.account_id }} · plan: {{ account.plan_type || "未知" }} · 账号级限额</p>
          </div>
          <button type="button" aria-label="关闭编辑弹窗" class="close-btn" @click="emit('close')">
            <X :size="18" />
          </button>
        </div>

        <div class="body">
          <label class="field">
            <span class="field-label">账号名称</span>
            <input v-model="label" type="text" class="input" autofocus required />
          </label>
          <div class="num-grid">
            <div>
              <span class="field-label">优先级</span>
              <input v-model="priority" type="number" min="0" step="1" class="input" />
              <p class="field-tip">数字越大优先级越高</p>
            </div>
            <div>
              <span class="field-label">权重</span>
              <input v-model="weight" type="number" min="1" step="1" class="input" />
              <p class="field-tip">同优先级间的负载比例</p>
            </div>
          </div>

          <!-- 模型映射 — 共享组件（含每行开启/关闭开关，迁移 042） -->
          <MappingSection
            :value="modelMapping"
            :disabled-pairs="account.model_mapping_disabled ?? []"
            :available-targets="availableTargets"
            :on-disabled-change="(d) => (mappingDisabled = d)"
            hint="左侧填映射名，右侧选账号实际模型"
            @change="(m) => (modelMapping = m)"
            @disabled-change="(d) => (mappingDisabled = d)"
          />

          <p v-if="error" class="error" role="alert">{{ error }}</p>
        </div>

        <div class="actions">
          <el-button @click="emit('close')">取消</el-button>
          <el-button type="primary" native-type="submit" :loading="pending">
            <Save v-if="!pending" :size="16" />{{ pending ? "保存中…" : "保存" }}
          </el-button>
        </div>
      </form>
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
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 448px;
  max-height: 90vh;
  overflow-y: auto;
  border-radius: 24px;
  background: var(--app-surface);
  padding: 24px;
  box-shadow: 0 25px 50px rgba(0, 0, 0, 0.25);
}
.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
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
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-top: 20px;
}
.field {
  display: block;
}
.field-label {
  display: block;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
  margin-bottom: 6px;
}
.input {
  width: 100%;
  border-radius: 12px;
  border: 1px solid var(--el-border-color);
  background: var(--app-surface);
  padding: 10px 12px;
  font-size: 14px;
  color: var(--el-text-color-primary);
  outline: none;
  transition: border-color 0.15s ease;
  &:focus { border-color: var(--el-color-primary); }
}
.num-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.field-tip {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.error {
  margin: 0;
  font-size: 14px;
  color: var(--el-color-danger);
}
.actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 24px;
}
</style>
