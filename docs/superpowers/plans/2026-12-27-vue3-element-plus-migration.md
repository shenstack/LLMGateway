# WaLiAPI 前端 React → Vue 3 + Element Plus 迁移实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将 `src/`（桌面）与 `web/src/`（Web 面板）的 React 视图层一次性重写为 Vue 3 + Element Plus，`lib/` 业务逻辑层原样平移，后端零改动，主题级美化。

**Architecture:** 新分支 `feat/vue3-frontend`；Vue 树与 React 原文件在迁移期共存于 `src/`（tsx 不再被编译，仅作重写对照），逐页重写后对照验收；收尾阶段统一删除 React 文件与依赖。双产物复用机制（`@app` 别名 + Tauri shim）不变。

**Tech Stack:** Vue 3.5+（`<script setup lang="ts">`）、vue-router 4、Element Plus、sass、markdown-it + DOMPurify、highlight.js、lucide-vue-next、vue-tsc、Vite 7、Tauri 2（不变）。

**Spec:** `docs/superpowers/specs/2026-12-27-vue3-element-plus-migration-design.md`

---

## Part 0：全局约定（所有任务共同遵守）

### 0.1 React → Vue 转换规则表

| React | Vue 3 等价 |
|:---|:---|
| `useState<T>(v)` | `ref<T>(v)`；数组/对象状态直接 `ref` |
| `useEffect(fn, [])` | `onMounted(fn)` |
| `useEffect(fn, [x])` | `watch(x, fn)`；props 用 `watch(() => props.x, fn)` |
| 多依赖 `[a, b]` | `watch([a, b], fn)` |
| effect 返回清理函数 | 定时器/订阅放 `onBeforeUnmount` 清理；`listen()` 的 unlisten 同样 |
| `useMemo` | `computed` |
| `useCallback` | 普通函数（无需包裹） |
| `useRef`（DOM） | 模板 ref：`const el = ref<HTMLInputElement>()` + `ref="el"` |
| 受控 input `value` + `onChange` | `v-model`（`el-input` 直接 `v-model`） |
| `className` | `class`（动态绑定 `:class`，支持数组/对象语法） |
| `{cond && <A/>}` / `{cond ? A : B}` | `v-if` / `v-if`+`v-else` |
| `list.map(x => <X key/>)` | `v-for` + `:key`（key 取稳定业务 id，不用数组下标） |
| `onClick={fn}` | `@click="fn"` |
| `style={{ ... }}` | `:style="{ ... }"` |
| `dangerouslySetInnerHTML` | `v-html`（内容必须先过 DOMPurify） |
| `props.children` | `<slot />` |
| 回调 prop `onXxx={fn}` | `defineEmits` + `emit("xxx", payload)` |
| `React.lazy` + `Suspense` | 路由组件用 router 懒加载 `() => import(...)`；非路由用 `defineAsyncComponent` |
| `ErrorBoundary` | `onErrorCaptured` 封装（见 Task 10） |
| 自封装 `Select.tsx` | 直接用 `el-select` + `el-option`（不移植该组件） |
| `ConfirmDialog`（KB 页内手写） | `ElMessageBox.confirm` |
| 零散 toast / 提示文案 | `ElMessage`（成功/失败反馈） |

### 0.2 定时与订阅铁律

- 所有 `setInterval` / `setTimeout` 必须在 `onBeforeUnmount` 清理（现状：Sidebar 5 秒服务状态轮询等）。
- 所有 `runtime.listen` / `onFileDrop` 返回的 unlisten 函数必须在 `onBeforeUnmount` 调用。
- 禁止在模块顶层创建组件级状态（例外：`useModuleWikiProgress` 的全局订阅表，见 Task 18，语义必须等价）。

### 0.3 命令与类型引用铁律

- 命令调用只能来自 `@app/lib/api`（Vue 树内相对路径 `../lib/api`，下同）导出的 API 对象；事件只能经 `../lib/runtime` 的 `invoke` / `listen`。
- 类型一律 `import type { ... } from "../types"`（`src/types/index.ts` 原样平移，禁止重写类型）。
- `../lib/web.ts`、`../lib/curl.ts`、`../lib/constants.ts`、`../lib/updater-sources.ts` 原样平移。

### 0.4 Element Plus 组件选型基线

| 场景 | 组件 |
|:---|:---|
| 页面卡片容器 | `el-card`（`shadow="never"`，圆角走主题变量） |
| 数据表格 | `el-table` + `el-table-column` |
| 分页 | `el-pagination` |
| 表单 | `el-form`（`label-position="top"`）+ `el-input` / `el-input-number` / `el-select` / `el-switch` / `el-radio-group` |
| 弹窗 | `el-dialog`（对齐用户偏好：`align-center` 关闭，用 `top="8vh"` 略高于居中） |
| 删除确认 | `ElMessageBox.confirm`（危险操作文案走 `type: "warning"`） |
| 反馈 | `ElMessage` / `ElNotification` |
| 标签 / 状态 | `el-tag`（语义色 `success` / `danger` / `warning` / `info`） |
| 下拉菜单 | `el-dropdown` |
| 悬浮提示 | `el-tooltip` |
| 侧滑详情 | `el-drawer` |
| 加载 | `v-loading` 指令、`el-skeleton` |
| 空态 | `el-empty` |
| 进度 | `el-progress` |
| 页内标签页 | `el-tabs` |

### 0.5 标准任务流程（每个页面/组件任务默认执行，不再逐任务重复）

1. **读原文件**：完整读取任务列出的 `.tsx` 原文件（从 `git show develop:src/...` 或工作区直接读，迁移期原文件保留在工作区）。
2. **列交互清单**：把该页/组件的所有用户交互、数据拉取、事件订阅、轮询、条件分支逐条写进任务备注。
3. **重写**：按 0.1–0.4 规则产出 Vue SFC；拆分文件按任务给出的清单；样式用 `<style scoped lang="scss">`，颜色只用主题变量（`var(--el-color-*)`）与中性灰阶，禁止写死品牌色。
4. **对照验收**：逐条核对第 2 步清单在 Vue 版中行为一致（状态流转、错误提示文案、边界条件）。
5. **构建验证**：`pnpm build`（根目录，走 `vue-tsc --noEmit && vite build`）零错误；涉及 Web 面板的任务加 `pnpm --filter waliapi-web build`。
6. **提交**：`git add` 本任务文件，`git commit -m "refactor(front): <页面> 迁移 Vue 3 + Element Plus"`。

