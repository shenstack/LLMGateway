<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { ChannelPreset, ChannelProvider, ChannelRegionGroup } from "../../../../types";
import { CHANNEL_CATEGORIES, CHANNEL_PROVIDER_ICONS } from "../../../../lib/constants";

const REGION_ORDER: ChannelRegionGroup[] = ["custom", "international", "domestic", "local"];

const props = defineProps<{
  presets: ChannelPreset[];
  current: ChannelProvider;
}>();

const emit = defineEmits<{
  select: [provider: ChannelProvider];
}>();

const open = ref(false);
const focusIdx = ref(-1);
const rootRef = ref<HTMLDivElement | null>(null);

// 分组与扁平列表都上提到组件体：鼠标 hover 与键盘 Enter 共用同一个全局索引，
// 避免组内索引（i）与扁平索引（focusIdx）跨组错位。
const groups = computed(() =>
  REGION_ORDER.map((region) => ({ region, presets: props.presets.filter((p) => p.region === region) })).filter(
    (g) => g.presets.length > 0,
  ),
);
const flat = computed(() => groups.value.flatMap((g) => g.presets));

// 扁平列表 id → 索引 映射，避免渲染时逐个 indexOf（O(n²)）。
const flatIndexById = computed(() => {
  const m = new Map<string, number>();
  flat.value.forEach((p, i) => m.set(p.id, i));
  return m;
});

const currentPreset = computed(() => props.presets.find((p) => p.provider === props.current) ?? props.presets[0]);

function onDocClick(e: MouseEvent) {
  if (rootRef.value && !rootRef.value.contains(e.target as Node)) open.value = false;
}

function onKey(e: KeyboardEvent) {
  if (flat.value.length === 0) return;
  if (e.key === "ArrowDown") {
    e.preventDefault();
    focusIdx.value = (focusIdx.value + 1) % flat.value.length;
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    focusIdx.value = focusIdx.value <= 0 ? flat.value.length - 1 : focusIdx.value - 1;
  } else if (e.key === "Enter") {
    const f = flat.value[focusIdx.value];
    if (f) {
      emit("select", f.provider);
      open.value = false;
    }
  } else if (e.key === "Escape") {
    open.value = false;
  }
}

onMounted(() => document.addEventListener("click", onDocClick));
onBeforeUnmount(() => {
  document.removeEventListener("click", onDocClick);
  // open=true 时卸载（切路由/关表单）：watch 回调不会再触发，需兜底移除 keydown
  window.removeEventListener("keydown", onKey);
});

watch(open, (o) => {
  if (o) window.addEventListener("keydown", onKey);
  else window.removeEventListener("keydown", onKey);
});

// 空 presets 守卫（父组件数据未就绪时）。
const showList = computed(() => !!currentPreset.value);

function iconHtml(iconKey: string): string {
  return CHANNEL_PROVIDER_ICONS[iconKey] ?? "❓";
}

function choose(provider: ChannelProvider) {
  emit("select", provider);
  open.value = false;
}
</script>

<template>
  <div v-if="showList" ref="rootRef" class="provider-dd">
    <button
      type="button"
      class="trigger"
      :class="{ open }"
      aria-haspopup="listbox"
      :aria-expanded="open"
      @click="open = !open; focusIdx = -1"
    >
      <!-- 图标为代码内置常量 SVG（非用户输入），v-html 安全 -->
      <span class="trigger-icon" v-html="iconHtml(currentPreset.icon_key)" />
      <span class="trigger-text">
        <span class="trigger-name">{{ currentPreset.display_name }}</span>
        <span class="trigger-desc">{{ currentPreset.description }}</span>
      </span>
      <span class="trigger-arrow" :class="{ rotated: open }">▾</span>
    </button>

    <div v-if="open" class="listbox" role="listbox">
      <div
        v-for="g in groups"
        :key="g.region"
        :class="g.region !== 'custom' ? 'group bordered' : 'group'"
      >
        <div class="group-label">
          {{ CHANNEL_CATEGORIES[g.region]?.icon }} {{ CHANNEL_CATEGORIES[g.region]?.label }}
        </div>
        <div class="group-grid" :class="g.region === 'custom' ? 'single' : 'double'">
          <button
            v-for="p in g.presets"
            :key="p.id"
            type="button"
            role="option"
            :aria-selected="p.provider === current"
            :title="p.description"
            class="option"
            :class="{ focused: flatIndexById.get(p.id) === focusIdx, current: p.provider === current }"
            @mouseenter="focusIdx = flatIndexById.get(p.id) ?? 0"
            @click="choose(p.provider)"
          >
            <span class="option-icon" v-html="iconHtml(p.icon_key)" />
            <span class="option-name" :class="{ current: p.provider === current }">{{ p.display_name }}</span>
            <span class="option-check">{{ p.provider === current ? "✓" : "" }}</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.provider-dd {
  position: relative;
}
.trigger {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 10px;
  border-radius: 16px;
  border: 1px solid var(--el-border-color);
  background: var(--el-fill-color-lighter);
  padding: 12px 16px;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
  &:hover:not(.open) { border-color: var(--el-color-primary-light-5); }
  &.open {
    border-color: var(--el-color-primary);
    box-shadow: 0 0 0 3px rgba(47, 111, 237, 0.15);
  }
}
.trigger-icon {
  display: flex;
  height: 20px;
  width: 20px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  :deep(svg) { height: 20px; width: 20px; }
}
.trigger-text {
  min-width: 0;
  flex: 1;
}
.trigger-name {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.trigger-desc {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.trigger-arrow {
  flex-shrink: 0;
  color: var(--el-text-color-secondary);
  transition: transform 0.15s ease;
  &.rotated { transform: rotate(180deg); }
}

.listbox {
  position: absolute;
  left: 0;
  right: 0;
  top: calc(100% + 6px);
  z-index: 50;
  max-height: 320px;
  overflow-y: auto;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 6px;
  box-shadow: 0 16px 40px rgba(15, 23, 42, 0.16);
}
.group {
  &.bordered {
    margin-top: 4px;
    border-top: 1px solid var(--el-border-color-lighter);
    padding-top: 4px;
  }
}
.group-label {
  padding: 8px 10px 4px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.05em;
  color: var(--el-text-color-secondary);
}
.group-grid {
  display: grid;
  gap: 4px;
  &.single { grid-template-columns: 1fr; }
  &.double { grid-template-columns: 1fr 1fr; }
}
.option {
  display: flex;
  align-items: center;
  gap: 10px;
  border-radius: 12px;
  border: none;
  background: none;
  padding: 8px 10px;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s ease, box-shadow 0.15s ease;
  &:hover { background: var(--el-fill-color-light); }
  &.focused {
    background: var(--el-fill-color);
    box-shadow: 0 0 0 1px var(--el-color-primary-light-7);
  }
  &.current { background: var(--el-color-primary-light-9); }
}
.option-icon {
  display: flex;
  height: 18px;
  width: 18px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  :deep(svg) { height: 18px; width: 18px; }
}
.option-name {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--el-text-color-primary);
  &.current { color: var(--el-color-primary); }
}
.option-check {
  flex-shrink: 0;
  font-weight: 700;
  color: var(--el-color-primary);
}
</style>
