// Link（软件对接）模块共用的常量、类型与纯函数工具。

/** 审批策略选项（实例卡片与编辑弹窗共用） */
export interface ApprovalOption {
  value: string;
  label: string;
  hint: string;
}

export const APPROVAL_OPTIONS: ApprovalOption[] = [
  { value: "auto", label: "自动放行", hint: "所有工具直接执行" },
  { value: "confirm_high_risk", label: "高危需确认", hint: "高危写操作弹窗确认（推荐）" },
  { value: "confirm_all", label: "全部需确认", hint: "除只读外每次操作都确认" },
];

/** 风险等级 → 徽标样式类（原版色板：高危红 / 低危琥珀 / 只读绿） */
export function riskColor(risk: string): string {
  return risk === "high_write" ? "risk-high" : risk === "low_write" ? "risk-low" : "risk-safe";
}

/** ISO 时间 → 紧凑本地时间（当天只显示时分秒，跨天带月-日） */
export function fmtTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const hm = d.toLocaleTimeString("zh-CN", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return hm;
  return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${hm}`;
}

/** 新建/编辑弹窗的表单状态 */
export interface EditorState {
  id: number | null;
  connectorId: string;
  name: string;
  configText: string;
  approvalMode: string;
  mcpEnabled: boolean;
}

export const emptyEditor = (connectorId: string, sample: string): EditorState => ({
  id: null,
  connectorId,
  name: "",
  configText: sample,
  approvalMode: "confirm_high_risk",
  mcpEnabled: true,
});

/** 未命中预设时的默认配置：跨平台「启动软件」命令。 */
export function defaultLaunchConfig(name: string, path: string): Record<string, unknown> {
  const isMac = navigator.userAgent.includes("Mac");
  const isWin = navigator.userAgent.includes("Win");
  if (isMac) {
    return {
      commands: [
        { tool: "launch", description: `启动 ${name}`, program: "open", args: ["-a", name], risk: "read_only", timeout_secs: 15 },
      ],
    };
  }
  if (isWin) {
    return {
      commands: [
        { tool: "launch", description: `启动 ${name}`, program: "cmd", args: ["/c", "start", "", path], risk: "read_only", timeout_secs: 15 },
      ],
    };
  }
  return {
    commands: [
      { tool: "launch", description: `启动 ${name}`, program: "xdg-open", args: [path], risk: "read_only", timeout_secs: 15 },
    ],
  };
}