---

## 阶段一：基建

### Task 1: 分支与依赖

**Files:**
- Modify: `package.json`、`web/package.json`（由 pnpm 命令驱动，不手改版本号）

- [ ] **Step 1: 创建分支**

```bash
git checkout develop && git pull && git checkout -b feat/vue3-frontend
```

- [ ] **Step 2: 安装 Vue 系依赖（只增不删，React 依赖收尾阶段才移除）**

```bash
pnpm add vue vue-router element-plus @element-plus/icons-vue lucide-vue-next markdown-it dompurify highlight.js clsx
pnpm add -D @vitejs/plugin-vue vue-tsc sass @types/markdown-it
pnpm --filter waliapi-web add vue vue-router element-plus @element-plus/icons-vue lucide-vue-next markdown-it dompurify highlight.js clsx
pnpm --filter waliapi-web add -D @vitejs/plugin-vue vue-tsc sass @types/markdown-it
```

预期：`pnpm-lock.yaml` 更新，安装无 peer 冲突报错。

- [ ] **Step 3: 提交**

```bash
git add package.json pnpm-lock.yaml web/package.json
git commit -m "chore(front): 引入 Vue 3 / Element Plus / vue-router 依赖"
```

### Task 2: tsconfig 过渡期调整

**Files:**
- Modify: `tsconfig.json`、`web/tsconfig.json`（如 web 子包有独立 tsconfig，同样处理；无则跳过）
- Modify: `package.json`、`web/package.json`（build 脚本）

- [ ] **Step 1: 修改主 `tsconfig.json` 以下字段（其余保持）**

```json
{
  "compilerOptions": {
    "jsx": "react-jsx" → 删除，
    "types": ["vite/client"],
    "paths" 若无则不加；其余 strict 系列原样保留
  },
  "include": ["src"],
  "exclude": ["src/**/*.tsx", "src/main.tsx"]
}
```

说明：过渡期 `.tsx` 仍在 `src/` 下作对照但不参与编译，`exclude` 保证 `vue-tsc` 不因缺失 React 类型报错；收尾 Task 26 删除 tsx 后移除该 `exclude`。`"jsx"` 字段删除后若 tsc 报错提到 jsx，确认是残留 tsx 被排除即可。

- [ ] **Step 2: 两端 `package.json` 的 build 脚本改为**

```json
"build": "vue-tsc --noEmit && vite build"
```

- [ ] **Step 3: 提交**

```bash
git add tsconfig.json package.json web
git commit -m "chore(front): tsconfig 切换 vue-tsc 并排除过渡期 tsx"
```

### Task 3: 双端 Vite 配置

**Files:**
- Modify: `vite.config.ts`
- Modify: `web/vite.config.ts`

- [ ] **Step 1: 主 `vite.config.ts` 完整目标内容**

```ts
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

// @ts-expect-error process is a nodejs global
const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig(async () => ({
  plugins: [vue()],

  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**", "**/*.tsx"],
    },
  },
}));
```

- [ ] **Step 2: `web/vite.config.ts` 仅两处修改**

- `import react from "@vitejs/plugin-react"` → `import vue from "@vitejs/plugin-vue"`；`plugins: [react(), tailwindcss()]` → `plugins: [vue()]`
- 其余（`publicDir`、`@app` 别名、七个 shim 别名、`server.proxy`、`build`）逐字保留。

- [ ] **Step 3: 提交**

```bash
git add vite.config.ts web/vite.config.ts
git commit -m "chore(front): vite 插件切换 @vitejs/plugin-vue"
```

### Task 4: 主题样式

**Files:**
- Create: `src/styles/theme.scss`
- Create: `web/src/styles/web.scss`（web 专属全局微调，初版可只有登录页底色）

- [ ] **Step 1: `src/styles/theme.scss` 完整内容**

```scss
@use "sass:color";

// 品牌色：与原侧边栏品牌蓝一致（rgba(47,111,237)）
$brand: #2f6fed;

// Element Plus 主色阶梯（light-N = 混入 N% 白；dark-2 = 混入 20% 黑）
:root {
  --el-color-primary: #{$brand};
  --el-color-primary-light-3: #{color.mix(#ffffff, $brand, 30%)};
  --el-color-primary-light-5: #{color.mix(#ffffff, $brand, 50%)};
  --el-color-primary-light-7: #{color.mix(#ffffff, $brand, 70%)};
  --el-color-primary-light-8: #{color.mix(#ffffff, $brand, 80%)};
  --el-color-primary-light-9: #{color.mix(#ffffff, $brand, 90%)};
  --el-color-primary-dark-2: #{color.mix(#000000, $brand, 20%)};

  --el-border-radius-base: 8px;
  --el-border-radius-small: 6px;
  --el-border-radius-round: 999px;

  // 全局字体与背景
  --el-font-family: "PingFang SC", "Microsoft YaHei", system-ui, -apple-system, sans-serif;
  --app-bg: #f3f6fb;
  --app-surface: #ffffff;
}

// 暗色主题（html.dark 由 Element Plus dark css-vars 驱动，这里补品牌阶梯与应用底色）
html.dark {
  --el-color-primary-light-3: #{color.mix(#000000, $brand, 25%)};
  --el-color-primary-light-5: #{color.mix(#000000, $brand, 45%)};
  --el-color-primary-light-7: #{color.mix(#000000, $brand, 65%)};
  --el-color-primary-light-8: #{color.mix(#000000, $brand, 75%)};
  --el-color-primary-light-9: #{color.mix(#000000, $brand, 85%)};
  --el-color-primary-dark-2: #{color.mix(#ffffff, $brand, 30%)};

  --app-bg: #101418;
  --app-surface: #161b22;
}

// 应用级通用布局工具类（替代原 Tailwind 布局手笔）
.page-shell {
  padding: 20px 24px;
  transition: background-color 0.25s ease;
}

.page-title {
  font-size: 18px;
  font-weight: 600;
  margin: 0 0 16px;
  color: var(--el-text-color-primary);
}

// 元素显隐平滑过渡（配合 <Transition name="fade">）
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
  transform: translateY(4px);
}
```

