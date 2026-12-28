# WaLiAPI 数据库表结构总览

本文系统性梳理 WaLiAPI（LLM API 网关）本地 SQLite 数据库的完整表结构。内容以 `src-tauri/migrations/` 下 001–053 号迁移文件为准，并结合 `src-tauri/src/db/models.rs` 中的 Rust 结构体校准字段语义。

适合用于：熟悉代码库整体数据模型、排查跨表逻辑、设计新功能时判断数据落点、评估索引与迁移演进。

## 阅读指引

- 数据来源：`src-tauri/migrations/*.sql`（建表与增量变更）、`src-tauri/src/db/models.rs`（字段语义与默认值）、`src-tauri/src/db/mod.rs`（迁移应用机制）。
- 每张表都会标注「来源迁移」，字段变化用 `+NNN` 标出是哪次迁移新增的列，便于回溯演进。
- 字段类型忠实使用 SQLite 声明类型（`TEXT` / `INTEGER` / `REAL` / `BLOB`），不做 MySQL 改写，避免失真。
- 文档按「业务域」组织，先读「业务域划分总览」建立全貌，再按需深入具体表。

## 数据库总体特征

### 存储引擎与技术选型

- 数据库：本地 SQLite，通过 `sqlx 0.8` 访问，单文件、单实例（SQLite 不支持多实例写同一数据目录）。
- 单文件同时服务桌面端（Tauri）与 headless 服务端（`waliapi-web`），两者共用同一套迁移。
- 向量检索：`kb_chunks.embedding` 存 `BLOB`，HNSW 索引落盘文件；关键词检索用 SQLite FTS5 虚拟表。

### 数据库文件位置

数据库文件名固定为 `waliapi.db`，位于应用数据目录下，目录由应用标识符 `waliapi.xiaofuge.cn` 决定：

- Windows：`%APPDATA%\waliapi.xiaofuge.cn\waliapi.db`
- macOS：`~/Library/Application Support/waliapi.xiaofuge.cn/waliapi.db`
- Linux：`~/.local/share/waliapi.xiaofuge.cn/waliapi.db`

headless（`waliapi-web`）按「显式参数 > `WALIAPI_DATA_DIR` > `XDG_DATA_HOME/<identifier>` > 平台默认」解析数据目录；Docker 常见为 `/data/waliapi.xiaofuge.cn/waliapi.db`。同目录还有 WAL 旁路文件 `waliapi.db-wal` / `waliapi.db-shm`、迁移前自动备份 `waliapi.db.pre-upgrade-<时间戳>`（保留 3 份）以及 `settings.json`。

### 通用字段与约定

理解这套 schema 前，先掌握贯穿全库的几条约定：

- 主键：绝大多数业务表用 `id TEXT PRIMARY KEY`，值为应用侧生成的 UUID 或等价字符串；少数纯日志/实例表（`log_prompt_parts`、`log_attempts`、`software_instances`、`software_tool_logs`）用 `INTEGER PRIMARY KEY AUTOINCREMENT`。
- 时间戳：统一 `TEXT`，ISO-8601 UTC 字符串（如 `2026-12-28T09:00:00.000Z`）。应用侧由 `now_iso()` 生成；个别表用 SQLite `strftime('%Y-%m-%dT%H:%M:%fZ','now')` 作列默认值。
- 布尔值：无原生 BOOLEAN，统一用 `INTEGER`（`0/1`）表达，列名常带 `enabled`、`is_*`、`mcp_enabled`、`disabled` 等前缀。
- JSON：结构化数组/对象统一塞进 `TEXT` 列（如 `models`、`config`、`model_mapping`、`*_json`、`*_disabled`），由 Rust 侧 `serde_json` 序列化/反序列化，SQLite 不校验 JSON 结构。
- 软删除/启停：多数「配置类」表用 `status INTEGER`（1 启用 / 0 停用）而非物理删除；本地可见性另由 `*_enabled`、`disabled` 控制。
- 外键：核心主子关系（`kb_*`、`wiki_*`、`channel_api_keys`、`channel_mode_health`、`api_key_*_access`）声明了 `FOREIGN KEY ... ON DELETE CASCADE`，删除父行会级联清理子行；而日志类关联（`request_security_findings.log_id`、`stream_segments.log_id`、`log_attempts.log_id`、`log_prompt_parts.log_id`）只是逻辑关联，无物理外键。
- 金额/配额：`quota_limit` 用 `-1` 表示不限额，`quota_used` 累加已用量；Token 计数字段普遍 `NOT NULL DEFAULT 0`。

### 迁移机制

- 迁移文件按 `NNN_name.sql` 三位序号命名，启动时经 `sqlx::migrate!("./migrations")` 自动执行，执行前自动备份数据库（保留最近 3 份）。
- 修改 schema 必须新增迁移文件，不改已发布的迁移；应用只做增量 `ALTER TABLE ADD COLUMN`，不重写历史列，历史行通过 `DEFAULT` 或 NULL 兼容。
- 大量新增列刻意设计为可空或带默认值，保证「老代码读新库、新代码读老行」都可用（例如可观测性相关列全部 NULLABLE）。

### 触发器与虚拟表

除普通表外，schema 里还有若干触发器和一张 FTS5 虚拟表，它们不成对出现在「表清单」里但很关键：

- `kb_chunks_fts`：FTS5 全文索引虚拟表（迁移 012），随 `kb_chunks` 增删改自动同步。
- `kb_chunks_ai` / `kb_chunks_ad` / `kb_chunks_au`：`kb_chunks` 的插入 / 删除 / 更新触发器，维护 `kb_chunks_fts`（012 建，037 重建 ai/au 以支持 `search_text` 投影）。
- `kb_chunks_search_dirty`：`kb_chunks.content` 变更时把 `search_text` 置空、`search_text_version` 归零，标记投影待重建（037 建，043 重建）。
- `trg_channels_legacy_invalidate_identity`：`channels` 的 `type/base_url/config` 被更新时，清空协议身份列并重置 `identity_revision = 0`，保证老代码回写后新代码重新推断渠道身份（迁移 015）。

### 迁移编号的两次错位（历史背景）

阅读迁移目录时会发现编号不连续，这是有意为之，不是遗漏：

- 037/038 与 039 的错位：039 的注释说明，当时在飞的 PR 已占用 037（`kb_search_projection`）和 038（`api_key_knowledge_access`），sqlx 不允许同版本重复迁移，故覆盖索引迁移顺延为 039。
- 049 缺失、048/051/052 重排：旧编号 `048_wiki_pdf_ocr` 重排为 051，旧编号 `049_wiki_kb_reasoning_temperature` 重排为 052。旧库的 048/049 记录由启动时 `db::backfill_reranked_migrations` 映射注册为新编号（视为已应用跳过），避免重复建列；新库正常执行。

## 业务域划分总览

| 业务域 | 涉及表 | 一句话职责 |
|:--|:--|:--|
| 渠道与调度 | `channels`、`channel_api_keys`、`channel_mode_health` | 上游渠道配置、多渠道多 Key 负载均衡、按传输模式的健康状态 |
| API Key 与访问控制 | `api_keys`、`api_key_knowledge_access`、`api_key_wiki_access` | 下游 `sk-waliapi-*` 密钥、模型/渠道黑白名单、KB/Wiki 授权 |
| 请求日志与可观测性 | `request_logs`、`request_security_findings`、`stream_segments`、`log_prompt_parts`、`log_attempts`、`usage_stats` | 逐请求审计主表、安全命中、流式分段、上下文构成、尝试时间线、聚合用量 |
| 安全审计规则 | `security_builtin_rules`、`security_custom_rules` | 内置规则启用状态、用户自定义黑白名单规则 |
| 知识库 RAG | `kb_knowledge_bases`、`kb_documents`、`kb_chunks`、`kb_chunks_fts`、`kb_tasks`、`kb_sources`、`kb_index_meta`、`kb_conversations`、`prompt_templates` | 知识库、文档、切片与向量、FTS、任务、导入源、索引元数据、RAG 对话、提示词模板 |
| Wiki 知识引擎 | `wiki_projects`、`wiki_pages`、`wiki_sources`、`wiki_ingest_queue`、`wiki_reviews`、`wiki_sessions`、`wiki_graph_edges` | Wiki 项目、页面与 wikilinks、源资料、摄入队列、审核项、会话、知识图谱边 |
| Auth 账号 | `auth_accounts`、`auth_reset_operations` | OAuth 账号（Codex/Kimi/Antigravity 等）与重置卡消费审计 |
| 软件对接能力 | `software_instances`、`software_tool_logs` | 本地软件实例注册表、工具调用审计日志 |
| 管理后台与基础设施 | `admin_users`、`semantic_cache` | 管理员账号、网关响应语义缓存 |

