/// <reference types="vite/client" />

// element-plus 全局组件类型：tsconfig 的 types 字段在 web 子包下对
// "element-plus/global" 子路径条目不生效（web vue-tsc 报 49 个 TS7006），
// 这里显式引入使 GlobalComponents 声明在整份程序中生效。
import type {} from "element-plus/global";
