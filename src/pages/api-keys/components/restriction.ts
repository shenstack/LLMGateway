import type { ApiKey } from "../../../types";

/** 访问限制规则：一条规则 = 一个渠道 + 一个模型（null 表示「全部」）。 */
export type Rule = { channel: string | null; model: string | null };

/** 从密钥的 allowed/denied 列表还原规则（每渠道一条 model=null；每模型一条 channel=null）。 */
export function rulesFromKey(key: ApiKey | undefined): { wl: Rule[]; bl: Rule[] } {
  if (!key) return { wl: [], bl: [] };
  const wl: Rule[] = [];
  key.allowed_channels.forEach((ch) => wl.push({ channel: ch, model: null }));
  key.allowed_models.forEach((m) => wl.push({ channel: null, model: m }));
  const bl: Rule[] = [];
  key.denied_channels.forEach((ch) => bl.push({ channel: ch, model: null }));
  key.denied_models.forEach((m) => bl.push({ channel: null, model: m }));
  return { wl, bl };
}