## 渠道与调度域

本域是网关的「出口」配置中心。`channels` 既是上游供应商接入点，也承载协议身份、模型映射与健康探测；`channel_api_keys` 扩展多 Key 负载均衡；`channel_mode_health` 把「流式 / 非流式」健康度拆开，避免某一传输模式坏掉就整体禁用渠道。

### channels

上游渠道表。既是业务配置（URL、Key、模型、映射、权重），也承载渠道协议身份（`protocol`/`provider` 等，迁移 015 引入）与主动健康探测（迁移 033）。来源迁移：001，增量 014/015/033/041/044。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | TEXT | PK | 渠道 ID |
| name | TEXT | NOT NULL | 渠道名称 |
| type | TEXT | NOT NULL | 旧版渠道类型（legacy 业务字段，如 openai/claude/gemini） |
| base_url | TEXT | NOT NULL | 上游基础 URL（legacy 字段） |
| api_key | TEXT | NOT NULL | 主 Key（负载均衡池中的 #1） |
| models | TEXT | NOT NULL DEFAULT '[]' | 支持模型列表，JSON 数组字符串 |
| status | INTEGER | NOT NULL DEFAULT 1 | 启停状态，1 启用 / 0 停用 |
| priority | INTEGER | NOT NULL DEFAULT 0 | 调度优先级，越大越优先 |
| weight | INTEGER | NOT NULL DEFAULT 1 | 同优先级内的权重 |
| config | TEXT | NOT NULL DEFAULT '{}' | 扩展配置 JSON（含自定义请求头等） |
| model_mapping | TEXT | NOT NULL DEFAULT '{}' | 模型映射 JSON（下游模型名 → 上游模型名，可为数组） |
| created_at | TEXT | NOT NULL | 创建时间 |
| updated_at | TEXT | NOT NULL | 更新时间 |
| last_test_at | TEXT | 可空 | 最近一次测试时间 |
| last_test_ok | INTEGER | 可空 | 最近测试是否成功（0/1） |
| timeout_secs | INTEGER | NOT NULL DEFAULT 60（+014） | 渠道级请求超时（秒），仅非流式生效 |
| protocol | TEXT | 可空（+015） | 上游协议：openai / anthropic / ollama；NULL = legacy 未初始化 |
| provider | TEXT | 可空（+015） | 供应商：openai/google/deepseek/qwen/zhipu/doubao/moonshot/anthropic/ollama/custom 等 |
| native_base_url | TEXT | 可空（+015） | 新协议规范根地址（UI 展示根） |
| native_endpoints | TEXT | NOT NULL DEFAULT '[]'（+015） | 上游原生能力端点 JSON 数组 |
| preset_revision | TEXT | 可空（+015） | 保存时预设注册表版本，仅追溯用 |
| identity_revision | INTEGER | NOT NULL DEFAULT 0（+015） | 0 = legacy/未初始化（读取时实时推断）；>0 = 新双写写入 |
| legacy_executor_override | TEXT | 可空（+015） | 仅 legacy Gemini 用 `gemini_native` |
| last_probe_at | TEXT | 可空（+033） | 最近主动探测时间 |
| last_probe_ok | INTEGER | 可空（+033） | 最近探测是否成功；NULL = 从未探测 |
| probe_latency_ms | INTEGER | 可空（+033） | 探测延迟毫秒 |
| model_mapping_disabled | TEXT | NOT NULL DEFAULT '[]'（+041） | 被关闭的映射对，JSON 数组，元素为 `[from, to]`；空数组 = 全部开启 |
| api_key_enabled | INTEGER | NOT NULL DEFAULT 1（+044） | 主 Key 是否参与调度，0 = 停用；全渠道 Key 均停用则整体跳过 |

触发器：`trg_channels_legacy_invalidate_identity`（更新 `type/base_url/config` 时清空协议身份并重置 `identity_revision=0`）。该表无显式二级索引，靠主键与内存态调度访问。

### channel_api_keys

渠道「额外 Key」池，支持多 Key 负载均衡与高可用，与主 Key（`channels.api_key`）共同构成 Key 池。来源迁移：023。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | TEXT | PK | 记录 ID |
| channel_id | TEXT | NOT NULL, FK → channels(id) ON DELETE CASCADE | 所属渠道 |
| api_key | TEXT | NOT NULL | Key 值 |
| weight | INTEGER | NOT NULL DEFAULT 1 | 该 Key 在池内的权重 |
| status | INTEGER | NOT NULL DEFAULT 1 | 1 启用 / 0 停用（迁移 044 起主 Key 也另有开关） |
| created_at | TEXT | NOT NULL | 创建时间 |
| updated_at | TEXT | NOT NULL | 更新时间 |

索引：`idx_channel_api_keys_channel(channel_id, status)`。

### channel_mode_health

按「渠道 × 端点 × 是否流式」记录的传输模式健康状态。同一供应商可能 Chat SSE 正常但非流式返回非法 body，故拆分独立统计，避免一种模式坏掉就整体禁用渠道。来源迁移：020。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| channel_id | TEXT | NOT NULL, PK 组成, FK → channels(id) ON DELETE CASCADE | 渠道 |
| endpoint | TEXT | NOT NULL, PK 组成 | 端点（如 chat_completions） |
| is_stream | INTEGER | NOT NULL, PK 组成, CHECK IN (0,1) | 是否流式 |
| consecutive_failures | INTEGER | NOT NULL DEFAULT 0 | 连续失败次数 |
| cooldown_until | TEXT | 可空 | 冷却截止时间 |
| last_failure_at | TEXT | 可空 | 最近失败时间 |
| last_failure_reason | TEXT | 可空 | 最近失败原因 |

主键：`(channel_id, endpoint, is_stream)`。索引：`idx_channel_mode_health_cooldown(endpoint, is_stream, cooldown_until)`。

## API Key 与访问控制域

本域是「入口」侧鉴权与授权。`api_keys` 是后台创建的下游密钥（`sk-waliapi-*`），控制可用模型/渠道黑白名单与配额；两张独立的访问授权表把「知识库查询」「Wiki 查询」权限与模型权限解耦，按资源粒度授权、可独立撤销。

### api_keys

下游 API Key 表，数据面 `/v1/*` 的鉴权凭证。来源迁移：001，增量 022。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | TEXT | PK | Key 记录 ID |
| name | TEXT | NOT NULL | 名称 |
| key | TEXT | NOT NULL UNIQUE | 密钥明文（`sk-waliapi-*`） |
| status | INTEGER | NOT NULL DEFAULT 1 | 启停状态 |
| allowed_models | TEXT | NOT NULL DEFAULT '[]' | 允许模型白名单 JSON 数组 |
| allowed_channels | TEXT | NOT NULL DEFAULT '[]' | 允许渠道白名单 JSON 数组 |
| quota_limit | INTEGER | NOT NULL DEFAULT -1 | 配额上限，-1 = 不限 |
| quota_used | INTEGER | NOT NULL DEFAULT 0 | 已用配额 |
| expires_at | TEXT | 可空 | 过期时间 |
| created_at | TEXT | NOT NULL | 创建时间 |
| updated_at | TEXT | NOT NULL | 更新时间 |
| denied_channels | TEXT | NOT NULL DEFAULT '[]'（+022） | 拒绝渠道黑名单 JSON 数组 |
| denied_models | TEXT | NOT NULL DEFAULT '[]'（+022） | 拒绝模型黑名单 JSON 数组 |

