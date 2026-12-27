<script setup lang="ts">
import { computed } from "vue";
import { Plus, Copy, Power, KeyRound, Trash2, Undo, Check, Loader2 } from "lucide-vue-next";
import type { Channel } from "../../../../types";
import type { ExtraKeyItem, FormState } from "./types";

// API Keys（负载均衡）：主 Key（#1，权重联动渠道权重）+ 额外 Keys 统一管理。
const props = defineProps<{
  form: FormState;
  editing: Channel | null;
  duplicate: boolean;
  clearKeyRequested: boolean;
  mainKeyEditing: boolean;
  mainKeyStatusLoading: boolean;
  extraKeyCopying: string | null;
  keyRequired: boolean;
  onKeyChange: (v: string) => void;
  onWeightChange: (v: number) => void;
  onEnterMainKeyEdit: () => void;
  onExitMainKeyEdit: () => void;
  onRequestClearKey: () => void;
  onUndoClearKey: () => void;
  onConfirmNewKey: () => void;
  onToggleMainKeyStatus: () => void;
  onCopyMainKey: () => void;
  onAddExtraKey: () => void;
  onRemoveExtraKey: (keyId: string) => void;
  onUpdateExtraKey: (
    keyId: string,
    field: "api_key" | "weight" | "enabled",
    value: string | number | boolean,
  ) => void;
  onToggleExtraKeyEdit: (keyId: string) => void;
  onToggleExtraKeyStatus: (keyId: string) => void;
  onCopyExtraKey: (k: ExtraKeyItem, idx: number) => void;
}>();

/** Key 省略展示：超长时显示【前4...后4】，短则全显。 */
function maskKey(key: string): string {
  if (!key) return "";
  if (key.length <= 10) return key;
  return `【${key.slice(0, 4)}...${key.slice(-4)}】`;
}

const mainKeyPlaceholder = computed(() => {
  if (props.editing && !props.duplicate) {
    return props.clearKeyRequested ? "将清除已保存的 Key" : "留空则不修改";
  }
  if (props.form.provider === "opencode") return "已自动填入公开令牌 public";
  if (props.form.provider === "kilo") return "无需 Key，留空即可";
  return props.keyRequired ? "sk-..." : "可留空（本地/自管 Ollama）";
});
</script>

