import { onMounted, ref } from "vue";
import { channelApi, authApi } from "../lib/api";

/** 聚合全部渠道 + Auth 账号的映射名，供映射来源下拉建议（迁移自 React useGlobalFroms）。 */
export function useGlobalFroms() {
  const globalFroms = ref<string[]>([]);

  onMounted(() => {
    const names = new Set<string>();

    Promise.all([
      channelApi.getAll().catch(() => []),
      authApi.accountsList().catch(() => []),
    ]).then(([channels, accounts]) => {
      for (const ch of channels as { model_mapping?: Record<string, unknown> }[]) {
        if (ch.model_mapping && typeof ch.model_mapping === "object") {
          for (const key of Object.keys(ch.model_mapping)) if (key) names.add(key);
        }
      }
      for (const acc of accounts as { model_mapping?: Record<string, unknown> }[]) {
        if (acc.model_mapping && typeof acc.model_mapping === "object") {
          for (const key of Object.keys(acc.model_mapping)) if (key) names.add(key);
        }
      }
      globalFroms.value = Array.from(names).sort();
    }).catch(() => {});
  });

  return globalFroms;
}
