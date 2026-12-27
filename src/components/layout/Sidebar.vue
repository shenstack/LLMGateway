<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  LayoutDashboard,
  BookOpen,
  Radio,
  Key,
  ScrollText,
  Settings,
  Settings2,
  Server,
  ChevronRight,
  ExternalLink,
  Link,
  Database,
  LogOut,
} from "lucide-vue-next";
import { serverApi } from "../../lib/api";
import { isWebRuntime } from "../../lib/web";
import type { ServerStatus } from "../../types";
import packageJson from "../../../package.json";

const navItems = [
  { to: "/", icon: LayoutDashboard, label: "仪表盘", subLabel: "" },
  { to: "/usage", icon: BookOpen, label: "使用", subLabel: "API、Codex ... 配置" },
  { to: "/channels", icon: Radio, label: "渠道", subLabel: "" },
  { to: "/api-keys", icon: Key, label: "密钥", subLabel: "" },
  { to: "/services", icon: Database, label: "服务", subLabel: "RAG、Wiki、Link ..." },
  { to: "/logs", icon: ScrollText, label: "日志", subLabel: "" },
  { to: "/settings", icon: Settings, label: "设置", subLabel: "" },
];

const githubUrl = "https://github.com/fuzhengwei/WaLiAPI";
const appVersion = packageJson.version;

defineProps<{ hasUpdate: boolean }>();
const emit = defineEmits<{ "check-update": [] }>();

const serverStatus = ref<ServerStatus | null>(null);
const route = useRoute();
let statusTimer: ReturnType<typeof setInterval> | undefined;

onMounted(() => {
  serverApi.getStatus().then((s) => (serverStatus.value = s)).catch(() => {});
  statusTimer = setInterval(() => {
    serverApi.getStatus().then((s) => (serverStatus.value = s)).catch(() => {});
  }, 5000);
});

onBeforeUnmount(() => clearInterval(statusTimer));

