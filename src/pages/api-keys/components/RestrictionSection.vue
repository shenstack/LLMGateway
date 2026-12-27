<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { Check, Plus, X, Trash2 } from "lucide-vue-next";
import type { Rule } from "./restriction";

/**
 * 白/黑名单限制区块：渠道多选 + 模型多选批量生成规则组合（去重）。
 * 渠道与模型限制分别独立生效；同时选择只是批量添加。
 */
const props = defineProps<{
  title: string;
  variant: "whitelist" | "blacklist";
  rules: Rule[];
  channelOptions: Array<{ id: string; label: string; group?: string }>;
  allModelOptions: Array<{ id: string; label: string }>;
  channelModels: (id: string) => string[];
}>();

const emit = defineEmits<{ update: [rules: Rule[]] }>();

const selChannels = ref<string[]>([]);
const selModels = ref<string[]>([]);

// 同时选渠道 + 模型时，仅用于批量添加；真实生效仍是独立的 channel/model 数组。
const modelOptions = computed(() => {
  if (selChannels.value.length === 0) return props.allModelOptions;
  const modelSet = new Set<string>();
  selChannels.value.forEach((chId) => {
    props.channelModels(chId).forEach((m) => modelSet.add(m));
  });
  return [...modelSet].map((m) => ({ id: m, label: m }));
});

const canAdd = computed(() => selChannels.value.length > 0 || selModels.value.length > 0);

// 渠道变化时重置模型选择（模型候选依赖渠道）
watch(selChannels, () => {
  selModels.value = [];
});

function onChannelsChange(ids: string[]) {
  selChannels.value = ids;
  selModels.value = [];
}

function onModelsChange(ids: string[]) {
  selModels.value = ids;
}

// 去重：同组合规则已存在则跳过
function ruleExists(ch: string | null, model: string | null, list: Rule[]): boolean {
  return list.some((r) => r.channel === ch && r.model === model);
}

function handleAdd() {
  if (!canAdd.value) return;
  const channelsToAdd = selChannels.value.length > 0 ? selChannels.value : [null];
  const modelsToAdd = selModels.value.length > 0 ? selModels.value : [null];
  const newRules: Rule[] = [];
  for (const ch of channelsToAdd) {
    for (const model of modelsToAdd) {
      if (!ruleExists(ch, model, props.rules)) {
        newRules.push({ channel: ch, model });
      }
    }
  }
  if (newRules.length > 0) {
    emit("update", [...props.rules, ...newRules]);
  }
  selChannels.value = [];
  selModels.value = [];
}

function removeRule(idx: number) {
  emit(
    "update",
    props.rules.filter((_, i) => i !== idx),
  );
}

const isWl = computed(() => props.variant === "whitelist");
</script>

<template>
  <div class="section" :class="isWl ? 'wl' : 'bl'">
    <!-- 头部 -->
    <div class="head">
      <span class="badge"><Check v-if="isWl" :size="12" /><X v-else :size="12" /></span>
      <span class="title">{{ title }}</span>
      <span v-if="rules.length > 0" class="count">{{ rules.length }} 条规则</span>
    </div>

    <!-- 添加行：渠道多选 + 模型多选 + 添加按钮 -->
    <div class="add-row">
      <el-select
        :model-value="selChannels"
        multiple
        filterable
        clearable
        collapse-tags
        collapse-tags-tooltip
        placeholder="选择渠道"
        class="dropdown"
        @update:model-value="(ids) => onChannelsChange((ids ?? []) as string[])"
      >
        <el-option-group label="API 渠道">
          <el-option v-for="c in channelOptions" :key="c.id" :value="c.id" :label="c.label" />
        </el-option-group>
      </el-select>
      <el-select
        :model-value="selModels"
        multiple
        filterable
        clearable
        collapse-tags
        collapse-tags-tooltip
        :placeholder="selChannels.length > 0 ? '选择模型' : '选择模型（可单独限制）'"
        class="dropdown"
        @update:model-value="(ids) => onModelsChange((ids ?? []) as string[])"
      >
        <el-option v-for="m in modelOptions" :key="m.id" :value="m.id" :label="m.label" />
      </el-select>
      <el-button type="primary" class="add-btn" :disabled="!canAdd" @click="handleAdd">
        <Plus :size="15" />
      </el-button>
    </div>
    <p class="hint">
      渠道与模型限制分别独立生效；同时选择只是批量添加。渠道白/黑名单仅作用于 API 渠道，Auth 账号请使用模型限制。
    </p>

    <!-- 规则表 -->
    <div class="table-wrap">
      <el-table v-if="rules.length > 0" :data="rules" size="small">
        <el-table-column label="渠道">
          <template #default="{ row }">
            <span v-if="row.channel" class="chip">
              <span class="dot" />
              {{ channelOptions.find((c) => c.id === row.channel)?.label ?? row.channel }}
            </span>
            <span v-else class="none">全部</span>
          </template>
        </el-table-column>
        <el-table-column label="模型">
          <template #default="{ row }">
            <code v-if="row.model" class="model-chip">{{ row.model }}</code>
            <span v-else class="none">全部</span>
          </template>
        </el-table-column>
        <el-table-column width="48" align="right">
          <template #default="{ $index }">
            <button type="button" class="remove-btn" @click="removeRule($index)">
              <Trash2 :size="13" />
            </button>
          </template>
        </el-table-column>
      </el-table>
      <p v-else class="empty">未配置，不限制</p>
    </div>
  </div>
</template>

<style scoped lang="scss">
.section {
  border-radius: 12px;
  border: 1px solid;
  padding: 16px;
  &.wl {
    border-color: var(--el-color-success-light-5);
    background: var(--el-color-success-light-9);
    .badge { background: var(--el-color-success); }
    .count { color: var(--el-color-success); background: var(--el-color-success-light-9); }
    .dot { background: var(--el-color-success); }
    .chip { background: var(--el-color-success-light-9); color: var(--el-color-success); }
  }
  &.bl {
    border-color: var(--el-color-danger-light-5);
    background: var(--el-color-danger-light-9);
    .badge { background: var(--el-color-danger); }
    .count { color: var(--el-color-danger); background: var(--el-color-danger-light-9); }
    .dot { background: var(--el-color-danger); }
    .chip { background: var(--el-color-danger-light-9); color: var(--el-color-danger); }
  }
}
.head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}
.badge {
  display: flex;
  height: 24px;
  width: 24px;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  color: #fff;
  font-size: 12px;
}
.title {
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.count {
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 12px;
  font-weight: 500;
}
.add-row {
  display: flex;
  align-items: center;
  gap: 8px;
  .dropdown { min-width: 0; flex: 1; }
  .add-btn { flex-shrink: 0; }
}
.hint {
  margin: 8px 0 0;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}
.table-wrap {
  margin-top: 12px;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: 8px;
  padding: 2px 8px;
  font-size: 12px;
  font-weight: 500;
}
.dot {
  height: 6px;
  width: 6px;
  border-radius: 999px;
}
.model-chip {
  border-radius: 6px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 1px 6px;
  font-family: ui-monospace, monospace;
  font-size: 12px;
}
.none {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.remove-btn {
  border: none;
  background: none;
  border-radius: 8px;
  padding: 4px;
  cursor: pointer;
  color: var(--el-text-color-placeholder);
  transition: color 0.15s ease;
  &:hover { color: var(--el-color-danger); }
}
.empty {
  margin: 0;
  padding: 4px 0;
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}
</style>