### api_key_knowledge_access

API Key 与知识库的多对多授权表，与模型权限独立，旧密钥默认无 KB 权限。来源迁移：038。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| api_key_id | TEXT | NOT NULL, PK 组成, FK → api_keys(id) ON DELETE CASCADE | 密钥 |
| kb_id | TEXT | NOT NULL, PK 组成, FK → kb_knowledge_bases(id) ON DELETE CASCADE | 知识库 |

主键：`(api_key_id, kb_id)`。

### api_key_wiki_access

API Key 与 Wiki 项目的多对多授权表，与 `api_key_knowledge_access` 平行，按 Wiki 项目粒度授权。来源迁移：050（幂等重建，兼容历史列名漂移）。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| api_key_id | TEXT | NOT NULL, PK 组成, FK → api_keys(id) ON DELETE CASCADE | 密钥 |
| project_id | TEXT | NOT NULL, PK 组成, FK → wiki_projects(id) ON DELETE CASCADE | Wiki 项目 |

主键：`(api_key_id, project_id)`。

## 请求日志与可观测性域

本域是运行期审计与观测的核心。`request_logs` 是逐请求主表，承载鉴权、路由、用量、安全、失败分类等几乎所有维度；其余表围绕它做「溢出拆表」与「聚合解耦」：大文本进 `stream_segments`，上下文构成进 `log_prompt_parts`，尝试时间线进 `log_attempts`，长期用量独立落 `usage_stats`（清理日志不影响统计），安全命中落 `request_security_findings`。

### request_logs

请求日志主表，每行一次下游请求。列非常多，是历次功能叠加的结果；可观测性相关的列全部 NULLABLE，保证历史行与旧查询不破。来源迁移：001，增量 002/003/005/006/016/019/026/027/028/030/033/047/048。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | TEXT | PK | 日志 ID |
| seq | INTEGER | NOT NULL DEFAULT 0 | 稳定排序序号；007 用 rowid 回填历史行，Rust 侧按 `Option<i64>` 读取 |
| api_key_id | TEXT | 可空 | 下游密钥 ID |
| api_key_name | TEXT | 可空 | 下游密钥名称（冗余，便于展示） |
| channel_id | TEXT | 可空 | 使用渠道 ID（Auth 账号路径下可能为空） |
| channel_name | TEXT | 可空 | 使用渠道名称 |
| model | TEXT | NOT NULL | 下游请求的模型名 |
| upstream_model | TEXT | 可空 | 实际发往上游的模型名 |
| mode | TEXT | NOT NULL | 请求模式 |
| status_code | INTEGER | NOT NULL | 下游响应状态码 |
| prompt_tokens | INTEGER | NOT NULL DEFAULT 0 | 输入 Token |
| completion_tokens | INTEGER | NOT NULL DEFAULT 0 | 输出 Token |
| total_tokens | INTEGER | NOT NULL DEFAULT 0 | 总 Token |
| duration_ms | INTEGER | NOT NULL DEFAULT 0 | 总耗时（毫秒） |
| error_message | TEXT | 可空 | 错误信息 |
| is_stream | INTEGER | NOT NULL DEFAULT 0 | 是否流式 |
| is_retry | INTEGER | NOT NULL DEFAULT 0 | 是否重试 |
| created_at | TEXT | NOT NULL | 创建时间 |
| request_body | TEXT | 可空（+002） | 原始请求体（可能很大，约 900KB/条） |
| risk_level | TEXT | NOT NULL DEFAULT 'clean'（+003） | 风险等级 |
| risk_score | INTEGER | NOT NULL DEFAULT 0（+003） | 风险分 |
| risk_summary | TEXT | 可空（+003） | 风险摘要 |
| security_action | TEXT | NOT NULL DEFAULT 'allow'（+003） | 安全动作（allow/warn/redact/block 等） |
| sanitized | INTEGER | NOT NULL DEFAULT 0（+003） | 是否被脱敏 |
| blocked_reason | TEXT | 可空（+003） | 阻断原因 |
| response_choices | TEXT | 可空（+005） | 响应内容（非流式整段；大文本另见 stream_segments） |
| trace_id | TEXT | 可空（+006） | 链路追踪 ID |
| downstream_protocol | TEXT | 可空（+016） | 下游线协议，如 chat_completions |
| downstream_endpoint | TEXT | 可空（+016） | 下游端点 |
| route_group | TEXT | 可空（+016） | RoutePlan 路由组 id |
| upstream_protocol | TEXT | 可空（+016） | 实际上游协议（openai/anthropic/ollama） |
| upstream_endpoint | TEXT | 可空（+016） | 实际上游端点 |
| provider | TEXT | 可空（+016） | 渠道 provider 字符串 |
| codec_version | TEXT | 可空（+016） | 协议转换 codec 版本标签，如 chat_to_messages_v1 |
| failure_class | TEXT | 可空（+016） | 失败分类（retryable / caller_terminal 等） |
| identity_revision | INTEGER | 可空（+016） | 请求时渠道身份 revision（0 = legacy 推断） |
| client_cancelled | INTEGER | 可空（+016） | 流式：客户端提前断开（0/1/NULL） |
| stream_committed | INTEGER | 可空（+016） | 流式：已向下游写出首字节（0/1/NULL） |
| upstream_type | TEXT | NOT NULL DEFAULT 'channel'（+019） | `channel` = 渠道，`auth_account` = Auth 账号 |
| cached_tokens | INTEGER | NOT NULL DEFAULT 0（+026） | 命中上游缓存的 prompt tokens |
| reasoning_effort | TEXT | 可空（+027） | 推理/思考档位 |
| usage_source | TEXT | 可空（+028） | 用量来源：NULL 未知 / upstream / estimated / repaired |
| detail_level | TEXT | NOT NULL DEFAULT 'detailed'（+030） | 日志详略级别（detailed 等） |
| started_at | TEXT | 可空（+030） | 请求开始时间 |
| is_probe | INTEGER | NOT NULL DEFAULT 0（+033） | 是否健康探测流量（统计/用量口径排除） |
| client_name | TEXT | 可空（+047） | 调用来源软件友好名（如 Claude Code），识别不出为 NULL |
| ttft_ms | INTEGER | 可空（+048） | 首字耗时（毫秒） |
| attempts | INTEGER | NOT NULL DEFAULT 0（+048） | 上游物理尝试次数，>1 表示发生过重试/切换 |

索引（最终有效）：`idx_logs_created(created_at)`、`idx_logs_channel(channel_id)`、`idx_logs_api_key(api_key_id)`、`idx_logs_model(model)`、`idx_logs_risk_level(risk_level)`、`idx_logs_risk_score(risk_score)`、`idx_logs_route_group(route_group)`、`idx_logs_upstream_protocol(upstream_protocol)`、`idx_logs_failure_class(failure_class)`、`idx_logs_usage_source(usage_source)`、`idx_logs_started(started_at)`，以及覆盖索引 `idx_logs_stats(is_probe, created_at, cached_tokens, prompt_tokens, completion_tokens, total_tokens, duration_ms, status_code, model, api_key_id)`（039）。

历史/已废弃索引：`idx_logs_created_cached(created_at, cached_tokens)`（029 建，039 因被更宽的 `idx_logs_stats` 取代而删除）。

> 索引演进要点：`cached_tokens` 因列位置排在超大 `request_body` 之后而落入 overflow 页链，读它要重走 overflow；039 的宽覆盖索引以 `is_probe` 打头、覆盖全部聚合查询的过滤/投影列，使仪表盘聚合从秒级降到毫秒级，同时取代了失效的 029 索引。

### request_security_findings

