import { ref } from "vue";

/**
 * Wiki 摄入进度（模块级内存状态）。
 *
 * 进度提升到模块级：切换一级侧边栏（仪表盘/设置/日志）时「服务」页面整体卸载，
 * 组件内 state 会丢失 → 返回时进度条"有概率隐藏"（依赖实时事件流，挂载瞬间无新事件即空白）。
 * 模块级状态在卸载期间持续存活，回到「源」tab 立即恢复显示；完成/失败/取消后自动删除。
 *
 * Vue 的 ref 深层响应让原 React 版的模块级订阅表（Set<() => void>）自然退化：
 * 读方拿到同一 ref 即可自动更新，因此不再保留订阅表。
 */
export interface WikiProgressEntry {
  stage: string;
  progress: number;
  detail: string;
  filename: string;
}

const progress = ref<Record<string, WikiProgressEntry>>({});

export function patchWikiProgress(
  updater: (prev: Record<string, WikiProgressEntry>) => Record<string, WikiProgressEntry>,
) {
  progress.value = updater(progress.value);
}

export function useModuleWikiProgress() {
  return progress;
}
