<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { Terminal, CheckCircle2, Copy, Layers, Server } from "lucide-vue-next";
import { serverApi, type KnowledgeBase } from "../../../../../lib/api";
import KnowledgeConnectionPanel from "../KnowledgeConnectionPanel.vue";

const props = defineProps<{ kb: KnowledgeBase }>();

const serverUrl = ref("http://127.0.0.1:8777");
const copied = ref(false);
let copyTimer: number | undefined;

onMounted(() => {
  serverApi.getStatus().then((s) => {
    if (s.running) serverUrl.value = `http://127.0.0.1:${s.port}`;
  }).catch(() => {});
});

onBeforeUnmount(() => {
  if (copyTimer !== undefined) window.clearTimeout(copyTimer);
});

const mcpEndpoint = computed(() => `${serverUrl.value}/mcp`);

function handleCopy(text: string) {
  void navigator.clipboard.writeText(text);
  copied.value = true;
  copyTimer = window.setTimeout(() => { copied.value = false; }, 2000);
}

const mcpTools = [
  { name: "search_knowledge_base", desc: "语义检索 RAG，返回匹配文本片段和相似度评分", required: ["query", "kb_id"] },
  { name: "list_knowledge_bases", desc: "列出已授权且开启 MCP 的 RAG（ID/名称/文档数）", required: [] },
  { name: "ask_knowledge_base", desc: "RAG 问答，基于检索内容生成回答并返回来源引用", required: ["question", "kb_id", "model"] },
  { name: "read_document", desc: "读取指定文档的已摄入正文", required: ["kb_id", "doc_id"] },
  { name: "get_knowledge_base_stats", desc: "获取 RAG 统计信息（文档数/切片数/token数）", required: ["kb_id"] },
];

// 调用示例（三组 curl，与原文案逐字一致）
const curlExamples = computed(() => {
  const endpoint = mcpEndpoint.value;
  return [
    {
      label: "1. 列出可用 RAG",
      command: `curl -X POST ${endpoint} \\
  -H "Authorization: Bearer $WALIAPI_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {
      "name": "list_knowledge_bases",
      "arguments": {}
    }
  }'`,
    },
    {
      label: "2. 语义检索",
      command: `curl -X POST ${endpoint} \\
  -H "Authorization: Bearer $WALIAPI_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "jsonrpc": "2.0",
    "id": 2,
    "method": "tools/call",
    "params": {
      "name": "search_knowledge_base",
      "arguments": {
        "query": "你的检索内容",
        "kb_id": "${props.kb.id}",
        "top_k": 5
      }
    }
  }'`,
    },
    {
      label: "3. RAG 问答",
      command: `curl -X POST ${endpoint} \\
  -H "Authorization: Bearer $WALIAPI_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "jsonrpc": "2.0",
    "id": 3,
    "method": "tools/call",
    "params": {
      "name": "ask_knowledge_base",
      "arguments": {
        "question": "你的问题",
        "model": "请替换为已授权的生成模型",
        "kb_id": "${props.kb.id}"
      }
    }
  }'`,
    },
  ];
});
</script>