安全扫描命中明细，一次请求可有多条命中，`log_id` 逻辑关联 `request_logs`（无物理外键）。来源迁移：003。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | TEXT | PK | 命中记录 ID |
| log_id | TEXT | NOT NULL | 关联请求日志 ID（逻辑关联） |
| phase | TEXT | NOT NULL | 扫描阶段 |
| category | TEXT | NOT NULL | 命中类别 |
| rule_id | TEXT | NOT NULL | 规则 ID |
| severity | TEXT | NOT NULL | 严重级别 |
| title | TEXT | NOT NULL | 标题 |
| description | TEXT | 可空 | 描述 |
| location | TEXT | 可空 | 命中位置 |
| evidence_masked | TEXT | 可空 | 脱敏后的证据 |
| evidence_hash | TEXT | 可空 | 证据哈希 |
| action | TEXT | 可空 | 处置动作 |
| created_at | TEXT | NOT NULL | 创建时间 |

索引：`idx_findings_log(log_id)`、`idx_findings_rule(rule_id)`。

### stream_segments

流式生成内容溢出表：大文本按 (log_id, seq) 分段存，避免拖慢 `request_logs` 主表查询。`response_id` 是 Responses 协议逐帧持久化的续传锚点（其他协议为 NULL）；保留期清理与主表同步。来源迁移：032。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| log_id | TEXT | NOT NULL, PK 组成 | 关联请求日志 ID |
| seq | INTEGER | NOT NULL, PK 组成 | 分段序号 |
| response_id | TEXT | 可空 | Responses 协议续传锚点（上游 response.id） |
| content | TEXT | NOT NULL | 内容片段 |
| created_at | TEXT | NOT NULL | 创建时间 |

主键：`(log_id, seq)`。索引：`idx_stream_segments_created(created_at)`、`idx_stream_segments_response(response_id, seq)`。

### log_prompt_parts

按消息分类的 Token 拆分，对应前端「上下文构成」卡片；一行一分类，`log_id` 逻辑关联 `request_logs`。来源迁移：048。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | INTEGER | PK AUTOINCREMENT | 自增主键 |
| log_id | TEXT | NOT NULL | 关联日志 ID |
| kind | TEXT | NOT NULL | 分类：system/tools/injected/assistant/tool_result/chat |
| items | INTEGER | NOT NULL DEFAULT 0 | 该分类条目数 |
| tokens | INTEGER | NOT NULL DEFAULT 0 | 校准后 Token（无真实用量时 = 估算值） |
| est_tokens | INTEGER | NOT NULL DEFAULT 0 | 纯本地估算 Token |
| created_at | TEXT | NOT NULL | 创建时间 |

索引：`idx_log_prompt_parts_log(log_id)`。

### log_attempts

每次上游物理尝试的明细，对应前端「尝试时间线」与路由 failover 回放；`log_id` 逻辑关联 `request_logs`。来源迁移：048。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | INTEGER | PK AUTOINCREMENT | 自增主键 |
| log_id | TEXT | NOT NULL | 关联日志 ID |
| seq | INTEGER | NOT NULL | 尝试序号（1-based） |
| channel_id | TEXT | 可空 | 该次尝试渠道 ID |
| channel_name | TEXT | 可空 | 渠道名称 |
| upstream_model | TEXT | 可空 | 上游模型名 |
| status_code | INTEGER | 可空 | 响应码（未收到响应时为 NULL） |
| outcome | TEXT | 可空 | 结果分类（success/retryable/caller_terminal 等） |
| error_message | TEXT | 可空 | 错误信息 |
| duration_ms | INTEGER | 可空 | 该次尝试耗时 |
| ttft_ms | INTEGER | 可空 | 流式首帧耗时（成功尝试才有意义） |
| is_final | INTEGER | NOT NULL DEFAULT 0 | 是否最终尝试 |
| created_at | TEXT | NOT NULL | 创建时间 |

索引：`idx_log_attempts_log(log_id)`。

### usage_stats

用量聚合表，与审计日志解耦：清理日志不影响已统计的调用量与 Token。四维主键 `(hour, model, channel_id, api_key_id)`，`hour` 为 UTC 小时桶，`channel_id`/`api_key_id` 空字符串表示无渠道（Auth 账号等）/无 Key。增长规模为「组合数 × 小时」，长期保留可接受。来源迁移：046。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| hour | TEXT | NOT NULL, PK 组成 | UTC 小时桶，`YYYY-MM-DDTHH:00:00.000Z` |
| model | TEXT | NOT NULL, PK 组成 | 模型名 |
| channel_id | TEXT | NOT NULL DEFAULT '', PK 组成 | 渠道 ID，'' = 无渠道 |
| api_key_id | TEXT | NOT NULL DEFAULT '', PK 组成 | 密钥 ID，'' = 无 Key |
| request_count | INTEGER | NOT NULL DEFAULT 0 | 请求数 |
| success_count | INTEGER | NOT NULL DEFAULT 0 | 成功数（2xx） |
| fail_count | INTEGER | NOT NULL DEFAULT 0 | 失败数（非 2xx） |
| prompt_tokens | INTEGER | NOT NULL DEFAULT 0 | 输入 Token 累计 |
| completion_tokens | INTEGER | NOT NULL DEFAULT 0 | 输出 Token 累计 |
| total_tokens | INTEGER | NOT NULL DEFAULT 0 | 总 Token 累计 |
| cached_tokens | INTEGER | NOT NULL DEFAULT 0 | 缓存命中 Token 累计 |
| total_duration_ms | INTEGER | NOT NULL DEFAULT 0 | 总耗时累计 |

索引：`idx_usage_stats_hour(hour)`（今日/趋势/按天统计的小时前缀范围查询）。

## 安全审计规则域

risk 扫描引擎的规则来源：内置规则由应用在启动时种子化（用户可切换启用），自定义规则是用户维护的黑/白名单条目。

### security_builtin_rules

内置安全规则表，应用启动时种子化，用户可编辑启用状态。来源迁移：004。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | TEXT | PK | 记录 ID |
| rule_id | TEXT | NOT NULL UNIQUE | 规则标识 |
| category | TEXT | NOT NULL | 分类 |
| severity | TEXT | NOT NULL DEFAULT 'medium' | 严重级别 |
| title | TEXT | NOT NULL | 标题 |
| description | TEXT | 可空 | 描述 |
| toggle_key | TEXT | 可空 | 开关键（用于配置化启用） |
| enabled | INTEGER | NOT NULL DEFAULT 1 | 是否启用 |
| created_at | TEXT | NOT NULL | 创建时间 |

索引：`idx_builtin_rules_category(category)`、`idx_builtin_rules_enabled(enabled)`。

### security_custom_rules

用户自定义规则（黑/白名单）。来源迁移：004。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | TEXT | PK | 记录 ID |
| rule_type | TEXT | NOT NULL | 类型：blacklist / whitelist |
| category | TEXT | NOT NULL | 类别：domain / tool / path / keyword |
| pattern | TEXT | NOT NULL | 匹配模式 |
| severity | TEXT | NOT NULL DEFAULT 'medium' | 严重级别 |
| action | TEXT | NOT NULL DEFAULT 'warn' | 命中动作 |
| enabled | INTEGER | NOT NULL DEFAULT 1 | 是否启用 |
| description | TEXT | 可空 | 描述 |
| created_at | TEXT | NOT NULL | 创建时间 |

索引：`idx_custom_rules_type(rule_type)`、`idx_custom_rules_category(category)`、`idx_custom_rules_enabled(enabled)`。

## 知识库 RAG 域

RAG 全链路的数据落点：知识库（配置）→ 文档（原文与状态）→ 切片（正文 + 向量 + 符号元数据 + 检索投影）→ FTS 虚拟表（关键词检索）→ 索引元数据（HNSW）→ 任务/导入源（异步管线）→ 对话历史。`prompt_templates` 提供 RAG 系统提示词的版本化管理。

### kb_knowledge_bases

