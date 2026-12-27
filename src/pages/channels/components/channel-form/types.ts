import type { ChannelEndpoint, ChannelProtocol, ChannelProvider } from "../../../../types";

/** 渠道表单的完整状态（新建 / 编辑 / 复制三种模式共用）。 */
export interface FormState {
  name: string;
  protocol: ChannelProtocol;
  provider: ChannelProvider;
  native_base_url: string;
  api_key: string;
  models: string[];
  native_endpoints: ChannelEndpoint[];
  test_models: Partial<Record<ChannelEndpoint, string>>;
  model_mapping: Record<string, string | string[]>;
  /** 被关闭的映射对（迁移 041）：[from, to][] */
  model_mapping_disabled: string[][];
  priority: number;
  weight: number;
  timeout_secs: number;
  preset_revision: string | null;
  legacy_executor_override?: string;
  // Multi-key: extra API keys for load balancing
  extra_keys: ExtraKeyItem[];
  request_headers: RequestHeaderItem[];
  // 出站代理：跟随全局 / 强制直连 / 自定义代理
  proxy_mode: "global" | "direct" | "custom";
  proxy_url: string;
  /** 主 Key 是否参与负载均衡（config.api_key_enabled，缺省 = 启用）。 */
  mainKeyEnabled: boolean;
}

export interface RequestHeaderItem {
  id: string;
  name: string;
  value: string;
  enabled: boolean;
}

/** UI state for a single extra API key entry. */
export interface ExtraKeyItem {
  id: string;          // DB id for existing keys, temp id for new keys
  api_key: string;     // masked value from DB or raw input for new keys
  weight: number;
  enabled: boolean;
  isEditing: boolean;  // inline edit mode
  isRevealed: boolean; // show/hide full key value
  isExisting: boolean; // true if loaded from DB
  rawValue: string;    // unmasked value when revealed
}