- [ ] **Step 2: `web/src/styles/web.scss` 完整内容**

```scss
// Web 面板全局补充：登录页底色与卡片质感（桌面 theme.scss 已含主变量）
.login-bg {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--app-bg);
  transition: background-color 0.25s ease;
}
```

- [ ] **Step 3: 提交**

```bash
git add src/styles web/src/styles
git commit -m "feat(front): Element Plus 主题变量（品牌蓝 + 暗色）与应用工具类"
```

### Task 5: 入口、路由骨架与通用组件占位

**Files:**
- Create: `src/main.ts`
- Create: `src/App.vue`
- Create: `src/router/index.ts`
- Create: `src/components/layout/Layout.vue`（本任务先出骨架，Task 8 完善 Sidebar）
- Create: `src/components/ErrorBoundary.vue`

- [ ] **Step 1: `src/main.ts` 完整内容**

```ts
import { createApp } from "vue";
import ElementPlus from "element-plus";
import zhCn from "element-plus/es/locale/lang/zh-cn";
import "element-plus/dist/index.css";
import "element-plus/theme-chalk/dark/css-vars.css";
import "./styles/theme.scss";
import App from "./App.vue";
import router from "./router";

createApp(App).use(router).use(ElementPlus, { locale: zhCn }).mount(document.getElementById("root")!);
```

说明：Element Plus 全量引入（管理面板体积可控，避免 unplugin 额外配置）；语言固定中文，与现状一致。

- [ ] **Step 2: `src/router/index.ts` 完整内容**

```ts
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
```

注意：页面文件未建齐前 `pnpm dev` 会在进入对应路由时才报懒加载失败，属预期；基建验证只看 `/` 与占位页。

- [ ] **Step 3: `src/components/layout/Layout.vue` 骨架（Task 8 完善 Sidebar 后替换注释处）**

```vue
<script setup lang="ts">
defineProps<{ hasUpdate: boolean }>();
// Task 8 在此处接入 Sidebar 与更新检查回调 onCheckUpdate
</script>

<template>
  <div class="app-shell">
    <aside class="app-sidebar">侧边栏（Task 8 实现）</aside>
    <main class="app-main"><router-view /></main>
  </div>
</template>

<style scoped lang="scss">
.app-shell {
  display: flex;
  height: 100vh;
  background: var(--app-bg);
  transition: background-color 0.25s ease;
}
.app-sidebar {
  width: 264px;
  flex-shrink: 0;
}
.app-main {
  flex: 1;
  min-width: 0;
  overflow-y: auto;
}
</style>
```

- [ ] **Step 4: `src/components/ErrorBoundary.vue` 完整内容**

```vue
<script setup lang="ts">
import { onErrorCaptured, ref } from "vue";

const crashed = ref(false);
const message = ref("");

onErrorCaptured((err) => {
  crashed.value = true;
  message.value = err instanceof Error ? err.message : String(err);
  console.error("[ErrorBoundary]", err);
  return false; // 阻止继续向上传播
});
</script>

<template>
  <slot v-if="!crashed" />
  <div v-else class="boundary-fallback">
    <el-result icon="error" title="页面出现异常" :sub-title="message">
      <template #extra>
        <el-button type="primary" @click="crashed = false">重试渲染</el-button>
        <el-button @click="location.reload()">刷新页面</el-button>
      </template>
    </el-result>
  </div>
</template>
```

- [ ] **Step 5: `src/lib/theme.ts` 完整内容（主题应用独立成 lib，桌面 App.vue 与 web 守卫共用）**

```ts
/** ui_theme 设置值 → Element Plus dark 模式（后端字段与取值不变）。 */
export function applyTheme(theme: string): void {
  document.documentElement.classList.toggle("dark", theme === "dark");
}
```

- [ ] **Step 6: `src/App.vue` 完整内容（桌面版全局职责：主题初始化 + 更新检查 + 错误边界）**

```vue
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, defineAsyncComponent } from "vue";
import { settingsApi } from "./lib/api";
import { isTauriRuntime } from "./lib/runtime";
import { applyTheme } from "./lib/theme";
import ErrorBoundary from "./components/ErrorBoundary.vue";
import Layout from "./components/layout/Layout.vue";

const UpdateChecker = defineAsyncComponent(() => import("./components/UpdateChecker.vue"));
const showUpdater = ref(false);
const hasUpdate = ref(false);
let updateTimer: ReturnType<typeof setTimeout> | undefined;

onMounted(() => {
  settingsApi.get().then((settings) => {
    applyTheme(settings.ui_theme || "dark");
    document.documentElement.lang = settings.ui_language || "zh-CN";
  }).catch(() => {});

  // 启动 5 秒后静默检查更新（桌面专属，与 React 版一致）
  if (!isTauriRuntime()) return;
  updateTimer = setTimeout(() => {
    import("@tauri-apps/plugin-updater")
      .then(({ check }) => check())
      .then((update) => {
        if (update) {
          hasUpdate.value = true;
          showUpdater.value = true;
        }
      })
      .catch(() => { /* 网络问题/无 release 时静默忽略 */ });
  }, 5000);
});

onBeforeUnmount(() => clearTimeout(updateTimer));

function onCheckUpdate(): void {
  if (isTauriRuntime()) showUpdater.value = true;
}
</script>

<template>
  <ErrorBoundary>
    <Layout :has-update="hasUpdate" @check-update="onCheckUpdate">
      <router-view />
    </Layout>
  </ErrorBoundary>
  <UpdateChecker
    v-if="isTauriRuntime() && showUpdater"
    @close="showUpdater = false"
    @update-started="hasUpdate = false"
  />
</template>
```

- [ ] **Step 5: 提交**

```bash
git add src/main.ts src/App.vue src/router src/lib/theme.ts src/components/layout/Layout.vue src/components/ErrorBoundary.vue
git commit -m "feat(front): Vue 入口 / 路由骨架 / 错误边界"
```

