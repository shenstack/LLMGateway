<script setup lang="ts">
import { computed, ref } from "vue";
import type { Component } from "vue";
import { importExportApi, type ImportResult, type ScannedSource } from "../lib/api";
import { isWebRuntime, pickFileAsText } from "../lib/web";
import { isTauriRuntime } from "../lib/runtime";
import { X, Upload, FileJson, ScanLine, Check, AlertCircle, Loader2, ChevronDown, ChevronRight } from "lucide-vue-next";

type ImportMode = "menu" | "walicode" | "waliapi" | "scan";

const emit = defineEmits<{ close: []; imported: [] }>();

/** 桌面端走原生文件对话框；Web 版用浏览器文件选择器读取内容。 */
const pickImportContent = (): Promise<string | null> =>
  isWebRuntime() ? pickFileAsText(".json,application/json") : importExportApi.pickImportFile();

const SOURCE_ICONS: Record<string, string> = {
  "claude-code": "🤖",
  codex: "📦",
  cursor: "🖱️",
  "openai-cli": "🟢",
};

const mode = ref<ImportMode>("menu");
const loading = ref(false);
const scanning = ref(false);
const result = ref<ImportResult | null>(null);
const error = ref<string | null>(null);
const scannedSources = ref<ScannedSource[]>([]);
const selectedSources = ref(new Set<number>());
const expandedSources = ref(new Set<number>());

const title = computed(() => {
  switch (mode.value) {
    case "menu":
      return "导入渠道";
    case "walicode":
      return "导入 WaLiCode 备份";
    case "waliapi":
      return "导入 WaLiAPI 导出文件";
    case "scan":
      return isTauriRuntime() ? "扫描本地 AI 配置" : "扫描服务器 AI 配置";
  }
});

// 菜单选项（icon 为图标组件；进入 scan 模式时顺带触发扫描）
const menuOptions: Array<{ mode: ImportMode; icon: Component; title: string; desc: string }> = [
  {
    mode: "waliapi",
    icon: Upload,
    title: "导入 WaLiAPI 导出文件",
    desc: "从其他 WaLiAPI 实例导出的 JSON 文件导入渠道",
  },
  {
    mode: "scan",
    icon: ScanLine,
    title: isTauriRuntime() ? "扫描本地 AI 配置" : "扫描服务器 AI 配置",
    desc: `自动扫描 Claude Code、Codex、Cursor 等${isTauriRuntime() ? "本地" : "服务器挂载目录中的"}配置并导入`,
  },
  {
    mode: "walicode",
    icon: FileJson,
    title: "导入 WaLiCode 备份",
    desc: "从 walicode-full-backup.json 导入所有 AI 供应商配置",
  },
];

function enterMode(next: ImportMode) {
  mode.value = next;
  result.value = null;
  error.value = null;
}

function chooseMode(next: ImportMode) {
  enterMode(next);
  if (next === "scan") void handleScan();
}

async function importByKind(kind: "walicode" | "waliapi") {
  loading.value = true;
  error.value = null;
  try {
    const content = await pickImportContent();
    if (!content) {
      loading.value = false;
      return;
    }
    const res =
      kind === "walicode"
        ? await importExportApi.importWalicodeBackup(content)
        : await importExportApi.importWaliapiExport(content);
    result.value = res;
    if (res.imported > 0) emit("imported");
  } catch (e: any) {
    error.value = String(e);
  }
  loading.value = false;
}

async function handleScan() {
  scanning.value = true;
  error.value = null;
  try {
    const res = await importExportApi.scanLocalAiConfigs();
    scannedSources.value = res.sources;
    selectedSources.value = new Set(res.sources.map((_, i) => i));
    expandedSources.value = new Set();
  } catch (e: any) {
    error.value = String(e);
  }
  scanning.value = false;
}

async function handleImportScanned() {
  loading.value = true;
  error.value = null;
  try {
    const selected = scannedSources.value.filter((_, i) => selectedSources.value.has(i));
    if (selected.length === 0) {
      error.value = "请至少选择一个要导入的配置";
      loading.value = false;
      return;
    }
    const res = await importExportApi.importScannedSources(selected);
    result.value = res;
    if (res.imported > 0) emit("imported");
  } catch (e: any) {
    error.value = String(e);
  }
  loading.value = false;
}

