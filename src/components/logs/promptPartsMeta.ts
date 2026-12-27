// ─── 分类展示元数据（与后端 prompt_classify.rs 的 KIND_* 一一对应）──────────
// 迁移自 ObservabilityCards.tsx，供日志页与仪表盘共用。

export const PROMPT_PART_META: Record<
  string,
  { label: string; tone: string }
> = {
  system:      { label: "系统提示词", tone: "slate" },
  tools:       { label: "工具定义",   tone: "purple" },
  injected:    { label: "注入内容",   tone: "amber" },
  assistant:   { label: "助手消息",   tone: "emerald" },
  tool_result: { label: "工具结果",   tone: "blue" },
  chat:        { label: "用户消息",   tone: "sky" },
};

export const PART_ORDER = ["system", "tools", "injected", "assistant", "tool_result", "chat"];

export function partMeta(kind: string) {
  return PROMPT_PART_META[kind] || { label: kind, tone: "slate" };
}

export const OUTCOME_META: Record<string, { label: string; tone: string }> = {
  success: { label: "成功", tone: "success" },
  rate_limited: { label: "限流", tone: "warning" },
  quota_exceeded: { label: "额度用尽", tone: "orange" },
  upstream_timeout: { label: "上游超时", tone: "danger" },
  upstream_http_5xx: { label: "上游 5xx", tone: "danger" },
  authentication_failed: { label: "鉴权失败", tone: "rose" },
  protocol_failed: { label: "协议错误", tone: "purple" },
  request_rejected: { label: "请求被拒", tone: "slate" },
  client_cancelled: { label: "客户端取消", tone: "slate" },
};

export function outcomeMeta(outcome: string | null) {
  return (
    (outcome && OUTCOME_META[outcome]) || {
      label: outcome || "未知",
      tone: "slate",
    }
  );
}

/** tone → Element Plus 语义色变量（比例条 / 色点 / 徽标共用）。 */
export function toneColor(tone: string): string {
  const map: Record<string, string> = {
    slate: "var(--el-text-color-placeholder)",
    purple: "#9333ea",
    amber: "#d97706",
    emerald: "var(--el-color-success)",
    blue: "var(--el-color-primary)",
    sky: "#0284c7",
    rose: "#e11d48",
    orange: "#ea580c",
    danger: "var(--el-color-danger)",
    warning: "var(--el-color-warning)",
    success: "var(--el-color-success)",
  };
  return map[tone] ?? "var(--el-text-color-placeholder)";
}
