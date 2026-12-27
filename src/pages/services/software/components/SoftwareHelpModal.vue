<script setup lang="ts">
import { CircleHelp } from "lucide-vue-next";

// 使用帮助弹窗（Link 使用指南，静态文案）
const emit = defineEmits<{ close: [] }>();
</script>

<template>
  <Teleport to="body">
    <div class="mask" @click="emit('close')">
      <div class="panel" @click.stop>
        <div class="head">
          <CircleHelp :size="18" class="head-icon" />
          <h2 class="title">Link 使用指南</h2>
        </div>
        <p class="lead">
          Link 把本机软件、HTTP 服务、微信等外部能力封装为 MCP 工具，让 AI Agent 像调用内置技能一样操作它们。
        </p>

        <div class="steps">
          <div class="step">
            <div class="step-title">第 1 步 · 接入软件（建立连接）</div>
            点击右上角「<b>接入软件</b>」选择接入方式，或使用「<b>扫描本机软件</b>」自动识别已安装的应用。推荐优先使用
            <b>CLI-Hub 社区 CLI</b>（CLI-Anything 项目为真实软件生成的 agent 原生 CLI）：
            <ul class="step-list">
              <li>
                <b>通用本地 HTTP</b>：对接自带 HTTP API 的软件（Ollama、下载器、自研服务等）。支持粘贴
                <b> OpenAPI / Swagger</b> 文档自动生成全部端点配置，免手写 JSON。
              </li>
              <li><b>通用命令行</b>：把 CLI 命令 / AppleScript / PowerShell 脚本登记为工具。</li>
              <li><b>MCP 聚合网关</b>：代理社区现成的 MCP Server，其工具自动并入。</li>
              <li><b>微信</b>（实验性）：给联系人发文本等辅助功能。</li>
            </ul>
          </div>

          <div class="step">
            <div class="step-title">第 2 步 · 配置安全策略（控制权限）</div>
            每个实例卡片上可以调整：
            <ul class="step-list">
              <li><b>MCP 开关</b>：控制该实例的工具是否暴露给 AI Agent。</li>
              <li>
                <b>审批策略</b>：自动放行 / 高危需确认（推荐）/ 全部需确认。Agent
                执行写入类操作时会按策略弹窗向你确认。
              </li>
              <li><b>工具</b>按钮：预览该实例生成了哪些 MCP 工具及风险级别。</li>
            </ul>
          </div>

          <div class="step">
            <div class="step-title">第 3 步 · 连接 AI Agent（开始使用）</div>
            把上方「<b>Agent 连接端点</b>」（<code class="inline-code">http://127.0.0.1:8777/mcp</code>
            ）配置到任何支持 MCP 的 AI Agent（Claude、Cursor 等）。Agent 会自动发现形如
            <code class="inline-code">software__实例名__工具名</code>
            的工具，之后直接用自然语言指挥即可，例如「帮我在 Todo 里加一条明天开会」。
          </div>

          <div class="step">
            <div class="step-title">排查问题（看调用记录）</div>
            <ul class="step-list">
              <li><b>近期调用</b> Tab：所有软件工具的调用记录（成功 / 拒绝 / 失败、耗时、错误信息）。</li>
              <li>实例卡片上的 <b>时钟图标</b>：只看该实例自己的调用日志。</li>
              <li>接入后 Agent 里看不到工具？检查实例的 <b>MCP 开关</b>是否打开、实例是否启用。</li>
            </ul>
          </div>
        </div>

        <div class="foot">
          <el-button type="primary" @click="emit('close')">知道了</el-button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.mask {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(15, 23, 42, 0.4);
  padding: 24px;
}
.panel {
  max-height: 85vh;
  width: 100%;
  max-width: 672px;
  overflow-y: auto;
  border-radius: 16px;
  background: var(--app-surface);
  padding: 24px;
  box-shadow: 0 20px 25px rgba(0, 0, 0, 0.12);
}
.head {
  margin-bottom: 4px;
  display: flex;
  align-items: center;
  gap: 8px;
}
.head-icon {
  color: var(--el-color-primary);
}
.title {
  margin: 0;
  font-size: 16px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.lead {
  margin: 0 0 16px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.steps {
  display: flex;
  flex-direction: column;
  gap: 16px;
  font-size: 14px;
  line-height: 1.65;
  color: var(--el-text-color-regular);
}
.step {
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 16px;
}
.step-title {
  margin-bottom: 4px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.step-list {
  margin: 6px 0 0;
  padding-left: 20px;
  list-style: disc;
  font-size: 13px;
  li + li {
    margin-top: 4px;
  }
}
.inline-code {
  border-radius: 4px;
  background: var(--app-surface);
  padding: 0 4px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
}
.foot {
  margin-top: 16px;
  display: flex;
  justify-content: flex-end;
}
</style>
