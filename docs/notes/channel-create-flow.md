# 从「新建渠道」看 WaLiAPI 的代码调用流程

本文以一次「新建渠道」操作为线索，从一个按钮点击一路追到 SQLite 落库，完整梳理前端 → 传输层 → 后端命令 → 仓储 → 数据库的调用关系，并解释沿途出现的 Rust 概念与技术。面向 Rust 小白，但只讲这条链路上真实发生的事，不铺陈无关知识。

文中 `文件:行号` 均可在仓库中定位，建议边看边对照源码。

## 先建立两个前提

一是**同源码、两条运行路径**。前端 Vue 代码是同一套，但运行环境有两种：桌面端（Tauri 窗口）和 Web 管理面板（headless 服务的浏览器页面）。两者调用**同一个后端命令函数**，区别只在「命令怎么送到 Rust」这一跳（见传输层一节）。

二是**分层心智模型**。把这条链路想成六层，从上到下：

```
前端 UI（页面 / 表单）
   → 前端传输层（runtime.ts：Tauri IPC 或 HTTP）
   → 后端命令入口（Tauri 注册 ／ Axum dispatch）
   → 命令实现（commands::channel::create_channel_impl）
   → 仓储层（db::repository::create_channel）
   → 数据库（SQLite：INSERT INTO channels）
   → 返回 DTO（掩码、身份归一化）→ 前端刷新
```

## 全景调用链

用两张图从两个视角表达：**图 1-1 按「层」看**——谁调用谁、桌面与 Web 在哪分叉、又在哪合流；**图 1-2 按「时间」看**——一次新建渠道从点击到落库的完整时序。

```mermaid
flowchart TD
    classDef core fill:#06aebf,stroke:#06aebf,color:#fff
    classDef service fill:#0086ff,stroke:#0086ff,color:#fff
    classDef decision fill:#ff8711,stroke:#ff8711,color:#fff
    classDef warn fill:#ff8711,stroke:#ff8711,color:#fff
    classDef success fill:#17ca52,stroke:#17ca52,color:#fff
    classDef ext fill:#466ff2,stroke:#466ff2,color:#fff

    subgraph ui["前端 UI 层（桌面 / Web 共用）"]
        A(["点击『新建渠道』<br/>ChannelsPage.openCreate"]):::core
        B["表单提交 handleSubmit<br/>validate() 本地校验"]:::service
        C{"草稿连通性测试<br/>全部端点 passed？"}:::decision
        D["组装 CreateChannelInput<br/>doSave → buildCreateInput"]:::service
        D2["弹窗强制保存<br/>handleForceSave"]:::warn
    end

    subgraph trans["前端传输层 runtime.ts"]
        E["channelApi.create → invoke()"]:::service
        F1["Tauri IPC<br/>tauriInvoke"]:::ext
        F2["HTTP<br/>POST /admin/api/invoke"]:::ext
    end

    subgraph entry["后端命令入口"]
        G1["lib.rs generate_handler<br/>create_channel"]:::core
        G2["admin_routes.rs dispatch<br/>匹配 create_channel"]:::core
    end

    subgraph biz["后端实现 / 仓储 / 数据"]
        H["create_channel_impl<br/>validate_create_receipt 收据门禁"]:::service
        I["Repository::create_channel<br/>plan_channel_identity 身份双写"]:::service
        J[("SQLite<br/>INSERT INTO channels")]:::success
        K["replace_channel_api_keys<br/>多 Key 事务"]:::success
        L["返回 ChannelDto（掩码）<br/>emit('saved') 刷新列表"]:::success
    end

    A --> B
    B --> C
    C -->|全部通过| D
    C -->|有失败| D2
    D2 --> D
    D --> E
    E --> F1
    E --> F2
    F1 --> G1
    F2 --> G2
    G1 --> H
    G2 --> H
    H --> I
    I --> J
    J --> K
    K --> L

    style ui fill:#06aebf10,stroke:#06aebf,stroke-width:2px
    style trans fill:#0086ff10,stroke:#0086ff,stroke-width:2px
    style entry fill:#06aebf10,stroke:#06aebf,stroke-width:2px
    style biz fill:#17ca5210,stroke:#17ca52,stroke-width:2px

    linkStyle 0,1,2,5,6,7,8,9,10,11,12 stroke:#0086ff,stroke-width:2px
    linkStyle 3,4 stroke:#ff8711,stroke-width:2px
    linkStyle 13,14,15 stroke:#17ca52,stroke-width:2px
```