function toggleSource(idx: number) {
  const next = new Set(selectedSources.value);
  if (next.has(idx)) next.delete(idx);
  else next.add(idx);
  selectedSources.value = next;
}

function toggleExpanded(idx: number) {
  const next = new Set(expandedSources.value);
  if (next.has(idx)) next.delete(idx);
  else next.add(idx);
  expandedSources.value = next;
}

function toggleAll() {
  selectedSources.value =
    selectedSources.value.size === scannedSources.value.length
      ? new Set<number>()
      : new Set(scannedSources.value.map((_, i) => i));
}

function backFromScan() {
  mode.value = "menu";
  scannedSources.value = [];
  result.value = null;
}
</script>

<template>
  <Teleport to="body">
    <div class="mask" @click="emit('close')">
      <div class="panel" @click.stop>
        <!-- 头部 -->
        <div class="head">
          <h2 class="title">{{ title }}</h2>
          <button type="button" class="close-btn" aria-label="关闭" @click="emit('close')">
            <X :size="18" />
          </button>
        </div>

        <div class="body">
          <!-- 错误 -->
          <div v-if="error" class="banner error-banner">
            <AlertCircle :size="16" class="banner-icon" />
            <span>{{ error }}</span>
          </div>

          <!-- 结果 -->
          <div v-if="result" class="banner success-banner">
            <Check :size="16" class="banner-icon" />
            <div>
              <span v-if="result.imported === -1">导出成功！文件已保存。</span>
              <template v-else>
                <div>导入完成：成功 {{ result.imported }} 个，跳过 {{ result.skipped }} 个</div>
                <div v-if="result.errors.length > 0" class="banner-detail">
                  {{ result.errors.length }} 个错误：{{ result.errors.join("; ") }}
                </div>
              </template>
            </div>
          </div>

          <!-- 菜单 -->
          <template v-if="mode === 'menu'">
            <p class="menu-hint">选择导入来源</p>
            <div class="menu-list">
              <button
                v-for="opt in menuOptions"
                :key="opt.mode"
                type="button"
                class="option-card"
                @click="chooseMode(opt.mode)"
              >
                <span class="option-icon"><component :is="opt.icon" :size="20" /></span>
                <span class="option-text">
                  <span class="option-title">{{ opt.title }}</span>
                  <span class="option-desc">{{ opt.desc }}</span>
                </span>
                <ChevronRight :size="18" class="option-arrow" />
              </button>
            </div>
          </template>

          <!-- Walicode -->
          <template v-else-if="mode === 'walicode'">
            <div class="info-card">
              <p class="info-title">WaLiCode 备份导入说明</p>
              <ul class="info-list">
                <li>• 支持 walicode-full-backup.json 格式</li>
                <li>• 将导入 aiSettings 中的主供应商和所有自定义供应商</li>
                <li>• 已存在的同名渠道将被跳过</li>
                <li>• API Key 为空的远程渠道将被跳过</li>
              </ul>
            </div>
            <button type="button" class="btn btn-primary" :disabled="loading" @click="importByKind('walicode')">
              <Loader2 v-if="loading" :size="16" class="spin" />
              <Upload v-else :size="16" />
              选择文件并导入
            </button>
            <button type="button" class="btn btn-secondary" @click="mode = 'menu'">返回</button>
          </template>

          <!-- Waliapi -->
          <template v-else-if="mode === 'waliapi'">
            <div class="info-card">
              <p class="info-title">WaLiAPI 导出文件导入说明</p>
              <ul class="info-list">
                <li>• 支持其他 WaLiAPI 实例导出的 JSON 文件</li>
                <li>• 包含渠道类型、模型列表、API Key 等完整信息</li>
                <li>• 已存在的同名渠道将被跳过</li>
              </ul>
            </div>
            <button type="button" class="btn btn-primary" :disabled="loading" @click="importByKind('waliapi')">
              <Loader2 v-if="loading" :size="16" class="spin" />
              <Upload v-else :size="16" />
              选择文件并导入
            </button>
            <button type="button" class="btn btn-secondary" @click="mode = 'menu'">返回</button>
          </template>

          <!-- Scan -->
          <template v-else>
            <div class="info-card">
              <p class="info-title">{{ isTauriRuntime() ? "扫描本地 AI 配置" : "扫描 Linux 服务器 AI 配置" }}</p>
              <p class="info-sub">自动扫描以下位置的配置文件：</p>
              <ul class="info-list">
                <li>• Claude Code: ~/.claude/settings.json</li>
                <li>• Codex CLI: ~/.codex/config.toml 或 config.json</li>
                <li>• Cursor: ~/Library/.../Cursor/User/settings.json</li>
                <li>• OpenAI CLI: ~/.openai/config.json</li>
              </ul>
            </div>

            <div v-if="scanning" class="scan-loading">
              <Loader2 :size="24" class="spin" />
              <span>正在扫描...</span>
            </div>
            <template v-else-if="scannedSources.length > 0">
              <div class="scan-list">
                <div class="scan-head">
                  <span class="scan-count">发现 {{ scannedSources.length }} 个配置</span>
                  <button type="button" class="select-all-btn" @click="toggleAll">
                    {{ selectedSources.size === scannedSources.length ? "取消全选" : "全选" }}
                  </button>
                </div>
                <div
                  v-for="(src, idx) in scannedSources"
                  :key="idx"
                  class="source-card"
                  :class="{ selected: selectedSources.has(idx) }"
                >
                  <div class="source-row">
                    <button
                      type="button"
                      class="checkbox"
                      :class="{ checked: selectedSources.has(idx) }"
                      @click="toggleSource(idx)"
                    >
                      <Check v-if="selectedSources.has(idx)" :size="12" />
                    </button>
                    <span class="source-emoji">{{ SOURCE_ICONS[src.source] || "🔌" }}</span>
                    <div class="source-info">
                      <div class="source-name">{{ src.name }}</div>
                      <div class="source-url">{{ src.base_url }}</div>
                    </div>
                    <button type="button" class="expand-btn" @click="toggleExpanded(idx)">
                      <ChevronDown v-if="expandedSources.has(idx)" :size="16" />
                      <ChevronRight v-else :size="16" />
                    </button>
                  </div>
                  <div v-if="expandedSources.has(idx)" class="source-detail">
                    <div class="detail-row"><span class="detail-label">来源:</span><span class="mono">{{ src.source }}</span></div>
                    <div class="detail-row"><span class="detail-label">API Key:</span><span class="mono">{{ src.api_key.slice(0, 8) }}...{{ src.api_key.slice(-4) }}</span></div>
                    <div class="detail-row"><span class="detail-label">模型:</span><span class="mono">{{ src.models.join(", ") || "(无)" }}</span></div>
                    <div class="detail-row"><span class="detail-label">格式:</span><span class="mono">{{ src.api_format }}</span></div>
                  </div>
                </div>
              </div>
              <button
                type="button"
                class="btn btn-primary"
                :disabled="loading || selectedSources.size === 0"
                @click="handleImportScanned"
              >
                <Loader2 v-if="loading" :size="16" class="spin" />
                <Upload v-else :size="16" />
                导入选中的 {{ selectedSources.size }} 个配置
              </button>
            </template>
            <div v-else-if="!result" class="scan-empty">未发现任何本地 AI 配置文件</div>

            <button type="button" class="btn btn-secondary" @click="backFromScan">返回</button>
          </template>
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
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(4px);
}
.panel {
  width: 100%;
  max-width: 672px;
  max-height: 92vh;
  overflow: auto;
  background: var(--app-surface);
  border-radius: 28px;
}
.head {
  position: sticky;
  top: 0;
  z-index: 20;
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
  transition: background-color 0.2s ease;
  &:hover { background: var(--el-fill-color-light); }
}
.body {
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

// 提示条（错误 / 结果）
.banner {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  border-radius: 16px;
  border: 1px solid;
  padding: 12px 16px;
  font-size: 14px;
}
.banner-icon { flex-shrink: 0; margin-top: 2px; }
.error-banner {
  border-color: var(--el-color-danger-light-5);
  background: var(--el-color-danger-light-9);
  color: var(--el-color-danger);
}
.success-banner {
  border-color: var(--el-color-success-light-5);
  background: var(--el-color-success-light-9);
  color: var(--el-color-success);
}
.banner-detail {
  margin-top: 4px;
  font-size: 12px;
  color: var(--el-color-warning);
}

// 菜单选项卡
.menu-hint {
  margin: 0;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.menu-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.option-card {
  display: flex;
  width: 100%;
  align-items: flex-start;
  gap: 12px;
  text-align: left;
  cursor: pointer;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 16px;
  transition: border-color 0.2s ease, background-color 0.2s ease;
  &:hover {
    border-color: var(--el-color-primary-light-5);
    background: var(--el-color-primary-light-9);
  }
}
.option-icon {
  display: flex;
  flex-shrink: 0;
  border-radius: 12px;
  background: var(--el-color-primary-light-9);
  padding: 10px;
  color: var(--el-color-primary);
}
.option-text {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.option-title { font-weight: 500; color: var(--el-text-color-primary); }
.option-desc {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.option-arrow {
  flex-shrink: 0;
  margin-top: 4px;
  color: var(--el-text-color-placeholder);
}

// 说明卡
.info-card {
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 16px;
  font-size: 14px;
}
.info-title {
  margin: 0 0 8px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.info-sub {
  margin: 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.info-list {
  margin: 4px 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

// 操作按钮
.btn {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: none;
  border-radius: 14px;
  padding: 10px 16px;
  font-size: 14px;
  cursor: pointer;
  transition: background-color 0.2s ease, opacity 0.2s ease;
  &:disabled { opacity: 0.4; cursor: not-allowed; }
}
.btn-primary {
  background: var(--el-color-primary);
  color: #fff;
  font-weight: 500;
  &:hover:not(:disabled) { background: var(--el-color-primary-dark-2); }
}
.btn-secondary {
  background: transparent;
  border: 1px solid var(--el-border-color);
  color: var(--el-text-color-regular);
  &:hover:not(:disabled) { background: var(--el-fill-color-light); }
}

// 扫描
.scan-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 32px 0;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.scan-empty {
  padding: 32px 0;
  text-align: center;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.scan-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.scan-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 4px;
}
.scan-count {
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.select-all-btn {
  border: none;
  background: none;
  cursor: pointer;
  font-size: 12px;
  color: var(--el-color-primary);
  &:hover { text-decoration: underline; }
}
.source-card {
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  transition: border-color 0.2s ease, background-color 0.2s ease;
  &.selected {
    border-color: var(--el-color-primary-light-5);
    background: var(--el-color-primary-light-9);
  }
}
.source-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
}
.checkbox {
  display: flex;
  height: 20px;
  width: 20px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  border: 2px solid var(--el-border-color);
  background: transparent;
  color: #fff;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease;
  &:hover { border-color: var(--el-color-primary-light-5); }
  &.checked {
    border-color: var(--el-color-primary);
    background: var(--el-color-primary);
  }
}
.source-emoji { font-size: 18px; }
.source-info { min-width: 0; flex: 1; }
.source-name {
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.source-url {
  font-size: 12px;
  font-family: ui-monospace, monospace;
  color: var(--el-text-color-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.expand-btn {
  flex-shrink: 0;
  border: none;
  background: none;
  border-radius: 8px;
  padding: 6px;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  &:hover { background: var(--el-fill-color); }
}
.source-detail {
  border-top: 1px solid var(--el-border-color-lighter);
  padding: 12px 16px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
}
.detail-row { display: flex; gap: 8px; }
.detail-label {
  flex-shrink: 0;
  color: var(--el-text-color-secondary);
}
.mono {
  font-family: ui-monospace, monospace;
  word-break: break-all;
  color: var(--el-text-color-primary);
}

.spin { animation: spin 1s linear infinite; }
@keyframes spin {
  to { transform: rotate(360deg); }
}
</style>
