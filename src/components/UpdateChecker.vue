<script setup lang="ts">
import { onMounted, ref, shallowRef } from "vue";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { getVersion } from "@tauri-apps/api/app";
import { X, Download, Loader2, RefreshCw, CheckCircle2, AlertCircle } from "lucide-vue-next";
import MarkdownView from "./MarkdownView.vue";
import StatusCard from "./update-checker/StatusCard.vue";

type StageKind = "idle" | "checking" | "latest" | "available" | "downloading" | "ready" | "error";

const emit = defineEmits<{ close: []; updateStarted: [] }>();

// 状态拆为独立 ref；update 用 shallowRef——ref 的深层类型解包会把 Update 类实例
// 展开成结构类型（丢失 #private 名义字段），导致无法传回插件 API
const stageKind = ref<StageKind>("idle");
const update = shallowRef<Update | null>(null);
const percent = ref(0);
const errorMessage = ref("");
const currentVersion = ref("");

onMounted(() => {
  getVersion().then((v) => { currentVersion.value = v; }).catch(() => {});
  // 打开即自动检查
  void startCheck();
});

async function startCheck() {
  stageKind.value = "checking";
  try {
    const found = await check();
    if (found) {
      update.value = found;
      stageKind.value = "available";
    } else {
      stageKind.value = "latest";
    }
  } catch (e: any) {
    errorMessage.value = String(e?.message ?? e);
    stageKind.value = "error";
  }
}

async function handleUpdate(target: Update) {
  emit("updateStarted");
  update.value = target;
  percent.value = 0;
  stageKind.value = "downloading";
  try {
    let downloaded = 0;
    let total = 0;
    await target.downloadAndInstall((event) => {
      if (event.event === "Started" && event.data.contentLength) {
        total = event.data.contentLength;
      } else if (event.event === "Progress") {
        downloaded += event.data.chunkLength;
        if (total > 0) {
          percent.value = Math.min(99, Math.round((downloaded / total) * 100));
        }
      } else if (event.event === "Finished") {
        percent.value = 100;
      }
    });
    stageKind.value = "ready";
  } catch (e: any) {
    errorMessage.value = String(e?.message ?? e);
    stageKind.value = "error";
  }
}

function updateSelected() {
  if (update.value) void handleUpdate(update.value);
}
</script>