### Task 6: 双端 index.html 与启动验证

**Files:**
- Modify: `index.html`、`web/index.html`
- Delete: `src/main.tsx`、`src/App.tsx`、`src/App.css`（路由表已固化到 `src/router/index.ts`；页面级 tsx 全部保留作对照）

- [ ] **Step 1: 两个 `index.html` 把 `<script type="module" src="/src/main.tsx"></script>` 改为 `/src/main.ts`；`<div id="root">` 保持不动**

- [ ] **Step 2: 删除三个文件**

```bash
git rm src/main.tsx src/App.tsx src/App.css
```

- [ ] **Step 3: 启动验证**

```bash
pnpm dev
```

预期：浏览器 `http://localhost:1420` 显示空壳布局（占位侧边栏 + 空 router-view），控制台无报错。`pnpm --filter waliapi-web dev` 同样可起（页面路由懒加载 404 属预期）。

- [ ] **Step 4: 提交**

```bash
git add index.html web/index.html src/App.vue src/lib/theme.ts
git commit -m "feat(front): 双端入口切换 Vue 并完成主题初始化"
```

---

## 阶段二：通用层

### Task 7: hooks → composables 与纯函数拆分

**Files:**
- Create: `src/lib/modelMappings.ts`（纯函数，从 `src/hooks/useModelMappings.ts` 原样搬移）
- Create: `src/composables/useModelMappings.ts`
- Create: `src/composables/useGlobalFroms.ts`
- Delete: `src/hooks/useModelMappings.ts`（内容已全部迁走）

- [ ] **Step 1: `src/lib/modelMappings.ts`** —— 把原文件中 `MappingPair`、`ModelMapping`、`mappingToPairs`、`pairsToMapping`、`pairsToDisabled`、`activeMappingFroms` 六个导出**逐字搬移**（纯 TS，零改动，含全部中文注释）。

- [ ] **Step 2: `src/composables/useModelMappings.ts` 完整内容**

```ts
import { ref, computed, watch, type Ref } from "vue";
import { mappingToPairs, type MappingPair, type ModelMapping } from "../lib/modelMappings";

/**
 * 与 React 版语义等价：外部 initial 变化会重新初始化，但由本 composable
 * 自身 onChange 产生的回写（父组件把序列化结果再传回来）被 skipNextSync
 * 吞掉一次，避免清掉用户未完成的输入行。迁移自 React useModelMappings，
 * 注释细节见 git 历史。
 */
export function useModelMappings(
  initial: Ref<ModelMapping | null | undefined>,
  initialDisabled?: Ref<string[][] | null | undefined>,
) {
  const mappings = ref<MappingPair[]>(mappingToPairs(initial.value, initialDisabled?.value));
  let skipNextSync = false;

  watch([initial, initialDisabled], () => {
    if (skipNextSync) {
      skipNextSync = false;
      return;
    }
    mappings.value = mappingToPairs(initial.value, initialDisabled?.value);
  });

  const markSynced = () => { skipNextSync = true; };
  const addMapping = (defaultTo: string) => mappings.value.push({ from: "", to: defaultTo, enabled: true });
  const removeMapping = (idx: number) => mappings.value.splice(idx, 1);
  const removeByTarget = (target: string) => {
    mappings.value = mappings.value.filter((m) => m.to !== target);
  };
  const updateMapping = (idx: number, field: "from" | "to", value: string) => {
    const row = mappings.value[idx];
    if (row) row[field] = value;
  };
  const toggleMapping = (idx: number) => {
    const row = mappings.value[idx];
    if (row) row.enabled = !row.enabled;
  };
  const existingFroms = computed(() =>
    Array.from(new Set(mappings.value.map((m) => m.from).filter(Boolean))).sort(),
  );

  return { mappings, addMapping, removeMapping, removeByTarget, updateMapping, toggleMapping, existingFroms, markSynced };
}
```

- [ ] **Step 3: `src/composables/useGlobalFroms.ts`** —— 按原 `useGlobalFroms` 逻辑重写：`ref<string[]>([])` + `onMounted` 里 `Promise.all([channelApi.getAll().catch(() => []), authApi.accountsList().catch(() => [])])` 聚合排序，`onBeforeUnmount` 无需清理（一次性 promise）。调用侧入参来自 `../lib/api`。

- [ ] **Step 4: 构建验证 + 提交**

```bash
pnpm build && git add src/lib/modelMappings.ts src/composables src/hooks
git commit -m "refactor(front): 模型映射 hook 迁移为 composable，纯函数入 lib"
```

### Task 8: Layout 与 Sidebar

**Files:**
- Modify: `src/components/layout/Layout.vue`
- Create: `src/components/layout/Sidebar.vue`
- Create: `src/components/layout/ChannelTabs.vue`（自 `src/components/layout/ChannelTabs.tsx` 迁移，Channels 与 AuthChannels 共用）

- [ ] **Step 1: 读原文件** `src/components/layout/Sidebar.tsx`（193 行）、`src/components/layout/Layout.tsx`、`src/components/layout/ChannelTabs.tsx`，列交互清单（品牌卡版本徽章 + 更新红点、七项导航激活态、5 秒服务状态轮询、BaseUrl 展示、GitHub 跳转、Web 端退出登录、更新检查回调）。

- [ ] **Step 2: `Sidebar.vue` 结构要点**

- `navItems` 数组与原文件逐字一致（7 项：`/`、`/usage`、`/channels`、`/api-keys`、`/services`、`/logs`、`/settings`，含 subLabel），图标从 `lucide-vue-next` 具名导入（`LayoutDashboard, BookOpen, Radio, Key, Database, ScrollText, Settings, ChevronRight, ExternalLink, Link, Settings2, Server, LogOut`）。
- 导航激活态用 `router-link` + `:class` 计算（`route.path` 比对，`/channels` 用 `exact` 语义等价原 `end` 属性）；样式改用 `el-menu` 不合适此卡片式设计，**保留自定义卡片导航样式**（scoped scss 重写，激活态白底卡片 + 品牌色描边，hover 过渡 0.2s）。
- 服务状态：`serverApi.getStatus()` + `setInterval(5000)`，`onBeforeUnmount` 清理；运行状态点用 `el-tag` 的圆点替代原 span 圆点（保持绿/红语义色 `--el-color-success` / `--el-color-danger`）。
- 版本徽章按钮保留红点动画（CSS keyframes 重写 ping 效果），点击 emit `check-update`。
- `webLogout` 逻辑逐字保留（fetch `/admin/api/auth/logout` + 清 token + `location.assign("/login")`），仅 `isWebRuntime()` 判断来自 `../../lib/web`。
- `openUrl(githubUrl)` 改经 `../../lib/runtime` 的 `openExternalUrl`（等价封装，桌面走 opener 插件）。

