// ─── 日志页辅助函数与展示元数据 ─────────────────────────────────────────────
// 迁移自 LogsPage.tsx：纯函数（无组件状态）与角色/风险展示元数据集中在此，
// 供 LogsPage / LogRow / LogDetail 及其子组件共用。

import type { Component, CSSProperties } from "vue";
import { Bot, Brain, FileCode2, Terminal, User, Wrench } from "lucide-vue-next";

export const PAGE_SIZE = 20;

// el-select 默认把空字符串视为「空值」而改显示 placeholder；原自定义 Select 会显示
// value="" 的选项文案。凡带显式 "" 选项的下拉都传入该 empty-values，保持显示一致。
export const SELECT_EMPTY_VALUES: Array<string | null | undefined> = [undefined, null];

// 与 src-tauri/src/audit_log.rs 的 BRIEF_MARKER_KEY 保持一致：「简要」级别裁断
// 请求消息列表后写回 JSON 顶层的标记字段名（前导下划线避开厂商真实字段）。
export const BRIEF_MARKER_KEY = "_wali_brief";

// ─── 风险等级展示元数据 ─────────────────────────────────────────────────────

const RISK_META: Record<string, { label: string; tone: string }> = {
  clean: { label: "安全", tone: "clean" },
  info: { label: "提示", tone: "info" },
  low: { label: "低风险", tone: "low" },
  medium: { label: "中风险", tone: "medium" },
  high: { label: "高风险", tone: "high" },
  critical: { label: "严重", tone: "critical" },
};

export function getRiskMeta(level?: string): { label: string; tone: string } {
  return RISK_META[level || "clean"] || RISK_META.clean;
}

export type RiskStyle = CSSProperties;

// 风险徽标配色：沿用 Element Plus 语义色阶梯（与原 Tailwind 语义色一一对应）。
const RISK_TONE_STYLE: Record<string, RiskStyle> = {
  clean: {
    color: "var(--el-color-success)",
    background: "var(--el-color-success-light-9)",
    borderColor: "var(--el-color-success-light-7)",
  },
  info: {
    color: "var(--el-text-color-secondary)",
    background: "var(--el-fill-color-light)",
    borderColor: "var(--el-border-color-lighter)",
  },
  low: {
    color: "var(--el-color-primary)",
    background: "var(--el-color-primary-light-9)",
    borderColor: "var(--el-color-primary-light-7)",
  },
  medium: {
    color: "var(--el-color-warning)",
    background: "var(--el-color-warning-light-9)",
    borderColor: "var(--el-color-warning-light-7)",
  },
  high: {
    color: "#c2410c",
    background: "#fff7ed",
    borderColor: "#fed7aa",
  },
  critical: {
    color: "var(--el-color-danger)",
    background: "var(--el-color-danger-light-9)",
    borderColor: "var(--el-color-danger-light-7)",
  },
};

export function riskStyle(level?: string): RiskStyle {
  return RISK_TONE_STYLE[getRiskMeta(level).tone] || RISK_TONE_STYLE.info;
}

// ─── 消息角色展示元数据 ─────────────────────────────────────────────────────

export interface RoleMeta {
  icon: Component;
  tone: string;
  label: string;
}

const ROLE_META: Record<string, RoleMeta> = {
  system: { icon: Terminal, tone: "slate", label: "System" },
  developer: { icon: Terminal, tone: "purple", label: "Developer" },
  user: { icon: User, tone: "blue", label: "User" },
  assistant: { icon: Bot, tone: "emerald", label: "AI" },
  tool: { icon: Wrench, tone: "amber", label: "Tool" },
  function: { icon: Wrench, tone: "amber", label: "Func" },
  reasoning: { icon: Brain, tone: "violet", label: "Reasoning" },
  custom_tool_call: { icon: Wrench, tone: "amber", label: "Custom Tool" },
  function_call: { icon: Wrench, tone: "amber", label: "Function" },
  custom_tool_call_output: { icon: Wrench, tone: "amber", label: "Tool Output" },
  function_call_output: { icon: Wrench, tone: "amber", label: "Function Output" },
  additional_tools: { icon: FileCode2, tone: "purple", label: "Additional Tools" },
};

export function getRoleMeta(role: string): RoleMeta {
  return ROLE_META[role] || { icon: FileCode2, tone: "purple", label: role };
}

const ROLE_COLORS: Record<string, string> = {
  slate: "#475569",
  purple: "#9333ea",
  blue: "#2563eb",
  emerald: "#059669",
  amber: "#d97706",
  violet: "#7c3aed",
};

