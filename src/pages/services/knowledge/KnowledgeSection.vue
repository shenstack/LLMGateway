<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { ElMessageBox } from "element-plus";
import { kbApi, type KnowledgeBase } from "../../../lib/api";
import KbList from "./components/KbList.vue";
import KbDetail from "./components/KbDetail.vue";
import CreateKbModal from "./components/CreateKbModal.vue";
import type { KbTab } from "./components/kbTypes";

defineOptions({ name: "KnowledgeSection" });

const kbs = ref<KnowledgeBase[]>([]);
const selectedKbId = ref<string | null>(null);
const kbTab = ref<KbTab>("documents");
const loading = ref(false);
const showCreate = ref(false);
const error = ref<string | null>(null);

const selectedKb = computed(() =>
  selectedKbId.value ? kbs.value.find((kb) => kb.id === selectedKbId.value) ?? null : null,
);

// 本地变更计数（NEW-2 竞态守卫）：在途的列表请求返回后若期间发生过本地
// 原地更新（保存设置等），旧的服务器快照不得整体覆盖新状态；跳过本次
// 设置，下次 fetch 自愈。与 LogsPage 的请求序号守卫同族但语义不同：
// 这里防的是「旧响应覆盖本地新写入」，不是「旧响应覆盖新响应」。
let kbMutations = 0;

async function fetchKbs() {
  loading.value = true;
  const mutationsAtStart = kbMutations;
  try {
    const data = await kbApi.getAll();
    if (kbMutations === mutationsAtStart) kbs.value = data;
  } catch (e) {
    error.value = String(e);
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void fetchKbs();
});

function handleSelectKb(kb: KnowledgeBase) {
  selectedKbId.value = kb.id;
  kbTab.value = "documents";
}

function handleKbUpdated(updated: KnowledgeBase) {
  kbMutations += 1;
  kbs.value = kbs.value.map((kb) => (kb.id === updated.id ? updated : kb));
}

async function handleDelete(id: string) {
  try {
    await ElMessageBox.confirm(
      "确定删除此 RAG 知识库？所有文档和切片将一并删除。",
      "确认删除",
      { type: "warning", confirmButtonText: "删除", cancelButtonText: "取消" },
    );
  } catch {
    return; // 用户取消
  }
  try {
    await kbApi.delete(id);
    await fetchKbs();
    if (selectedKbId.value === id) selectedKbId.value = null;
  } catch (e) {
    error.value = String(e);
  }
}

// 列表视图：切换 RAG 启用状态
async function handleToggleStatus(kb: KnowledgeBase, newStatus: number) {
  try {
    await kbApi.update(kb.id, { status: newStatus });
    await fetchKbs();
  } catch (e) {
    error.value = String(e);
  }
}

// 列表视图：切换 MCP 暴露
async function handleToggleMcp(kb: KnowledgeBase, newMcp: number) {
  try {
    await kbApi.update(kb.id, { mcp_enabled: newMcp });
    await fetchKbs();
  } catch (e) {
    error.value = String(e);
  }
}

function handleBack() {
  selectedKbId.value = null;
  kbTab.value = "documents";
}

async function onCreated() {
  showCreate.value = false;
  await fetchKbs();
}
</script>

<template>
  <div class="kb-section">
    <!-- 错误横幅 -->
    <div v-if="error" class="error-banner" role="alert">
      <span>{{ error }}</span>
      <button type="button" class="error-close" aria-label="关闭提示" @click="error = null">✕</button>
    </div>

    <!-- 详情 / 列表 -->
    <KbDetail
      v-if="selectedKb"
      :kb="selectedKb"
      :tab="kbTab"
      @update:tab="(t) => (kbTab = t)"
      @back="handleBack"
      @refresh="fetchKbs"
      @updated="handleKbUpdated"
    />
    <KbList
      v-else
      :kbs="kbs"
      :loading="loading"
      @select="handleSelectKb"
      @delete="handleDelete"
      @create="showCreate = true"
      @toggle-status="handleToggleStatus"
      @toggle-mcp="handleToggleMcp"
    />

    <!-- 新建 RAG -->
    <CreateKbModal
      v-if="showCreate"
      @close="showCreate = false"
      @created="onCreated"
    />
  </div>
</template>

<style scoped lang="scss">
.kb-section {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.error-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border-radius: 12px;
  border: 1px solid var(--el-color-danger-light-5);
  background: var(--el-color-danger-light-9);
  padding: 16px;
  font-size: 14px;
  color: var(--el-color-danger);
}
.error-close {
  display: flex;
  flex-shrink: 0;
  border: none;
  background: none;
  padding: 2px;
  font-size: 14px;
  color: inherit;
  opacity: 0.7;
  cursor: pointer;
  &:hover { opacity: 1; }
}
</style>