- [ ] **Step 3: `Layout.vue` 最终结构**

```vue
<script setup lang="ts">
import Sidebar from "./Sidebar.vue";

defineProps<{ hasUpdate: boolean }>();
const emit = defineEmits<{ "check-update": [] }>();
</script>

<template>
  <div class="app-shell">
    <Sidebar :has-update="hasUpdate" @check-update="emit('check-update')" />
    <main class="app-main"><router-view /></main>
  </div>
</template>
```

（样式沿用 Task 5 骨架。）

- [ ] **Step 4: `ChannelTabs.vue`** —— 对照原 tsx 一比一迁移（`router-link` + 激活态样式）。

- [ ] **Step 5: 走 0.5 标准流程后提交**

```bash
git add src/components/layout && git commit -m "refactor(front): 布局层迁移 Vue（侧边栏/渠道页签）"
```

### Task 9: Markdown 与 JSON 渲染

**Files:**
- Create: `src/components/MarkdownView.vue`
- Create: `src/components/JsonView.vue`
- Create: `src/lib/markdown.ts`

- [ ] **Step 1: 读原文件**中 react-markdown 的使用点：`grep -rn "react-markdown\|ReactMarkdown" src --include="*.tsx"` 列出全部调用处及传入插件（remark-gfm、rehype-raw、rehype-sanitize），核对每个调用点的渲染容器 class 与自定义组件覆盖（如代码块、链接）。

- [ ] **Step 2: `src/lib/markdown.ts` 完整内容**

```ts
import MarkdownIt from "markdown-it";
import DOMPurify from "dompurify";

/** GFM 语法 + HTML 白名单净化，渲染语义对齐原 react-markdown(rehype-raw+sanitize) 管道。 */
const md = new MarkdownIt({ html: true, linkify: true, breaks: true });

export function renderMarkdown(source: string): string {
  return DOMPurify.sanitize(md.render(source ?? ""), {
    ALLOWED_TAGS: [
      "h1","h2","h3","h4","h5","h6","p","a","ul","ol","li","blockquote","pre","code",
      "table","thead","tbody","tr","th","td","hr","br","strong","em","del","img","span","div","input","sup",
    ],
    ALLOWED_ATTR: ["href","src","alt","title","class","target","rel","align","type","checked","disabled","start"],
    ALLOWED_PROTOCOLS: ["http","https","mailto"],
  });
}
```

- [ ] **Step 3: `MarkdownView.vue`**

```vue
<script setup lang="ts">
import { computed } from "vue";
import { renderMarkdown } from "../lib/markdown";

const props = defineProps<{ source: string }>();
const html = computed(() => renderMarkdown(props.source));
</script>

<template>
  <div class="markdown-view" v-html="html" />
</template>

<style scoped lang="scss">
.markdown-view {
  font-size: 14px;
  line-height: 1.7;
  color: var(--el-text-color-primary);
  :deep(pre) {
    background: var(--el-fill-color-light);
    border-radius: var(--el-border-radius-base);
    padding: 12px;
    overflow: auto;
  }
  :deep(code) { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  :deep(a) { color: var(--el-color-primary); }
  :deep(table) { border-collapse: collapse; }
  :deep(th), :deep(td) { border: 1px solid var(--el-border-color); padding: 6px 10px; }
}
</style>
```

- [ ] **Step 4: `JsonView.vue`** —— 对照原 `HighlightedJson`（KnowledgeBasePage.tsx:237-293，`JSON_TOKEN_RE` 正则逐字搬移）实现：`highlight.js` 不适合此正则分词方案，**保留原正则逐 token 着色逻辑**，用 `v-html` 输出由白名单转义后的 token span（键/字符串/数字/布尔各一语义色，取 `--el-color-primary` / `--el-color-success` / `--el-color-warning` / `--el-color-danger`）。组件签名 `defineProps<{ text: string }>()`。

- [ ] **Step 5: 走 0.5 流程后提交**

```bash
git add src/components/MarkdownView.vue src/components/JsonView.vue src/lib/markdown.ts
git commit -m "refactor(front): Markdown 与 JSON 渲染组件迁移 Vue"
```

### Task 10: 桌面专属与共享小件

**Files:**
- Create: `src/components/WebAdminGate.vue`（自 `src/components/WebAdminGate.tsx` 迁移）
- Create: `src/components/UpdateChecker.vue`（自 `src/components/UpdateChecker.tsx`，359 行）
- Create: `src/components/logs/ObservabilityCards.vue`（自 `src/components/logs/ObservabilityCards.tsx`）
- Create: `src/components/ImportDialog.vue`（自 `src/components/ImportDialog.tsx`，405 行，Channels 与 KB 共用）
- Create: `src/components/MappingChips.vue`、`src/components/MappingSection.vue`（自同名 tsx 迁移）
- Create: `src/components/channel-form/ModelSyncModal.vue`、`src/components/channel-form/MappingRow.vue`（自同名 tsx 迁移）

- [ ] **Step 1: 逐文件走 0.5 标准流程**。要点：
  - `WebAdminGate`：props/emits 与原一致（原文件 `invoke` 3 处全部经 `../lib/api` 对应 API，禁止直接散写命令名；若有例外按原样经 `../lib/runtime` 的 `invoke`）。
  - `UpdateChecker`：进度与错误状态逐条对照；`relaunch` 等 plugin-process 调用经原路径不变。
  - `ObservabilityCards`：纯展示卡片，`el-card` + `el-statistic` 或自定义数值卡。
  - `ImportDialog`：`el-dialog` + `el-upload` 不合适（后端要 base64/文本而非 multipart），保留原「选文件→读取→提交」流程（`pickFileAsText` / `pickFileAsBase64` 来自 `../lib/web`，原样调用）。
  - `MappingSection` / `MappingRow` / `ModelSyncModal` / `MappingChips`：使用 Task 7 的 `useModelMappings` composable，`markSynced` 时序逐行对照原注释语义。