<template>
  <div class="mcp-tab">
    <!-- 接入说明 -->
    <section class="data-card">
      <div class="card-head">
        <Terminal :size="18" class="head-icon" />
        <h3 class="card-title">MCP 对接</h3>
        <span v-if="kb.mcp_enabled === 1" class="state-pill on">MCP 已开启（仍需授权）</span>
        <span v-else class="state-pill off">MCP 未开启</span>
      </div>

      <div class="body-col">
        <!-- 端点地址 -->
        <div>
          <label class="field-label">MCP 端点（JSON-RPC over HTTP）</label>
          <div class="endpoint-row">
            <code class="endpoint-code">{{ mcpEndpoint }}</code>
            <button type="button" class="copy-btn" @click="handleCopy(mcpEndpoint)">
              <CheckCircle2 v-if="copied" :size="14" class="copied-icon" />
              <Copy v-else :size="14" class="copy-icon" />
            </button>
          </div>
        </div>

        <!-- 协议说明 -->
        <div class="info-box blue">
          <div class="info-title">📡 MCP (Model Context Protocol) 对接</div>
          <div class="info-text">
            将端点和已授权的 API Key 配置到支持 HTTP POST 与自定义 Authorization 请求头的 MCP 客户端，即可检索和问答此 RAG。
          </div>
        </div>

        <!-- 未暴露提示 -->
        <div v-if="kb.mcp_enabled !== 1" class="info-box amber">
          ⚠️ 该 RAG 未开启 MCP 暴露。外部 Agent 无法检索到此 RAG。请在「设置」中开启「MCP 暴露」。
        </div>
      </div>
    </section>

    <!-- API Key 授权连接面板（主代理提供） -->
    <KnowledgeConnectionPanel :key="kb.id" :kb-id="kb.id" />

    <!-- 可用工具列表 -->
    <section class="data-card">
      <div class="card-head">
        <Layers :size="18" class="head-icon" />
        <h3 class="card-title">可用 MCP 工具</h3>
        <span class="head-meta">{{ mcpTools.length }} 个工具</span>
      </div>
      <div class="tool-list">
        <div v-for="tool in mcpTools" :key="tool.name" class="tool-row">
          <code class="tool-name">{{ tool.name }}</code>
          <div class="tool-main">
            <p class="tool-desc">{{ tool.desc }}</p>
            <p v-if="tool.required.length > 0" class="tool-required">必填: {{ tool.required.join(', ') }}</p>
          </div>
        </div>
      </div>
    </section>

    <!-- 调用示例 -->
    <section class="data-card">
      <div class="card-head">
        <Server :size="18" class="head-icon" />
        <h3 class="card-title">调用示例</h3>
      </div>

      <p class="example-hint">将已授权的 API Key 设置为环境变量 WALIAPI_API_KEY，再执行以下命令。</p>
      <div class="example-list">
        <div v-for="item in curlExamples" :key="item.label">
          <label class="field-label">{{ item.label }}</label>
          <pre class="code-pre"><code>{{ item.command }}</code></pre>
        </div>
      </div>

      <div class="example-note">
        API Key 使用无会话 HTTP POST /mcp，仅开放上方查询工具。旧版 SSE 和管理工具仍使用 WALIAPI_MCP_TOKEN。
      </div>
    </section>
  </div>
</template>

<style scoped lang="scss">
.mcp-tab {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.data-card {
  min-width: 0;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 20px;
}
.card-head {
  margin-bottom: 16px;
  display: flex;
  align-items: center;
  gap: 8px;
}
.head-icon { color: var(--el-text-color-regular); }
.card-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.state-pill {
  margin-left: auto;
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 12px;
  font-weight: 500;
  &.on {
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
  }
  &.off {
    background: var(--el-fill-color);
    color: var(--el-text-color-secondary);
  }
}
.head-meta {
  margin-left: auto;
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}
.body-col {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.field-label {
  display: block;
  margin-bottom: 4px;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
}
.endpoint-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.endpoint-code {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-light);
  padding: 8px 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  color: var(--el-text-color-primary);
}
.copy-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  background: var(--app-surface);
  padding: 8px;
  cursor: pointer;
  transition: background-color 0.15s ease;
  &:hover { background: var(--el-fill-color-light); }
}
.copied-icon { color: var(--el-color-success); }
.copy-icon { color: var(--el-text-color-secondary); }
.info-box {
  border-radius: 8px;
  border: 1px solid;
  padding: 8px 12px;
  font-size: 12px;
  line-height: 18px;
  &.blue {
    border-color: var(--el-color-primary-light-7);
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
  }
  &.amber {
    border-color: var(--el-color-warning-light-7);
    background: var(--el-color-warning-light-9);
    color: var(--el-color-warning);
  }
}
.info-title {
  margin-bottom: 4px;
  font-weight: 500;
}
.info-text { color: var(--el-color-primary); }

.tool-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tool-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  border-radius: 12px;
  background: var(--el-fill-color-light);
  padding: 10px 12px;
}
.tool-name {
  flex-shrink: 0;
  border-radius: 4px;
  background: var(--el-fill-color-dark);
  padding: 2px 6px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  font-weight: 500;
  color: var(--el-text-color-regular);
}
.tool-main { min-width: 0; }
.tool-desc {
  margin: 0;
  font-size: 12px;
  color: var(--el-text-color-regular);
}
.tool-required {
  margin: 2px 0 0;
  font-size: 10px;
  color: var(--el-text-color-placeholder);
}

.example-hint {
  margin: 0 0 12px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.example-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.code-pre {
  margin: 0;
  overflow-x: auto;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-light);
  padding: 12px;
  font-size: 11px;
  line-height: 1.6;
  code { color: var(--el-text-color-primary); }
}
.example-note {
  margin-top: 12px;
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-light);
  padding: 8px 12px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>
