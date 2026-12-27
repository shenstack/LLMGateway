<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { Check, X, Key, AlertTriangle, ChevronDown, ChevronRight } from "lucide-vue-next";
import { apiKeyApi, channelApi, authApi } from "../../../lib/api";
import type { ApiKey, CreateApiKeyInput, Channel, AuthAccount } from "../../../types";
import { activeMappingFroms } from "../../../lib/modelMappings";
import { rulesFromKey, type Rule } from "./restriction";
import RestrictionSection from "./RestrictionSection.vue";

/** 密钥新建/编辑弹窗（编辑模式按 id 全量更新，空数组即清空限制）。 */
const props = defineProps<{ editKey?: ApiKey }>();
const emit = defineEmits<{ close: []; saved: [] }>();

const isEdit = computed(() => !!props.editKey);
const name = ref(props.editKey?.name ?? "");
const quotaLimit = ref(props.editKey?.quota_limit ?? -1);
const channels = ref<Channel[]>([]);
const authAccounts = ref<AuthAccount[]>([]);
const initialRules = rulesFromKey(props.editKey);
const whitelistRules = ref<Rule[]>(initialRules.wl);
const blacklistRules = ref<Rule[]>(initialRules.bl);
const customKeyOpen = ref(false);
const customKey = ref("");

onMounted(() => {
  Promise.all([channelApi.getAll().catch(() => []), authApi.accountsList().catch(() => [])]).then(
    ([chs, accts]) => {
      channels.value = chs as Channel[];
      authAccounts.value = accts as AuthAccount[];
    },
  );
});

const activeChannels = computed(() => channels.value.filter((c) => c.status === 1));
const activeAuthAccounts = computed(() => authAccounts.value.filter((a) => !a.disabled));

// 仅普通 API 渠道参与 allowed/denied_channels；Auth 账号按设计不受渠道限制。
const channelPickerOptions = computed(() => {
  const opts: Array<{ id: string; label: string; group: string; models: string[] }> = [];
  activeChannels.value.forEach((c) => {
    const models = [...c.models, ...activeMappingFroms(c.model_mapping, c.model_mapping_disabled)];
    opts.push({ id: c.id, label: c.name, group: "API 渠道", models: [...new Set(models)] });
  });
  return opts;
});

// 模型限制是全局的：既可作用于 API 渠道，也可作用于 Auth 账号。
const allModelOptions = computed(() => {
  const modelSet = new Set<string>();
  activeChannels.value.forEach((c) => {
    c.models.forEach((m) => modelSet.add(m));
    activeMappingFroms(c.model_mapping, c.model_mapping_disabled).forEach((m) => modelSet.add(m));
  });
  activeAuthAccounts.value.forEach((a) => {
    a.models.filter((m) => !m.unavailable).forEach((m) => modelSet.add(m.id));
    if (a.model_mapping) Object.keys(a.model_mapping).forEach((m) => modelSet.add(m));
  });
  return [...modelSet].map((m) => ({ id: m, label: m }));
});

function channelModels(id: string): string[] {
  return channelPickerOptions.value.find((c) => c.id === id)?.models ?? [];
}

const noRestriction = computed(() => whitelistRules.value.length === 0 && blacklistRules.value.length === 0);

