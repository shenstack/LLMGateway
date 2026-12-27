import { createRouter, createWebHistory } from "vue-router";
import Layout from "@app/components/layout/Layout.vue";
import { getToken, checkAuth } from "../lib/auth";

/** 服务页六个子模块的路由段（与桌面端 router 保持一致）。 */
const SERVICE_TABS = ["knowledge-base", "wiki", "mcp", "skills", "prompts", "software"] as const;

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/login", name: "login", component: () => import("../pages/LoginPage.vue") },
    {
      path: "/change-password",
      name: "change-password",
      component: () => import("../pages/ChangePasswordPage.vue"),
    },
    {
      path: "/",
      component: Layout,
      props: { hasUpdate: false },
      children: [
        { path: "", name: "dashboard", component: () => import("@app/pages/dashboard/DashboardPage.vue") },
        { path: "usage", name: "usage", component: () => import("@app/pages/usage/UsagePage.vue") },
        { path: "channels", name: "channels", component: () => import("@app/pages/channels/ChannelsPage.vue") },
        {
          path: "channels/auth",
          name: "auth-channels",
          component: () => import("@app/pages/auth-channels/AuthChannelsPage.vue"),
        },
        { path: "api-keys", name: "api-keys", component: () => import("@app/pages/api-keys/ApiKeysPage.vue") },
        { path: "logs", name: "logs", component: () => import("@app/pages/logs/LogsPage.vue") },
        { path: "settings", name: "settings", component: () => import("@app/pages/settings/SettingsPage.vue") },
        { path: "prompt-templates", redirect: "/services/prompts" },
        {
          path: "services/:tab?",
          name: "services",
          component: () => import("@app/pages/services/ServicesPage.vue"),
          beforeEnter: (to) => {
            const tab = to.params.tab as string | undefined;
            if (tab && !(SERVICE_TABS as readonly string[]).includes(tab)) {
              return { path: "/services", replace: true };
            }
          },
        },
        { path: "software", redirect: "/services/software" },
        { path: ":pathMatch(.*)*", redirect: "/" },
      ],
    },
  ],
});

// 会话守卫（等价原版 RequireAuth）：
// - 登录 / 改密页直接放行，并重置校验状态（下次进入受保护区重新校验，对齐原组件挂载语义）；
// - 无 token → /login；checkAuth() 返回 null → /login；must_change_password → /change-password；
// - 网络抖动（checkAuth 抛错）时不强制登出，放行。
let authVerified = false;

router.beforeEach(async (to) => {
  if (to.path === "/login" || to.path === "/change-password") {
    authVerified = false;
    return true;
  }
  if (authVerified) return true;
  if (!getToken()) return { path: "/login", replace: true };
  try {
    const info = await checkAuth();
    if (!info) return { path: "/login", replace: true };
    if (info.must_change_password) return { path: "/change-password", replace: true };
    authVerified = true;
    return true;
  } catch {
    // 网络抖动时不强制登出
    authVerified = true;
    return true;
  }
});

export default router;
