<script setup lang="ts">
import { ref, watch } from "vue";
import { ElMessageBox } from "element-plus";
import { Database, Settings as SettingsIcon, Loader2, Trash2 } from "lucide-vue-next";
import { kbApi, type KbIndexMeta, type KnowledgeBase } from "../../../../../lib/api";
import { listen } from "../../../../../lib/runtime";
import IndexStatusBadge from "../IndexStatusBadge.vue";

const props = defineProps<{ kb: KnowledgeBase }>();

const indexMeta = ref<KbIndexMeta | null>(null);
const loading = ref(true);
const building = ref(false);
const buildMsg = ref("");
const buildProgress = ref(0);

async function fetchIndex() {
  loading.value = true;
  try {
    const data = await kbApi.getIndexStatus(props.kb.id);
    indexMeta.value = data;
    // 与 DB 状态同步构建态
    if (data?.status === "building") building.value = true;
    else building.value = false;
  } catch (e) {
    console.error(e);
  } finally {
    loading.value = false;
  }
}

// 原版：挂载即拉取状态 + 订阅实时构建进度事件（随 kb.id 重建/清理）
watch(
  () => props.kb.id,
  (kbId, _old, onCleanup) => {
    void fetchIndex();
    let active = true;
    let unlisten: (() => void) | undefined;
    void listen<{ kb_id: string; status: string; message: string; progress?: number; current?: number; total?: number }>(
      "kb-index-progress",
      (event) => {
        if (!active) return;
        const payload = event.payload;
        if (payload.kb_id !== kbId) return;

        buildMsg.value = payload.message;

        if (payload.status === "ready") {
          building.value = false;
          buildProgress.value = 100;
          buildMsg.value = "";
          void fetchIndex();
        } else if (payload.status === "error") {
          building.value = false;
          buildProgress.value = 0;
          // 保留错误文案可见
        } else if (payload.status === "building") {
          building.value = true;
          buildProgress.value = payload.progress ?? 0;
        }
      },
    ).then((un) => {
      if (active) unlisten = un;
      else un();
    });

    onCleanup(() => {
      active = false;
      if (unlisten) unlisten();
    });
  },
  { immediate: true },
);

async function handleBuild() {
  building.value = true;
  buildProgress.value = 0;
  buildMsg.value = "正在构建 HNSW 向量索引…";
  try {
    await kbApi.buildIndex(props.kb.id);
    // 进度通过事件监听推送
  } catch (e) {
    building.value = false;
    buildMsg.value = "";
    alert(`构建失败: ${e}`);
  }
}

async function handleDrop() {
  try {
    await ElMessageBox.confirm(
      "确定删除索引？删除后需重新构建。",
      "确认删除",
      { type: "warning", confirmButtonText: "删除", cancelButtonText: "取消" },
    );
  } catch {
    return; // 用户取消
  }
  try {
    await kbApi.dropIndex(props.kb.id);
    await fetchIndex();
  } catch (e) {
    alert(`删除失败: ${e}`);
  }
}
</script>

<template>
  <!-- 加载中 -->
  <div v-if="loading" class="loading-box">
    <Loader2 :size="24" class="spin loading-icon" />
  </div>

  <div v-else class="index-grid">
    <!-- 索引状态 -->
    <section class="data-card">
      <div class="card-head">
        <Database :size="18" class="head-icon" />
        <h3 class="card-title">索引状态</h3>
      </div>
      <div v-if="indexMeta" class="status-body">
        <div class="meta-grid">
          <div class="meta-box">
            <div class="meta-label">索引类型</div>
            <div class="meta-value">{{ indexMeta.index_type || 'linear' }}</div>
          </div>
          <div class="meta-box">
            <div class="meta-label">状态</div>
            <div class="meta-value"><IndexStatusBadge :status="indexMeta.status" /></div>
          </div>
          <div class="meta-box">
            <div class="meta-label">Embedding 维度</div>
            <div class="meta-value">{{ indexMeta.embedding_dim || '未检测' }}</div>
          </div>
          <div class="meta-box">
            <div class="meta-label">切片数量</div>
            <div class="meta-value">{{ indexMeta.chunk_count }}</div>
          </div>
        </div>
        <div v-if="indexMeta.built_at" class="built-at">构建时间: {{ indexMeta.built_at }}</div>
      </div>
      <div v-else class="empty-meta">暂无索引信息</div>
    </section>

    <!-- 索引操作 -->
    <section class="data-card">
      <div class="card-head">
        <SettingsIcon :size="18" class="head-icon" />
        <h3 class="card-title">索引操作</h3>
      </div>
      <div class="action-body">
        <div v-if="building && buildMsg" class="build-box building">
          <div class="build-msg">
            <Loader2 :size="12" class="spin" />
            <span>{{ buildMsg }}</span>
          </div>
          <el-progress
            v-if="buildProgress >= 0 && buildProgress < 100"
            :percentage="Math.max(buildProgress, 3)"
            :show-text="false"
            :stroke-width="6"
            class="build-progress"
          />
        </div>
        <div v-if="!building && buildMsg" class="build-box failed">{{ buildMsg }}</div>

        <el-button type="primary" class="full-btn" :loading="building" :disabled="building" @click="handleBuild">
          <Database v-if="!building" :size="16" />
          {{ building ? '构建中...' : '构建索引' }}
        </el-button>

        <el-button
          class="full-btn danger-btn"
          :disabled="!indexMeta || indexMeta.status === 'none'"
          @click="handleDrop"
        >
          <Trash2 :size="16" />删除索引
        </el-button>

        <div class="hint-box">ℹ️ 使用 HNSW 图索引，平均查询复杂度 O(log n)。构建后自动用于检索加速。</div>
      </div>
    </section>
  </div>
</template>

<style scoped lang="scss">
.loading-box {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48px 0;
}
.loading-icon { color: var(--el-text-color-placeholder); }

.index-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  @media (min-width: 1024px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.data-card {
  min-width: 0;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 20px;
}
.card-head {
  margin-bottom: 16px;
  display: flex;
  align-items: center;
  gap: 8px;
}
.head-icon { color: var(--el-text-color-regular); }
.card-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.status-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.meta-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.meta-box {
  border-radius: 12px;
  background: var(--el-fill-color-light);
  padding: 12px;
}
.meta-label {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.meta-value {
  margin-top: 4px;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.built-at {
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}
.empty-meta {
  font-size: 14px;
  color: var(--el-text-color-secondary);
}

.action-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.build-box {
  border-radius: 8px;
  border: 1px solid;
  padding: 8px 12px;
  font-size: 12px;
  &.building {
    border-color: var(--el-color-primary-light-7);
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
  }
  &.failed {
    border-color: var(--el-color-danger-light-7);
    background: var(--el-color-danger-light-9);
    color: var(--el-color-danger);
  }
}
.build-msg {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}
.build-progress {
  :deep(.el-progress-bar__outer) { background: var(--el-color-primary-light-7); }
}
.full-btn {
  width: 100%;
  margin-left: 0;
  border-radius: 12px;
}
.danger-btn {
  border-color: var(--el-color-danger-light-5);
  color: var(--el-color-danger);
  &:hover:not(.is-disabled) {
    border-color: var(--el-color-danger-light-5);
    background: var(--el-color-danger-light-9);
    color: var(--el-color-danger);
  }
}
.hint-box {
  border-radius: 8px;
  border: 1px solid var(--el-color-primary-light-7);
  background: var(--el-color-primary-light-9);
  padding: 8px 12px;
  font-size: 12px;
  color: var(--el-color-primary);
}

.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
