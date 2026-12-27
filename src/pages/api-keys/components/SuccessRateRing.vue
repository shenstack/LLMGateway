<script setup lang="ts">
import { computed } from "vue";

// 密钥卡片成功率环（SVG，色阶与原版一致：≥95 绿 / ≥80 琥珀 / 其余红）
const props = defineProps<{ rate: number }>();

const radius = 28;
const circumference = 2 * Math.PI * radius;
const offset = computed(() => circumference - (props.rate / 100) * circumference);
const color = computed(() => (props.rate >= 95 ? "#10b981" : props.rate >= 80 ? "#f59e0b" : "#ef4444"));
</script>

<template>
  <div class="ring">
    <svg class="svg" viewBox="0 0 70 70">
      <circle cx="35" cy="35" :r="radius" fill="none" stroke="currentColor" stroke-width="5" class="track" />
      <circle
        cx="35"
        cy="35"
        :r="radius"
        fill="none"
        :stroke="color"
        stroke-width="5"
        stroke-linecap="round"
        :stroke-dasharray="circumference"
        :stroke-dashoffset="offset"
        class="progress"
      />
    </svg>
    <div class="center">
      <span class="pct" :style="{ color }">{{ rate.toFixed(0) }}%</span>
    </div>
  </div>
</template>

<style scoped lang="scss">
.ring {
  position: relative;
  display: flex;
  height: 64px;
  width: 64px;
  align-items: center;
  justify-content: center;
}
.svg {
  height: 64px;
  width: 64px;
  transform: rotate(-90deg);
}
.track { color: var(--el-border-color-lighter); }
.progress { transition: stroke-dashoffset 0.6s ease; }
.center {
  position: absolute;
  display: flex;
  flex-direction: column;
  align-items: center;
}
.pct {
  font-size: 14px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
</style>
