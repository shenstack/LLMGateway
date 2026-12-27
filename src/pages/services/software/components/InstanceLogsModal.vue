<script setup lang="ts">
import { History } from "lucide-vue-next";
import type { SoftwareInstance, SoftwareToolLog } from "../../../../types";
import SoftwareLogRow from "./SoftwareLogRow.vue";

// 单实例调用日志弹窗
defineProps<{
  inst: SoftwareInstance;
  logs: SoftwareToolLog[];
}>();

const emit = defineEmits<{ close: [] }>();
</script>

<template>
  <Teleport to="body">
    <div class="mask" @click="emit('close')">
      <div class="panel" @click.stop>
        <div class="head">
          <History :size="18" class="head-icon" />
          <h2 class="title">调用日志</h2>
          <span class="inst-name">{{ inst.name }}</span>
        </div>
        <div class="body">
          <div v-if="logs.length === 0" class="empty">暂无该实例的调用记录</div>
          <div v-else class="log-list">
            <SoftwareLogRow v-for="l in logs" :key="l.id" :log="l" />
          </div>
        </div>
        <div class="foot">
          <el-button @click="emit('close')">关闭</el-button>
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
  display: flex;
  max-height: 80vh;
  width: 100%;
  max-width: 672px;
  flex-direction: column;
  overflow: hidden;
  border-radius: 16px;
  background: var(--app-surface);
  padding: 24px;
  box-shadow: 0 20px 25px rgba(0, 0, 0, 0.12);
}
.head {
  margin-bottom: 12px;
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
.inst-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.body {
  min-height: 0;
  flex: 1;
  overflow-y: auto;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  padding: 12px;
}
.empty {
  padding: 24px;
  text-align: center;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.log-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.foot {
  margin-top: 16px;
  display: flex;
  justify-content: flex-end;
}
</style>
