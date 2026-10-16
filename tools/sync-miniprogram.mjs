/**
 * 小程序产物同步脚本
 *
 * 作用：把 Vite 构建产物（dist/assets/index-*.js）转成小游戏可用的形式，
 * 复制到 miniprogram/game-main.js，供 game.js 的 dynamic import 加载。
 *
 * 为什么要转：Vite 产出的是 ES Module（含 import 语句），小游戏基础库
 * 不支持原生 ESM。这里做两层处理：
 *   1. 收集 dist/assets 下的入口 JS
 *   2. 用 Node 的 esbuild/简单拼接无法完美处理依赖，故采用「多文件原样复制 +
 *      入口改名」策略：保留 import 相对路径，让微信开发者工具自带的
 *      ES6→ES5 转换 + import 处理链路去编译（game.js 本身用 dynamic import，
 *      开发者工具会把它编译为 require 形式）。
 *
 * 用法：node tools/sync-miniprogram.mjs
 */

import { copyFileSync, readdirSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const dist = join(root, 'dist');
const mini = join(root, 'miniprogram');

if (!existsSync(dist)) {
  console.error('[sync] dist/ 不存在，请先执行 npm run build');
  process.exit(1);
}

// 1. 清掉旧的同步产物（只删自己生成的，保留 game.js/game.json/project.config.json）
const keep = new Set(['game.js', 'game.json', 'project.config.json', 'game-main.js']);
if (existsSync(mini)) {
  for (const f of readdirSync(mini)) {
    if (!keep.has(f)) rmSync(join(mini, f), { recursive: true, force: true });
  }
} else {
  mkdirSync(mini, { recursive: true });
}

// 2. 复制 dist 全部产物（html 不需要，只取 assets）
const distAssets = join(dist, 'assets');
if (!existsSync(distAssets)) {
  console.error('[sync] dist/assets 不存在，构建可能失败');
  process.exit(1);
}
const miniAssets = join(mini, 'assets');
mkdirSync(miniAssets, { recursive: true });
for (const f of readdirSync(distAssets)) {
  copyFileSync(join(distAssets, f), join(miniAssets, f));
  console.log(`[sync] 复制 assets/${f}`);
}

// 3. 找入口 JS 并改名为 game-main.js（game.js 里 import 的就是它）
const entryJs = readdirSync(distAssets).find((f) => f.endsWith('.js'));
if (!entryJs) {
  console.error('[sync] 未找到 JS 入口');
  process.exit(1);
}
copyFileSync(join(distAssets, entryJs), join(mini, 'game-main.js'));
console.log(`[sync] 入口 ${entryJs} → game-main.js`);
console.log('[sync] 完成：用微信开发者工具导入 miniprogram/ 目录（小游戏模式）');