> 图 1-1 新建渠道分层调用链路图。前端 UI 与传输层为桌面 / Web 共用，运行期由 `runtime.ts` 分流到 Tauri IPC 或 Axum HTTP，最终合流到同一个 `create_channel` 命令与仓储；橙线为测试失败后的强制保存分支，绿线为落库与返回阶段。

```mermaid
sequenceDiagram
    autonumber
    participant U as 用户
    participant P as 页面/表单<br/>ChannelsPage·ChannelForm
    participant API as 传输层<br/>api.ts·runtime.ts
    participant T as Tauri 入口<br/>generate_handler
    participant W as Axum 入口<br/>admin_routes
    participant C as 命令实现<br/>create_channel_impl
    participant R as 仓储<br/>Repository
    participant DB as SQLite

    U->>P: 点击『新建渠道』
    P->>P: validate() 本地校验
    rect rgba(0,134,255,0.1)
    P->>API: testDraft(buildDraftInput)
    API-->>P: DraftChannelTestResult<br/>(draft_fingerprint / test_run_id)
    end
    alt 全部端点 passed
        P->>P: doSave(force_save=false) 自动保存
    else 有失败
        P->>P: handleForceSave() 弹窗强制保存
    end
    rect rgba(23,202,82,0.1)
    P->>API: create(buildCreateInput + 收据)
    API->>API: invoke() 按运行环境分流
    end
    rect rgba(6,174,191,0.1)
    alt 桌面端
        API->>T: Tauri IPC invoke('create_channel')
        T->>C: create_channel(input, state)
    else Web 端
        API->>W: HTTP POST /admin/api/invoke
        W->>C: dispatch('create_channel')
    end
    end
    rect rgba(23,202,82,0.1)
    C->>C: validate_create_receipt() 收据门禁
    C->>R: create_channel(&input)
    R->>R: plan_channel_identity() 身份双写/推断
    R->>DB: INSERT INTO channels
    R->>DB: replace_channel_api_keys()（事务）
    R-->>C: Channel
    C->>R: update_channel_test_result / to_dto_with_keys
    R-->>C: ChannelDto
    end
    C-->>API: ChannelDto（序列化 JSON）
    API-->>P: 返回结果
    P->>P: emit('saved') → 刷新渠道列表
```

> 图 1-2 新建渠道完整时序图。蓝底为不落库的草稿连通性测试阶段；通过后携带收据保存；青蓝底为桌面 / Web 的传输分路；绿底为后端收据门禁、身份双写、主表插入与多 Key 事务直至返回 DTO。

## 前端部分

### 页面入口：ChannelsPage

`src/pages/channels/ChannelsPage.vue` 管理「渠道列表 + 表单弹窗」的显示状态：

- 「新建渠道」按钮触发 `openCreate()`（`ChannelsPage.vue:338`），把 `showForm=true`、`editing=null`，于是渲染表单组件并按「新建」模式工作。
- 表单通过 `<ChannelForm :editing="editing" :duplicate="duplicating" @saved="onSaved" @close="closeForm" />` 挂载（`ChannelsPage.vue:792`）。
- 保存成功后子组件 `emit("saved")`，父组件 `onSaved` 重新拉取渠道列表刷新界面。

`editing`、`duplicating` 两个 prop 决定表单是「新建 / 编辑 / 复制」；新建走的就是 `channelApi.create`。

### 表单：ChannelForm（校验 → 草稿测试 → 保存）

`src/pages/channels/components/ChannelForm.vue` 是这条链路最复杂的前端组件，核心是「保存前先做连通性测试」的流程（T07 门禁）：

- 表单提交绑定 `handleSubmit()`（`ChannelForm.vue:823`）。它先调 `validate()`（`:780`）做纯前端校验：名称非空、Base URL 是 http(s)、按协议校验端点（openai 至少一个端点、anthropic 必须含 messages、ollama 必须含 api_chat）、混合渠道要为每个端点选测试模型、新建时必须填 Key。
- 校验通过后调 `channelApi.testDraft(buildDraftInput())`（`:832`）执行**草稿连通性测试**——注意这一步**不落库**：不创建渠道、不计配额、不写请求日志，只是拿草稿参数真实探测上游。返回结果带一个 `draft_fingerprint`（草稿指纹）和 `test_run_id`。
- 全部端点 `passed` 就自动 `doSave(result, false)`（`:836`）；有失败则打开弹窗，用户可 `handleForceSave()`（`:848`）强制保存。
- `doSave()`（`:803`）里调 `buildCreateInput(rf)`（`:701`）把表单状态组装成后端期望的 `CreateChannelInput`，其中 `rf` 是收据字段（`test_run_id` / `draft_fingerprint` / `force_save`），追加到 payload 末尾（`:732` 的 `...(rf ?? {})`）。
- 最后调 `channelApi.create(input)`（`:810`），成功后 `emit("saved")`。