知识库主表，含分块/过滤/向量化/索引配置、OCR 与推理/温度配置。来源迁移：008，增量 009/010/013/025/040/052。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | TEXT | PK | 知识库 ID |
| name | TEXT | NOT NULL | 名称 |
| description | TEXT | 可空 | 描述 |
| status | INTEGER | NOT NULL DEFAULT 1 | 启停状态 |
| doc_count | INTEGER | NOT NULL DEFAULT 0 | 文档数（冗余统计） |
| chunk_count | INTEGER | NOT NULL DEFAULT 0 | 切片数（冗余统计） |
| total_tokens | INTEGER | NOT NULL DEFAULT 0 | Token 总量（冗余统计） |
| embedding_model | TEXT | 可空 | 向量化模型 |
| embedding_channel_id | TEXT | 可空 | 向量化所用渠道 |
| created_at | TEXT | NOT NULL | 创建时间 |
| updated_at | TEXT | NOT NULL | 更新时间 |
| mcp_enabled | INTEGER | NOT NULL DEFAULT 1（+009） | 是否经 MCP 暴露 |
| chunk_size | INTEGER | NOT NULL DEFAULT 512（+010） | 分块大小 |
| chunk_overlap | INTEGER | NOT NULL DEFAULT 64（+010） | 分块重叠 |
| excluded_dirs | TEXT | NOT NULL DEFAULT ''（+010） | 排除目录（分隔串） |
| excluded_files | TEXT | NOT NULL DEFAULT ''（+010） | 排除文件 |
| included_files | TEXT | NOT NULL DEFAULT ''（+010） | 显式包含文件 |
| embedding_dim | INTEGER | NOT NULL DEFAULT 0（+010） | 向量维度 |
| index_status | TEXT | NOT NULL DEFAULT 'none'（+010） | 索引状态 |
| embedding_batch_size | INTEGER | NOT NULL DEFAULT 32（+013） | 向量化批大小 |
| ocr_model | TEXT | 可空（+025） | 知识库级视觉 OCR 模型；空 = 不启用（还需全局 ocr.enabled） |
| embedding_revision | INTEGER | NOT NULL DEFAULT 0（+040） | 向量模型版本号；配置变更后旧向量不参与检索/缓存 |
| reasoning_effort | TEXT | 可空（+052） | 推理档位 default/none/low/medium/high；NULL = 跟随模型默认 |
| temperature | REAL | 可空（+052） | 温度 0~2；NULL = 入口默认 |

### kb_documents

文档表，记录原文来源、状态、哈希与 OCR 产物。来源迁移：008，增量 010/025。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | TEXT | PK | 文档 ID |
| kb_id | TEXT | NOT NULL, FK → kb_knowledge_bases(id) ON DELETE CASCADE | 所属知识库 |
| filename | TEXT | NOT NULL | 文件名 |
| file_path | TEXT | 可空 | 本地路径 |
| file_type | TEXT | NOT NULL | 文件类型 |
| file_size | INTEGER | NOT NULL DEFAULT 0 | 文件大小 |
| content_hash | TEXT | NOT NULL | 内容哈希 |
| chunk_count | INTEGER | NOT NULL DEFAULT 0 | 切片数 |
| token_count | INTEGER | NOT NULL DEFAULT 0 | Token 数 |
| status | TEXT | NOT NULL DEFAULT 'pending' | 处理状态 |
| error_message | TEXT | 可空 | 错误信息 |
| created_at | TEXT | NOT NULL | 创建时间 |
| updated_at | TEXT | NOT NULL | 更新时间 |
| source_type | TEXT | NOT NULL DEFAULT 'upload'（+010） | 来源类型（upload/url/git 等） |
| source_url | TEXT | 可空（+010） | 来源 URL |
| source_path | TEXT | 可空（+010） | 来源路径 |
| doc_meta | TEXT | NOT NULL DEFAULT '{}'（+010） | 文档元数据 JSON |
| ocr_engine | TEXT | 可空（+025） | OCR 引擎 |
| page_count | INTEGER | DEFAULT 0（+025） | 页数 |
| ocr_failed_pages | TEXT | DEFAULT '[]'（+025） | OCR 失败页码 JSON |

索引：`idx_documents_kb(kb_id)`、`idx_documents_hash(content_hash)`、`idx_documents_status(status)`。

### kb_chunks

切片表：正文、向量、符号元数据、检索投影与内容哈希。是 RAG 混合检索与重处理复用的核心。来源迁移：008，增量 011/031/037/043。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | TEXT | PK | 切片 ID |
| doc_id | TEXT | NOT NULL, FK → kb_documents(id) ON DELETE CASCADE | 所属文档 |
| kb_id | TEXT | NOT NULL, FK → kb_knowledge_bases(id) ON DELETE CASCADE | 所属知识库 |
| chunk_index | INTEGER | NOT NULL | 文档内切片序号 |
| content | TEXT | NOT NULL | 正文 |
| token_count | INTEGER | NOT NULL DEFAULT 0 | Token 数 |
| embedding | BLOB | 可空 | 向量（二进制） |
| embedding_dim | INTEGER | NOT NULL DEFAULT 0 | 向量维度 |
| metadata | TEXT | NOT NULL DEFAULT '{}' | 切片元数据 JSON |
| created_at | TEXT | NOT NULL | 创建时间 |
| symbol_name | TEXT | 可空（+011） | tree-sitter 解析出的符号名 |
| symbol_kind | TEXT | 可空（+011） | 符号种类 |
| content_hash | TEXT | 可空（+031） | 内容哈希；重处理时内容未变则复用 embedding，免付费重算 |
| search_text | TEXT | 可空（+037） | 关键词检索投影（独立于正文，不原地改写） |
| search_text_version | INTEGER | NOT NULL DEFAULT 0（+043） | 投影版本号；<2 视为待重建 |

索引：`idx_chunks_kb(kb_id)`、`idx_chunks_doc(doc_id)`、`idx_chunks_symbol(kb_id, symbol_kind) WHERE symbol_name IS NOT NULL`、`idx_kb_chunks_search_pending(id) WHERE search_text IS NULL`、`idx_kb_chunks_search_version_pending(kb_id, id) WHERE search_text IS NULL OR search_text_version < 2`。

触发器：`kb_chunks_ai` / `kb_chunks_ad` / `kb_chunks_au`（同步 FTS）、`kb_chunks_search_dirty`（content 变更时清空投影、版本归零以触发分批重建）。

### kb_chunks_fts（FTS5 虚拟表）

关键词检索用的 FTS5 虚拟表，随 `kb_chunks` 增删改由触发器自动同步。来源迁移：012（037 调整同步逻辑改用 `search_text` 投影）。

| 字段 | 类型 | 说明 |
|:--|:--|:--|
| chunk_id | UNINDEXED | 关联 `kb_chunks.id` |
| content | 全文列 | 正文（有投影时用 `search_text` 投影） |
| symbol_name | 全文列 | 符号名 |

分词器：`unicode61 remove_diacritics 2`。

### kb_tasks

知识库异步处理任务记录（解析/向量化/建索引等）。来源迁移：008。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | TEXT | PK | 任务 ID |
| kb_id | TEXT | NOT NULL, FK → kb_knowledge_bases(id) ON DELETE CASCADE | 所属知识库 |
| doc_id | TEXT | 可空 | 关联文档 |
| task_type | TEXT | NOT NULL | 任务类型 |
| status | TEXT | NOT NULL DEFAULT 'pending' | 状态 |
| progress | INTEGER | NOT NULL DEFAULT 0 | 进度 |
| total_items | INTEGER | NOT NULL DEFAULT 0 | 总条目 |
| done_items | INTEGER | NOT NULL DEFAULT 0 | 已完成条目 |
| error_message | TEXT | 可空 | 错误信息 |
| created_at | TEXT | NOT NULL | 创建时间 |
| completed_at | TEXT | 可空 | 完成时间 |

索引：`idx_tasks_kb(kb_id)`、`idx_tasks_status(status)`。

### kb_sources

