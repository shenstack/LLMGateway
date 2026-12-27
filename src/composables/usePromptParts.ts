import { ref, watch, type Ref } from "vue";
import { logApi } from "../lib/api";
import type { LogPromptPart } from "../types";

/** 加载单条日志的分类 token 拆分（迁移自 PromptPartsData render-prop）；
 *  数据未就绪/无数据时 parts 为空数组、calibrated 为 false，消费方直接按空态渲染。 */
export function usePromptParts(logId: Ref<string>) {
  const parts = ref<LogPromptPart[]>([]);
  const calibrated = ref(false);

  watch(logId, (id) => {
    let cancelled = false;
    logApi.getPromptParts(id)
      .then((rows) => {
        if (cancelled) return;
        const nonZero = rows
          .filter((p) => p.tokens > 0)
          .sort((a, b) => {
            const order = ["system", "tools", "injected", "assistant", "tool_result", "chat"];
            const ia = order.indexOf(a.kind);
            const ib = order.indexOf(b.kind);
            return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
          });
        parts.value = nonZero;
        calibrated.value = nonZero.some((p) => p.calibrated);
      })
      .catch(() => {
        if (!cancelled) {
          parts.value = [];
          calibrated.value = false;
        }
      });
    return () => { cancelled = true; };
  }, { immediate: true });

  return { parts, calibrated };
}
