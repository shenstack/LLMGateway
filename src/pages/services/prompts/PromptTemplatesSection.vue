<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { ArrowLeftRight, FileText, Loader2, Plus, Save } from "lucide-vue-next";
import { promptTemplateApi } from "../../../lib/api";
import type { PromptTemplate } from "../../../types";

/** Prompt 模板管理（C-07）：按 key 分组列版本、编辑新建版本、一键激活/回滚。
 *  种子 = 源码字面量 v1；激活新版本立即生效，回滚 v1 同理；占位符非法拒绝激活。
 *  作为「服务」页下的一个区块嵌入，与 RAG / Wiki / MCP 并列。 */
const templates = ref<PromptTemplate[]>([]);
const loading = ref(true);
const error = ref<string | null>(null);
const notice = ref<string | null>(null);
const editingKey = ref<string | null>(null);
const draft = ref("");

async function refresh() {
  loading.value = true;
  error.value = null;
  try {
    templates.value = await promptTemplateApi.list();
  } catch (e) {
    error.value = String(e);
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void refresh();
});

const grouped = computed(() => {
  const map = new Map<string, PromptTemplate[]>();
  for (const t of templates.value) {
    const list = map.get(t.template_key) ?? [];
    list.push(t);
    map.set(t.template_key, list);
  }
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
});

function activeOf(key: string) {
  return grouped.value.find(([k]) => k === key)?.[1].find((t) => t.active);
}

function startEdit(key: string) {
  editingKey.value = key;
  draft.value = activeOf(key)?.content ?? "";
  notice.value = null;
}

async function saveNewVersion(key: string) {
  notice.value = null;
  error.value = null;
  try {
    const version = await promptTemplateApi.create(key, draft.value);
    notice.value = `已保存 ${key} v${version}（未激活，预览确认后一键激活）`;
    editingKey.value = null;
    await refresh();
  } catch (e) {
    error.value = String(e);
  }
}

async function activate(key: string, version: number) {
  notice.value = null;
  error.value = null;
  try {
    await promptTemplateApi.activate(key, version);
    notice.value = `已激活 ${key} v${version}，立即生效`;
    await refresh();
  } catch (e) {
    error.value = String(e);
  }
}
</script>

<template>
  <div v-if="loading && templates.length === 0" class="empty-loading">
    <Loader2 :size="32" class="spin" />
  </div>
  <div v-else class="prompts-section">
    <!-- 说明卡片 -->
    <div class="card intro-card">
      <div class="intro-icon"><FileText :size="22" /></div>
      <div class="intro-main">
        <h3 class="intro-title">Prompt 模板版本化</h3>
        <p class="intro-desc">
          RAG 问答与深度研究的系统提示词版本化管理：编辑保存生成新版本，一键激活/回滚立即生效；
          升级时自动以源码字面量种子 v1（行为逐字节不变）；含非法占位符的模板会被拒绝。
        </p>
      </div>
    </div>

    <div v-if="error" class="banner error">
      <span>{{ error }}</span>
      <button type="button" class="banner-x" aria-label="关闭错误提示" @click="error = null">✕</button>
    </div>
    <div v-if="notice" class="banner success">
      <span>{{ notice }}</span>
      <button type="button" class="banner-x" aria-label="关闭提示" @click="notice = null">✕</button>
    </div>

    <div v-if="grouped.length === 0" class="empty-state">
      <FileText :size="48" class="empty-icon" />
      <p class="empty-text">暂无 Prompt 模板</p>
    </div>

    <div v-else class="groups">
      <div v-for="[key, versions] in grouped" :key="key" class="card group-card">
        <div class="group-head">
          <div class="group-left">
            <div class="group-icon"><FileText :size="16" /></div>
            <div>
              <div class="group-key">{{ key }}</div>
              <div class="group-meta">
                当前激活 v{{ versions.find((v) => v.active)?.version ?? "-" }} · 共 {{ versions.length }} 个版本
              </div>
            </div>
          </div>
          <el-button @click="editingKey === key ? (editingKey = null) : startEdit(key)">
            <Plus :size="14" />
            {{ editingKey === key ? "取消编辑" : "编辑新版本" }}
          </el-button>
        </div>

        <div v-if="editingKey === key" class="edit-area">
          <el-input v-model="draft" type="textarea" :rows="10" class="mono" />
          <div class="edit-actions">
            <el-button type="primary" @click="saveNewVersion(key)">
              <Save :size="14" /> 保存为新版本
            </el-button>
            <span class="edit-hint">保存仅校验占位符；激活后才切换生效</span>
          </div>
        </div>

        <div class="versions">
          <div v-for="v in versions" :key="v.id" class="version-row" :class="{ active: v.active }">
            <div class="version-main">
              <div class="version-head">
                <span class="version-num">v{{ v.version }}</span>
                <span v-if="v.active" class="active-pill">激活中</span>
                <span class="version-time">{{ v.created_at }}</span>
              </div>
              <pre class="version-content">{{ v.content }}</pre>
            </div>
            <el-button v-if="!v.active" class="activate-btn" @click="activate(key, v.version)">
              <ArrowLeftRight :size="14" />
              {{ v.version === 1 ? "回滚到此版本" : "激活此版本" }}
            </el-button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.empty-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 48px 24px;
  color: var(--el-text-color-secondary);
}
.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