- [ ] **Step 2: `src/components/Select.tsx` 不迁移**——所有使用点（KnowledgeConnectionPanel、auth/ResetCreditDialog、auth/ProviderPills、ImportDialog、ChannelForm、RouteMapCard）在各自任务中直接改用 `el-select`。

- [ ] **Step 3: 走 0.5 流程后提交**

```bash
git add src/components && git commit -m "refactor(front): 共享组件迁移 Vue（导入/映射/更新/可观测卡片）"
```

---

## 阶段三：简单页

### Task 11: 设置页

**Files:**
- Create: `src/pages/settings/SettingsPage.vue`（自 `src/pages/SettingsPage.tsx`，1047 行）
- Create: `src/components/PanelSettingsSection.vue`（自同名 tsx，202 行）

- [ ] 走 0.5 流程。要点：主题切换选项改调 `applyTheme`（`src/lib/theme.ts`）；服务端区块锚点 `#server` 保留（Sidebar「服务配置」图标指向 `/settings#server`，用 `route.hash` 滚动定位）；表单用 `el-form`，保存按钮 `el-button type="primary"`。

### Task 12: 密钥页

**Files:**
- Create: `src/pages/api-keys/ApiKeysPage.vue`（自 `src/pages/ApiKeysPage.tsx`，943 行）

- [ ] 走 0.5 流程。要点：密钥列表 `el-table`；创建弹窗 `el-dialog` + `el-form`；sk-waliapi 密钥展示/复制用 `writeClipboard`（`../../lib/runtime`）；删除确认 `ElMessageBox.confirm`。

### Task 13: Auth 渠道页

**Files:**
- Create: `src/pages/auth-channels/AuthChannelsPage.vue`（自 `src/pages/AuthChannelsPage.tsx`，413 行）
- Create: `src/components/auth/AccountList.vue`、`AccountCard.vue`、`EditModal.vue`、`LoginModal.vue`、`ProviderPills.vue`、`ResetCreditDialog.vue`（自 `src/components/auth/` 同名 tsx 迁移；先 `ls src/components/auth/` 确认全集，逐一迁移，不遗漏）

- [ ] 走 0.5 流程。要点：OAuth 登录流程（`LoginModal`）保持原事件/端口监听逻辑；`ProviderPills`、`ResetCreditDialog` 中原自封装 `Select` 改 `el-select`；`MappingChips`、`EditModal` 用 Task 10 已迁组件。

---

## 阶段四：中等页

### Task 14: 仪表盘

**Files:**
- Create: `src/pages/dashboard/DashboardPage.vue`（自 `src/pages/DashboardPage.tsx`，1103 行）
- Create: `src/pages/dashboard/components/RouteMapCard.vue`（自 `src/components/RouteMapCard.tsx`，1099 行；内部若超长再按区块拆子组件，拆分清单写进提交说明）
- Create: `src/pages/dashboard/components/TokenHeatmap.vue`（自 `src/components/TokenHeatmap.tsx`，221 行，仅仪表盘使用）
- Create: `src/pages/dashboard/components/` 下其余卡片组件（读原文件按其内部区块拆：统计卡、图表卡等，每个原内联子组件一个文件）

- [ ] 走 0.5 流程。要点：图表若原为手写 SVG/div 保持实现方式不变（不引入 echarts——YAGNI）；`ObservabilityCards` 从 Task 10 组件导入。

### Task 15: 使用页（含应用配置面板）

**Files:**
- Create: `src/pages/usage/UsagePage.vue`（自 `src/pages/UsagePage.tsx`，891 行）
- Create: `src/pages/usage/components/AppConfigPanel.vue`、`src/pages/usage/components/getAppIcon.ts`（自 `src/pages/AppConfigPage.tsx`，545 行；`getAppIcon` 若为纯函数映射表则入 ts 文件）

- [ ] 走 0.5 流程。要点：原 `AppConfigPage.tsx` 整文件迁入 `usage/components/` 并拆分导出；`/prompt-templates` 重定向已由路由层处理，页面内不再处理。

### Task 16: 渠道页

**Files:**
- Create: `src/pages/channels/ChannelsPage.vue`（自 `src/pages/ChannelsPage.tsx`，813 行）

- [ ] 走 0.5 流程。要点：`ChannelTabs`（Task 8）、`ImportDialog`（Task 10）、`MappingChips`（Task 10）直接复用；渠道卡片列表、启停开关（`el-switch`）、连通测试按钮与进度反馈逐条对照。

### Task 17: 渠道表单

**Files:**
- Create: `src/pages/channels/components/ChannelForm.vue`（自 `src/components/ChannelForm.tsx`，1586 行）
- Create: `src/pages/channels/components/channel-form/` 下拆分件：预设选择、基础信息、密钥列表（多 Key 负载）、超时与代理设置等（读原文件按区块拆；`MappingRow`、`ModelSyncModal` 用 Task 10 组件；`useModelMappings`、`useGlobalFroms` 用 Task 7 composable）

- [ ] 走 0.5 流程。要点：新建/编辑双模式、模型映射编辑（含开关关闭对）、Key 列表增删、渠道预设联动表单——逐条对照原交互清单。

---

## 阶段五：重型页

### Task 18: Wiki 进度全局订阅 composable

**Files:**
- Create: `src/pages/services/composables/useModuleWikiProgress.ts`
- 参考: 原 `src/pages/KnowledgeBasePage.tsx:105-121`（`wikiProgressSubs` / `patchWikiProgress` / `useModuleWikiProgress`）

- [ ] **Step 1: 完整实现**

