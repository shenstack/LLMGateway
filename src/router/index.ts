import { createRouter, createWebHistory } from "vue-router";
import Layout from "../components/layout/Layout.vue";

/** 服务页六个子模块的路由段（与 React 版路由一一对应）。 */
export const SERVICE_TABS = ["knowledge-base", "wiki", "mcp", "skills", "prompts", "software"] as const;
export type ServiceTab = (typeof SERVICE_TABS)[number];

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", name: "dashboard", component: () => import("../pages/dashboard/DashboardPage.vue") },
    { path: "/usage", name: "usage", component: () => import("../pages/usage/UsagePage.vue") },
    { path: "/channels", name: "channels", component: () => import("../pages/channels/ChannelsPage.vue") },
    { path: "/channels/auth", name: "auth-channels", component: () => import("../pages/auth-channels/AuthChannelsPage.vue") },
    { path: "/api-keys", name: "api-keys", component: () => import("../pages/api-keys/ApiKeysPage.vue") },
    { path: "/logs", name: "logs", component: () => import("../pages/logs/LogsPage.vue") },
    { path: "/settings", name: "settings", component: () => import("../pages/settings/SettingsPage.vue") },
    { path: "/prompt-templates", redirect: "/services/prompts" },
    {
      path: "/services/:tab?",
      name: "services",
      component: () => import("../pages/services/ServicesPage.vue"),
      beforeEnter: (to) => {
        const tab = to.params.tab as string | undefined;
        if (tab && !(SERVICE_TABS as readonly string[]).includes(tab)) {
          return { path: "/services", replace: true };
        }
      },
    },
    { path: "/software", redirect: "/services/software" },
    { path: "/:pathMatch(.*)*", redirect: "/" },
  ],
});

export default router;
