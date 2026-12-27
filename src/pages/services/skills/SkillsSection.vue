<script setup lang="ts">
import { computed, onMounted, ref, type Component } from "vue";
import {
  Puzzle, Code, ExternalLink, FileText, Rocket, Terminal, Search, MessageCircle, Upload,
  GitBranch, Package, BookOpen, Database, Plus, Settings as SettingsIcon, Trash2, Layers, Sparkles,
} from "lucide-vue-next";
import { serverApi } from "../../../lib/api";

const serverUrl = ref("http://127.0.0.1:8777");

onMounted(() => {
  serverApi.getStatus().then((s) => {
    if (s.running) serverUrl.value = `http://127.0.0.1:${s.port}`;
  }).catch(() => {});
});

const mcpEndpoint = computed(() => `${serverUrl.value}/mcp`);

const tools: { name: string; label: string; icon: Component; color: string }[] = [
  { name: "search_knowledge_base", label: "语义搜索", icon: Search, color: "#3b82f6" },
  { name: "ask_knowledge_base", label: "RAG 问答", icon: MessageCircle, color: "#10b981" },
  { name: "list_knowledge_bases", label: "列出 RAG", icon: BookOpen, color: "var(--el-text-color-secondary)" },
  { name: "read_document", label: "读取文档", icon: FileText, color: "var(--el-text-color-secondary)" },
  { name: "get_knowledge_base_stats", label: "RAG 统计", icon: Database, color: "var(--el-text-color-secondary)" },
  { name: "create_knowledge_base", label: "创建 RAG", icon: Plus, color: "#6366f1" },
  { name: "update_knowledge_base", label: "更新 RAG", icon: SettingsIcon, color: "#6366f1" },
  { name: "delete_knowledge_base", label: "删除 RAG", icon: Trash2, color: "#f87171" },
  { name: "upload_document", label: "上传文档", icon: Upload, color: "#f59e0b" },
  { name: "delete_document", label: "删除文档", icon: Trash2, color: "#f87171" },
  { name: "list_documents", label: "文档列表", icon: Layers, color: "var(--el-text-color-secondary)" },
  { name: "build_index", label: "构建索引", icon: Sparkles, color: "#a855f7" },
  { name: "import_source", label: "导入源", icon: GitBranch, color: "#a855f7" },
];

const usages = [
  { icon: Search, color: "#3b82f6", title: "语义搜索", example: "「搜索 RAG 中关于渠道配置的内容」", detail: "调用 search_knowledge_base，支持 hybrid/vector/keyword 三种模式" },
  { icon: MessageCircle, color: "#10b981", title: "RAG 问答", example: "「问一下 RAG，WaLiAPI 支持哪些协议？」", detail: "调用 ask_knowledge_base，检索 + LLM 生成回答 + 来源引用" },
  { icon: Upload, color: "#f59e0b", title: "文档管理", example: "「把这份 PDF 上传到 RAG」", detail: "调用 upload_document，自动解析 → 分块 → 向量化 → 索引" },
  { icon: GitBranch, color: "#a855f7", title: "批量导入", example: "「把这个 Git 仓库导入 RAG」", detail: "调用 import_source，支持 Git 仓库 / URL / 本地目录" },
];

const techSpecs = [
  { label: "通信协议", value: "MCP JSON-RPC (SSE + POST)" },
  { label: "运行依赖", value: "Python 3.8+（零第三方依赖）" },
  { label: "兼容客户端", value: "WaLiCode · Codex · Claude Code" },
  { label: "MCP 工具数", value: "13 个（5 只读 + 8 写入）" },
  { label: "许可证", value: "MIT" },
];

const verifications = [
  { label: "验证连接", text: "列出所有 RAG" },
  { label: "验证搜索", text: "搜索 RAG 中关于配置的内容" },
  { label: "验证 RAG 问答", text: "问一下 RAG，WaLiAPI 支持哪些协议？" },
];
</script>

