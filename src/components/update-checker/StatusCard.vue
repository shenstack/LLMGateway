<script setup lang="ts">
// 更新弹窗状态卡：固定深色视觉（弹窗不随应用主题切换），tone 决定图标底色与描边
defineProps<{
  tone: "info" | "success" | "error";
  title: string;
  subtitle?: string;
}>();
</script>

<template>
  <div class="status-card" :class="tone">
    <div class="icon-bubble"><slot name="icon" /></div>
    <div class="text">
      <p class="title">{{ title }}</p>
      <p v-if="subtitle" class="subtitle">{{ subtitle }}</p>
    </div>
  </div>
</template>

<style scoped lang="scss">
.status-card {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  border-radius: 12px;
  border: 1px solid;
  background: rgba(255, 255, 255, 0.05);
  padding: 16px;
}
.icon-bubble {
  display: flex;
  height: 48px;
  width: 48px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
}
.text { min-width: 0; flex: 1; padding-top: 2px; }
.title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.35;
  color: #fff;
}
.subtitle {
  margin: 6px 0 0;
  font-size: 13px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.7);
}

.info {
  border-color: rgba(56, 189, 248, 0.3);
  .icon-bubble { background: rgba(14, 165, 233, 0.2); color: #7dd3fc; }
}
.success {
  border-color: rgba(52, 211, 153, 0.3);
  .icon-bubble { background: rgba(16, 185, 129, 0.2); color: #6ee7b7; }
}
.error {
  border-color: rgba(248, 113, 113, 0.3);
  .icon-bubble { background: rgba(239, 68, 68, 0.2); color: #fca5a5; }
}
</style>
