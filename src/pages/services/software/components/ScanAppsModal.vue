<script setup lang="ts">
import { onMounted, ref } from "vue";
import { Check, ScanSearch } from "lucide-vue-next";
import { softwareApi } from "../../../../lib/api";
import type { CreateSoftwareInstanceInput, ScannedApp, SoftwareInstance } from "../../../../types";
import { defaultLaunchConfig } from "./softwareShared";

// 扫描本机软件弹窗：挂载即开始扫描，勾选后批量接入
const props = defineProps<{
  instances: SoftwareInstance[];
  reload: () => Promise<void>;
}>();

const emit = defineEmits<{
  close: [];
  "set-error": [message: string];
}>();

const scanning = ref(false);
const scanResults = ref<ScannedApp[]>([]);
const scanSelected = ref<Set<string>>(new Set());
const scanDone = ref<string[]>([]);

onMounted(async () => {
  emit("set-error", "");
  scanDone.value = [];
  scanning.value = true;
  scanResults.value = [];
  try {
    const apps = await softwareApi.scan();
    scanResults.value = apps;
    // 默认勾选命中预设的软件
    scanSelected.value = new Set(apps.filter((a) => a.suggestion).map((a) => a.name));
  } catch (e) {
    emit("set-error", String(e));
    emit("close");
  } finally {
    scanning.value = false;
  }
});

function toggleScanItem(name: string) {
  const next = new Set(scanSelected.value);
  if (next.has(name)) next.delete(name);
  else next.add(name);
  scanSelected.value = next;
}

function selectAll() {
  scanSelected.value = new Set(scanResults.value.map((a) => a.name));
}

/** 批量接入选中软件：已接入的同名实例跳过，失败计数后统一提示 */
async function importSelected() {
  emit("set-error", "");
  const picked = scanResults.value.filter((a) => scanSelected.value.has(a.name));
  const existing = new Set(props.instances.map((i) => i.name));
  const created: string[] = [];
  let failed = 0;
  for (const app of picked) {
    if (existing.has(app.name)) continue; // 已接入的跳过
    const suggestion = app.suggestion ?? {
      connector_id: "generic_cli",
      config: {} as Record<string, unknown>,
    };
    const config = app.suggestion ? app.suggestion.config : defaultLaunchConfig(app.name, app.path);
    const input: CreateSoftwareInstanceInput = {
      connector_id: suggestion.connector_id,
      name: app.name,
      config,
      mcp_enabled: true,
      approval_mode: "confirm_high_risk",
    };
    try {
      await softwareApi.create(input);
      created.push(app.name);
    } catch {
      failed += 1;
    }
  }
  scanDone.value = created;
  await props.reload();
  if (failed > 0) emit("set-error", `${failed} 个软件接入失败，可手动接入查看具体错误`);
}
</script>

<template>
  <Teleport to="body">
    <div class="mask">
      <div class="panel">
        <div class="head">
          <ScanSearch :size="18" class="head-icon" />
          <h2 class="title">扫描本机软件</h2>
          <span class="head-meta">
            {{ scanning ? '扫描中...' : '共 ' + scanResults.length + ' 个，已选 ' + scanSelected.size + ' 个' }}
          </span>
        </div>

        <div v-if="scanDone.length > 0" class="done-banner">
          <Check :size="14" />
          已接入：{{ scanDone.join("、") }}
        </div>

        <div class="list">
          <div v-if="scanning" class="hint">正在枚举本机软件...</div>
          <div v-if="!scanning && scanResults.length === 0" class="hint">未扫描到软件</div>
          <label v-for="app in scanResults" :key="app.path" class="app-row">
            <input
              type="checkbox"
              class="app-check"
              :checked="scanSelected.has(app.name)"
              @change="toggleScanItem(app.name)"
            />
            <div class="app-main">
              <div class="app-name-row">
                <span class="app-name">{{ app.name }}</span>
                <span v-if="app.suggestion" class="suggest-badge">{{ app.suggestion.connector_label }}</span>
              </div>
              <div class="app-hint" :title="app.path">
                {{ app.suggestion ? app.suggestion.hint : app.path }}
              </div>
            </div>
            <span class="app-source">{{ app.source }}</span>
          </label>
        </div>

        <div class="foot">
          <el-button size="small" @click="selectAll">全选</el-button>
          <div class="foot-right">
            <el-button @click="emit('close')">关闭</el-button>
            <el-button
              type="primary"
              :disabled="scanning || scanSelected.size === 0"
              @click="importSelected"
            >
              接入选中（{{ scanSelected.size }}）
            </el-button>
          </div>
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
  margin-bottom: 12px;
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
.done-banner {
  margin-bottom: 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  border-radius: 16px;
  border: 1px solid var(--el-color-success-light-5);
  background: var(--el-color-success-light-9);
  padding: 8px 12px;
  font-size: 12px;
  color: var(--el-color-success);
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
.app-row {
  display: flex;
  align-items: center;
  gap: 12px;
  border-bottom: 1px solid var(--el-border-color-extra-light);
  padding: 10px 16px;
  cursor: pointer;
  &:last-child {
    border-bottom: none;
  }
  &:hover {
    background: var(--el-fill-color-lighter);
  }
}
.app-check {
  height: 16px;
  width: 16px;
  accent-color: var(--el-color-primary);
  flex-shrink: 0;
}
.app-main {
  min-width: 0;
  flex: 1;
}
.app-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.app-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  color: var(--el-text-color-primary);
}
.suggest-badge {
  flex-shrink: 0;
  border-radius: 999px;
  border: 1px solid var(--el-color-primary-light-7);
  background: var(--el-color-primary-light-9);
  padding: 2px 6px;
  font-size: 10px;
  color: var(--el-color-primary);
}
.app-hint {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}
.app-source {
  flex-shrink: 0;
  font-size: 10px;
  color: var(--el-text-color-secondary);
}
.foot {
  margin-top: 16px;
  display: flex;
  justify-content: space-between;
}
.foot-right {
  display: flex;
  gap: 8px;
}
</style>
