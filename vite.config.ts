import { defineConfig } from 'vite';

/**
 * 星界幸存者 构建配置
 *
 * 2026-10-16 小程序适配新增：
 * build.modulePreload = false —— 禁用 Vite 的 modulepreload polyfill。
 * 该 polyfill 会注入 `document.createElement('link')` 检测代码并置于产物 IIFE 顶层，
 * 微信小游戏运行时没有 document，启动即 ReferenceError 黑屏。
 * 本项目单入口无代码分割，预加载本来就是死代码，禁用零损失。
 * 注意选项名大小写：modulePreload（大写 P），写错会被静默忽略。
 */
export default defineConfig({
  // 🔴 相对路径基座：缺此项时资源打成绝对路径 /assets/...，
  // 子路径部署与微信小程序同步后 404（美术资产接入 P0 规格 §7.3）
  base: './',
  build: {
    modulePreload: false,
  },
});
