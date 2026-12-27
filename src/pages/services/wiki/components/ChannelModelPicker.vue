<script setup lang="ts">
import { computed, ref } from "vue";
import { Check, ChevronDown } from "lucide-vue-next";
import type { Channel } from "../../../../types";

const props = withDefaults(
  defineProps<{
    channels: Channel[];
    channelId: string;
    onChannelChange: (id: string) => void;
    model: string;
    onModelChange: (m: string) => void;
    allowAuto?: boolean;
    autoLabel?: string;
    stacked?: boolean;
  }>(),
  {
    allowAuto: false,
    autoLabel: "同摄入渠道",
    stacked: false,
  },
);

const showChannelPicker = ref(false);
const showModelPicker = ref(false);

const selectedChannel = computed(() => props.channels.find((c) => c.id === props.channelId));
const channelModels = computed(() => selectedChannel.value?.models ?? []);

function handleChannel(id: string) {
  props.onChannelChange(id);
  const ch = props.channels.find((c) => c.id === id);
  props.onModelChange(ch?.models[0] || "");
  showChannelPicker.value = false;
}

function selectAuto() {
  props.onChannelChange("");
  props.onModelChange("");
  showChannelPicker.value = false;
}

function toggleChannelPicker() {
  showChannelPicker.value = !showChannelPicker.value;
  showModelPicker.value = false;
}

function toggleModelPicker() {
  showModelPicker.value = !showModelPicker.value;
  showChannelPicker.value = false;
}

function selectModel(m: string) {
  props.onModelChange(m);
  showModelPicker.value = false;
}
</script>

<template>
  <div class="picker" :class="{ stacked: props.stacked }">
    <!-- 渠道选择 -->
    <div class="picker-field">
      <button type="button" class="trigger" @click="toggleChannelPicker">
        <span :class="selectedChannel ? 'trigger-text selected' : 'trigger-text placeholder'">
          {{ selectedChannel ? selectedChannel.name : props.allowAuto ? props.autoLabel : "选择渠道" }}
        </span>
        <ChevronDown :size="14" class="trigger-arrow" :class="{ open: showChannelPicker }" />
      </button>
      <template v-if="showChannelPicker">
        <div class="backdrop" @click="showChannelPicker = false" />
        <div class="dropdown">
          <button
            v-if="props.allowAuto"
            type="button"
            class="option"
            :class="{ active: props.channelId === '' }"
            @click="selectAuto"
          >
            <span>{{ props.autoLabel }}</span>
            <Check v-if="props.channelId === ''" :size="14" class="option-check" />
          </button>
          <div v-if="props.channels.length === 0" class="empty-option">暂无可用渠道</div>
          <template v-else>
            <button
              v-for="c in props.channels"
              :key="c.id"
              type="button"
              class="option"
              :class="{ active: props.channelId === c.id }"
              @click="handleChannel(c.id)"
            >
              <div class="option-main">
                <span class="option-name">{{ c.name }}</span>
                <span class="option-type">{{ c.type }}</span>
              </div>
              <Check v-if="props.channelId === c.id" :size="14" class="option-check" />
            </button>
          </template>
        </div>
      </template>
    </div>

    <!-- 模型选择 -->
    <div class="picker-field">
      <button type="button" class="trigger" :disabled="!props.channelId" @click="toggleModelPicker">
        <span :class="props.model ? 'trigger-text selected mono' : 'trigger-text placeholder'">
          {{ props.model || "选择模型" }}
        </span>
        <ChevronDown :size="14" class="trigger-arrow" :class="{ open: showModelPicker }" />
      </button>
      <template v-if="showModelPicker && props.channelId">
        <div class="backdrop" @click="showModelPicker = false" />
        <div class="dropdown">
          <div class="dropdown-title">{{ selectedChannel?.name }} 模型</div>
          <div v-if="channelModels.length === 0" class="empty-option">该渠道未配置模型</div>
          <template v-else>
            <button
              v-for="m in channelModels"
              :key="m"
              type="button"
              class="option mono"
              :class="{ active: props.model === m }"
              @click="selectModel(m)"
            >
              <span class="option-name">{{ m }}</span>
              <Check v-if="props.model === m" :size="14" class="option-check" />
            </button>
          </template>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped lang="scss">
.picker {
  display: flex;
  gap: 8px;
  &.stacked {
    flex-direction: column;
  }
}
.picker-field {
  position: relative;
  flex: 1;
  min-width: 0;
}
.trigger {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color);
  background: var(--app-surface);
  padding: 8px 12px;
  font-size: 14px;
  outline: none;
  cursor: pointer;
  transition: all 0.15s ease;
  &:hover:not(:disabled) {
    border-color: var(--el-color-primary-light-3);
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.05);
  }
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}
.trigger-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  &.selected {
    color: var(--el-text-color-primary);
  }
  &.placeholder {
    color: var(--el-text-color-placeholder);
  }
  &.mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }
}
.trigger-arrow {
  flex-shrink: 0;
  color: var(--el-text-color-placeholder);
  transition: transform 0.15s ease;
  &.open {
    transform: rotate(180deg);
  }
}
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 40;
}
.dropdown {
  position: absolute;
  left: 0;
  top: 100%;
  z-index: 50;
  margin-top: 6px;
  width: 100%;
  max-height: 280px;
  overflow: auto;
  border-radius: 16px;
  border: 1px solid var(--el-border-color);
  background: var(--app-surface);
  padding: 8px;
  box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1);
}
.dropdown-title {
  padding: 6px 8px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  color: var(--el-text-color-placeholder);
}
.option {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  border: none;
  border-radius: 12px;
  background: none;
  padding: 10px 12px;
  font-size: 14px;
  text-align: left;
  color: var(--el-text-color-regular);
  cursor: pointer;
  transition: all 0.15s ease;
  &:hover {
    background: var(--el-fill-color-light);
  }
  &.active {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
    font-weight: 600;
  }
  &.mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }
}
.option-main {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 8px;
}
.option-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.option-type {
  flex-shrink: 0;
  border-radius: 999px;
  background: var(--el-fill-color);
  padding: 2px 6px;
  font-size: 10px;
  color: var(--el-text-color-secondary);
}
.option-check {
  flex-shrink: 0;
}
.empty-option {
  padding: 8px 12px;
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}
</style>
