/** Wiki 项目详情页签键（概览 / 页面 / 源 / 搜索 / 图谱 / 设置）。 */
export type WikiTab = "overview" | "pages" | "sources" | "search" | "graph" | "settings";

/** 推理档位（思考级别）下拉选项：新建项目弹窗与项目设置共用。 */
export const REASONING_EFFORT_OPTIONS = [
  { value: "", label: "跟随模型默认（不写档位/thinking）" },
  { value: "default", label: "default（模型默认）" },
  { value: "none", label: "none（关闭推理）" },
  { value: "low", label: "low" },
  { value: "medium", label: "medium" },
  { value: "high", label: "high" },
];