知识库导入源记录（URL / Git / 路径等批量导入场景）。来源迁移：010。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | TEXT | PK | 源 ID |
| kb_id | TEXT | NOT NULL, FK → kb_knowledge_bases(id) ON DELETE CASCADE | 所属知识库 |
| source_type | TEXT | NOT NULL | 来源类型 |
| source_url | TEXT | 可空 | 来源 URL |
| source_path | TEXT | 可空 | 来源路径 |
| branch | TEXT | 可空 | Git 分支 |
| status | TEXT | NOT NULL DEFAULT 'pending' | 状态 |
| file_count | INTEGER | NOT NULL DEFAULT 0 | 文件数 |
| error | TEXT | 可空 | 错误信息 |
| created_at | TEXT | NOT NULL | 创建时间 |
| updated_at | TEXT | NOT NULL | 更新时间 |

索引：`idx_sources_kb(kb_id)`。

### kb_index_meta

知识库 HNSW 索引元数据（一库一行）。来源迁移：010。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| kb_id | TEXT | PK, FK → kb_knowledge_bases(id) ON DELETE CASCADE | 知识库 |
| index_type | TEXT | NOT NULL DEFAULT 'hnsw' | 索引类型 |
| embedding_dim | INTEGER | NOT NULL DEFAULT 0 | 向量维度 |
| chunk_count | INTEGER | NOT NULL DEFAULT 0 | 切片数 |
| index_path | TEXT | 可空 | 索引文件路径 |
| built_at | TEXT | 可空 | 构建时间 |
| status | TEXT | NOT NULL DEFAULT 'none' | 状态 |

### kb_conversations

知识库 RAG 对话历史。来源迁移：010。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | TEXT | PK | 消息 ID |
| kb_id | TEXT | NOT NULL, FK → kb_knowledge_bases(id) ON DELETE CASCADE | 知识库 |
| role | TEXT | NOT NULL | 角色 |
| content | TEXT | NOT NULL | 内容 |
| sources | TEXT | 可空 | 引用来源 JSON |
| model | TEXT | 可空 | 使用模型 |
| tokens_used | INTEGER | NOT NULL DEFAULT 0 | 消耗 Token |
| created_at | TEXT | NOT NULL | 创建时间 |

索引：`idx_conversations_kb(kb_id, created_at)`。

### prompt_templates

Prompt 模板版本化表：RAG 系统提示词从源码硬编码迁移为可版本化管理，启动时按 key 检测空表则写入 v1，运行时按 key + active 读取，读失败回退编译期默认。来源迁移：034。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | TEXT | PK | 模板记录 ID |
| template_key | TEXT | NOT NULL | 模板键 |
| version | INTEGER | NOT NULL | 版本号 |
| content | TEXT | NOT NULL | 模板内容 |
| active | INTEGER | NOT NULL DEFAULT 0 | 是否当前生效版本 |
| created_at | TEXT | NOT NULL | 创建时间 |

唯一约束：`(template_key, version)`。索引：`idx_prompt_templates_active(template_key, active)`。

## Wiki 知识引擎域

Wiki 模块的数据落点：项目 → 页面（Markdown + frontmatter + `[[wikilinks]]`）→ 源资料 → 摄入队列 → 审核项 → 会话 → 知识图谱边。页面与图谱边支撑「双链」知识图谱。

### wiki_projects

Wiki 项目主表：目录、摄入/对话模型、MCP 与 PDF OCR 配置、推理/温度。来源迁移：017，增量 051/052。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | TEXT | PK | 项目 ID |
| name | TEXT | NOT NULL | 名称 |
| description | TEXT | 可空 | 描述 |
| status | INTEGER | NOT NULL DEFAULT 1 | 启停状态 |
| schema_text | TEXT | 可空 | 结构/schema 文本 |
| wiki_dir | TEXT | NOT NULL | Wiki 目录路径 |
| ingest_model | TEXT | 可空 | 摄入模型 |
| chat_model | TEXT | 可空 | 对话模型 |
| ingest_channel_id | TEXT | 可空 | 摄入渠道 |
| chat_channel_id | TEXT | 可空 | 对话渠道 |
| mcp_enabled | INTEGER | NOT NULL DEFAULT 1 | 是否经 MCP 暴露 |
| source_count | INTEGER | NOT NULL DEFAULT 0 | 源资料数（冗余统计） |
| page_count | INTEGER | NOT NULL DEFAULT 0 | 页面数（冗余统计） |
| last_ingest_at | TEXT | 可空 | 最近摄入时间 |
| last_lint_at | TEXT | 可空 | 最近 lint 时间 |
| created_at | TEXT | NOT NULL | 创建时间 |
| updated_at | TEXT | NOT NULL | 更新时间 |
| pdf_ocr_channel_id | TEXT | 可空（+051） | PDF OCR 视觉识别渠道；空 = 不启用 |
| pdf_ocr_model | TEXT | 可空（+051） | PDF OCR 视觉模型 |
| reasoning_effort | TEXT | 可空（+052） | 推理档位 |
| temperature | REAL | 可空（+052） | 温度 |

### wiki_pages

Wiki 页面表，含 frontmatter、wikilinks、标签。来源迁移：017，增量 018。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | TEXT | PK | 页面 ID |
| project_id | TEXT | NOT NULL, FK → wiki_projects(id) ON DELETE CASCADE | 所属项目 |
| path | TEXT | NOT NULL | 页面路径 |
| title | TEXT | NOT NULL | 标题 |
| page_type | TEXT | NOT NULL | 页面类型 |
| content_hash | TEXT | NOT NULL | 内容哈希 |
| token_count | INTEGER | NOT NULL DEFAULT 0 | Token 数 |
| wikilinks | TEXT | NOT NULL DEFAULT '[]' | `[[wikilinks]]` JSON 数组 |
| frontmatter | TEXT | NOT NULL DEFAULT '{}' | frontmatter JSON |
| status | TEXT | NOT NULL DEFAULT 'active' | 状态 |
| created_at | TEXT | NOT NULL | 创建时间 |
| updated_at | TEXT | NOT NULL | 更新时间 |
| tags | TEXT | NOT NULL DEFAULT '[]'（+018） | 标签 JSON 数组 |

唯一约束：`(project_id, path)`。索引：`idx_wiki_pages_project(project_id)`、`idx_wiki_pages_type(project_id, page_type)`、`idx_wiki_pages_tags(project_id, status)`。

### wiki_sources

Wiki 源资料记录（摄入前的原始材料）。来源迁移：017。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | TEXT | PK | 源 ID |
| project_id | TEXT | NOT NULL, FK → wiki_projects(id) ON DELETE CASCADE | 项目 |
| source_type | TEXT | NOT NULL | 来源类型 |
| filename | TEXT | NOT NULL | 文件名 |
| file_path | TEXT | 可空 | 本地路径 |
| source_url | TEXT | 可空 | 来源 URL |
| content_hash | TEXT | 可空 | 内容哈希 |
| file_size | INTEGER | NOT NULL DEFAULT 0 | 文件大小 |
| status | TEXT | NOT NULL DEFAULT 'pending' | 状态 |
| page_count | INTEGER | NOT NULL DEFAULT 0 | 生成页面数 |
| error_message | TEXT | 可空 | 错误信息 |
| created_at | TEXT | NOT NULL | 创建时间 |
| ingested_at | TEXT | 可空 | 摄入完成时间 |

索引：`idx_wiki_sources_project(project_id)`。

### wiki_ingest_queue

Wiki 摄入任务队列（异步管线）。来源迁移：017。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | TEXT | PK | 任务 ID |
| project_id | TEXT | NOT NULL, FK → wiki_projects(id) ON DELETE CASCADE | 项目 |
| source_id | TEXT | 可空 | 关联源资料 |
| task_type | TEXT | NOT NULL | 任务类型 |
| status | TEXT | NOT NULL DEFAULT 'pending' | 状态 |
| progress | INTEGER | NOT NULL DEFAULT 0 | 进度 |
| total_steps | INTEGER | NOT NULL DEFAULT 0 | 总步数 |
| done_steps | INTEGER | NOT NULL DEFAULT 0 | 已完成步数 |
| result_json | TEXT | 可空 | 结果 JSON |
| error_message | TEXT | 可空 | 错误信息 |
| created_at | TEXT | NOT NULL | 创建时间 |
| started_at | TEXT | 可空 | 开始时间 |
| completed_at | TEXT | 可空 | 完成时间 |

