import { Terminal, Sparkles, Code2, Boxes, Wrench, Bot } from "lucide-vue-next";
import type { Component } from "vue";

/** 应用 Tab 的图标映射（原 AppConfigPage.tsx 的纯函数映射表）。 */
const APP_ICONS: Record<string, Component> = {
  "claude-code": Terminal,
  "claude-desktop": Sparkles,
  codex: Code2,
  "gemini-cli": Boxes,
  opencode: Wrench,
  openclaw: Bot,
  hermes: Code2,
  walicode: Code2,
};

export function getAppIcon(name: string): Component {
  return APP_ICONS[name] || Terminal;
}