const ROLE_BGS: Record<string, string> = {
  slate: "#f1f5f9",
  purple: "#faf5ff",
  blue: "#eff6ff",
  emerald: "#ecfdf5",
  amber: "#fffbeb",
  violet: "#f5f3ff",
};

export function roleColor(tone: string): string {
  return ROLE_COLORS[tone] ?? "#9333ea";
}

export function roleBg(tone: string): string {
  return ROLE_BGS[tone] ?? "#faf5ff";
}

// ─── 消息解析辅助 ───────────────────────────────────────────────────────────

export interface ToolCall {
  id?: string;
  type?: string;
  function?: {
    name?: string;
    arguments?: string;
  };
}

export type ResponsesInputItem = Record<string, unknown> & {
  type?: string;
  id?: string;
  call_id?: string;
  role?: string;
  content?: unknown;
  input?: unknown;
  output?: unknown;
  name?: string;
  arguments?: string;
};

export function isResponsesToolCall(item: Record<string, unknown>): boolean {
  return item.type === "function_call" || item.type === "custom_tool_call";
}

export function normalizeResponsesInputItem(item: ResponsesInputItem, index: number): Record<string, unknown> {
  const type = typeof item.type === "string" ? item.type : "";
  const role = typeof item.role === "string" ? item.role : type || "item";
  let content = item.content;

  if (type === "reasoning" && typeof item.encrypted_content === "string") {
    content = "[encrypted reasoning]";
  } else if (item.content === undefined && item.output !== undefined) {
    content = item.output;
  } else if (item.content === undefined && item.input !== undefined) {
    content = item.input;
  }

  return {
    ...item,
    role,
    content,
    _source: "responses" as const,
    _index: index,
  };
}

/** Extract all tool/function names from a message object */
export function extractToolNames(msg: Record<string, unknown>): string[] {
  const names: string[] = [];
  if (msg._source === "responses" && isResponsesToolCall(msg)) {
    const name = typeof msg.name === "string" && msg.name ? msg.name : String(msg.type);
    names.push(name);
  }
  // Anthropic tool_use blocks in content array
  if (Array.isArray(msg.content)) {
    for (const block of msg.content as Array<Record<string, unknown>>) {
      if (block.type === "tool_use" && typeof block.name === "string") {
        names.push(block.name);
      }
    }
  }
  // OpenAI tool_calls
  if (Array.isArray(msg.tool_calls)) {
    for (const tc of msg.tool_calls as Array<Record<string, unknown>>) {
      const fn = tc.function as Record<string, unknown> | undefined;
      if (fn && typeof fn.name === "string") names.push(fn.name);
    }
  }
  // legacy function_call
  if (msg.function_call && typeof msg.function_call === "object") {
    const fc = msg.function_call as Record<string, unknown>;
    if (typeof fc.name === "string") names.push(fc.name);
  }
  return names;
}

/** Extract tool_calls details from a message object */
export function extractToolCalls(msg: Record<string, unknown>): ToolCall[] {
  const result: ToolCall[] = [];
  if (msg._source === "responses" && isResponsesToolCall(msg)) {
    const argumentsValue = typeof msg.arguments === "string" ? msg.arguments : msg.input;
    result.push({
      id: typeof msg.id === "string" ? msg.id : (typeof msg.call_id === "string" ? msg.call_id : undefined),
      type: typeof msg.type === "string" ? msg.type : undefined,
      function: {
        name: typeof msg.name === "string" && msg.name ? msg.name : String(msg.type),
        arguments: typeof argumentsValue === "string" ? argumentsValue : JSON.stringify(argumentsValue),
      },
    });
    return result;
  }
  if (Array.isArray(msg.tool_calls)) {
    for (const tc of msg.tool_calls as Array<Record<string, unknown>>) {
      const fn = tc.function as Record<string, unknown> | undefined;
      if (fn && typeof fn.name === "string") {
        result.push({
          id: typeof tc.id === "string" ? tc.id : undefined,
          type: typeof tc.type === "string" ? tc.type : undefined,
          function: {
            name: fn.name,
            arguments: typeof fn.arguments === "string" ? fn.arguments : undefined,
          },
        });
      }
    }
  }
  return result;
}