索引：`idx_wiki_queue_project(project_id)`、`idx_wiki_queue_status(status)`。

### wiki_reviews

Wiki 审核项（冲突/待确认等）。来源迁移：017。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | TEXT | PK | 审核项 ID |
| project_id | TEXT | NOT NULL, FK → wiki_projects(id) ON DELETE CASCADE | 项目 |
| review_type | TEXT | NOT NULL | 审核类型 |
| title | TEXT | NOT NULL | 标题 |
| description | TEXT | 可空 | 描述 |
| source_path | TEXT | 可空 | 来源路径 |
| affected_pages | TEXT | NOT NULL DEFAULT '[]' | 受影响页面 JSON |
| search_queries | TEXT | NOT NULL DEFAULT '[]' | 检索查询 JSON |
| options_json | TEXT | NOT NULL DEFAULT '[]' | 可选项 JSON |
| resolved | INTEGER | NOT NULL DEFAULT 0 | 是否已解决 |
| created_at | TEXT | NOT NULL | 创建时间 |
| resolved_at | TEXT | 可空 | 解决时间 |

索引：`idx_wiki_reviews_project(project_id)`、`idx_wiki_reviews_resolved(project_id, resolved)`。

### wiki_sessions

Wiki 会话历史。来源迁移：017。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | TEXT | PK | 消息 ID |
| project_id | TEXT | NOT NULL, FK → wiki_projects(id) ON DELETE CASCADE | 项目 |
| role | TEXT | NOT NULL | 角色 |
| content | TEXT | NOT NULL | 内容 |
| sources_json | TEXT | 可空 | 引用来源 JSON |
| model | TEXT | 可空 | 使用模型 |
| tokens_used | INTEGER | NOT NULL DEFAULT 0 | 消耗 Token |
| created_at | TEXT | NOT NULL | 创建时间 |

索引：`idx_wiki_sessions_project(project_id)`。

### wiki_graph_edges

Wiki 知识图谱边（页面间的 wikilink 关系）。来源迁移：017。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | TEXT | PK | 边 ID |
| project_id | TEXT | NOT NULL, FK → wiki_projects(id) ON DELETE CASCADE | 项目 |
| source_page | TEXT | NOT NULL | 源页面 |
| target_page | TEXT | NOT NULL | 目标页面 |
| edge_type | TEXT | NOT NULL | 边类型 |
| weight | REAL | NOT NULL DEFAULT 0.0 | 权重 |
| created_at | TEXT | NOT NULL | 创建时间 |

唯一约束：`(project_id, source_page, target_page, edge_type)`。索引：`idx_wiki_edges_project(project_id)`、`idx_wiki_edges_source(project_id, source_page)`。

## Auth 账号域

Auth 账号（Codex / Kimi / Antigravity 等 OAuth 登录）独立于普通渠道，拥有自己的模型快照、配额、映射与排序；重置卡消费只存单向哈希与幂等键，不落完整卡号或凭证。

### auth_accounts

Provider OAuth 账号表。`payload_json` 只存在于数据库模型，命令 DTO 必须返回脱敏摘要。来源迁移：019，增量 021/036/042。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | TEXT | PK | 账号 ID |
| provider | TEXT | NOT NULL | 供应商 |
| label | TEXT | NOT NULL | 展示标签 |
| account_id | TEXT | NOT NULL | 上游账号 ID |
| status | TEXT | NOT NULL DEFAULT 'active', CHECK IN ('active','invalid') | 状态 |
| disabled | INTEGER | NOT NULL DEFAULT 0, CHECK IN (0,1) | 是否禁用 |
| priority | INTEGER | NOT NULL DEFAULT 0, CHECK >= 0 | 优先级 |
| weight | INTEGER | NOT NULL DEFAULT 1, CHECK >= 1 | 权重 |
| quota_json | TEXT | 可空 | 配额状态 JSON |
| model_states_json | TEXT | NOT NULL DEFAULT '{"version":1,"models":[]}' | 模型快照 JSON |
| attributes_json | TEXT | NOT NULL DEFAULT '{}' | 属性 JSON |
| payload_json | TEXT | NOT NULL | 凭证载荷 JSON（敏感，仅内部使用） |
| last_refreshed_at | TEXT | 可空 | 最近刷新时间 |
| last_models_sync_at | TEXT | 可空 | 最近模型同步时间 |
| next_refresh_after | TEXT | 可空 | 下次允许刷新时间 |
| next_retry_after | TEXT | 可空 | 下次重试时间 |
| created_at | TEXT | NOT NULL | 创建时间 |
| updated_at | TEXT | NOT NULL | 更新时间 |
| model_mapping_json | TEXT | NOT NULL DEFAULT '{}'（+021） | 模型映射 JSON |
| sort_order | INTEGER | NOT NULL DEFAULT 0（+036） | 手动拖拽排序权重 |
| model_mapping_disabled | TEXT | NOT NULL DEFAULT '[]'（+042） | 被关闭的映射对 JSON，元素 `[from, to]` |

唯一约束：`(provider, account_id)`。索引：`idx_auth_accounts_route(disabled, status, priority, provider)`、`idx_auth_accounts_sort_order(sort_order, created_at, id)`。

### auth_reset_operations

重置卡消费的本地审计状态：只保存卡 ID 单向哈希与幂等键，不保存完整卡 ID 或凭证。来源迁移：045。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | TEXT | PK | 操作 ID |
| account_id | TEXT | NOT NULL | 账号 ID |
| credit_id_hash | TEXT | NOT NULL | 卡 ID 单向哈希 |
| redeem_request_id | TEXT | NOT NULL | 幂等请求 ID |
| status | TEXT | NOT NULL | 状态 |
| upstream_code | TEXT | 可空 | 上游返回码 |
| error_class | TEXT | 可空 | 错误分类 |
| quota_refresh_status | TEXT | 可空 | 配额刷新状态 |
| created_at | TEXT | NOT NULL | 创建时间 |
| updated_at | TEXT | NOT NULL | 更新时间 |

唯一约束：`(account_id, redeem_request_id)`。索引：`idx_auth_reset_operations_account(account_id, updated_at DESC)`。

## 软件对接能力域

本地软件实例注册与工具调用审计：实例 = 连接器（connector_id）+ 实例配置（config JSON）；`mcp_enabled` / `enabled` 双开关对齐 `kb_knowledge_bases.mcp_enabled` 模式。两表的 `created_at`/`updated_at` 用 SQLite `strftime` 生成默认值。

### software_instances

本地软件实例注册表。来源迁移：053。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | INTEGER | PK AUTOINCREMENT | 自增主键 |
| connector_id | TEXT | NOT NULL | 连接器标识 |
| name | TEXT | NOT NULL | 实例名称 |
| config | TEXT | NOT NULL DEFAULT '{}' | 实例配置 JSON |
| mcp_enabled | INTEGER | NOT NULL DEFAULT 0 | 是否经 MCP 暴露 |
| approval_mode | TEXT | NOT NULL DEFAULT 'confirm_high_risk' | 审批模式：auto 自动放行 / confirm_high_risk 高危需确认 / confirm_all 全部需确认 |
| enabled | INTEGER | NOT NULL DEFAULT 1 | 是否启用 |
| created_at | TEXT | NOT NULL DEFAULT (strftime(...)) | 创建时间 |
| updated_at | TEXT | NOT NULL DEFAULT (strftime(...)) | 更新时间 |

索引：`idx_software_instances_connector(connector_id)`。

### software_tool_logs

