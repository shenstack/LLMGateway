<script setup lang="ts">
import { computed } from "vue";
import type { CSSProperties } from "vue";
import AuditToolCall from "../../../components/logs/AuditToolCall.vue";
import { contentToString } from "../../../lib/auditLog";
import {
  extractToolCalls, getContentPreview, getRoleMeta, roleBg, roleColor,
} from "../logHelpers";
import type { RoleMeta, ToolCall } from "../logHelpers";

/**
 * 请求消息列表（可读视图）：按 role 着色卡片，长消息可展开，复制与工具调用明细。
 * 展开态与复制态由 LogDetail 统一持有（跨 tab 切换保持，与原版一致）。
 */
const props = defineProps<{
  messages: Array<Record<string, unknown>>;
  expandedMessages: Set<number>;
  copyingMessageKey: string | null;
}>();

const emit = defineEmits<{
  (e: "toggle-expand", index: number): void;
  (e: "copy-message", index: number, text: string): void;
}>();

interface MessageView {
  index: number;
  meta: RoleMeta;
  colorStyle: CSSProperties;
  cardStyle: CSSProperties;
  headStyle: CSSProperties;
  preview: string;
  fullContent: string;
  isLongContent: boolean;
  isExpanded: boolean;
  messageKey: string;
  toolCalls: ToolCall[];
}

const views = computed<MessageView[]>(() => props.messages.map((msg, i) => {
  const role = (msg.role as string) || "unknown";
  const meta = getRoleMeta(role);
  const color = roleColor(meta.tone);
  const background = roleBg(meta.tone);
  const fullContent = contentToString(msg.content);
  let toolCalls: ToolCall[] = [];
  if (Array.isArray(msg.tool_calls)) {
    toolCalls = msg.tool_calls as ToolCall[];
  } else if (msg.tool_call) {
    toolCalls = [msg.tool_call as ToolCall];
  } else if (msg._source === "responses") {
    toolCalls = extractToolCalls(msg);
  }
  return {
    index: i,
    meta,
    colorStyle: { color },
    cardStyle: { backgroundColor: background },
    headStyle: { backgroundImage: `linear-gradient(to right, ${background}, #ffffff)` },
    preview: getContentPreview(msg, 140),
    fullContent,
    isLongContent: fullContent.length > 140,
    isExpanded: props.expandedMessages.has(i),
    messageKey: `msg-${i}`,
    toolCalls,
  };
}));
</script>

<template>
  <div class="msg-list">
    <div v-for="v in views" :key="v.index" class="msg-card" :style="v.cardStyle">
      <!-- Header with role, index and expand button -->
      <div class="msg-head" :style="v.headStyle">
        <div class="role-box" :style="v.colorStyle">
          <div class="role-icon"><component :is="v.meta.icon" :size="12" /></div>
          <span class="role-label">{{ v.meta.label }}</span>
        </div>
        <div class="head-actions">
          <span class="idx-badge">#&nbsp;{{ v.index + 1 }}</span>
          <button
            type="button"
            class="copy-pill"
            :class="{ copied: copyingMessageKey === v.messageKey }"
            @click="emit('copy-message', v.index, v.fullContent)"
          >
            {{ copyingMessageKey === v.messageKey ? '✅ 已复制' : '📋 复制' }}
          </button>
          <button
            v-if="v.isLongContent"
            type="button"
            class="toggle-pill"
            @click="emit('toggle-expand', v.index)"
          >
            <template v-if="v.isExpanded">
              <span class="arrow up">↑</span>
              <span class="pill-text">收起</span>
            </template>
            <template v-else>
              <span class="arrow down">↓</span>
              <span class="pill-text">展开</span>
            </template>
          </button>
        </div>
      </div>

      <!-- Content section -->
      <div class="msg-body">
        <div class="msg-content">{{ v.isLongContent && !v.isExpanded ? v.preview : v.fullContent }}</div>
        <div v-if="v.toolCalls.length > 0" class="tool-list">
          <AuditToolCall
            v-for="(toolCall, toolIndex) in v.toolCalls"
            :key="'msg-' + v.index + '-' + toolIndex"
            :tool-call="toolCall"
          />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.msg-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 420px;
  overflow-y: auto;
  padding: 12px 4px 12px 12px;
}
.msg-card {
  overflow: hidden;
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
  transition: border-color 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease;
  &:hover {
    border-color: var(--el-border-color);
    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.08);
    transform: translateY(-1px);
  }
}
.msg-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  border-bottom: 1px solid var(--el-border-color-extra-light);
  padding: 6px 12px;
}
.role-box {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 6px;
}
.role-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.6);
  padding: 2px;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
}
.role-label {
  font-size: 12px;
  font-weight: 600;
}
.head-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
.idx-badge {
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.6);
  padding: 2px 4px;
  font-size: 10px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: var(--el-text-color-placeholder);
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
}
.copy-pill,
.toggle-pill {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  overflow: hidden;
  border: none;
  border-radius: 999px;
  background: linear-gradient(to right, var(--el-fill-color), var(--el-fill-color-dark));
  padding: 0 6px;
  font-size: 10px;
  font-weight: 500;
  color: var(--el-text-color-regular);
  cursor: pointer;
  transition: all 0.2s ease;
  &:hover {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
    box-shadow: 0 4px 10px rgba(15, 23, 42, 0.08);
    transform: translateY(-1px);
  }
}
.toggle-pill {
  padding: 2px 8px;
}
.copy-pill.copied {
  background: var(--el-color-success-light-9);
  color: var(--el-color-success);
}
.arrow {
  font-size: 14px;
  transition: transform 0.2s ease;
  &.up:hover { transform: translateY(-2px); }
  &.down:hover { transform: translateY(2px); }
}
.pill-text {
  font-weight: 500;
}
.msg-body {
  min-width: 0;
  padding: 8px 12px;
}
.msg-content {
  min-width: 0;
  font-size: 12px;
  line-height: 1.4;
  color: var(--el-text-color-regular);
  white-space: pre-wrap;
  word-break: break-word;
  overflow-wrap: anywhere;
}
.tool-list {
  margin-top: 8px;
  > * + * {
    border-top: 1px solid var(--el-border-color-extra-light);
  }
}
</style>
