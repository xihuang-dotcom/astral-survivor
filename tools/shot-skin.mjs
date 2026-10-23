/**
 * 皮肤换装战斗内取证脚本（ENG-SKIN-GUIDE-01 任务A）
 * 三套皮肤同站位对比：default_pink / dark_witch / azure_valkyrie
 * 产物：tools/shot-skin-<skinId>.png
 * 用法：node tools/shot-skin.mjs   （需先 vite preview :4173）
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('C:/Users/00012646/.workbuddy/binaries/node/versions/22.22.2-6/node_modules/@playwright/cli/node_modules/playwright-core');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const out = (n) => path.join(__dirname, n);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SKINS = ['default_pink', 'dark_witch', 'azure_valkyrie'];

const browser = await chromium.launch({
  headless: true,
  executablePath:
    'C:/Users/00012646/AppData/Local/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe',
});

for (const skinId of SKINS) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (m) => {
    if (m.type() === 'error') console.log('[console.error]', m.text());
  });

  // 预置存档：解锁并佩戴目标皮肤（SaveManager 启动时读 localStorage）
  await page.addInitScript((sid) => {
    localStorage.setItem(
      'glm_game_save_v1',
      JSON.stringify({
        gold: 9999,
        unlockedStages: 1,
        currentSkin: sid,
        unlockedSkins: ['default_pink', 'dark_witch', 'azure_valkyrie'],
        talents: { strength: 0, vitality: 0, agility: 0 },
        schemaVersion: 1,
        updatedAt: Date.now(),
      }),
    );
  }, skinId);

  await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
  await sleep(1200);

  // 直接进战斗，等 0.6s 让位图装配+动起来一帧
  await page.evaluate(() => {
    globalThis.game.scene.start('play');
  });
  await sleep(600);

  const info = await page.evaluate(() => {
    const s = globalThis.game.scene.current;
    return {
      scene: String(s?.sceneName),
      skin: s?.player?.skin?.id,
      playerX: s?.player?.x,
      playerY: s?.player?.y,
    };
  });
  console.log(skinId, JSON.stringify(info));
  if (info.skin !== skinId) console.log('WARN skin mismatch: expect', skinId, 'got', info.skin);

  await page.screenshot({ path: out(`shot-skin-${skinId}.png`) });
  console.log('shot ->', `tools/shot-skin-${skinId}.png`);
  await page.close();
}

await browser.close();
console.log('done');