软件工具调用审计日志。来源迁移：053。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | INTEGER | PK AUTOINCREMENT | 自增主键 |
| instance_id | INTEGER | NOT NULL | 实例 ID（逻辑关联 software_instances） |
| instance_name | TEXT | NOT NULL DEFAULT '' | 实例名称（冗余） |
| tool | TEXT | NOT NULL | 工具名 |
| risk | TEXT | NOT NULL DEFAULT 'read_only' | 风险等级 |
| args_summary | TEXT | NOT NULL DEFAULT '' | 参数摘要 |
| status | TEXT | NOT NULL | 调用状态 |
| error | TEXT | NOT NULL DEFAULT '' | 错误信息 |
| duration_ms | INTEGER | NOT NULL DEFAULT 0 | 耗时 |
| created_at | TEXT | NOT NULL DEFAULT (strftime(...)) | 创建时间 |

索引：`idx_software_tool_logs_instance(instance_id, created_at)`。

## 管理后台与基础设施域

### admin_users

Web 管理后台管理员账号（桌面 headless 面板登录）。来源迁移：024。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | TEXT | PK | 用户 ID |
| username | TEXT | NOT NULL UNIQUE | 用户名 |
| password_hash | TEXT | NOT NULL | 密码哈希 |
| must_change_password | INTEGER | NOT NULL DEFAULT 0 | 是否强制改密 |
| created_at | TEXT | NOT NULL | 创建时间 |
| updated_at | TEXT | NOT NULL | 更新时间 |

### semantic_cache

网关侧语义缓存（exact 规范化哈希层 + semantic embedding 余弦层），默认关闭，带 tools 的请求永不入缓存，TTL 默认 24h。来源迁移：035。

| 字段 | 类型 | 默认值 / 约束 | 说明 |
|:--|:--|:--|:--|
| id | TEXT | PK | 缓存 ID |
| cache_key | TEXT | NOT NULL UNIQUE | 规范化缓存键 |
| model | TEXT | NOT NULL | 模型 |
| embedding | BLOB | 可空 | 语义层向量 |
| answer | TEXT | NOT NULL | 缓存答案 |
| ttl_expire_at | TEXT | NOT NULL | 过期时间 |
| created_at | TEXT | NOT NULL | 创建时间 |

索引：`idx_semantic_cache_model(model, ttl_expire_at)`。

## 表间关系总览

物理外键（`ON DELETE CASCADE`，删父级联子）集中在 `kb_*`、`wiki_*`、`channel_*`、`api_key_*_access` 这几组；日志类子表靠 `log_id` 做逻辑关联，无物理外键（避免高频写入与外键开销）。

```mermaid
erDiagram
    channels ||--o{ channel_api_keys : "多 Key"
    channels ||--o{ channel_mode_health : "模式健康"

    api_keys ||--o{ api_key_knowledge_access : "授权"
    kb_knowledge_bases ||--o{ api_key_knowledge_access : "被授权"
    api_keys ||--o{ api_key_wiki_access : "授权"
    wiki_projects ||--o{ api_key_wiki_access : "被授权"

    kb_knowledge_bases ||--o{ kb_documents : "包含"
    kb_documents ||--o{ kb_chunks : "切分"
    kb_knowledge_bases ||--o{ kb_chunks : "归属"
    kb_knowledge_bases ||--o{ kb_tasks : "任务"
    kb_knowledge_bases ||--o{ kb_sources : "导入源"
    kb_knowledge_bases ||--|| kb_index_meta : "索引元数据"
    kb_knowledge_bases ||--o{ kb_conversations : "对话"
    kb_chunks ||..|| kb_chunks_fts : "触发器同步"

    wiki_projects ||--o{ wiki_pages : "页面"
    wiki_projects ||--o{ wiki_sources : "源资料"
    wiki_projects ||--o{ wiki_ingest_queue : "摄入队列"
    wiki_projects ||--o{ wiki_reviews : "审核项"
    wiki_projects ||--o{ wiki_sessions : "会话"
    wiki_projects ||--o{ wiki_graph_edges : "图谱边"

    request_logs ||..o{ request_security_findings : "log_id 逻辑关联"
    request_logs ||..o{ stream_segments : "log_id 逻辑关联"
    request_logs ||..o{ log_prompt_parts : "log_id 逻辑关联"
    request_logs ||..o{ log_attempts : "log_id 逻辑关联"

    software_instances ||..o{ software_tool_logs : "instance_id 逻辑关联"
```

补充说明：

- `usage_stats` 与 `request_logs` 无外键、无逻辑依赖，是独立聚合，用于「日志清理后统计仍在」。
- `request_logs.channel_id` / `api_key_id` 对 `channels` / `api_keys` 是弱引用（可能为空、可能已删除），未建外键，保留历史快照字段 `channel_name` / `api_key_name`。
- `request_logs.upstream_type` 区分流量来自普通渠道（`channel`）还是 Auth 账号（`auth_account`）。

## 迁移时间线

按功能批次回顾各次迁移的主要贡献，帮助理解 schema 为何是现在这个样子：

| 迁移 | 主题 | 主要变更 |
|:--|:--|:--|
| 001 | 初始化 | `channels`、`api_keys`、`request_logs` 三张核心表 |
| 002–007 | 日志增强 | 请求体、安全摘要、响应内容、trace_id、seq 回填 |
| 003–004 | 安全审计 | 命中明细、内置/自定义规则表 |
| 008–013 | 知识库 v1/v2 | KB/文档/切片/任务、FTS5、符号元数据、分块与过滤配置 |
| 014–016 | 渠道身份与可观测性 | 渠道超时、协议身份列、请求日志可观测性列 |
| 017–018 | Wiki 模块 | Wiki 全套表 + 页面标签 |
| 019–024 | Auth 与多 Key/管理 | Auth 账号、渠道模式健康、映射、Key 黑白名单、多 Key、管理员 |
| 025–031 | KB OCR 与日志性能 | OCR、cached_tokens、reasoning、usage_source、日志策略、切片哈希 |
| 032–035 | 溢出表与缓存 | 流式分段、渠道探测、Prompt 模板、语义缓存 |
| 036–039 | 排序与性能索引 | Auth 排序、KB 检索投影、KB 授权、日志统计覆盖索引 |
| 040–044 | 版本与开关 | 向量版本、映射开关、投影版本、主 Key 开关 |
| 045–048 | 重置卡与用量/可观测 | 重置卡审计、usage_stats、client_name、ttft/attempts/上下文/时间线 |
| 050–053 | Wiki 权限与软件域 | Wiki 授权、Wiki PDF OCR、KB/Wiki 推理温度、软件实例与工具日志 |

## 学习要点与设计取舍观察

- 兼容优先的增量演进：全库几乎没有「重建表改列」的操作，新增能力一律 `ALTER TABLE ADD COLUMN` + 默认值/NULLABLE，配合版本号列（`identity_revision`、`embedding_revision`、`search_text_version`）实现「老代码可读、新代码可升级、可回滚」。
- 用版本号而非布尔表达「是否需要迁移/重建」：`identity_revision=0` 触发身份推断，`search_text_version<2` 触发投影重建，`embedding_revision` 区分向量模型代际，避免全表一次性重算。
- 「大字段/大文本」与主表分离：`request_body`、`response_choices` 留在主表但催生了覆盖索引；更大的流式内容走 `stream_segments`，上下文拆 `log_prompt_parts`，尝试明细拆 `log_attempts`，本质是用表拆分控制主表行宽与读放大。
- 统计与审计解耦：`usage_stats` 独立聚合，保证日志保留期清理不影响长期用量报表。
- 授权与业务解耦：模型权限、KB 权限、Wiki 权限分表管理，可按资源粒度独立授予与撤销。
- 敏感数据最小化：`auth_reset_operations` 只存单向哈希与幂等键；`auth_accounts.payload_json` 明确仅内部使用、对外必须脱敏。
- 索引围绕「仪表盘聚合」演进：029 → 039 的迭代是典型的「先按单查询建索引、后被新的等值过滤（`is_probe=0`）打破覆盖、最终用宽覆盖索引统一服务所有聚合」的性能调优案例，注释中保留了详尽的实测数据，值得作为索引设计参考。