<template>
  <Teleport to="body">
    <div class="mask" @click="emit('close')">
      <div class="panel" @click.stop>
        <!-- 顶部装饰线 -->
        <div class="top-line" />

        <!-- 标题栏 -->
        <div class="head">
          <div class="head-left">
            <span class="head-icon"><Download :size="15" /></span>
            <h3 class="head-title">软件更新</h3>
          </div>
          <button type="button" class="close-btn" aria-label="关闭" @click="emit('close')">
            <X :size="18" />
          </button>
        </div>

        <!-- 检查中 -->
        <template v-if="stageKind === 'idle' || stageKind === 'checking'">
          <StatusCard tone="info" title="正在检查更新" subtitle="正在连接更新服务器,请稍候…">
            <template #icon><Loader2 :size="24" class="spin" /></template>
          </StatusCard>
        </template>

        <!-- 已是最新 -->
        <template v-else-if="stageKind === 'latest'">
          <StatusCard
            tone="success"
            title="已是最新版本"
            :subtitle="`当前版本 v${currentVersion},您已使用最新版本,无需更新。`"
          >
            <template #icon><CheckCircle2 :size="24" /></template>
          </StatusCard>
          <div class="actions">
            <button type="button" class="btn btn-ghost" @click="startCheck">
              <RefreshCw :size="13" /> 重新检查
            </button>
            <button type="button" class="btn btn-ghost btn-strong" @click="emit('close')">知道了</button>
          </div>
        </template>

        <!-- 有新版本 -->
        <template v-else-if="stageKind === 'available' && update">
          <StatusCard
            tone="info"
            :title="`发现新版本 v${update.version}`"
            :subtitle="`当前版本 v${currentVersion},建议更新到最新版本。`"
          >
            <template #icon><Download :size="24" /></template>
          </StatusCard>
          <div v-if="update.body" class="notes">
            <!-- release notes 渲染：MarkdownView（html=false，与原 react-markdown 管道等价） -->
            <MarkdownView class="notes-md" :source="update.body" />
          </div>
          <div class="actions">
            <button type="button" class="btn btn-ghost" @click="emit('close')">稍后</button>
            <button type="button" class="btn btn-primary" @click="updateSelected">
              <Download :size="15" /> 立即更新
            </button>
          </div>
        </template>

        <!-- 下载中 -->
        <template v-else-if="stageKind === 'downloading' && update">
          <StatusCard
            tone="info"
            :title="`正在下载 v${update.version}`"
            subtitle="下载期间请勿关闭应用,完成后将自动准备安装。"
          >
            <template #icon><Download :size="24" /></template>
          </StatusCard>
          <div class="progress">
            <div class="progress-label">
              <span>下载进度</span>
              <span class="percent">{{ percent }}%</span>
            </div>
            <div class="bar"><div class="fill" :style="{ width: `${percent}%` }" /></div>
          </div>
        </template>

        <!-- 就绪 -->
        <template v-else-if="stageKind === 'ready'">
          <StatusCard tone="success" title="更新已准备就绪" subtitle="新版本已下载完成,重启应用后生效。">
            <template #icon><CheckCircle2 :size="24" /></template>
          </StatusCard>
          <div class="actions">
            <button type="button" class="btn btn-ghost" @click="emit('close')">稍后</button>
            <button type="button" class="btn btn-restart" @click="relaunch()">
              <RefreshCw :size="15" /> 重启应用
            </button>
          </div>
        </template>

        <!-- 失败 -->
        <template v-else-if="stageKind === 'error'">
          <StatusCard tone="error" title="检查更新失败" :subtitle="errorMessage">
            <template #icon><AlertCircle :size="24" /></template>
          </StatusCard>
          <div class="actions">
            <button type="button" class="btn btn-ghost" @click="emit('close')">关闭</button>
            <button type="button" class="btn btn-primary" @click="startCheck">
              <RefreshCw :size="15" /> 重试
            </button>
          </div>
        </template>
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
  background: rgba(0, 0, 0, 0.7);
  backdrop-filter: blur(8px);
}
.panel {
  position: relative;
  width: 100%;
  max-width: 384px;
  overflow: hidden;
  border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(24, 24, 27, 0.95);
  padding: 24px;
  box-shadow: 0 25px 50px rgba(0, 0, 0, 0.6);
}
.top-line {
  pointer-events: none;
  position: absolute;
  top: 0;
  left: 50%;
  height: 1px;
  width: 50%;
  transform: translateX(-50%);
  background: linear-gradient(to right, transparent, rgba(56, 189, 248, 0.6), transparent);
}
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
}
.head-left { display: flex; align-items: center; gap: 8px; }
.head-icon {
  display: flex;
  height: 28px;
  width: 28px;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  background: rgba(14, 165, 233, 0.15);
  box-shadow: inset 0 0 0 1px rgba(56, 189, 248, 0.3);
  color: #7dd3fc;
}
.head-title { margin: 0; font-size: 16px; font-weight: 600; color: #fff; }
.close-btn {
  border: none;
  background: none;
  border-radius: 6px;
  padding: 6px;
  color: rgba(255, 255, 255, 0.6);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover { background: rgba(255, 255, 255, 0.1); color: #fff; }
}

// release notes：深底上的浅色文字覆盖（MarkdownView 默认走主题变量，这里按弹窗深色调整）
.notes {
  max-height: 224px;
  overflow-y: auto;
  margin-top: 12px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(0, 0, 0, 0.3);
  padding: 14px;

  :deep(.markdown-view) { font-size: 13px; line-height: 1.6; color: rgba(255, 255, 255, 0.75); }
  :deep(.markdown-view h1),
  :deep(.markdown-view h2),
  :deep(.markdown-view h3),
  :deep(.markdown-view strong) { color: #fff; }
  :deep(.markdown-view a) { color: #7dd3fc; }
  :deep(.markdown-view blockquote) { color: rgba(255, 255, 255, 0.6); border-left-color: rgba(255, 255, 255, 0.15); }
  :deep(.markdown-view th) { background: rgba(255, 255, 255, 0.06); }
  :deep(.markdown-view th),
  :deep(.markdown-view td) { border-color: rgba(255, 255, 255, 0.12); }
  :deep(.markdown-view :not(pre) > code) {
    background: rgba(255, 255, 255, 0.1);
    color: #a5d8ff;
  }
}

.actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
}
.btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: none;
  border-radius: 8px;
  padding: 8px 16px;
  font-size: 14px;
  cursor: pointer;
  transition: background-color 0.15s ease;
}
.btn-ghost {
  background: rgba(255, 255, 255, 0.05);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.15);
  color: rgba(255, 255, 255, 0.8);
  &:hover { background: rgba(255, 255, 255, 0.1); }
}
.btn-strong {
  background: rgba(255, 255, 255, 0.1);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.2);
  font-weight: 500;
  color: #fff;
  &:hover { background: rgba(255, 255, 255, 0.2); }
}
.btn-primary {
  background: #0ea5e9;
  color: #fff;
  font-weight: 500;
  box-shadow: 0 10px 15px rgba(14, 165, 233, 0.3);
  &:hover { background: #38bdf8; }
}
.btn-restart {
  background: #10b981;
  color: #fff;
  font-weight: 500;
  box-shadow: 0 10px 15px rgba(16, 185, 129, 0.3);
  &:hover { background: #34d399; }
}

.progress { margin-top: 16px; }
.progress-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.7);
  .percent {
    font-family: ui-monospace, monospace;
    font-weight: 600;
    color: #7dd3fc;
  }
}
.bar {
  height: 8px;
  width: 100%;
  margin-top: 8px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
}
.fill {
  height: 100%;
  background: linear-gradient(to right, #38bdf8, #7dd3fc);
  transition: width 0.2s ease;
}

.spin { animation: spin 1s linear infinite; }
@keyframes spin {
  to { transform: rotate(360deg); }
}
</style>