<template>
  <div class="skills-section">
    <!-- 头部介绍 -->
    <div class="card">
      <div class="intro-row">
        <div class="intro-icon"><Puzzle :size="24" /></div>
        <div class="intro-main">
          <div class="intro-title-row">
            <h3 class="intro-title">WaLiAPI Skills</h3>
            <span class="version-pill">v2.0.0</span>
          </div>
          <p class="intro-desc">
            即装即用的 Agent Skill 技能包，通过 MCP 协议连接 WaLiAPI 本地知识服务。安装后 AI Agent 可直接执行 RAG 语义搜索、RAG 问答、文档管理、Wiki 搜索与问答、知识图谱等操作，无需手写提示词。
          </p>
          <div class="link-row">
            <a
              href="https://github.com/fuzhengwei/waliapi-skills"
              target="_blank"
              rel="noopener noreferrer"
              class="ext-link primary"
            >
              <Code :size="13" />
              GitHub 仓库
              <ExternalLink :size="11" class="ext-icon" />
            </a>
            <a
              href="https://github.com/fuzhengwei/waliapi-skills#readme"
              target="_blank"
              rel="noopener noreferrer"
              class="ext-link"
            >
              <FileText :size="13" />
              使用文档
              <ExternalLink :size="11" class="ext-icon" />
            </a>
          </div>
        </div>
      </div>
    </div>

    <!-- 安装步骤 + 使用方式 -->
    <div class="grid-2">
      <div class="card">
        <div class="card-head">
          <Rocket :size="18" class="card-icon" />
          <h3 class="card-title">安装步骤</h3>
        </div>
        <div class="step-list">
          <div class="step-card">
            <span class="step-num">1</span>
            <div class="step-main">
              <p class="step-title">下载技能包</p>
              <p class="step-desc">
                从 GitHub 仓库克隆技能包到本地。克隆完成后，技能包会自动安装到
                <code class="inline-code">waliapi-skills</code> 目录。
              </p>
              <pre class="cmd-block">git clone https://github.com/fuzhengwei/waliapi-skills.git</pre>
              <p class="step-desc mt">安装完成后，在 Agent 客户端（如 WaLiCode、Codex、Claude Code）中即可直接使用以下能力：</p>
              <div class="capability-list">
                <p class="capability">🔍 <span class="cap-name">RAG 语义搜索</span> — 向量+关键词混合检索，支持 hybrid/vector/keyword 三种模式</p>
                <p class="capability">💬 <span class="cap-name">RAG 问答</span> — 基于知识库内容生成回答，附带来源引用</p>
                <p class="capability">📖 <span class="cap-name">Wiki 搜索与问答</span> — 结构化知识页面搜索、标签导航、Wiki Q&A</p>
                <p class="capability">🗺️ <span class="cap-name">知识图谱</span> — 页面关联可视化、wikilinks 网络</p>
                <p class="capability">📁 <span class="cap-name">文档管理</span> — 上传、删除、列举知识库中的文档</p>
                <p class="capability">📦 <span class="cap-name">批量导入</span> — 导入 Git 仓库、URL 或本地目录到知识库</p>
              </div>
            </div>
          </div>
          <div class="step-card">
            <span class="step-num">2</span>
            <div class="step-main">
              <p class="step-title">重启 Agent 客户端</p>
              <p class="step-desc">
                重启 WaLiCode / Codex / Claude Code 等 Agent 客户端，技能会在启动时自动加载。首次使用时 AI 会自动询问 MCP 地址（<code class="inline-code">{{ mcpEndpoint }}</code>），无需手动配置。
              </p>
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <Terminal :size="18" class="card-icon" />
          <h3 class="card-title">使用方式</h3>
        </div>
        <div class="usage-list">
          <div v-for="u in usages" :key="u.title" class="usage-card">
            <div class="usage-head">
              <component :is="u.icon" :size="14" :style="{ color: u.color }" />
              <p class="usage-title">{{ u.title }}</p>
            </div>
            <p class="usage-example">{{ u.example }}</p>
            <p class="usage-detail">{{ u.detail }}</p>
          </div>
        </div>
      </div>
    </div>

    <!-- 技术细节 + 工具覆盖 -->
    <div class="grid-2">
      <div class="card">
        <div class="card-head">
          <Package :size="18" class="card-icon" />
          <h3 class="card-title">技术细节</h3>
        </div>
        <div class="spec-list">
          <div v-for="s in techSpecs" :key="s.label" class="spec-row">
            <span class="spec-label">{{ s.label }}</span>
            <span class="spec-value">{{ s.value }}</span>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <Terminal :size="18" class="card-icon" />
          <h3 class="card-title">MCP 工具覆盖（13 个）</h3>
        </div>
        <div class="tool-grid">
          <div v-for="tool in tools" :key="tool.name" class="tool-row">
            <component :is="tool.icon" :size="12" :style="{ color: tool.color }" />
            <span class="tool-label">{{ tool.label }}</span>
            <code class="tool-name">{{ tool.name }}</code>
          </div>
        </div>
      </div>
    </div>

    <!-- 快速验证 -->
    <div class="card">
      <div class="card-head">
        <Terminal :size="18" class="card-icon" />
        <h3 class="card-title">快速验证</h3>
      </div>
      <p class="verify-desc">安装完成后，在 Agent 客户端中发送以下消息验证技能是否生效：</p>
      <div class="verify-list">
        <div v-for="v in verifications" :key="v.label" class="verify-card">
          <p class="verify-label">{{ v.label }}</p>
          <code class="verify-text">{{ v.text }}</code>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.skills-section {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.card {
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 16px;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
}
.grid-2 {
  display: grid;
  grid-template-columns: 1fr;
  gap: 16px;
  @media (min-width: 1024px) {
    grid-template-columns: 1fr 1fr;
  }
}
.intro-row {
  display: flex;
  align-items: flex-start;
  gap: 16px;
}
.intro-icon {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 16px;
  background: linear-gradient(135deg, var(--el-color-primary), #4f46e5);
  padding: 12px;
  color: #fff;
  box-shadow: 0 8px 20px rgba(47, 111, 237, 0.2);
}
.intro-main { flex: 1; min-width: 0; }
.intro-title-row {
  display: flex;
  align-items: center;
  gap: 12px;
}
.intro-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.version-pill {
  border-radius: 999px;
  border: 1px solid var(--el-color-success-light-5);
  background: var(--el-color-success-light-9);
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 500;
  color: var(--el-color-success);
}
.intro-desc {
  margin: 4px 0 0;
  font-size: 14px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}
.link-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}
.ext-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: 8px;
  border: 1px solid var(--el-border-color);
  padding: 8px 16px;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-regular);
  text-decoration: none;
  transition: background-color 0.15s ease, border-color 0.15s ease;
  &:hover {
    border-color: var(--el-border-color-darker);
    background: var(--el-fill-color-light);
  }
  &.primary {
    border-color: #1e293b;
    background: #1e293b;
    color: #fff;
    &:hover {
      border-color: #334155;
      background: #334155;
    }
  }
}
.ext-icon { opacity: 0.6; }