```ts
import { ref, onMounted } from "vue";
import type { WikiProgressEntry } from "../../../types";

/**
 * 模块级全局单例：跨子组件共享 Wiki 摄入进度（原 React 版为模块级
 * Set<() => void> 订阅表 + patch 通知，语义等价迁移）。
 */
const progress = ref<Record<string, WikiProgressEntry>>({});
const subscribers = new Set<() => void>();

function patchWikiProgress(updater: (prev: Record<string, WikiProgressEntry>) => Record<string, WikiProgressEntry>) {
  progress.value = updater(progress.value);
  subscribers.forEach((notify) => notify());
}

export function useModuleWikiProgress() {
  onMounted(() => {
    const notify = () => { /* 触发本组件重渲染：读取方直接用返回的 ref，此处保留占位语义 */ };
    subscribers.add(notify);
    // Vue 的 ref 已自动追踪，notify 仅维持订阅表规模语义与原实现一致
  });
  return progress;
}

export { patchWikiProgress };
```

说明：Vue 的 `ref` 深层响应让「订阅表」天然退化——读方拿到同一 `ref` 自动更新；保留 `subscribers` 集合仅为语义兼容原注释（若实现中确认无消费方可删，删除时在提交说明记录）。`onMounted` 若无实际动作则省略，以最简等价实现为准（提交说明记录取舍）。

- [ ] **Step 2: 提交**

```bash
git add src/pages/services/composables && git commit -m "refactor(front): Wiki 进度订阅迁移 composable"
```

### Task 19: 服务页壳

**Files:**
- Create: `src/pages/services/ServicesPage.vue`

- [ ] **Step 1: 读原文件** `KnowledgeBasePage.tsx:145-236`（主组件与 serviceTab 推导），确认 `/services` 无 tab 段时的默认子模块（原三元链兜底为 skills，但推导逻辑以原文件为准）。

- [ ] **Step 2: 实现要点**：从 `useRoute()` 取 `params.tab`，映射到六个子模块组件（全部 `defineAsyncComponent` 懒加载，文件在后续任务创建——本任务先建壳文件并把 import 指向约定路径，子模块任务补齐文件后构建即通）；子模块顶部导航 UI 对照原 tab 按钮（可用 `el-tabs` 或保持原按钮组样式）；路由切换同步 `router.replace` 保持 URL 与子模块一致。

- [ ] **Step 3: 提交** `refactor(front): 服务页壳与子模块路由联动`

### Task 20: 服务-知识库子模块（最大单体）

**Files:**
- Create: `src/pages/services/knowledge/`
  - `KnowledgeSection.vue`（自 `KnowledgeBaseSection`，原文件 900-1034 行附近起头）
  - `components/KbList.vue`（1090-1239）
  - `components/KbDetail.vue`（1239-1314）
  - `components/KbTagsBar.vue`（1034-1090）
  - `components/tabs/SourcesTab.vue`（1314-1530，含 SourceIcon/SourceStatusBadge/IndexStatusBadge 小件——三者若仅此使用则内联进本文件或独立小文件，执行时按引用范围定并在提交说明记录）
  - `components/tabs/IndexTab.vue`（1761-1961）
  - `components/tabs/DocumentsTab.vue`（1961-2315）
  - `components/tabs/SearchTab.vue`（2315-?，读原文件确认结束行）
  - `components/ImportSourceModal.vue`（1530-1761）
  - `components/KnowledgeConnectionPanel.vue`（自 `src/components/KnowledgeConnectionPanel.tsx`，仅 KB 使用）
- 参考: `git show develop:src/pages/KnowledgeBasePage.tsx`（6189 行，行号区间为指引非硬边界，以实际为准）

- [ ] 走 0.5 流程。要点：建库/列表/详情/五 Tab（来源、索引、文档、检索、连接面板）/导入弹窗的上传流程（`pickFileAsBase64`/`onFileDrop` 拖放、OCR 扫描件流程）、索引进度 SSE 事件订阅（`runtime.listen` + `onBeforeUnmount` unlisten）、检索问答流式展示——逐条对照；`el-table` 承载文档/分块列表，上传进度 `el-progress`。

### Task 21: 服务-Wiki 与 MCP 子模块

**Files:**
- Create: `src/pages/services/wiki/WikiSection.vue`（自原文件 3849 行起至 knowledge 区块后的 Wiki 全部内容，读原文件确认区间）+ `wiki/components/` 拆分件（页面列表、编辑器、wikilink 处理、摄入进度条）
- Create: `src/pages/services/mcp/McpSection.vue`（自原文件 294-673）+ `mcp/components/`（工具列表、JSON 调试器用 `JsonView`/`HighlightedJson` 逻辑、TOOL_ICONS 映射原样搬移）

- [ ] 走 0.5 流程。要点：Wiki 摄入进度消费 Task 18 composable；MCP 工具调用测试流程逐条对照。

### Task 22: 服务-技能与提示词子模块

**Files:**
- Create: `src/pages/services/skills/SkillsSection.vue`（自原文件 673-900）
- Create: `src/pages/services/prompts/PromptTemplatesSection.vue`（自 `src/components/PromptTemplatesSection.tsx`，212 行）

- [ ] 走 0.5 流程后提交（与 Task 21 可合并提交）。

### Task 23: 服务-软件子模块

**Files:**
- Create: `src/pages/services/software/SoftwareSection.vue` + `software/components/`（自 `src/pages/SoftwarePage.tsx`，1354 行，按区块拆：能力总览、安装管理、运行状态等，拆分清单写进提交说明）

- [ ] 走 0.5 流程后提交。

---

## 阶段六：Web 面板子包

### Task 24: 会话守卫与布局接线

**Files:**
- Create: `web/src/router/index.ts`（登录/改密/主面板三级路由）
- Modify: `web/src/App.vue`（tsx → vue）
- Create: `web/src/lib/auth.ts`（自 `web/src/lib/auth.ts` 原样平移——先 `ls web/src/lib/` 确认文件全集，shim 文件一律不动）
- Create: `web/src/main.ts`

- [ ] **Step 1: `web/src/router/index.ts` 要点**：`/login`、`/change-password`、`/*`（RequireAuth 等价全局前置守卫：无 token → `/login`；`checkAuth()` 返回 `must_change_password` → `/change-password`；网络抖动不强制登出——对照原 `web/src/App.tsx:40-78` 逐语义迁移）；会话过期：监听 `WEB_UNAUTHORIZED_EVENT`（`@app/lib/runtime` 导出）全局清 token 跳 `/login`，等价原 `UnauthorizedWatcher`。