<template>
  <div class="keys-section">
    <div class="keys-head">
      <span class="field-label">API Keys（负载均衡）</span>
      <el-button class="add-btn" @click="props.onAddExtraKey">
        <Plus :size="13" /> 添加 Key
      </el-button>
    </div>

    <div class="keys-list">
      <!-- 主 Key 行：#1，权重联动渠道权重；无删除（可启用/停用） -->
      <div class="key-card" :class="{ off: !props.form.mainKeyEnabled }">
        <div class="key-row">
          <span class="key-idx">#1</span>
          <span class="badge main">主</span>

          <!-- 主 Key 显示（编辑态缩略展示 + 复制；点钥匙进入输入模式看真实值） -->
          <code
            v-if="props.editing && !props.clearKeyRequested && !props.mainKeyEditing"
            class="key-code"
          >
            {{ props.form.api_key.trim() !== "" ? maskKey(props.form.api_key) : "未设置" }}
          </code>
          <el-input
            v-if="!props.editing || props.clearKeyRequested || props.mainKeyEditing"
            :model-value="props.form.api_key"
            class="key-input mono"
            :placeholder="mainKeyPlaceholder"
            autocomplete="off"
            spellcheck="false"
            @update:model-value="(v) => props.onKeyChange(String(v))"
          />

          <!-- 复制 -->
          <button
            v-if="props.editing && !props.duplicate && !props.clearKeyRequested && !props.mainKeyEditing"
            type="button"
            class="icon-btn bordered"
            title="复制"
            @click="props.onCopyMainKey"
          >
            <Copy :size="14" />
          </button>

          <!-- 主 Key 权重：与渠道权重联动 -->
          <el-input
            type="number"
            :model-value="props.form.weight"
            :min="1"
            :max="100"
            class="weight-input"
            title="主 Key 权重（联动渠道权重）"
            @update:model-value="(v) => props.onWeightChange(parseInt(String(v)) || 1)"
          />

          <!-- 主 Key 启用/停用（编辑态；立即持久化，停用后不参与负载均衡） -->
          <button
            v-if="props.editing && !props.duplicate"
            type="button"
            class="icon-btn"
            :class="props.form.mainKeyEnabled ? 'on' : ''"
            :disabled="props.mainKeyStatusLoading"
            :title="props.form.mainKeyEnabled ? '停用主 Key（不参与负载均衡）' : '启用主 Key'"
            @click="props.onToggleMainKeyStatus"
          >
            <Loader2 v-if="props.mainKeyStatusLoading" :size="14" class="spin" />
            <Power v-else :size="14" />
          </button>

          <!-- 钥匙编辑 / 确认编辑 -->
          <button
            v-if="props.editing && !props.clearKeyRequested && !props.mainKeyEditing"
            type="button"
            class="icon-btn bordered"
            title="编辑查看"
            @click="props.onEnterMainKeyEdit"
          >
            <KeyRound :size="14" />
          </button>
          <button
            v-if="props.editing && props.mainKeyEditing && !props.clearKeyRequested"
            type="button"
            class="icon-btn bordered"
            title="确认"
            @click="props.onExitMainKeyEdit"
          >
            <Check :size="14" />
          </button>

          <!-- 清除 / 确认新输入 / 撤销 -->
          <button
            v-if="props.editing && !props.mainKeyEditing && !props.clearKeyRequested"
            type="button"
            class="icon-btn bordered"
            title="清除已保存的 API Key"
            @click="props.onRequestClearKey"
          >
            <Trash2 :size="14" />
          </button>
          <button
            v-if="props.editing && props.clearKeyRequested && props.form.api_key.trim() !== ''"
            type="button"
            class="icon-btn bordered"
            title="确认新输入的 Key"
            @click="props.onConfirmNewKey"
          >
            <Check :size="14" />
          </button>
          <button
            v-if="props.editing && props.clearKeyRequested"
            type="button"
            class="icon-btn bordered"
            title="撤销清除，保留原 Key"
            @click="props.onUndoClearKey"
          >
            <Undo :size="14" />
          </button>
        </div>

        <p v-if="props.form.protocol === 'ollama'" class="key-tip">
          Ollama 本地默认无 API Key，可留空；远程反向代理可填写。
        </p>
        <p v-if="props.form.provider === 'opencode'" class="key-tip">
          OpenCode 免费车道无需注册，主 Key 已自动填入公开令牌 public。
        </p>
        <p v-if="props.form.provider === 'kilo'" class="key-tip">
          Kilo 免费池免 Key 免登录，API Key 留空即可；上游可能记录请求内容，请勿发送敏感信息。
        </p>
        <p
          v-if="!props.keyRequired && props.form.protocol !== 'ollama' && props.form.provider !== 'kilo'"
          class="key-tip"
        >
          该提供商为可选鉴权（如 Ollama 接口），API Key 可留空。
        </p>
      </div>

      <!-- 额外 Key 行 -->
      <div
        v-for="(k, idx) in props.form.extra_keys"
        :key="k.id"
        class="key-card"
        :class="{ off: !k.enabled }"
      >
        <div class="key-row">
          <span class="key-idx">#{{ idx + 2 }}</span>
          <span class="badge">从</span>

          <!-- Key 输入/显示 -->
          <el-input
            v-if="k.isEditing"
            :model-value="k.api_key"
            class="key-input mono"
            placeholder="sk-..."
            autocomplete="off"
            spellcheck="false"
            @update:model-value="(v) => props.onUpdateExtraKey(k.id, 'api_key', String(v))"
          />
          <code v-else class="key-code">{{ maskKey(k.api_key) }}</code>

          <!-- 复制：已存在 Key 从后端取全量明文，新 Key 直接用本地原始值 -->
          <button
            v-if="!k.isEditing"
            type="button"
            class="icon-btn bordered"
            title="复制"
            @click="props.onCopyExtraKey(k, idx)"
          >
            <Loader2 v-if="props.extraKeyCopying === k.id" :size="14" class="spin" />
            <Copy v-else :size="14" />
          </button>

          <!-- 权重 -->
          <el-input
            type="number"
            :model-value="k.weight"
            :min="1"
            :max="100"
            class="weight-input"
            title="权重"
            @update:model-value="(v) => props.onUpdateExtraKey(k.id, 'weight', parseInt(String(v)) || 1)"
          />

          <!-- 启用/禁用：已存在 Key 立即持久化；新 Key 仅本地切换，随表单保存生效 -->
          <button
            type="button"
            class="icon-btn"
            :class="k.enabled ? 'on' : ''"
            :title="k.enabled ? '禁用' : '启用'"
            @click="
              k.isExisting
                ? props.onToggleExtraKeyStatus(k.id)
                : props.onUpdateExtraKey(k.id, 'enabled', !k.enabled)
            "
          >
            <Power :size="14" />
          </button>

          <!-- 编辑 / 确认 -->
          <button
            v-if="k.isEditing"
            type="button"
            class="icon-btn bordered"
            title="确认"
            @click="props.onToggleExtraKeyEdit(k.id)"
          >
            <Check :size="14" />
          </button>
          <button
            v-else
            type="button"
            class="icon-btn bordered"
            title="编辑"
            @click="props.onToggleExtraKeyEdit(k.id)"
          >
            <KeyRound :size="14" />
          </button>

          <!-- 删除 -->
          <button
            type="button"
            class="icon-btn bordered danger"
            title="删除"
            @click="props.onRemoveExtraKey(k.id)"
          >
            <Trash2 :size="14" />
          </button>
        </div>
      </div>

      <p class="keys-hint">
        💡 主 Key（#1）+ 额外 Keys 共同参与负载均衡，按权重随机选择。可点击 ⏻ 停用任一 Key，停用后不参与调度；失效 Key 自动降级，请求转发至其他可用 Key。
      </p>
    </div>
  </div>
