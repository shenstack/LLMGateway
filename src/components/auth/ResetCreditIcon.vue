<script setup lang="ts">
/** 重置额度入口与弹窗共用的图形标识。 */
defineProps<{ size?: number }>();
</script>

<template>
  <svg :width="size ?? 24" :height="size ?? 24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M18.2 8.1a7.7 7.7 0 1 0 1.45 6.2" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" />
    <path d="m17.9 4.4.65 1.75 1.75.65-1.75.65-.65 1.75-.65-1.75-1.75-.65 1.75-.65.65-1.75Z" fill="currentColor" />
    <path d="m21 9.4.38 1.02 1.02.38-1.02.38L21 12.2l-.38-1.02-1.02-.38 1.02-.38L21 9.4Z" fill="currentColor" />
  </svg>
</template>