async function handleSubmit() {
  const trimmedName = name.value.trim();
  const wlChannels = [...new Set(whitelistRules.value.filter((r) => r.channel).map((r) => r.channel!))];
  const wlModels = [...new Set(whitelistRules.value.filter((r) => r.model).map((r) => r.model!))];
  const blChannels = [...new Set(blacklistRules.value.filter((r) => r.channel).map((r) => r.channel!))];
  const blModels = [...new Set(blacklistRules.value.filter((r) => r.model).map((r) => r.model!))];
  if (isEdit.value && props.editKey) {
    // 编辑模式：全量更新（空数组即清空对应限制）。
    await apiKeyApi.update({
      id: props.editKey.id,
      name: trimmedName,
      quota_limit: quotaLimit.value,
      allowed_channels: wlChannels,
      allowed_models: wlModels,
      denied_channels: blChannels,
      denied_models: blModels,
    });
  } else {
    // 新建模式：仅传非空数组。
    const trimmedCustomKey = customKey.value.trim();
    const input: CreateApiKeyInput = {
      name: trimmedName,
      quota_limit: quotaLimit.value,
      ...(trimmedCustomKey ? { key: trimmedCustomKey } : {}),
      ...(wlChannels.length ? { allowed_channels: wlChannels } : {}),
      ...(wlModels.length ? { allowed_models: wlModels } : {}),
      ...(blChannels.length ? { denied_channels: blChannels } : {}),
      ...(blModels.length ? { denied_models: blModels } : {}),
    };
    await apiKeyApi.create(input);
  }
  emit("saved");
}

// 中文输入法组合期间的 Enter 不触发提交（原版行为）
function onFormKeydown(e: KeyboardEvent) {
  if (e.key === "Enter" && (e.isComposing || e.keyCode === 229)) e.preventDefault();
}
</script>

<template>
  <Teleport to="body">
    <div class="mask" @click="emit('close')">
      <div class="panel" @click.stop>
        <div class="head">
          <h2 class="title">{{ isEdit ? "编辑密钥" : "新建密钥" }}</h2>
          <button type="button" class="close-btn" aria-label="关闭" @click="emit('close')">
            <X :size="18" />
          </button>
        </div>

        <form class="body" @submit.prevent="handleSubmit" @keydown="onFormKeydown">
          <p v-if="!isEdit" class="tip">
            新建密钥默认拥有全部现有知识库的查询权限。创建后可在“知识库查询权限”中撤销授权；模型、渠道限制及额度仍生效。
          </p>

          <!-- 名称 + 配额 -->
          <div class="name-quota">
            <div class="grow">
              <span class="field-label">名称</span>
              <el-input v-model="name" placeholder="密钥名称" required />
            </div>
            <div class="quota">
              <span class="field-label">Token 配额 (-1 不限)</span>
              <el-input
                type="number"
                :model-value="quotaLimit"
                @update:model-value="(v) => (quotaLimit = parseInt(String(v)) || -1)"
              />
            </div>
          </div>

          <!-- 自定义密钥（可折叠） -->
          <div v-if="!isEdit" class="custom-key">
            <button
              type="button"
              class="custom-key-toggle"
              @click="customKeyOpen = !customKeyOpen"
            >
              <span class="custom-key-label">
                <Key :size="14" />
                自定义密钥
                <span class="optional-tag">可选</span>
              </span>
              <ChevronDown v-if="customKeyOpen" :size="16" />
              <ChevronRight v-else :size="16" />
            </button>
            <div v-if="customKeyOpen" class="custom-key-body">
              <div class="warn-box">
                <AlertTriangle :size="14" class="warn-icon" />
                <div class="warn-text">
                  <p class="warn-title">一般无需自定义密钥</p>
                  <p>系统会自动生成高强度的随机密钥，安全性更好。自定义密钥适用于：</p>
                  <ul>
                    <li>从其他网关/服务迁移，需保持密钥不变</li>
                    <li>对接已有固定密钥的第三方系统</li>
                    <li>测试或演示环境需要固定密钥</li>
                  </ul>
                </div>
              </div>
              <div>
                <span class="field-label small">密钥内容</span>
                <el-input
                  v-model="customKey"
                  placeholder="sk-waliapi-xxxxxxxxxxxx"
                  maxlength="128"
                  class="mono"
                />
                <p class="field-tip">仅支持字母、数字、连字符 (-) 和下划线 (_)，长度 8-128 位。</p>
              </div>
            </div>
          </div>

          <!-- 限制配置区 -->
          <div>
            <div class="restriction-head">
              <span class="field-label inline">访问限制</span>
              <span v-if="noRestriction" class="no-restriction-tag">未配置则不限制</span>
            </div>
            <p class="field-tip block">
              当前后端实际存储为 4 组独立数组：允许渠道、允许模型、拒绝渠道、拒绝模型。
            </p>
            <div class="sections">
              <RestrictionSection
                title="白名单"
                variant="whitelist"
                :rules="whitelistRules"
                :channel-options="channelPickerOptions"
                :all-model-options="allModelOptions"
                :channel-models="channelModels"
                @update="(rules) => (whitelistRules = rules)"
              />
              <RestrictionSection
                title="黑名单"
                variant="blacklist"
                :rules="blacklistRules"
                :channel-options="channelPickerOptions"
                :all-model-options="allModelOptions"
                :channel-models="channelModels"
                @update="(rules) => (blacklistRules = rules)"
              />
            </div>
          </div>

          <div class="actions">
            <el-button @click="emit('close')">取消</el-button>
            <el-button type="primary" native-type="submit">
              <Check :size="16" /> {{ isEdit ? "保存" : "创建" }}
            </el-button>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.mask {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(4px);
}
.panel {
  width: 100%;
  max-width: 672px;
  max-height: 90vh;
  overflow-y: auto;
  background: var(--app-surface);
  border-radius: 14px;
}
.head {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: var(--app-surface);
  border-bottom: 1px solid var(--el-border-color-lighter);
  padding: 16px 20px;
}
.title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.close-btn {
  border: none;
  background: none;
  border-radius: 8px;
  padding: 8px 12px;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  &:hover { background: var(--el-fill-color-light); }
}
.body {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: 20px;
}
.tip {
  margin: 0;
  font-size: 14px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}