.card-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 16px;
}
.card-icon { color: var(--el-text-color-regular); }
.card-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.step-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.step-card {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 16px;
}
.step-num {
  display: flex;
  height: 20px;
  width: 20px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  background: #1e293b;
  font-size: 10px;
  font-weight: 700;
  color: #fff;
}
.step-main { min-width: 0; flex: 1; }
.step-title {
  margin: 0;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-regular);
}
.step-desc {
  margin: 4px 0 0;
  font-size: 11px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
  &.mt { margin-top: 8px; }
}
.inline-code {
  border-radius: 4px;
  background: var(--el-fill-color-dark);
  padding: 2px 4px;
  font-family: ui-monospace, monospace;
  font-size: 10px;
  color: var(--el-text-color-regular);
}
.cmd-block {
  margin: 8px 0 0;
  overflow-x: auto;
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 6px 10px;
  font-family: ui-monospace, monospace;
  font-size: 11px;
  color: var(--el-text-color-primary);
}
.capability-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 6px;
}
.capability {
  margin: 0;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}
.cap-name {
  font-weight: 500;
  color: var(--el-text-color-regular);
}

.usage-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.usage-card {
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
  background: linear-gradient(135deg, var(--app-surface), var(--el-fill-color-lighter));
  padding: 10px 12px;
}
.usage-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.usage-title {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.usage-example {
  margin: 4px 0 0;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}
.usage-detail {
  margin: 2px 0 0;
  font-size: 11px;
  color: var(--el-text-color-placeholder);
}

.spec-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.spec-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 8px 12px;
}
.spec-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
}
.spec-value {
  font-size: 12px;
  color: var(--el-text-color-primary);
}

.tool-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 6px;
  @media (min-width: 640px) {
    grid-template-columns: 1fr 1fr;
  }
}
.tool-row {
  display: flex;
  align-items: center;
  gap: 8px;
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 6px 10px;
}
.tool-label {
  font-size: 11px;
  font-weight: 500;
  color: var(--el-text-color-regular);
}
.tool-name {
  margin-left: auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: ui-monospace, monospace;
  font-size: 10px;
  color: var(--el-text-color-placeholder);
}

.verify-desc {
  margin: 0 0 12px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.verify-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.verify-card {
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 8px 12px;
}
.verify-label {
  margin: 0;
  font-size: 11px;
  font-weight: 500;
  color: var(--el-text-color-placeholder);
}
.verify-text {
  font-family: ui-monospace, monospace;
  font-size: 12px;
  color: var(--el-text-color-regular);
}
</style>