.prompts-section {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.card {
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 16px;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
}
.intro-card {
  display: flex;
  align-items: flex-start;
  gap: 16px;
}
.intro-icon {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 16px;
  background: linear-gradient(135deg, var(--el-color-primary), #4f46e5);
  padding: 12px;
  color: #fff;
  box-shadow: 0 8px 20px rgba(47, 111, 237, 0.2);
}
.intro-main { flex: 1; }
.intro-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.intro-desc {
  margin: 4px 0 0;
  font-size: 14px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}

.banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  border-radius: 12px;
  border: 1px solid;
  padding: 14px 16px;
  font-size: 14px;
  &.error {
    border-color: var(--el-color-danger-light-5);
    background: var(--el-color-danger-light-9);
    color: var(--el-color-danger);
  }
  &.success {
    border-color: var(--el-color-success-light-5);
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
  }
}
.banner-x {
  border: none;
  background: none;
  padding: 2px 6px;
  cursor: pointer;
  color: inherit;
  opacity: 0.7;
  &:hover { opacity: 1; }
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 48px 24px;
}
.empty-icon { color: var(--el-text-color-placeholder); }
.empty-text {
  margin: 0;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}

.groups {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.group-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 12px;
}
.group-left {
  display: flex;
  align-items: center;
  gap: 12px;
}
.group-icon {
  display: flex;
  height: 36px;
  width: 36px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}
.group-key {
  font-family: ui-monospace, monospace;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.group-meta {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.edit-area { margin-bottom: 16px; }
.mono {
  :deep(.el-textarea__inner) {
    font-family: ui-monospace, monospace;
    font-size: 12px;
  }
}
.edit-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}
.edit-hint {
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}

.versions {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.version-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 8px 12px;
  &.active {
    border-color: var(--el-color-success-light-5);
    background: var(--el-color-success-light-9);
  }
}
.version-main {
  min-width: 0;
  flex: 1;
}
.version-head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}
.version-num {
  font-family: ui-monospace, monospace;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.active-pill {
  border-radius: 999px;
  background: var(--el-color-success-light-9);
  padding: 2px 8px;
  font-size: 10px;
  font-weight: 500;
  color: var(--el-color-success);
}
.version-time { color: var(--el-text-color-placeholder); }
.version-content {
  margin: 4px 0 0;
  max-height: 96px;
  overflow-y: auto;
  white-space: pre-wrap;
  word-break: break-all;
  font-family: ui-monospace, monospace;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.activate-btn { flex-shrink: 0; }
</style>
