<script setup lang="ts">
import { computed, ref } from "vue";
import { Check, Power } from "lucide-vue-next";
import { writeClipboard } from "../lib/runtime";

type MappingValue = Record<string, string | string[]>;

interface Props {
  mapping: MappingValue;
  /** 被关闭的映射对（迁移 041/042）：[from, to][] */
  disabledPairs?: string[][];
  /** 点击开关按钮回调；currentlyOff = 当前是否处于关闭态 */
  onToggle?: (from: string, to: string, currentlyOff: boolean) => void;
}

const props = defineProps<Props>();

/**
 * 渠道 / Auth 账号共用的映射模型 chips：点击映射名复制，
 * 点击电源按钮快捷关闭/开启（渠道迁移 041 / Auth 迁移 042，交互一致）。
 */
const copied = ref<string | null>(null);
let copiedTimer: ReturnType<typeof setTimeout> | undefined;

async function copy(name: string) {
  try {
    await writeClipboard(name);
    copied.value = name;
    clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => (copied.value = null), 1200);
  } catch {
    // 剪贴板不可用时静默忽略
  }
}

interface ChipRow {
  name: string;
  target: string;
  isOff: boolean;
}

const chips = computed<ChipRow[]>(() => {
  const rows: ChipRow[] = [];
  for (const [name, target] of Object.entries(props.mapping)) {
    const targets = Array.isArray(target) ? target : [target];
    for (const t of targets) {
      rows.push({
        name,
        target: t,
        isOff: (props.disabledPairs ?? []).some((d) => d[0] === name && d[1] === t),
      });
    }
  }
  return rows;
});
</script>

<template>
  <div class="chips">
    <div
      v-for="chip in chips"
      :key="`${chip.name}→${chip.target}`"
      class="chip"
      :class="{ off: chip.isOff }"
    >
      <button
        class="chip-name"
        :class="{ struck: chip.isOff }"
        title="点击复制映射名"
        @click="copy(chip.name)"
      >
        {{ chip.name }} → {{ chip.target }}
        <Check v-if="copied === chip.name" :size="9" class="copied-check" />
      </button>
      <button
        v-if="onToggle"
        class="chip-power"
        :title="chip.isOff ? '已关闭，点击开启' : '已开启，点击关闭'"
        :aria-label="chip.isOff ? `开启映射 ${chip.name} → ${chip.target}` : `关闭映射 ${chip.name} → ${chip.target}`"
        @click="onToggle(chip.name, chip.target, chip.isOff)"
      >
        <Power :size="10" />
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss">
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border-radius: 999px;
  padding: 0 4px 0 6px;
  font-size: 11px;
  font-weight: 500;
  line-height: 20px;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  transition: all 0.2s ease;
  &.off {
    background: var(--el-fill-color);
    color: var(--el-text-color-placeholder);
  }
}
.chip-name {
  border: none;
  background: none;
  padding: 0;
  font: inherit;
  color: inherit;
  cursor: pointer;
  transition: all 0.2s ease;
  &:not(.struck):hover {
    color: var(--el-color-primary-dark-2);
  }
  &.struck {
    text-decoration: line-through;
  }
}
.copied-check {
  margin-left: 2px;
  display: inline;
  color: var(--el-color-success);
  vertical-align: -1px;
}
.chip-power {
  border-radius: 999px;
  padding: 2px;
  border: none;
  background: none;
  display: flex;
  align-items: center;
  cursor: pointer;
  transition: background-color 0.2s ease, color 0.2s ease;
  color: var(--el-color-primary-light-3);
  &:hover {
    background: var(--el-color-primary-light-8);
    color: var(--el-color-danger);
  }
  .chip.off & {
    color: var(--el-text-color-placeholder);
    &:hover {
      background: var(--el-fill-color-dark);
      color: var(--el-color-success);
    }
  }
}
</style>
