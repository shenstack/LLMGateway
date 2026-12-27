<script setup lang="ts">
import { computed, toRef, watch } from "vue";
import { Plus } from "lucide-vue-next";
import MappingRow from "./channel-form/MappingRow.vue";
import { useModelMappings } from "../composables/useModelMappings";
import { useGlobalFroms } from "../composables/useGlobalFroms";
import { pairsToMapping, pairsToDisabled, type ModelMapping } from "../lib/modelMappings";

/**
 * Shared model-mapping editor used by both ChannelForm and Auth EditModal.
 * Manages mapping rows, global-from-name suggestions, and serialization.
 * 传入 onDisabledChange 后，每行映射可单独开启/关闭（仅渠道场景）。
 */
const props = withDefaults(
  defineProps<{
    /** Initial mapping value (from channel or auth account) */
    value?: ModelMapping | null;
    /** 被关闭的映射对（渠道映射开关，迁移 041）；不传 = 不启用开关能力 */
    disabledPairs?: string[][] | null;
    /** Available target models for the "to" dropdown */
    availableTargets: string[];
    /** 开关状态变化时回调（传入后才显示每行的开关按钮） */
    onDisabledChange?: (disabled: string[][]) => void;
    /** Label for the section (default: "模型映射") */
    label?: string;
    /** Hint text shown next to label */
    hint?: string;
  }>(),
  { value: null, disabledPairs: null, label: "模型映射", hint: "左侧填映射名（客户端请求用），右侧选实际模型" },
);

const emit = defineEmits<{
  change: [mapping: ModelMapping];
  disabledChange: [disabled: string[][]];
}>();

const valueRef = toRef(props, "value");
const disabledRef = toRef(props, "disabledPairs");

const { mappings, addMapping, removeMapping, updateMapping, toggleMapping, existingFroms, markSynced } =
  useModelMappings(valueRef, disabledRef);
const globalFroms = useGlobalFroms();

// Merge global + current-session froms for suggestions
const allFroms = computed(() =>
  Array.from(new Set([...globalFroms.value, ...existingFroms.value])).sort(),
);

// Serialize and bubble up on every change. JSON 比对避免无变化回调；
// markSynced 让 useModelMappings 忽略父组件回传造成的重初始化。
const serialized = computed(() => pairsToMapping(mappings.value));
const serializedDisabled = computed(() =>
  props.onDisabledChange ? pairsToDisabled(mappings.value) : null,
);

let lastValue = JSON.stringify(serialized.value);
watch(serialized, (next) => {
  const json = JSON.stringify(next);
  if (json !== lastValue) {
    lastValue = json;
    markSynced();
    emit("change", next);
  }
});

let lastDisabled = JSON.stringify(serializedDisabled.value ?? "null");
watch(serializedDisabled, (next) => {
  if (!props.onDisabledChange || !next) return;
  const json = JSON.stringify(next);
  if (json !== lastDisabled) {
    lastDisabled = json;
    markSynced();
    emit("disabledChange", next);
  }
});
</script>

<template>
  <div>
    <div class="section-head">
      <label class="section-label">{{ label }}</label>
      <span v-if="availableTargets.length > 0" class="section-hint">{{ hint }}</span>
    </div>
    <div v-if="availableTargets.length === 0" class="empty-box">
      <p>请先配置可用模型后再设置映射</p>
    </div>
    <template v-else>
      <div v-if="mappings.length === 0" class="empty-box">
        <p class="empty-title">尚未配置模型映射</p>
        <button type="button" class="add-btn" @click="addMapping(availableTargets[0])">
          <Plus :size="14" /> 添加映射
        </button>
      </div>
      <div v-else class="rows">
        <MappingRow
          v-for="(map, idx) in mappings"
          :key="idx"
          :from="map.from"
          :to="map.to"
          :enabled="map.enabled"
          :show-toggle="!!onDisabledChange"
          :available-targets="availableTargets"
          :existing-froms="allFroms"
          @remove="removeMapping(idx)"
          @change="(field, val) => updateMapping(idx, field, val)"
          @toggle="toggleMapping(idx)"
        />
        <button type="button" class="add-btn" @click="addMapping(availableTargets[0])">
          <Plus :size="14" /> 添加映射
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped lang="scss">
.section-head {
  margin-bottom: 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.section-label {
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.section-hint {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.empty-box {
  border: 1px dashed var(--el-border-color);
  border-radius: 16px;
  background: var(--el-fill-color-lighter);
  padding: 24px 16px;
  text-align: center;
  p {
    margin: 0;
    font-size: 14px;
    color: var(--el-text-color-secondary);
  }
  .empty-title {
    margin-bottom: 12px;
  }
}
.rows {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.add-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 1px solid var(--el-border-color);
  border-radius: 12px;
  background: var(--app-surface);
  padding: 8px 14px;
  font-size: 13px;
  color: var(--el-text-color-regular);
  cursor: pointer;
  transition: border-color 0.2s ease, color 0.2s ease;
  &:hover {
    border-color: var(--el-color-primary);
    color: var(--el-color-primary);
  }
}
</style>