这里有两个容易忽略但很关键的点：

- `buildCreateInput` 会同时提交「新协议字段」（`protocol` / `provider` / `native_base_url` / `native_endpoints`）和「legacy 字段」（`type` / `base_url`，由 `legacyType()` / `legacyBaseUrl()` 推导）。这是「保存即迁移」：老渠道一旦保存，就补上新的协议身份，同时保留旧字段让旧代码仍能工作。
- `config: proxyConfig()`（`:731`）把代理配置塞进 `config` JSON；`extra_keys`、`request_headers` 也在此时组装成数组。

### 传输层：api.ts + runtime.ts（桌面 vs Web 的分水岭）

`src/lib/api.ts` 只是薄封装，把命令名和参数对齐：

```ts
// api.ts:55
create: (input: CreateChannelInput) => invoke<Channel>("create_channel", { input }),
```

真正的分流在 `src/lib/runtime.ts:44` 的 `invoke<T>(command, args)`：

- 若检测到 Tauri 运行时（`isTauriRuntime()`，判断 `window.__TAURI_INTERNALS__` 是否存在），直接 `tauriInvoke<T>(command, args)` 走 **Tauri IPC**（`runtime.ts:45`）。
- 否则是浏览器，`fetch POST /admin/api/invoke`，body 为 `{ cmd: command, args }`，并带上管理令牌 / Cookie（`runtime.ts:48-57`）。401 会派发 `waliapi:web-unauthorized` 事件通知前端跳登录。

也就是说，**前端所有命令调用都长这样**，桌面和 Web 共用一份业务代码，靠 `runtime.ts` 这一个适配层切换底层传输。这也是 AGENTS.md 强调「新增前后端交互必须走 runtime 层」的原因。

## 后端部分

### 命令入口的两种注册方式

同一个 `create_channel` 函数有两条进入路径：

**桌面端（Tauri IPC）**：命令用 `#[tauri::command]` 标注后，在 `src-tauri/src/lib.rs:310` 的 `tauri::generate_handler![...]` 里登记，其中 `commands::channel::create_channel` 在 `lib.rs:315`。Tauri 会据此把该函数暴露给前端 IPC 调用。

**Web 端（Axum HTTP）**：headless 服务在 `src-tauri/src/server/admin_routes.rs` 的 `dispatch()` 里手写了一张「命令名 → 函数」的分发表。`create_channel` 分支在 `admin_routes.rs:443`：

```rust
"create_channel" => {
    to_json(commands::channel::create_channel(arg(&args, "input")?, state).await)
}
```

`arg(&args, "input")`（`admin_routes.rs:417`）从 JSON 里取出 `input` 并反序列化成 `CreateChannelInput`，缺失键按 `null` 处理（对 `Option<T>` 即 `None`）。这样 Web 端就复用了与桌面**完全相同**的 `commands::channel::create_channel`。

### create_channel 命令与实现

`src-tauri/src/commands/channel.rs:213`：

```rust
#[tauri::command]
pub async fn create_channel(
    input: CreateChannelInput,
    state: tauri::State<'_, std::sync::Arc<AppState>>,
) -> Result<ChannelDto, String> {
    create_channel_impl(input, &*state).await
}
```

拆解这行签名里的 Rust 概念（小白重点）：

- `#[tauri::command]`：过程宏，把普通 `async fn` 变成可被 IPC 调用的命令，自动处理参数反序列化与返回值序列化。
- `input: CreateChannelInput`：前端传的 `input` 对象经 `serde` 反序列化成这个结构体（定义在 `db/models.rs`）。
- `state: tauri::State<'_, Arc<AppState>>`：Tauri 依赖注入的**全局状态**。`AppState`（`lib.rs:55`）里装着 `db`、`test_receipts`、`settings`、`events` 等共享对象，用 `Arc`（原子引用计数）在多线程间共享。
- `Result<ChannelDto, String>`：成功返回序列化后的渠道 DTO，失败返回错误字符串。所有错误最终 `map_err(|e| e.to_string())` 转成 `String` 给前端。

真正的逻辑在同文件的 `create_channel_impl`（`channel.rs:221`）：

- 先 `validate_create_receipt(&input, &state)`（`:227`）做 T07 保存门禁（见下一节）。
- `Repository::new(state.db.pool.clone())` 构造仓储对象——克隆的是 `Arc<SqlitePool>`，即数据库连接池句柄。
- `repo.create_channel(&input).await`（`:230`）落库。
- 若前面有收据校验结果，调用 `repo.update_channel_test_result(channel.id, all_passed)`（`:234`）把 `last_test_at / last_test_ok` 补写进去。
- 最后 `to_dto_with_keys(&repo, channel)` 组装 DTO（含额外 Key 的掩码列表）。

