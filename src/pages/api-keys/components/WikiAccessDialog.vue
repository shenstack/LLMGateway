<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { X } from "lucide-vue-next";
import { wikiApi, apiKeyApi, type WikiProject } from "../../../lib/api";
import type { ApiKey } from "../../../types";

// Wiki 查询权限弹窗：MCP 只读查询授权（列表/页面/检索/问答/标签/图谱）。
const props = defineProps<{ apiKey: ApiKey }>();
const emit = defineEmits<{ close: [] }>();

const projects = ref<WikiProject[]>([]);
const selected = ref<string[]>([]);
const loading = ref(true);
const saving = ref(false);
const error = ref("");

function load() {
  let cancelled = false;
  Promise.all([wikiApi.getProjects(), apiKeyApi.getWikiAccess(props.apiKey.id)])
    .then(([list, ids]) => {
      if (!cancelled) {
        projects.value = list;
        selected.value = ids;
        loading.value = false;
      }
    })
    .catch((e) => {
      if (!cancelled) error.value = String(e);
    });
  return () => {
    cancelled = true;
  };
}

let cancel = load();
watch(
  () => props.apiKey.id,
  () => {
    cancel();
    cancel = load();
  },
);

// 弹窗期间锁定 body 滚动（项目刚性约定）。
let prevOverflow = "";
onMounted(() => {
  prevOverflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";
});
onBeforeUnmount(() => {
  document.body.style.overflow = prevOverflow;
});

async function save() {
  saving.value = true;
  error.value = "";
  try {
    await apiKeyApi.setWikiAccess(props.apiKey.id, selected.value);
    emit("close");
  } catch (e) {
    error.value = String(e);
  } finally {
    saving.value = false;
  }
}

function toggle(id: string, checked: boolean) {
  selected.value = checked ? [...selected.value, id] : selected.value.filter((v) => v !== id);
}
</script>

<template>
  <Teleport to="body">
    <div class="mask">
      <div class="panel" role="dialog" aria-modal="true" :aria-label="`Wiki 查询权限 · ${apiKey.name}`">
        <div class="head">
          <h2 class="title">Wiki 查询权限 · {{ apiKey.name }}</h2>
          <button type="button" class="close-btn" :disabled="saving" aria-label="关闭" @click="emit('close')">
            <X :size="18" />
          </button>
        </div>
        <p class="tip">新建密钥默认授权全部现有 Wiki 项目；新建 Wiki 项目默认授权全部已有密钥。可取消勾选并保存以撤销查询权限。</p>
        <p class="tip main">允许该 Key 通过 MCP 只读查询勾选的 Wiki 项目（列表/页面/检索/问答/标签/图谱）。未勾选即无权限；不能创建、修改或删除。MCP 还需开启该项目的 MCP 开关。</p>
        <div class="list">
          <p v-if="loading && !error" class="hint">正在加载…</p>
          <p v-else-if="projects.length === 0" class="hint">请先在“服务 → Wiki”创建项目。</p>
          <label v-for="p in projects" :key="p.id" class="item">
            <input
              type="checkbox"
              :checked="selected.includes(p.id)"
              :disabled="saving"
              @change="toggle(p.id, ($event.target as HTMLInputElement).checked)"
            />
            <span class="name">{{ p.name }}<span class="meta">{{ p.page_count }} 页</span></span>
          </label>
        </div>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <div class="actions">
          <el-button :disabled="saving" @click="emit('close')">取消</el-button>
          <el-button type="primary" :loading="saving" :disabled="loading" @click="save">
            {{ saving ? "保存中…" : "保存权限" }}
          </el-button>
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
  padding: 16px;
  background: rgba(0, 0, 0, 0.3);
}
.panel {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 512px;
  max-height: 90vh;
  overflow-y: auto;
  border-radius: 16px;
  background: var(--app-surface);
  padding: 24px;
  box-shadow: 0 20px 25px rgba(0, 0, 0, 0.1);
}
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}
.title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.close-btn {
  border: none;
  background: none;
  padding: 4px;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  &:hover { color: var(--el-text-color-primary); }
}
.tip {
  margin: 0 0 16px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
  &.main { font-size: 14px; }
}
.list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 288px;
  overflow-y: auto;
}
.hint {
  margin: 0;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.item {
  display: flex;
  align-items: center;
  gap: 12px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  padding: 12px;
  cursor: pointer;
  input { accent-color: var(--el-color-primary); flex-shrink: 0; }
}
.name {
  font-size: 14px;
  color: var(--el-text-color-primary);
}
.meta {
  margin-left: 8px;
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}
.error {
  margin: 12px 0 0;
  font-size: 14px;
  color: var(--el-color-danger);
}
.actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 20px;
}
</style>
