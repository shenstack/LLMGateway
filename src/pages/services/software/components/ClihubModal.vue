<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { Check, Package } from "lucide-vue-next";
import { softwareApi } from "../../../../lib/api";
import type { ClihubCatalog, ClihubEntry, SoftwareInstance } from "../../../../types";

// CLI-Hub（CLI-Anything 社区）目录弹窗：挂载即加载目录（hub 未安装时后端返回内置精选）
const emit = defineEmits<{
  close: [];
  "instances-updated": [instances: SoftwareInstance[]];
}>();

const hubCatalog = ref<ClihubCatalog | null>(null);
const hubLoading = ref(false);
const hubBusy = ref(""); // 正在安装/接入的 CLI 名
const hubNotice = ref<{ kind: "ok" | "err"; text: string } | null>(null);
const hubQuery = ref("");

// 目录原始条目（未过滤）
const rawEntries = computed<ClihubEntry[]>(() => hubCatalog.value?.entries ?? []);

// 标题右侧计数
const headMeta = computed(() =>
  hubLoading.value ? "加载中..." : hubCatalog.value ? `共 ${rawEntries.value.length} 个` : "",
);

// 按名称 / 描述 / 分类筛选（与原版一致：name 与 category 直接匹配小写查询串）
const filteredEntries = computed<ClihubEntry[]>(() => {
  const entries = rawEntries.value;
  const q = hubQuery.value.trim().toLowerCase();
  if (!q) return entries;
  return entries.filter(
    (e) =>
      e.name.includes(q) ||
      e.display_name.toLowerCase().includes(q) ||
      e.description.toLowerCase().includes(q) ||
      e.category.includes(q),
  );
});

onMounted(async () => {
  hubNotice.value = null;
  hubQuery.value = "";
  hubLoading.value = true;
  try {
    hubCatalog.value = await softwareApi.getClihubCatalog();
  } catch (e) {
    hubNotice.value = { kind: "err", text: String(e) };
  } finally {
    hubLoading.value = false;
  }
});

/** 安装社区 CLI（cli-hub install，耗时可能数分钟） */
async function installClihub(entry: ClihubEntry) {
  hubBusy.value = entry.name;
  hubNotice.value = null;
  try {
    await softwareApi.installClihubCli(entry.name);
    hubNotice.value = { kind: "ok", text: `${entry.display_name} 安装完成，正在接入...` };
    // 安装成功直接接入
    await softwareApi.createClihubInstance(entry.name);
    hubNotice.value = { kind: "ok", text: `${entry.display_name} 已接入，工具已暴露到 /mcp` };
    const [inst] = await Promise.all([softwareApi.getInstances()]);
    emit("instances-updated", inst);
    hubCatalog.value = await softwareApi.getClihubCatalog();
  } catch (e) {
    hubNotice.value = { kind: "err", text: String(e) };
  } finally {
    hubBusy.value = "";
  }
}

/** 已安装的 CLI 一键接入实例 */
async function connectClihub(entry: ClihubEntry) {
  hubBusy.value = entry.name;
  hubNotice.value = null;
  try {
    await softwareApi.createClihubInstance(entry.name);
    hubNotice.value = { kind: "ok", text: `${entry.display_name} 已接入，工具已暴露到 /mcp` };
    emit("instances-updated", await softwareApi.getInstances());
    hubCatalog.value = await softwareApi.getClihubCatalog();
  } catch (e) {
    hubNotice.value = { kind: "err", text: String(e) };
  } finally {
    hubBusy.value = "";
  }
}

function onEntryClick(e: ClihubEntry) {
  if (e.installed) void connectClihub(e);
  else void installClihub(e);
}

function entryBtnText(e: ClihubEntry): string {
  if (hubBusy.value === e.name) return e.installed ? "接入中..." : "安装中（可能数分钟）...";
  return e.installed ? "接入" : "安装并接入";
}
</script>