- [ ] **Step 2: `web/src/App.vue`**：主题初始化同桌面（`applyTheme` 从 `@app/lib/theme` 导入）+ `el-config-provider` 不需要 + `router-view`。

- [ ] **Step 3: `web/src/main.ts`**：与桌面 `main.ts` 同构，`web.scss` 引入；web 专属 `createRouter` 挂载。

- [ ] **Step 4: 构建 `pnpm --filter waliapi-web build` 零错误后提交** `refactor(web): Web 面板守卫与入口迁移 Vue`

### Task 25: 登录与改密页

**Files:**
- Create: `web/src/pages/LoginPage.vue`、`web/src/pages/ChangePasswordPage.vue`（自同名 tsx 迁移）

- [ ] 走 0.5 流程（读 `web/src/pages/*.tsx` 原文件）。要点：token 写入 localStorage `waliapi_admin_token` 的键名不变；登录成功跳转 `redirect` 参数保持；表单 `el-form` 校验规则对照原实现。

---

## 阶段七：收尾

### Task 26: 清除 React 残留

**Files:**
- Delete: `src/` 下全部 `.tsx` 与 `src/components/`、`src/pages/` 下已迁空的原目录、`src/hooks/`（已空）
- Modify: `tsconfig.json`（移除过渡期 `exclude`）、`package.json`、`web/package.json`

- [ ] **Step 1: 删除残留**

```bash
git ls-tree -r HEAD --name-only | grep '\.tsx$'   # 确认清单：此时应仅剩尚未迁走文件（正常应为空）
git rm $(git ls-files '*.tsx')
rmdir src/pages/*.tsx.d 2>/dev/null || true       # 清理空目录（按实际结构调整）
```

- [ ] **Step 2: 移除依赖**

```bash
pnpm remove react react-dom react-router-dom lucide-react react-markdown react-syntax-highlighter @types/react-syntax-highlighter rehype-raw rehype-sanitize remark-gfm class-variance-authority tailwind-merge @types/react @types/react-dom
pnpm remove -D tailwindcss @tailwindcss/vite @vitejs/plugin-react
pnpm --filter waliapi-web remove react react-dom react-router-dom lucide-react react-markdown react-syntax-highlighter @types/react-syntax-highlighter rehype-raw rehype-sanitize remark-gfm class-variance-authority tailwind-merge zustand @tanstack/react-query
pnpm --filter waliapi-web remove -D tailwindcss @tailwindcss/vite @vitejs/plugin-react
```

（若某包实际未被两端 package.json 声明，pnpm 会报 not found——按报错从命令中剔除该包重跑。）

- [ ] **Step 3: `tsconfig.json` 移除 `"exclude"` 与残留 `"jsx"`；全量检查 `grep -rn "react\|tailwind" src web/src --include="*.ts" --include="*.vue" -i` 应无源码级引用**

- [ ] **Step 4: 双端构建**

```bash
pnpm build && pnpm --filter waliapi-web build
```

- [ ] **Step 5: 提交** `chore(front): 移除 React / Tailwind 残留依赖与文件`

### Task 27: 四类构建全通过

- [ ] 桌面 dev：`pnpm tauri dev`，窗口正常渲染、托盘存在。
- [ ] 桌面 bundle：`pnpm tauri build`（macOS 本地产物自验即可，交付打包按仓库流程另行走 `build-nsis` 等——本任务只验证可构建）。
- [ ] Web 面板：`pnpm --filter waliapi-web build`，产物 `web/dist/` 存在。
- [ ] Headless：`cd src-tauri && cargo build --release --bin waliapi-web --no-default-features --features embed-web`，确认 `git diff src-tauri --stat` 为**空**（后端零改动铁律）。

### Task 28: 人工回归（对照设计文档 §10 清单逐项勾选）

- [ ] 渠道 / 密钥 / Auth / 仪表盘 / 使用 / 日志 / 六服务子模块 / 设置（暗亮切换）/ 桌面专属（托盘、更新、拖放）/ Web（登录、改密、401、SSE 重连）——逐项在真实环境核对，发现问题回到对应任务文件修复后复验。

### Task 29: 文档同步与合并

**Files:**
- Modify: `AGENTS.md`（技术栈表、仓库结构中 React → Vue 相关段落、前端约定段）
- Modify: `README.md`（如有技术栈描述）

- [ ] 更新技术栈描述（React 19 → Vue 3 + Element Plus；构建命令中 `tsc` → `vue-tsc`）；结构树里 `hooks/` → `composables/`。**此改动不改 AGENTS.md 的既有用户偏好条款，仅更新事实性描述。**
- [ ] 全量 `git diff develop --stat` 复核：`src-tauri/` 无改动。
- [ ] 提交并请求合并 `feat/vue3-frontend` → `develop`。

---

## Self-Review 记录

1. **Spec 覆盖**：设计文档 §6 平移层（Task 5/6/7 的 lib 平移 + 铁律）、§7.1 目录（各任务文件清单）、§7.2 拆分（Task 14/17/18/20/21/23）、§8 视觉（Task 4 + 0.3/0.4 基线）、§9 七步（阶段一~七）、§10 回归（Task 28）、§11 风险（0.2 订阅铁律 / Task 9 Markdown 对齐 / Task 18 订阅语义 / Task 27 零 diff 验证）均有对应任务。设计文档 §9 的「步骤 2 通用层」对应 Task 7-10。
2. **占位符扫描**：页面任务中的「读原文件确认区间/拆分清单写进提交说明」是对 6189/2300/1586/1354 行巨型文件的必要执行时决策点，均给出了确认方法与记录要求，非 TBD。
3. **类型一致性**：`ServiceTab` / `applyTheme` / `useModelMappings` / `patchWikiProgress` 等跨任务符号在首次定义处给出签名，后续任务按名引用；`applyTheme` 的 `<script setup>` 导出问题已在 Task 6 内修正为独立 `src/lib/theme.ts`。
