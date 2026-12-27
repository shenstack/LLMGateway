import { ref, computed, watch, type Ref } from "vue";
import { mappingToPairs, type MappingPair, type ModelMapping } from "../lib/modelMappings";

/**
 * 与 React 版语义等价：外部 initial 变化会重新初始化，但由本 composable
 * 自身 onChange 产生的回写（父组件把序列化结果再传回来）被 skipNextSync
 * 吞掉一次，避免清掉用户未完成的输入行（pairsToMapping 会静默丢弃空行，
 * 若不拦截将经 onChange → 表单回写 → initial 变化 链路摧毁进行中的输入）。
 * 迁移自 React useModelMappings，完整注释见 git 历史。
 */
export function useModelMappings(
  initial: Ref<ModelMapping | null | undefined>,
  initialDisabled?: Ref<string[][] | null | undefined>,
) {
  const mappings = ref<MappingPair[]>(mappingToPairs(initial.value, initialDisabled?.value));
  let skipNextSync = false;

  watch([initial, initialDisabled], () => {
    if (skipNextSync) {
      skipNextSync = false;
      return;
    }
    mappings.value = mappingToPairs(initial.value, initialDisabled?.value);
  });

  const markSynced = () => { skipNextSync = true; };
  const addMapping = (defaultTo: string) => mappings.value.push({ from: "", to: defaultTo, enabled: true });
  const removeMapping = (idx: number) => mappings.value.splice(idx, 1);
  const removeByTarget = (target: string) => {
    mappings.value = mappings.value.filter((m) => m.to !== target);
  };
  const updateMapping = (idx: number, field: "from" | "to", value: string) => {
    const row = mappings.value[idx];
    if (row) row[field] = value;
  };
  const toggleMapping = (idx: number) => {
    const row = mappings.value[idx];
    if (row) row.enabled = !row.enabled;
  };
  const existingFroms = computed(() =>
    Array.from(new Set(mappings.value.map((m) => m.from).filter(Boolean))).sort(),
  );

  return { mappings, addMapping, removeMapping, removeByTarget, updateMapping, toggleMapping, existingFroms, markSynced };
}