<template>
  <Teleport to="body">
    <div class="mask" @click="emit('close')">
      <div class="panel" @click.stop>
        <div class="head">
          <Package :size="18" class="head-icon" />
          <h2 class="title">CLI-Hub 社区 CLI</h2>
          <span class="head-meta">{{ headMeta }}</span>
        </div>
        <p class="lead">
          来自 CLI-Anything 社区的 agent 原生 CLI：接入后每个 CLI 暴露 help（探索命令）+ run（--json 执行）两个 MCP 工具。
        </p>

        <!-- 安装/接入结果提示 -->
        <div v-if="hubNotice" class="notice" :class="hubNotice.kind">
          <Check v-if="hubNotice.kind === 'ok'" :size="14" class="notice-icon" />
          <span class="notice-text">{{ hubNotice.text }}</span>
        </div>

        <!-- hub 未安装提示 -->
        <div v-if="hubCatalog && !hubCatalog.hub_available" class="hub-warn">
          未检测到 cli-hub 命令，以下为内置精选目录。先在终端执行
          <code class="inline-code">pip install cli-anything-hub</code>
          获取全部 103+ 条目与安装能力。
        </div>

        <!-- 筛选框（条目较多时才显示） -->
        <input
          v-if="rawEntries.length > 8"
          v-model="hubQuery"
          class="search-input"
          placeholder="按名称 / 描述 / 分类筛选，如 gimp、image、3d"
        />

        <div class="list">
          <div v-if="hubLoading" class="hint">正在加载社区目录...</div>
          <template v-if="!hubLoading">
            <div v-for="e in filteredEntries" :key="e.name" class="entry-row">
              <div class="entry-main">
                <div class="entry-title-row">
                  <span class="entry-name">{{ e.display_name }}</span>
                  <span class="badge">{{ e.category }}</span>
                  <span v-if="e.installed" class="badge installed">已安装</span>
                </div>
                <div class="entry-desc">
                  {{ e.description }}{{ e.requires ? '（依赖：' + e.requires + '）' : '' }}
                </div>
              </div>
              <button
                type="button"
                class="entry-btn"
                :class="{ installed: e.installed }"
                :disabled="hubBusy === e.name"
                @click="onEntryClick(e)"
              >
                {{ entryBtnText(e) }}
              </button>
            </div>
          </template>
          <div v-if="!hubLoading && rawEntries.length === 0" class="hint">目录为空</div>
        </div>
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
  background: rgba(15, 23, 42, 0.4);
  padding: 24px;
}
.panel {
  display: flex;
  max-height: 85vh;
  width: 100%;
  max-width: 672px;
  flex-direction: column;
  overflow: hidden;
  border-radius: 16px;
  background: var(--app-surface);
  padding: 24px;
  box-shadow: 0 20px 25px rgba(0, 0, 0, 0.12);
}
.head {
  margin-bottom: 4px;
  display: flex;
  align-items: center;
  gap: 8px;
}
.head-icon {
  color: var(--el-color-primary);
}
.title {
  margin: 0;
  font-size: 16px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.head-meta {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.lead {
  margin: 0 0 12px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.notice {
  margin-bottom: 12px;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  border-radius: 16px;
  border: 1px solid;
  padding: 8px 12px;
  font-size: 12px;
  &.ok {
    border-color: var(--el-color-success-light-5);
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
  }
  &.err {
    border-color: var(--el-color-danger-light-5);
    background: var(--el-color-danger-light-9);
    color: var(--el-color-danger);
  }
}
.notice-icon {
  margin-top: 2px;
  flex-shrink: 0;
}
.notice-text {
  min-width: 0;
  word-break: break-all;
}
.hub-warn {
  margin-bottom: 12px;
  border-radius: 16px;
  border: 1px solid var(--el-color-warning-light-5);
  background: var(--el-color-warning-light-9);
  padding: 8px 12px;
  font-size: 12px;
  color: var(--el-color-warning);
}
.inline-code {
  margin: 0 4px;
  border-radius: 4px;
  background: var(--app-surface);
  padding: 2px 4px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.search-input {
  margin-bottom: 12px;
  width: 100%;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 8px 12px;
  font-size: 14px;
  color: var(--el-text-color-primary);
  outline: none;
  &:focus {
    border-color: var(--el-color-primary-light-5);
  }
}
.list {
  min-height: 0;
  flex: 1;
  overflow-y: auto;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
}
.hint {
  padding: 32px;
  text-align: center;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.entry-row {
  display: flex;
  align-items: center;
  gap: 12px;
  border-bottom: 1px solid var(--el-border-color-extra-light);
  padding: 12px 16px;
  &:last-child {
    border-bottom: none;
  }
  &:hover {
    background: var(--el-fill-color-lighter);
  }
}
.entry-main {
  min-width: 0;
  flex: 1;
}
.entry-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.entry-name {
  font-size: 14px;
  color: var(--el-text-color-primary);
}
.badge {
  border-radius: 999px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 2px 6px;
  font-size: 10px;
  color: var(--el-text-color-secondary);
  &.installed {
    border-color: var(--el-color-success-light-5);
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
  }
}
.entry-desc {
  margin-top: 2px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 11px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}
.entry-btn {
  flex-shrink: 0;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 6px 12px;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-regular);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover:not(:disabled) {
    background: var(--el-fill-color-light);
  }
  &.installed {
    border-color: var(--el-color-primary-light-7);
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
    &:hover:not(:disabled) {
      background: var(--el-color-primary-light-8);
    }
  }
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}
</style>
