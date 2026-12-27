# WaLiAPI 前端迁移设计：React → Vue 3 + Element Plus

> 日期：2026-12-27
> 状态：待用户审核
> 分支计划：`feat/vue3-frontend`（自 main 拉出，完成后合并）
> 前提约束：**业务逻辑不能改变**——后端零改动，命令名 / 参数 / 事件名 / 类型定义全部不变，交互行为不变，仅视图层实现技术更换并做主题级美化。

## 一、背景与目标

当前前端为 React 19 + TypeScript + Tailwind CSS 4 手写风格，视觉上缺乏组件库级别的统一规范。目标：

1. 将视图层从 React 重写为 **Vue 3（`<script setup lang="ts">`）+ Element Plus**，全程 TypeScript。
2. 借重写之机完成**主题级美化**：统一主色 / 圆角 / 间距，完善暗色与亮色主题。
3. 保留现有架构核心资产：统一命令传输层、Web 面板组件复用机制、桌面 / Headless 双产物形态。

## 二、决策记录

| # | 决策点 | 结论 |
|:--|:---|:---|
| 1 | 迁移路径 | **新分支一次性切换**。React 与 Vue 组件无法在同一棵组件树共存，不做分端渐进；主分支 React 版在合并前可随时发版 |
| 2 | 美化程度 | **主题级美化**：Element Plus 主题变量定制 + 组件库接管视觉基线，不做深度定制动效 |
| 3 | 巨型文件 | **拆分**。`KnowledgeBasePage.tsx`（6189 行）与 `LogsPage.tsx`（2300 行）按子模块拆为目录，业务逻辑与交互行为不变，仅代码组织变化 |
| 4 | 样式方案 | **纯 Element Plus + scoped SCSS**。移除 Tailwind 全家桶，不与 Tailwind 混用 |
| 5 | 语言 | **全程 TypeScript**。`<script setup lang="ts">`，沿用 strict 严格选项，类型检查换 `vue-tsc` |

## 三、现状盘点（可行性依据）

### 3.1 规模

- 前端源码：`src/` 共 59 个 TS/TSX 文件，约 **25841 行**。
- 业务逻辑层（与框架无关的纯 TS，可原样平移）：约 **2350 行**

| 文件 | 行数 | 职责 |
|:---|:---|:---|
| `src/lib/api.ts` | 817 | 全部命令封装，**全前端 174 处 invoke 全部收口于此** |
| `src/lib/runtime.ts` | 204 | 统一命令传输（桌面 Tauri IPC / Web HTTP `/admin/api/invoke`）+ SSE 事件订阅 |
| `src/types/index.ts` | 913 | 唯一类型源 |
| `src/lib/curl.ts` | 257 | cURL 解析 |
| `src/lib/constants.ts` | 164 | 常量 |
| `src/lib/web.ts`、`src/lib/updater-sources.ts` | — | Web 运行时判断、更新源 |

- 视图层（需重写）：8 个路由页组件（服务页为容器，另含六子模块）+ 组件约 **2.3 万行**。
- Web 面板独立代码：`web/src/` 仅 `App.tsx`（登录守卫 + 会话过期处理）+ 登录页 + 改密页，其余全部通过 `@app` 别名复用 `src/`。

### 3.2 页面与路由全集

侧边栏七项导航：仪表盘 `/`、使用 `/usage`、渠道 `/channels`（含 Auth 渠道 `/channels/auth`）、密钥 `/api-keys`、服务 `/services`、日志 `/logs`、设置 `/settings`。

「服务」页实为六子模块容器：`KnowledgeBasePage.tsx` 按 `serviceTab` 切换知识库 / Wiki / MCP / 软件 / 提示词模板 / 技能（`SoftwarePage.tsx` 导出的 `SoftwareSection` 被其引用；`AppConfigPage.tsx` 导出的 `AppConfigPanel`、`getAppIcon` 被 UsagePage 引用，非独立路由页）。路由路径与重定向关系见 `src/App.tsx` 与 `web/src/App.tsx`，迁移后一一对应不变。

### 3.3 复用机制（迁移中保持不变）

- `web/vite.config.ts` 以 `@app` 别名指向 `../src` 复用全部页面组件，并以七个 alias 把 `@tauri-apps/*` 替换为 HTTP 实现 shim（`web/src/lib/tauri-shim.ts` 等）。
- 后端：`/admin/api/invoke` 命令分发、`/admin/api/events` SSE 事件桥、`embed-web` 静态资源内嵌、`MockRuntime` 命令适配，均与前端框架无关，**一律不动**。