/** Get a short preview of message content */
export function getContentPreview(msg: Record<string, unknown>, maxLen: number = 140): string {
  const content = msg.content;
  if (typeof content === "string") {
    const compacted = content.replace(/\n+/g, " ").trim();
    return compacted.length > maxLen ? compacted.slice(0, maxLen) + "…" : compacted;
  }
  if (Array.isArray(content)) {
    // Anthropic-style content blocks
    const parts: string[] = [];
    for (const block of content as Array<Record<string, unknown>>) {
      if ((block.type === "text" || block.type === "input_text" || block.type === "output_text") && typeof block.text === "string") {
        const compacted = block.text.replace(/\n+/g, " ").trim();
        const t = compacted.length > maxLen ? compacted.slice(0, maxLen) + "…" : compacted;
        parts.push(t);
      } else if (block.type === "tool_use") {
        parts.push(`🔧 ${block.name}`);
      } else if (block.type === "tool_result") {
        let rc: string;
        if (typeof block.content === "string") {
          const compacted = block.content.replace(/\n+/g, " ").trim();
          rc = compacted.slice(0, 40) + (compacted.length > 40 ? "…" : "");
        } else {
          rc = "tool_result";
        }
        parts.push(`📤 ${rc}`);
      } else if (block.type === "image") {
        parts.push("🖼 image");
      } else {
        parts.push(String(block.type));
      }
    }
    const joined = parts.join(" | ");
    const compacted = joined.replace(/\n+/g, " ").trim();
    return compacted.length > maxLen ? compacted.slice(0, maxLen) + "…" : compacted;
  }
  if (msg.tool_calls) return `🔧 ${extractToolNames(msg).join(", ")}`;
  if (msg.function_call) return `🔧 ${(msg.function_call as Record<string, unknown>).name as string}`;
  if (msg._source === "responses" && isResponsesToolCall(msg)) {
    return `🔧 ${extractToolNames(msg).join(", ")}`;
  }
  // content 为 undefined 时 JSON.stringify 返回 undefined，需兜底为空串
  const str = JSON.stringify(content) ?? "";
  const compacted = str.replace(/\n+/g, " ").trim();
  return compacted.length > maxLen ? compacted.slice(0, maxLen) + "…" : compacted;
}

/** Collect distinct tool names across all messages */
export function collectAllToolNames(messages: Array<Record<string, unknown>>): string[] {
  const set = new Set<string>();
  for (const msg of messages) {
    for (const name of extractToolNames(msg)) set.add(name);
  }
  return Array.from(set);
}

/** 兼容旧版 Responses 逐帧审计：从原始 SSE 恢复标准响应卡片数据。 */
export function choicesFromStreamSegments(segments: Array<{ seq: number; content: string }>): Array<Record<string, unknown>> {
  const contentParts: string[] = [];
  const reasoningParts: string[] = [];
  const toolCalls: Array<Record<string, unknown>> = [];
  const seenToolIds = new Set<string>();

  for (const segment of segments) {
    for (const line of segment.content.split("\n")) {
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      let event: Record<string, unknown>;
      try { event = JSON.parse(payload) as Record<string, unknown>; } catch { continue; }

      const type = typeof event.type === "string" ? event.type : "";
      if ((type === "response.output_text.delta" || type === "response.text.delta") && typeof event.delta === "string") {
        contentParts.push(event.delta);
      } else if (
        (type === "response.reasoning_summary_text.delta" || type === "response.reasoning_text.delta") &&
        typeof event.delta === "string"
      ) {
        reasoningParts.push(event.delta);
      } else if (type === "response.output_item.done" && event.item && typeof event.item === "object") {
        const item = event.item as Record<string, unknown>;
        const itemType = typeof item.type === "string" ? item.type : "";
        if (itemType === "function_call" || itemType === "custom_tool_call") {
          const id = typeof item.call_id === "string" ? item.call_id : String(item.id ?? "");
          if (!id || seenToolIds.has(id)) continue;
          seenToolIds.add(id);
          const args = typeof item.arguments === "string" ? item.arguments : item.input;
          toolCalls.push({
            id,
            type: "function",
            function: {
              name: typeof item.name === "string" ? item.name : itemType,
              arguments: typeof args === "string" ? args : JSON.stringify(args),
            },
          });
        }
      } else if ((type === "response.completed" || type === "response.done") && event.response && typeof event.response === "object") {
        const response = event.response as Record<string, unknown>;
        const output = Array.isArray(response.output) ? response.output as Array<Record<string, unknown>> : [];
        for (const item of output) {
          const blocks = Array.isArray(item.content) ? item.content as Array<Record<string, unknown>> : [];
          for (const block of blocks) {
            if (typeof block.text === "string" && !contentParts.length) contentParts.push(block.text);
          }
        }
      }
    }
  }

  const message: Record<string, unknown> = { role: "assistant" };
  if (contentParts.length) message.content = contentParts.join("");
  if (reasoningParts.length) message.reasoning_content = reasoningParts.join("");
  if (toolCalls.length) message.tool_calls = toolCalls;
  if (!contentParts.length && !reasoningParts.length && !toolCalls.length) return [];
  return [{ index: 0, message, finish_reason: "stop" }];
}