`.await` 表示等待一个异步操作完成，背后由 tokio 运行时调度，不阻塞线程。

### T07 保存门禁：为什么新建也要「凭测试收据」

`validate_create_receipt`（`channel.rs:334`）体现了一个重要设计：**保存动作必须能对上一次测试结果负责**。

- 若 payload 里没有 `test_run_id`（老前端/脚本直接调用），直接 `Ok(None)` 放行（legacy 路径）。
- 否则用 `channel_test::fingerprint_for_draft(...)`（`services/channel_test.rs:263`）根据**当前**草稿字段算出指纹（其中包含对 API Key 的 SHA-256 摘要），再交给 `channel_test::validate_save_receipt(...)` 与进程内收据存储 `state.test_receipts` 比对：
  - 指纹一致 → 说明「测试的就是现在要保存的这版」，放行；
  - 指纹不一致 → 报「草稿已变更」；
  - `force_save = true` → 用户明确强制保存，豁免。

`state.test_receipts` 是 `AppState.test_receipts`（`lib.rs:65`）里的进程内存储，进程重启即清空，所以重启后必须重测。这套机制防止「测试通过的是 A 配置，却保存了 B 配置」。

### 仓储层：create_channel 落库（含身份双写与多 Key）

`src-tauri/src/db/repository.rs:591` 的 `create_channel` 做了这些事，按顺序：

1. 生成主键与时间：`uuid::Uuid::new_v4().to_string()` 得到渠道 id，`now_iso()` 得到 ISO 时间戳（`repository.rs:592-593`）。
2. 序列化 `models` 为 JSON 字符串（`:594`）。
3. `config_with_request_headers(...)`（`:595`，定义在 `:184`）把自定义请求头合并进 `config` JSON，避免为一个可选配置改动表结构。
4. 规范化并序列化 `model_mapping` 与 `model_mapping_disabled`（`:602-619`），`normalize_model_mapping*` 会去空格、剔除空项。
5. `plan_channel_identity(...)`（`:621`，定义在 `:505`）决定协议身份怎么写：
   - 若 `protocol / provider / native_base_url / native_endpoints` 都齐全 → 采用这些新字段，并用 `new_to_legacy()` 反推出兼容旧代码的 `type / base_url`（即**新旧字段双写**），`identity_revision` 至少为 1。
   - 否则 → 用 `resolve_channel_identity()` 从 legacy 字段（`type / base_url / config`）**实时推断**身份，`identity_revision` 保持 0。
   身份推断的纯逻辑都在 `src-tauri/src/core/channel_identity.rs`（`resolve_channel_identity` 在 `:108`），是不碰数据库的纯函数，方便单测。
6. 执行 SQL 插入（`:632`）：

   ```rust
   sqlx::query("INSERT INTO channels (... ) VALUES (?, ?, ...)")
       .bind(&id).bind(&input.name)... .execute(&self.pool).await?;
   ```

   注意两处硬编码：`status` 直接写 `1`（新建即启用），`timeout_secs` 缺省用 `300`（`:652`）。参数用 `?` 占位 + `.bind()` 绑定，天然防 SQL 注入。
7. 若带额外 Key（`input.extra_keys` 非空），调 `replace_channel_api_keys(&id, extra)`（`:668`，定义在 `:1002`）。它在一个**事务**里先 `DELETE` 该渠道旧 Key 再逐条 `INSERT`，`tx.commit()` 提交（`:1008-1032`），实现前端「整表替换」语义。
8. `self.get_channel(&id)` 回读刚插入的行，返回 `Channel` 结构体（`:672`）。

仓储层返回的是 `Result<Channel, sqlx::Error>`——数据库错误原样上抛，由上层转成字符串。

### 返回 DTO：掩码与身份归一化

命令层拿到 `Channel` 后，通过 `impl From<Channel> for ChannelDto`（`channel.rs:87`）转换：

- `resolve_channel_identity(...)` 再次归一化协议身份，输出 `protocol / provider / native_base_url / native_endpoints / executor_kind`；
- `mask_key(&c.api_key)`（`:97`，内部 `crate::utils::secret::mask_secret`）把 Key 打码后返回——**列表/详情默认不回传明文 Key**，只有 `get_channel_api_key` 这个显式命令才返回原文；
- `models / config / model_mapping` 从 JSON 字符串反序列化成结构化值，回给前端直接使用。

