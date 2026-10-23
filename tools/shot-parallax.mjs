/**
 * 一次性 Playwright 取证脚本（ENG-PARALLAX-01 双层视差）
 * 用全局 @playwright/cli 自带的 playwright-core 驱动 Chromium：
 *   1. 打开本地预览 → 强制进 PlayScene
 *   2. 三个时点截图（静止 / 右移 / 下移）对比背景视差滚动
 *   3. 记录相机与玩家坐标，验证世界坐标→屏幕反向偏移
 * 用法：node tools/shot-parallax.mjs   （需先 vite preview :4173）
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('C:/Users/00012646/.workbuddy/binaries/node/versions/22.22.2-6/node_modules/@playwright/cli/node_modules/playwright-core');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const out = (n) => path.join(__dirname, n);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({
  headless: true,
  // 本机已装 chromium-1243，playwright-core 默认要 1247——显式指到现成二进制
  executablePath:
    'C:/Users/00012646/AppData/Local/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe',
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', (m) => {
  if (m.type() === 'error') console.log('[console.error]', m.text());
});

await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await sleep(1500);

const scene0 = await page.evaluate(() => String(globalThis.game?.scene?.current?.sceneName ?? 'none'));
console.log('scene after boot:', scene0);

// 跳过菜单直接进战斗（menu 也行，但 play 最快拿到 renderGround）
await page.evaluate(() => {
  globalThis.game.scene.start('play');
});
await sleep(800);

const state = () =>
  page.evaluate(() => {
    const g = globalThis.game;
    const s = g.scene.current;
    return {
      scene: String(s?.sceneName),
      camX: g.camera.x,
      camY: g.camera.y,
      px: s?.player?.x,
      py: s?.player?.y,
    };
  });

const s0 = await state();
console.log('t0', JSON.stringify(s0));
await page.screenshot({ path: out('shot-para-01-start.png') });

// 右移 2.2s（相机应随之右移，背景层向左滚）
await page.keyboard.down('KeyD');
await sleep(2200);
await page.keyboard.up('KeyD');
const s1 = await state();
console.log('t1 (moved right)', JSON.stringify(s1));
await page.screenshot({ path: out('shot-para-02-move-right.png') });

// 下移 2.2s
await page.keyboard.down('KeyS');
await sleep(2200);
await page.keyboard.up('KeyS');
const s2 = await state();
console.log('t2 (moved down)', JSON.stringify(s2));
await page.screenshot({ path: out('shot-para-03-move-down.png') });

// 无图回退验证：劫持 assets.get 让 bg_star 返回 null（模拟 AssetManager fail-open）
await page.evaluate(() => {
  const am = globalThis.game.assets;
  const orig = am.get.bind(am);
  am.get = (k) => (k === 'bg_star' ? null : orig(k));
});
await sleep(300);
const s3 = await state();
console.log('t3 (fallback)', JSON.stringify(s3));
await page.screenshot({ path: out('shot-para-04-fallback.png') });

// 汇总校验
const movedRight = s1.px > s0.px + 50 && s1.camX > s0.camX + 50;
const movedDown = s2.py > s1.py + 50 && s2.camY > s1.camY + 50;
console.log('CHECK movedRight', movedRight, 'movedDown', movedDown);
console.log('delta cam right', (s1.camX - s0.camX).toFixed(1), 'player', (s1.px - s0.px).toFixed(1));

await browser.close();
console.log('done');