</template>

<style scoped lang="scss">
.keys-section {
  margin-top: 16px;
}
.keys-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}
.field-label {
  display: block;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.add-btn { flex-shrink: 0; }
.keys-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.key-card {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 12px 14px;
  transition: opacity 0.15s ease;
  &.off { opacity: 0.6; }
}
.key-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.key-idx {
  width: 24px;
  flex-shrink: 0;
  font-family: ui-monospace, monospace;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.badge {
  flex-shrink: 0;
  border-radius: 6px;
  background: var(--el-fill-color);
  padding: 2px 6px;
  font-size: 11px;
  font-weight: 600;
  color: var(--el-text-color-secondary);
  &.main {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
  }
}
.key-code {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 8px 12px;
  font-family: ui-monospace, monospace;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}
.key-input {
  min-width: 0;
  flex: 1;
}
.mono {
  :deep(.el-input__inner) { font-family: ui-monospace, monospace; }
}
.weight-input {
  width: 64px;
  flex-shrink: 0;
  :deep(.el-input__inner) {
    padding: 0 6px;
    text-align: center;
  }
}
.icon-btn {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border: none;
  background: none;
  border-radius: 8px;
  padding: 6px;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  transition: color 0.15s ease, background-color 0.15s ease;
  &:hover:not(:disabled) {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-primary);
  }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
  &.on { color: var(--el-color-success); }
  &.danger:hover:not(:disabled) { color: var(--el-color-danger); }
  &.bordered {
    border: 1px solid var(--el-border-color-lighter);
    background: var(--app-surface);
  }
}
.key-tip {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.keys-hint {
  margin: 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