/** Web 管理面板：清除会话并回到登录页（桌面端不渲染入口）。 */
function webLogout() {
  const token = localStorage.getItem("waliapi_admin_token");
  void fetch("/admin/api/auth/logout", {
    method: "POST",
    headers: {
      "X-Requested-With": "XMLHttpRequest",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  }).catch(() => {});
  localStorage.removeItem("waliapi_admin_token");
  location.assign("/login");
}
</script>

<template>
  <aside class="sidebar">
    <!-- 品牌卡 -->
    <div class="brand-card">
      <div class="flex items-center gap-3">
        <div class="brand-logo">
          <img src="/logo.png" alt="WaLiAPI" />
        </div>
        <div class="brand-text">
          <div class="brand-line">
            <span class="brand-name">WaLiAPI</span>
            <button class="version-badge" :class="{ 'has-update': hasUpdate }" title="检查更新" @click="emit('check-update')">
              <span v-if="hasUpdate" class="ping-dot"><span class="ping-core" /></span>
              v{{ appVersion }}
            </button>
          </div>
          <div class="brand-sub">AI 网关 · 统一模型配置和负载</div>
        </div>
      </div>
    </div>

    <!-- 主导航 -->
    <nav class="nav">
      <router-link
        v-for="{ to, icon: Icon, label, subLabel } in navItems"
        :key="to"
        :to="to"
        class="nav-item"
        :class="{ active: route.path === to || (to === '/' && route.path === '/') }"
      >
        <span class="nav-icon"><component :is="Icon" :size="16" /></span>
        <span class="nav-label">
          <span class="nav-title">{{ label }}</span>
          <span v-if="subLabel" class="nav-sub">({{ subLabel }})</span>
        </span>
        <ChevronRight :size="15" class="nav-arrow" />
      </router-link>
    </nav>

    <!-- 底部区 -->
    <div class="footer">
      <div class="status-card">
        <div class="status-head">
          <div>
            <div class="status-label">服务状态</div>
            <div class="status-value">{{ serverStatus?.running ? "运行中" : "未启动" }}</div>
          </div>
          <div class="status-tools">
            <router-link to="/settings#server" class="status-config" title="服务配置">
              <Settings2 :size="14" />
            </router-link>
            <span class="status-dot" :class="serverStatus?.running ? 'ok' : 'bad'" />
          </div>
        </div>
        <div class="status-url">
          <Server :size="14" :class="serverStatus?.running ? 'ok' : 'bad'" />
          <div class="status-url-text">
            <div class="status-url-label">API BaseUrl 地址</div>
            <div class="status-url-value">{{ serverStatus?.running ? serverStatus.url : "等待服务启动" }}</div>
          </div>
        </div>
      </div>

      <button class="github-btn" @click="openUrl(githubUrl)">
        <span class="nav-icon"><Link :size="16" /></span>
        <span class="github-text">
          <span class="github-title">GitHub 开源仓库</span>
          <span class="github-sub">github.com/fuzhengwei/WaLiAPI</span>
        </span>
        <ExternalLink :size="14" class="github-ext" />
      </button>

      <button v-if="isWebRuntime()" class="logout-btn" @click="webLogout">
        <span class="nav-icon"><LogOut :size="17" /></span>
        <span class="logout-text">退出登录</span>
      </button>
    </div>
  </aside>
</template>

<style scoped lang="scss">
.sidebar {
  width: 272px;
  height: 100vh;
  display: flex;
  flex-direction: column;
  padding: 12px 12px;
  background: var(--sidebar-bg);
  transition: background-color 0.25s ease;
}

.brand-card {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 16px;
  box-shadow: var(--app-card-shadow);
}

.brand-logo {
  height: 36px;
  width: 36px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  background: var(--app-surface);
  box-shadow: 0 8px 16px rgba(47, 111, 237, 0.18);
  overflow: hidden;
  img {
    height: 100%;
    width: 100%;
    object-fit: cover;
  }
}

.brand-text {
  min-width: 0;
  flex: 1;
}
.brand-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.brand-name {
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.03em;
  color: var(--el-text-color-primary);
  line-height: 1;
}
.brand-sub {
  margin-top: 6px;
  font-size: 11px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
}

.version-badge {
  position: relative;
  border-radius: 999px;
  border: 1px solid var(--el-border-color-lighter);
  padding: 2px 8px;
  font-size: 10px;
  font-weight: 600;
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  transition: background-color 0.2s ease, color 0.2s ease;
  cursor: pointer;
  &.has-update {
    border-color: var(--el-color-success-light-5);
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
  }
}
.ping-dot {
  position: absolute;
  right: -2px;
  top: -2px;
  display: flex;
  height: 10px;
  width: 10px;
}
.ping-core {
  position: relative;
  display: inline-flex;
  height: 10px;
  width: 10px;
  border-radius: 999px;
  background: var(--el-color-success);
  box-shadow: 0 0 0 2px var(--app-surface);
  &::before {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: 999px;
    background: var(--el-color-success);
    opacity: 0.75;
    animation: ping 1.2s cubic-bezier(0, 0, 0.2, 1) infinite;
  }
}
@keyframes ping {
  75%, 100% {
    transform: scale(2);
    opacity: 0;
  }
}

.nav {
  margin-top: 12px;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  border-radius: 10px;
  border: 1px solid transparent;
  padding: 9px 12px;
  font-size: 14px;
  color: var(--el-text-color-regular);
  text-decoration: none;
  transition: background-color 0.2s ease, color 0.2s ease, border-color 0.2s ease;
  &:hover {
    background: rgba(255, 255, 255, 0.7);
    color: var(--el-text-color-primary);
  }
  &.active {
    border-color: var(--el-color-primary-light-7);
    background: var(--app-surface);
    color: var(--el-text-color-primary);
    box-shadow: var(--app-card-shadow);
  }
}
.nav-icon {
  height: 32px;
  width: 32px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
}
.nav-label {
  min-width: 0;
  flex: 1;
  display: flex;
  align-items: center;
  gap: 6px;
}
.nav-title {
  flex-shrink: 0;
  white-space: nowrap;
  font-weight: 500;
}
.nav-sub {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10px;
  font-weight: 400;
  color: var(--el-text-color-placeholder);
  text-shadow: 0 1px 1px rgba(0, 0, 0, 0.06);
}
.nav-arrow {
  margin-left: auto;
  flex-shrink: 0;
  opacity: 0;
  transition: opacity 0.2s ease;
}
.nav-item:hover .nav-arrow {
  opacity: 0.4;
}

.footer {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 10px;
}
.status-card {
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 14px;
  box-shadow: var(--app-card-shadow);
}
.status-head {
  margin-bottom: 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.status-label {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.status-value {
  margin-top: 4px;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.status-tools {
  display: flex;
  align-items: center;
  gap: 8px;
}
.status-config {
  height: 24px;
  width: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  color: var(--el-text-color-secondary);
  transition: background-color 0.2s ease, color 0.2s ease;
  &:hover {
    background: var(--el-fill-color);
    color: var(--el-text-color-primary);
  }
}
.status-dot {
  height: 10px;
  width: 10px;
  border-radius: 999px;
  &.ok { background: var(--el-color-success); }
  &.bad { background: var(--el-color-danger); }
}
.status-url {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 10px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.status-url-text {
  min-width: 0;
  flex: 1;
}
.status-url-label {
  margin-bottom: 4px;
}
.status-url-value {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  color: var(--el-text-color-primary);
}
.status-url svg.ok, .status-url svg.bad {
  flex-shrink: 0;
  margin-top: 2px;
}
svg.ok { color: var(--el-color-success); }
svg.bad { color: var(--el-color-danger); }

.github-btn,
.logout-btn {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 12px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: rgba(255, 255, 255, 0.7);
  padding: 10px 12px;
  text-align: left;
  font-size: 14px;
  color: var(--el-text-color-regular);
  cursor: pointer;
  transition: background-color 0.2s ease, color 0.2s ease, box-shadow 0.2s ease;
  &:hover {
    background: var(--app-surface);
    color: var(--el-text-color-primary);
    box-shadow: var(--app-card-shadow);
  }
}
.github-text {
  min-width: 0;
  flex: 1;
}
.github-title {
  display: block;
  font-weight: 500;
}
.github-sub {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.github-ext {
  color: var(--el-text-color-placeholder);
  flex-shrink: 0;
}
.logout-btn {
  .logout-text {
    flex: 1;
    font-weight: 500;
  }
  &:hover {
    color: var(--el-color-danger);
  }
}

html.dark {
  .github-btn,
  .logout-btn {
    background: var(--el-fill-color-light);
  }
  .nav-item:hover {
    background: var(--el-fill-color);
  }
}
</style>
