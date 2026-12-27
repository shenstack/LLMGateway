<script setup lang="ts">
import { AppWindow, Globe, Link as LinkIcon, Package, ScanSearch, Terminal } from "lucide-vue-next";
import type { SoftwareConnectorInfo } from "../../../../types";

// 接入方式选择弹窗：CLI-Hub 社区 CLI / 各连接器类型 / 扫描本机软件
defineProps<{ catalog: SoftwareConnectorInfo[] }>();

const emit = defineEmits<{
  close: [];
  "pick-clihub": [];
  "pick-connector": [id: string];
  scan: [];
}>();
</script>

<template>
  <Teleport to="body">
    <div class="mask" @click="emit('close')">
      <div class="panel" @click.stop>
        <div class="head">
          <LinkIcon :size="18" class="head-icon" />
          <h2 class="title">选择接入方式</h2>
        </div>
        <p class="lead">选择连接器类型后进入配置；也可以扫描本机已安装的软件自动识别。</p>

        <div class="options">
          <!-- CLI-Hub 社区 CLI（推荐） -->
          <button type="button" class="option highlight" @click="emit('pick-clihub')">
            <span class="option-icon highlight-border">
              <Package :size="17" class="icon-blue" />
            </span>
            <span class="option-main">
              <span class="option-title-row">
                <span class="option-name">CLI-Hub 社区 CLI（推荐）</span>
                <span class="badge blue">103+ 应用</span>
              </span>
              <span class="option-desc">
                CLI-Anything 社区为真实软件生成的 agent 原生 CLI（GIMP、Blender、LibreOffice、OBS 等），一键安装接入，help 探索 + --json 执行
              </span>
            </span>
          </button>

          <button
            v-for="c in catalog"
            :key="c.id"
            type="button"
            class="option"
            @click="emit('pick-connector', c.id)"
          >
            <span class="option-icon">
              <Globe v-if="c.id === 'generic_http'" :size="17" class="icon-blue" />
              <AppWindow v-else-if="c.id === 'wechat'" :size="17" class="icon-emerald" />
              <Terminal v-else :size="17" class="icon-teal" />
            </span>
            <span class="option-main">
              <span class="option-title-row">
                <span class="option-name">{{ c.label }}</span>
                <span class="badge">{{ c.platforms }}</span>
              </span>
              <span class="option-desc">{{ c.description }}</span>
            </span>
          </button>
        </div>

        <div class="foot">
          <el-button class="scan-btn" size="small" @click="emit('scan')">
            <ScanSearch :size="14" /> 扫描本机软件
          </el-button>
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
  width: 100%;
  max-width: 512px;
  overflow: hidden;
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
.options {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.option {
  display: flex;
  width: 100%;
  align-items: flex-start;
  gap: 12px;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 16px;
  text-align: left;
  cursor: pointer;
  transition: box-shadow 0.15s ease, border-color 0.15s ease;
  &:hover {
    border-color: var(--el-color-primary-light-7);
    box-shadow: 0 8px 18px rgba(15, 23, 42, 0.06);
  }
  &.highlight {
    border-color: var(--el-color-primary-light-7);
    background: var(--el-color-primary-light-9);
  }
}
.option-icon {
  display: flex;
  height: 40px;
  width: 40px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  &.highlight-border {
    border-color: var(--el-color-primary-light-7);
  }
}
.icon-blue {
  color: var(--el-color-primary);
}
.icon-emerald {
  color: var(--el-color-success);
}
.icon-teal {
  color: #0d9488;
}
.option-main {
  min-width: 0;
  flex: 1;
}
.option-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.option-name {
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.badge {
  border-radius: 999px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 2px 8px;
  font-size: 10px;
  color: var(--el-text-color-secondary);
  &.blue {
    border-color: var(--el-color-primary-light-7);
    color: var(--el-color-primary);
  }
}
.option-desc {
  margin-top: 4px;
  display: block;
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}
.foot {
  margin-top: 16px;
  border-top: 1px solid var(--el-border-color-lighter);
  padding-top: 16px;
  text-align: center;
}
.scan-btn {
  :deep(span) {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
}
</style>