### 3.4 可行性结论

**可行**。依据：

1. 命令传输层收敛彻底（invoke 仅存在于 `api.ts` / `runtime.ts` / `WebAdminGate.tsx` 三处），业务逻辑与视图完全解耦，平移即可保证行为不变。
2. 后端契约（命令名、参数结构、SSE 事件名）由 `lib` + `types` 层完整承载，重写视图层不触碰契约。
3. 依赖生态均有成熟替代（见下表），无技术堵点。
4. 双产物复用机制与框架无关，仅需更换 Vite 插件。

## 四、技术选型映射

| 现依赖 | 处置 | 替代 | 说明 |
|:---|:---|:---|:---|
| react / react-dom ^19 | 移除 | vue ^3.5 | `<script setup lang="ts">` |
| react-router-dom ^7 | 移除 | vue-router ^4 | 路由表一一对应，保留懒加载 |
| lucide-react | 移除 | lucide-vue-next | 同一图标集官方 Vue 版，图标视觉零差异 |
| react-markdown + remark-gfm + rehype-raw + rehype-sanitize | 移除 | markdown-it + DOMPurify | GFM 语法与净化白名单对齐 |
| react-syntax-highlighter | 移除 | highlight.js | JSON / 代码高亮 |
| class-variance-authority、tailwind-merge | 移除 | clsx（保留） | 随 Tailwind 退场 |
| tailwindcss + @tailwindcss/vite | 移除 | sass | scoped SCSS |
| @vitejs/plugin-react | 替换 | @vitejs/plugin-vue + vue-tsc | 双端 vite.config 同步更换 |
| **@tauri-apps/api + plugin-dialog/opener/process/updater** | **原样保留** | — | JS API 与框架无关，`runtime.ts` 内动态 import 不变 |
| — | 新增 | element-plus + @element-plus/icons-vue | 组件库与补充图标 |
| @tanstack/react-query、zustand（web 子包） | 移除 | — | 已确认死依赖，顺手清理 |

保留不动：`clsx`、`@tauri-apps/*` 全部、`pnpm` workspace 结构、Tauri 构建链。

## 五、范围界定

### 做（In Scope）

- `src/` 全部 `.tsx` 视图重写为 Vue SFC，`hooks/` 转为 `composables/`。
- 巨型文件拆分（见 §7.2）。
- `web/src/` 的 App / 登录页 / 改密页重写，登录守卫改 vue-router 路由守卫。
- 双端 vite 配置、入口、主题基建调整。
- 主题级美化（见 §8）。
- 移除全部 React / Tailwind 依赖。

### 不做（Out of Scope）

- **后端任何改动**（Rust 代码、迁移 SQL、命令定义、事件名）——完成后 `git diff src-tauri` 必须为空。
- 业务功能增删、交互流程变更、接口契约变化。
- 全局状态库引入（现状无全局状态库，继续保持组件内状态 + composable，不新增 Pinia）。
- 深度定制动效 / 毛玻璃 / 渐变等高投入视觉（本期不做，主题变量已为后续留口）。
- 自动化测试框架搭建（前端现状无测试框架，回归靠人工清单，见 §9 / §11）。
- `web/package.json` 中死依赖清理之外的其他依赖治理。

## 六、原样平移层（业务逻辑不变的保障）

以下内容**物理不动**（连 import 路径都不改）：

- `src/lib/`：`api.ts`、`runtime.ts`、`curl.ts`、`constants.ts`、`web.ts`、`updater-sources.ts`
- `src/types/index.ts`

结构性保障：页面重写时命令名 / 参数 / 事件名只允许从 `api.ts` 与 `runtime.ts` 引用，禁止在组件里散落硬编码字符串；SSE 事件订阅一律经 `runtime.listen`。

暗色主题：现有机制为启动时读取 `settings.ui_theme` 设置 `data-theme` 属性，迁移后改为 Element Plus 官方 dark 模式（`document.documentElement.classList` 增删 `dark` 类）。**后端 `ui_theme` 字段与取值不变**，仅前端应用方式调整。

## 七、架构设计

### 7.1 目录结构