.name-quota {
  display: flex;
  gap: 16px;
  .grow { flex: 1; min-width: 0; }
  .quota { width: 160px; flex-shrink: 0; }
}
.field-label {
  display: block;
  margin-bottom: 8px;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
  &.inline { margin-bottom: 0; }
  &.small {
    margin-bottom: 6px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
}
.field-tip {
  margin: 6px 0 0;
  font-size: 11px;
  line-height: 1.5;
  color: var(--el-text-color-secondary);
  &.block {
    display: block;
    margin: 0 0 12px;
    font-size: 12px;
  }
}

// 自定义密钥折叠区
.custom-key {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  overflow: hidden;
}
.custom-key-toggle {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  border: none;
  background: none;
  padding: 12px 16px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  transition: color 0.2s ease;
  &:hover { color: var(--el-text-color-primary); }
}
.custom-key-label {
  display: flex;
  align-items: center;
  gap: 8px;
}
.optional-tag {
  border-radius: 999px;
  background: var(--el-fill-color);
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 400;
}
.custom-key-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  border-top: 1px solid var(--el-border-color-lighter);
  padding: 16px;
}
.warn-box {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  border-radius: 12px;
  background: var(--el-color-warning-light-9);
  padding: 10px 12px;
  font-size: 12px;
}
.warn-icon {
  margin-top: 2px;
  flex-shrink: 0;
  color: var(--el-color-warning);
}
.warn-text {
  color: var(--el-color-warning);
  p { margin: 0; }
  .warn-title { font-weight: 500; }
  ul {
    margin: 4px 0 0;
    padding-left: 16px;
    list-style: disc;
    display: flex;
    flex-direction: column;
    gap: 2px;
    opacity: 0.9;
  }
}
.mono {
  :deep(.el-input__inner) { font-family: ui-monospace, monospace; }
}

// 限制配置
.restriction-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}
.no-restriction-tag {
  border-radius: 999px;
  background: var(--el-color-warning-light-9);
  padding: 2px 8px;
  font-size: 12px;
  color: var(--el-color-warning);
}
.sections {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 8px;
}
</style>
