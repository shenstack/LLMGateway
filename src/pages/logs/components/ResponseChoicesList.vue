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
 * 响应列表（可读视图）：每个 choice 卡片含推理内容、正文内容与工具调用明细。
 * 展开态与复制态由 LogDetail 统一持有（跨 tab 切换保持，与原版一致）。
 */
const props = defineProps<{
  choices: Array<Record<string, unknown>>;
  expandedChoices: Set<string>;
  copyingThinkingKey: string | null;
  copyingContentKey: string | null;
}>();

const emit = defineEmits<{
  (e: "toggle-choice", key: string): void;
  (e: "copy-thinking", index: number, text: string): void;
  (e: "copy-content", index: number, text: string): void;
}>();

interface ChoiceView {
  index: number;
  meta: RoleMeta;
  colorStyle: CSSProperties;
  cardStyle: CSSProperties;
  headStyle: CSSProperties;
  toolCalls: ToolCall[];
  content: string;
  contentPreview: string;
  reasoningContent: string;
  reasoningPreviewTruncated: string;
  reasoningExpanded: boolean;
  contentExpanded: boolean;
  thinkingKey: string;
  contentKey: string;
  reasoningToggleKey: string;
  contentToggleKey: string;
}

const views = computed<ChoiceView[]>(() => props.choices.map((choice, i) => {
  const message = (choice.message || choice.delta || {}) as Record<string, unknown>;
  const role = (message.role as string) || "assistant";
  const meta = getRoleMeta(role);
  const color = roleColor(meta.tone);
  const background = roleBg(meta.tone);
  const toolCalls = extractToolCalls(message);
  // content 可能是 undefined/数组（Anthropic 内容块），统一转字符串防止后续 .replace/.length 崩溃
  const content = contentToString(message.content);
  const reasoningContent = typeof message.reasoning_content === "string" ? message.reasoning_content : "";
  const reasoningExpanded = props.expandedChoices.has(`${i}-reasoning`);
  const contentExpanded = props.expandedChoices.has(`${i}-content`);
  // Get preview for reasoning content (compact newlines)
  const reasoningPreview = reasoningContent.replace(/\n+/g, " ").trim();
  const reasoningPreviewTruncated = reasoningPreview.length > 200
    ? `${reasoningPreview.slice(0, 200)}…`
    : reasoningPreview;
  return {
    index: i,
    meta,
    colorStyle: { color },
    cardStyle: { backgroundColor: background },
    headStyle: { backgroundImage: `linear-gradient(to right, ${background}, #ffffff)` },
    toolCalls,
    content,
    contentPreview: getContentPreview(message, 300),
    reasoningContent,
    reasoningPreviewTruncated,
    reasoningExpanded,
    contentExpanded,
    thinkingKey: `thinking-${i}`,
    contentKey: `content-${i}`,
    reasoningToggleKey: `${i}-reasoning`,
    contentToggleKey: `${i}-content`,
  };
}));
</script>

<template>
  <div class="choice-list">
    <div v-for="v in views" :key="v.index" class="choice-card" :style="v.cardStyle">
      <!-- Header with role and index -->
      <div class="card-head" :style="v.headStyle">
        <div class="role-box" :style="v.colorStyle">
          <div class="role-icon"><component :is="v.meta.icon" :size="12" /></div>
          <span class="role-label">{{ v.meta.label }}</span>
        </div>
        <div class="head-actions">
          <span class="idx-badge">#&nbsp;{{ v.index + 1 }}</span>
        </div>
      </div>

      <!-- Thinking process section -->
      <div v-if="v.reasoningContent" class="reasoning-section">
        <div class="sub-head">
          <div class="sub-title">
            <span class="emoji">💭</span>
            <span class="sub-label">推理内容</span>
          </div>
          <div class="sub-actions">
            <button
              type="button"
              class="copy-pill"
              :class="{ copied: copyingThinkingKey === v.thinkingKey }"
              @click="emit('copy-thinking', v.index, v.reasoningContent)"
            >
              {{ copyingThinkingKey === v.thinkingKey ? '✅ 已复制' : '📋 复制' }}
            </button>
            <button
              v-if="v.reasoningContent.length > 200"
              type="button"
              class="toggle-pill"
              @click="emit('toggle-choice', v.reasoningToggleKey)"
            >
              <template v-if="v.reasoningExpanded">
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
        <div class="sub-content">
          {{ v.reasoningContent.length > 200 ? (v.reasoningExpanded ? v.reasoningContent : v.reasoningPreviewTruncated) : v.reasoningContent }}
        </div>
      </div>

      <!-- Content section -->
      <div v-if="v.content.length > 0 || v.toolCalls.length === 0" class="content-section">
        <div class="sub-head">
          <div class="sub-title">
            <span class="emoji">✍️</span>
            <span class="sub-label">正文内容</span>
          </div>
          <div class="sub-actions">
            <button
              type="button"
              class="copy-pill"
              :class="{ copied: copyingContentKey === v.contentKey }"
              @click="emit('copy-content', v.index, v.content)"
            >
              {{ copyingContentKey === v.contentKey ? '✅ 已复制' : '📋 复制' }}
            </button>
            <button
              v-if="v.content.length > 300"
              type="button"
              class="toggle-pill"
              @click="emit('toggle-choice', v.contentToggleKey)"
            >
              <template v-if="v.contentExpanded">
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
        <div class="sub-content">
          {{ v.content.length > 300 ? (v.contentExpanded ? v.content : v.contentPreview) : v.content }}
        </div>
      </div>

      <!-- Tool calls detail -->
      <div v-if="v.toolCalls.length > 0" class="tool-list">
        <AuditToolCall
          v-for="(toolCall, toolIndex) in v.toolCalls"
          :key="'response-' + v.index + '-' + toolIndex"
          :tool-call="toolCall"
        />
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.choice-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 500px;
  overflow-y: auto;
  padding: 12px 4px 4px 12px;
}
.choice-card {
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
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  border-bottom: 1px solid var(--el-border-color-extra-light);
  padding: 6px 12px;
}
.role-box {
  display: flex;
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
.reasoning-section {
  border-bottom: 1px solid var(--el-border-color-extra-light);
  padding: 8px 12px;
}
.content-section {
  padding: 8px 12px;
}
.sub-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 4px;
}
.sub-title {
  display: flex;
  align-items: center;
  gap: 6px;
}
.emoji {
  font-size: 14px;
}
.sub-label {
  font-size: 11px;
  font-weight: 600;
  color: var(--el-text-color-regular);
}
.sub-actions {
  display: flex;
  align-items: center;
  gap: 4px;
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
.sub-content {
  min-width: 0;
  font-size: 12px;
  line-height: 1.4;
  color: var(--el-text-color-regular);
  white-space: pre-wrap;
  word-break: break-word;
  overflow-wrap: anywhere;
}
.tool-list {
  padding: 0 12px 8px;
  min-width: 0;
  > * + * {
    border-top: 1px solid var(--el-border-color-extra-light);
  }
}
</style>
