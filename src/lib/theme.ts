/** ui_theme 设置值 → Element Plus dark 模式（后端字段与取值不变）。 */
export function applyTheme(theme: string): void {
  document.documentElement.classList.toggle("dark", theme === "dark");
}