`to_dto_with_keys`（`channel.rs:134`）再补上该渠道的额外 Key（同样逐个打码）。最终 `Result<ChannelDto, String>` 经 Tauri IPC 或 Axum `Json` 序列化成 JSON，前端 `onSaved` 收到后刷新列表。

## 涉及的技术与 Rust 概念速查

| 技术 / 概念 | 在本链路的体现 | 作用一句话 |
|:--|:--|:--|
| Vue 3 `<script setup>` + TypeScript | `ChannelsPage.vue`、`ChannelForm.vue` | 组件化 UI，表单状态用 `ref/computed` |
| Element Plus | 表单/弹窗/按钮等控件 | UI 组件库 |
| 统一传输层 `runtime.ts` | `invoke()` 分流 Tauri / HTTP | 一份前端代码同时支持桌面与 Web |
| `#[tauri::command]` 宏 | `create_channel` 函数 | 把 async fn 暴露为 IPC 命令 |
| `tauri::State<Arc<AppState>>` | 命令第二个参数 | 注入全局共享状态 |
| `tauri::generate_handler!` | `lib.rs:310` | 桌面端注册命令清单 |
| Axum `dispatch` | `admin_routes.rs:443` | Web 端手写命令分发表，复用同一函数 |
| serde / serde_json | `CreateChannelInput` 反序列化、`ChannelDto` 序列化 | 前后端 JSON ↔ Rust 结构体 |
| `async` / `.await` + tokio | 全链路 async 函数 | 异步执行，不阻塞线程 |
| sqlx 0.8 | `sqlx::query(...).bind(...).execute(&pool)` | 异步 SQL、参数绑定防注入 |
| `Arc<SqlitePool>` 连接池 | `state.db.pool.clone()` | 多线程共享数据库连接池 |
| 事务 `pool.begin()/commit()` | `replace_channel_api_keys` | 多 Key 全量替换的原子性 |
| `sqlx::FromRow` | `Channel`、`ChannelApiKey` 等 | 查询结果映射为结构体 |
| `Result<T, E>` | 命令返回 `Result<ChannelDto,String>`、仓储 `Result<_, sqlx::Error>` | Rust 用返回值表达成功/失败，`?` 传播错误 |
| `Option<T>` | `priority: Option<i64>`、`api_key: Option<String>` | 表达「可能没有值」，前端可选字段即 `None` |
| `uuid` v4 | `Uuid::new_v4()` | 生成渠道主键 |
| chrono | `now_iso()` | 生成 ISO-8601 UTC 时间戳 |
| 纯函数身份推断 | `core/channel_identity.rs` | 新旧协议身份兼容与双写，可独立单测 |

## 关键文件索引

- 前端页面：`src/pages/channels/ChannelsPage.vue`（`openCreate` 在 :338，表单挂载 :792）
- 前端表单：`src/pages/channels/components/ChannelForm.vue`（`handleSubmit` :823，`doSave` :803，`buildCreateInput` :701，`validate` :780）
- 前端 API/传输：`src/lib/api.ts`（channelApi.create :55）、`src/lib/runtime.ts`（invoke :44）
- 后端命令：`src-tauri/src/commands/channel.rs`（create_channel :213，create_channel_impl :221，validate_create_receipt :334，ChannelDto :20，From<Channel> :87）
- 保存门禁：`src-tauri/src/services/channel_test.rs`（fingerprint_for_draft :263，validate_save_receipt、TestReceiptStore）
- 仓储：`src-tauri/src/db/repository.rs`（create_channel :591，plan_channel_identity :505，replace_channel_api_keys :1002，config_with_request_headers :184）
- 协议身份：`src-tauri/src/core/channel_identity.rs`（resolve_channel_identity :108，new_to_legacy :462）
- 命令入口注册：`src-tauri/src/lib.rs`（generate_handler :310，create_channel :315，AppState :55）；`src-tauri/src/server/admin_routes.rs`（invoke_handler :405，dispatch :426，create_channel 分支 :443）
- 数据模型：`src-tauri/src/db/models.rs`（`CreateChannelInput`、`Channel`、`ChannelApiKey`）

## 一句话总结这条链路

前端用户在表单里点保存 → 先做一次不落库的草稿连通性测试拿到「收据」→ 统一传输层按运行环境把 `create_channel` 命令送到 Rust → 命令层校验收据、调用仓储 → 仓储生成 UUID、序列化 JSON、推断/双写协议身份、`sqlx` 参数化插入（额外 Key 走事务）→ 回读后打码成 DTO 返回 → 前端刷新列表。整条链路的关键设计是「一套命令函数、两条传输通道」「保存前凭测试收据」「新旧协议身份双写兼容」。
