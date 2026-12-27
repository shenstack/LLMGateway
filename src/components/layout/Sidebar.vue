<script setup lang="ts">
// 占位版：仅保证应用可启动，Task 8 按原 Sidebar.tsx 完整迁移（品牌卡 / 服务状态轮询 / GitHub / 退出登录）。
import { useRoute } from "vue-router";
import { LayoutDashboard, BookOpen, Radio, Key, Database, ScrollText, Settings } from "lucide-vue-next";

defineProps<{ hasUpdate: boolean }>();

const route = useRoute();
const navItems = [
  { to: "/", icon: LayoutDashboard, label: "仪表盘" },
  { to: "/usage", icon: BookOpen, label: "使用" },
  { to: "/channels", icon: Radio, label: "渠道" },
  { to: "/api-keys", icon: Key, label: "密钥" },
  { to: "/services", icon: Database, label: "服务" },
  { to: "/logs", icon: ScrollText, label: "日志" },
  { to: "/settings", icon: Settings, label: "设置" },
];
</script>

<template>
  <aside class="sidebar">
    <div class="brand">WaLiAPI</div>
    <nav class="nav">
      <router-link
        v-for="item in navItems"
        :key="item.to"
        :to="item.to"
        class="nav-item"
        :class="{ active: route.path === item.to }"
      >
        <component :is="item.icon" :size="17" />
        <span>{{ item.label }}</span>
      </router-link>
    </nav>
  </aside>
</template>

<style scoped lang="scss">
.sidebar {
  height: 100%;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.brand {
  font-size: 20px;
  font-weight: 700;
  padding: 8px 12px;
}
.nav {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-radius: var(--el-border-radius-base);
  color: var(--el-text-color-regular);
  text-decoration: none;
  transition: background-color 0.2s ease, color 0.2s ease;
  &:hover {
    background: var(--el-fill-color-light);
  }
  &.active {
    background: var(--app-surface);
    color: var(--el-text-color-primary);
    border: 1px solid var(--el-color-primary-light-7);
  }
}
</style>