```
src/
├── main.ts                     # createApp 入口：挂 Element Plus、主题初始化、router
├── App.vue                     # 根组件：路由出口 + 更新检查（桌面）
├── router/index.ts             # vue-router 4，路径与现有一一对应，页面级懒加载
├── lib/                        # ★ 原样平移（见 §6）
├── types/                      # ★ 原样平移
├── composables/                # useModelMappings、useModuleWikiProgress 等
├── pages/
│   ├── dashboard/              # DashboardPage.vue + components/
│   ├── usage/                  # UsagePage.vue + components/（吸收 AppConfigPanel、getAppIcon）
│   ├── channels/               # ChannelsPage.vue + channel-form/（ChannelForm 按现有子件续拆）
│   ├── auth-channels/
│   ├── api-keys/
│   ├── logs/                   # LogsPage.vue + components/（筛选器、表格、详情等拆出）
│   ├── settings/
│   ├── software/               # SoftwareSection 独立成组件目录
│   └── services/
│       ├── ServicesPage.vue    # 薄壳：按路由段切换六子模块（行为同现 serviceTab 三元链）
│       ├── knowledge/          # KbList / KbDetail / Sources / Index / Documents / Search / ImportSourceModal
│       ├── wiki/
│       ├── mcp/
│       ├── skills/
│       └── prompts/
├── components/                 # 跨页通用：MarkdownView、JsonView、ErrorBoundary（onErrorCaptured 封装）
│   ├── auth/                   # AccountList、LoginModal
│   └── layout/                 # Layout.vue、Sidebar.vue（el-menu）
web/
├── vite.config.ts              # @app alias 机制不变，React 插件换 Vue 插件
└── src/
    ├── App.vue                 # 登录守卫（路由守卫）+ 会话过期统一跳转
    ├── lib/                    # 七个 Tauri shim 原样保留
    └── pages/                  # LoginPage.vue、ChangePasswordPage.vue
```

### 7.2 巨型文件拆分方案

| 现文件 | 行数 | 拆分后 |
|:---|:---|:---|
| `KnowledgeBasePage.tsx` | 6189 | `services/` 六个子目录；知识库子模块再拆 KbList / KbDetail / 五个 Tab / ImportSourceModal；模块级订阅状态 `wikiProgressSubs` 迁为 `useModuleWikiProgress` composable，保持订阅 / 通知时序等价 |
| `LogsPage.tsx` | 2300 | `logs/components/`：筛选器、可观测卡片（现 `ObservabilityCards`）、表格、详情面板 |
| `ChannelForm.tsx` | 1586 | 沿用现有 `channel-form/`（MappingRow、ModelSyncModal 等）继续拆分 |
| `SoftwarePage.tsx` | 1354 | `software/` 目录内按区块拆子组件 |
| `DashboardPage.tsx` | 1103 | `dashboard/components/` 拆卡片组件 |
| `RouteMapCard.tsx` | 1099 | 保留单组件，超长 `<template>` 段按区块拆子组件 |

拆分原则：只动代码组织，不动交互行为与数据流；每拆一层对照原文件核对 props / 事件语义。

### 7.3 双产物构建

- 桌面：`pnpm tauri dev` / `pnpm build`，链路不变（Tauri 2 + vite）。
- Web 面板：`pnpm --filter waliapi-web build`，alias + shim 机制不变，产物仍由 `embed-web` 内嵌进 `waliapi-web` 二进制。
- `vite.config.ts`（主）与 `web/vite.config.ts`：`@vitejs/plugin-react` → `@vitejs/plugin-vue`，其余（端口、代理、alias、Tauri watch 忽略）保持。
- 类型检查接入构建：两端 `package.json` 的 `build` 脚本由 `tsc && vite build` 改为 `vue-tsc --noEmit && vite build`（严格选项沿用现 `tsconfig.json`）。

## 八、视觉规范（主题级美化）

1. **主色**：品牌蓝 `#2F6FED`（取自现有侧边栏品牌阴影色），经 Element Plus CSS 变量注入：`--el-color-primary` 及 `light-3/5/7/9`、`dark-2` 阶梯；全组件自动跟随，不写死颜色。
2. **主题模式**：暗色为默认（沿用现默认值），亮色同步适配；Element Plus dark 模式通过 `html.dark` 类启用。
3. **组件替换基线**：侧边栏 `el-menu`（保留七项导航、子标签、更新红点、5 秒服务状态轮询）；表格 `el-table`（排序 / 斑马纹 / 空态由组件库接管）；表单 `el-form` 统一校验样式；手写 `ConfirmDialog` → `ElMessageBox`；零散提示统一 `ElMessage` / `ElNotification`；危险操作走语义色 `--el-color-danger`。
4. **一致性细节**（沿用用户既有偏好）：统一圆角与间距阶梯；图标配菜单项；弹窗略高于垂直居中；元素显隐加平滑过渡；装饰元素与文本等高、圆角一致。
5. **页面容器**：统一内容区最大宽度与内边距规范，各页一致。

