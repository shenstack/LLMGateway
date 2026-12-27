<script setup lang="ts">
import { onBeforeUnmount, onMounted } from "vue";
import { RefreshCw, XCircle } from "lucide-vue-next";

defineProps<{
  mode: "program" | "llm";
  onClose: () => void;
  onConfirm: () => void;
}>();

// 弹窗期间锁定页面滚动（关闭时恢复）
onMounted(() => {
  document.body.style.overflow = "hidden";
});
onBeforeUnmount(() => {
  document.body.style.overflow = "";
});
</script>

<template>
  <Teleport to="body">
    <div class="mask" @click="onClose()">
      <div class="panel confirm-panel" role="dialog" aria-modal="true" @click.stop>
        <button type="button" class="close-btn" @click="onClose()">
          <XCircle :size="20" />
        </button>
        <div class="head">
          <div class="head-icon"><RefreshCw :size="20" /></div>
          <h2 class="title">重建 Wiki 目录</h2>
        </div>
        <div class="body">
          <template v-if="mode === 'program'">
            <p>• 按页面类型（实体/概念/摘要/评审）重新生成 wiki/index.md，覆盖旧目录。</p>
            <p>• 零 LLM 消耗、毫秒级完成；log.md 缺失时自动从源资料回溯修复。</p>
          </template>
          <template v-else>
            <p>• 将调用一次 LLM，对全部页面做语义归组后重写 wiki/index.md（覆盖旧目录）。</p>
            <p>• 会消耗 token（使用项目问答/摄入模型与渠道）。</p>
            <p>• LLM 漏掉的页面会自动补到《未分组》，不会丢失任何页面；失败则自动回退为程序化重建。</p>
          </template>
        </div>
        <div class="footer">
          <button type="button" class="action-secondary" @click="onClose()">取消</button>
          <button type="button" class="action-primary" @click="onConfirm()">
            <RefreshCw :size="16" />
            确认重建
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.mask {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(0, 0, 0, 0.4);
  backdrop-filter: blur(4px);
}
.panel {
  position: relative;
  width: 100%;
  max-width: 448px;
  border-radius: 24px;
  background: var(--app-surface);
  padding: 28px;
  box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.25);
}
.close-btn {
  position: absolute;
  right: 20px;
  top: 20px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 999px;
  background: none;
  padding: 4px;
  color: var(--el-text-color-placeholder);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
  &:hover {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-regular);
  }
}
.head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.head-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 16px;
  border: 1px solid #ede9fe;
  background: #f5f3ff;
  padding: 10px;
  color: #7c3aed;
}
.title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 16px;
  font-size: 12px;
  color: var(--el-text-color-regular);
  p {
    margin: 0;
  }
}
.footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 20px;
}
.action-secondary,
.action-primary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: 10px;
  padding: 8px 14px;
  font-size: 14px;
  cursor: pointer;
  transition: all 0.15s ease;
}
.action-secondary {
  border: 1px solid var(--el-border-color);
  background: var(--app-surface);
  color: var(--el-text-color-regular);
  &:hover {
    border-color: var(--el-color-primary-light-5);
    color: var(--el-color-primary);
  }
}
.action-primary {
  border: 1px solid var(--el-color-primary);
  background: var(--el-color-primary);
  color: #fff;
  &:hover {
    background: var(--el-color-primary-dark-2);
    border-color: var(--el-color-primary-dark-2);
  }
}
</style>
