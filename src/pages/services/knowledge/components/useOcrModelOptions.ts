import { onMounted, ref } from "vue";
import { channelApi, settingsApi } from "../../../../lib/api";
import type { Channel } from "../../../../types";

/** 聚合所有启用渠道声明的模型（去重排序）。 */
export function aggregateChannelModels(chs: Channel[]): string[] {
  return Array.from(new Set(chs.filter((c) => c.status === 1).flatMap((c) => c.models))).sort();
}

/** 名字上疑似向量（Embedding）模型的匹配规则：embed / bge / gte / m3e 等常见命名 */
const EMBEDDING_MODEL_PATTERN = /embed|bge|gte|m3e/i;

/** OCR（视觉）下拉选项：排除疑似 embedding 模型——识图请求发给向量模型必然失败。 */
export function filterVisionModels(models: string[]): string[] {
  return models.filter((m) => !EMBEDDING_MODEL_PATTERN.test(m));
}

/** 默认可选的 Embedding 模型（OpenAI 系），与历史默认保持一致 */
const DEFAULT_EMBEDDING_MODELS = ["text-embedding-3-small", "text-embedding-3-large", "text-embedding-ada-002"];

/** Embedding 下拉选项：默认模型 + 渠道声明中疑似 embedding 的模型；当前值不在列表时保留，避免误清空。 */
export function mergeEmbeddingOptions(channelModels: string[], current: string): string[] {
  const all = [...DEFAULT_EMBEDDING_MODELS, ...channelModels.filter((m) => EMBEDDING_MODEL_PATTERN.test(m))];
  if (current && !all.includes(current)) all.push(current);
  return Array.from(new Set(all));
}

/** 读取全局 LLM OCR 总开关与可选视觉模型列表（聚合各自启用渠道声明的模型）。 */
export function useOcrModelOptions() {
  const ocrEnabled = ref(false);
  const options = ref<string[]>([]);
  onMounted(() => {
    settingsApi.get().then((s) => { ocrEnabled.value = Boolean(s.ocr_enabled); }).catch(() => {});
    channelApi.getAll()
      .then((chs) => { options.value = aggregateChannelModels(chs); })
      .catch(() => {});
  });
  return { ocrEnabled, options };
}