## 九、实施步骤

每步完成后双端构建可运行、可人工验收，再进下一步。

| # | 步骤 | 内容 | 验收 |
|:--|:---|:---|:---|
| 1 | 基建 | 依赖替换、双端 vite 配置、main.ts / App.vue / router 骨架、主题变量、shim 接线 | 桌面窗口与 Web 面板均能启动，空路由可达 |
| 2 | 通用层 | Layout / Sidebar、MarkdownView、JsonView、ErrorBoundary | 框架页（侧边栏 + 空内容区）完整呈现 |
| 3 | 简单页 | 设置、密钥、Auth 渠道 | 页面交互与 React 版一致 |
| 4 | 中等页 | 仪表盘、使用（含 AppConfigPanel）、渠道（含 ChannelForm 拆分） | 渠道增删改查 + 连通测试通过 |
| 5 | 重型页 | 日志拆分重写、服务六子模块拆分重写 | KB 上传 / 索引 / 检索、Wiki、MCP、软件、提示词、技能逐项核对 |
| 6 | Web 子包 | 登录、改密、路由守卫、会话过期跳转 | 登录 / 改密 / 401 自动跳登录全通 |
| 7 | 收尾 | 删除 React / Tailwind 依赖、`vue-tsc` 零错误、双端 release 构建、全量人工回归 | §11 验收标准全绿 |

## 十、回归验收清单（人工）

- **渠道**：列表 / 新建 / 编辑 / 删除 / 启停 / 连通测试 / 模型映射 / 多 Key 负载。
- **密钥**：生成 / 吊销 / 权限范围。
- **Auth 渠道**：OAuth 登录（桌面开浏览器）/ 账号列表 / Token 刷新状态。
- **仪表盘 / 使用**：统计数字与图表数据一致；应用配置面板。
- **日志**：筛选 / 分页 / 详情 / 可观测卡片。
- **服务-知识库**：建库 / 上传文档 / 索引进度（SSE 事件驱动）/ 检索问答。
- **服务-Wiki**：页面增删改 / wikilink 跳转 / 摄入进度。
- **服务-MCP / 软件 / 提示词 / 技能**：各子模块主流程。
- **设置**：暗 / 亮主题切换生效、语言、端口修改、面板设置。
- **桌面专属**：系统托盘、更新检查红点与弹窗、文件拖放（KB 上传）、窗口主题跟随。
- **Web 面板**：登录 / 改密 / 会话过期统一跳转 / 断线 SSE 自动重连。
- **构建**：`pnpm build`、`pnpm --filter waliapi-web build`、桌面 `tauri build`、headless `cargo build --release --bin waliapi-web --no-default-features --features embed-web` 均成功。

## 十一、风险与应对

| 风险 | 影响 | 应对 |
|:---|:---|:---|
| 2.3 万行视图重写，工作量最大 | 工期 | 按步骤 1→7 由易到难分批，每批可运行可回退 |
| 前端无自动化测试，无回归网 | 行为回归 | §10 人工清单逐步骤验收；`vue-tsc` strict 兜底类型层 |
| Markdown 渲染差异（unified → markdown-it） | 展示 / XSS | GFM 语法与 DOMPurify 白名单对齐，用现有页面内容抽查 |
| React → Vue 心智差异（受控组件、副作用时序、列表 key） | 行为偏差 | 每页重写前先读原文件交互逻辑，完成后对照验收 |
| 模块级可变状态（wikiProgress 订阅）迁移走样 | 索引进度丢失 | composable 化保持订阅 / 通知时序等价，步骤 5 专项核对 |
| 桌面专属能力（拖放 / 托盘 / 更新 / OAuth） | 平台回归 | 均已封装在 `runtime.ts`，组件层照用；§10 单列桌面专属项 |
| SSE 断线重连逻辑被破坏（`runtime.listen` 内实现） | 事件静默丢失 | `runtime.ts` 物理不动，仅组件侧消费方式重写，§10 Web 项覆盖 |

## 十二、交付物

- 分支 `feat/vue3-frontend` 上的完整 Vue 3 前端（`src/` 重写 + `web/` 重写 + 双端构建配置）。
- 本设计文档随分支提交。
