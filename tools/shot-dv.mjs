/**
 * 一次性 Playwright 取证脚本（ENG-D-VISUAL-01 爽感视觉 + 新手引导）
 *   1. 进 PlayScene，0.8s 后截引导横幅①（移动/瞄准）
 *   2. 首次瞄准输入截引导横幅②（轻点/长按）
 *   3. 经验条 ≥85% 截引导横幅③（即将升级）
 *   4. 战斗截秒杀飘字（22px 白）/ 常规伤害飘字（18px）
 *   5. 击杀粒子密度（小怪 20 个/爆）
 * 用法：node tools/shot-dv.mjs   （需先 vite preview :4173）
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
  executablePath:
    'C:/Users/00012646/AppData/Local/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe',
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', (m) => {
  if (m.type() === 'error') console.log('[console.error]', m.text());
});

const state = () =>
  page.evaluate(() => {
    const g = globalThis.game;
    const s = g.scene.current;
    return {
      scene: String(s?.sceneName),
      gameTime: s?.gameTime ?? -1,
      hintText: s?.hintText ?? '',
      hintTimer: s?.hintTimer ?? -1,
      targetTime: s?.currentStageConfig?.targetTime ?? -1,
      killCount: s?.killCount ?? -1,
      enemyCount: s?.enemies?.length ?? -1,
      texts: (s?.damageTexts?.items || []).map((i) => ({ text: i.text, size: i.size, color: i.color })),
      particleCount: s?.particles?.particles?.length ?? -1,
      exp: s?.player?.exp ?? -1,
      nextExp: s?.player?.nextLevelExp ?? -1,
    };
  });

const waitFor = async (fn, label, timeoutMs = 8000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (await fn()) return true;
    await sleep(80);
  }
  throw new Error('waitFor timeout: ' + label);
};

await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await sleep(1500);
console.log('scene after boot:', (await state()).scene);

await page.evaluate(() => {
  globalThis.game.scene.start('play');
});
await sleep(200);

// —— 校验1：targetTime = 75 ——
const s0 = await state();
console.log('CHECK targetTime', s0.targetTime, s0.targetTime === 75 ? 'OK' : 'FAIL');

// —— 引导①：开局 0.8s 后「左半屏拖动移动，右半屏拖动瞄准」 ——
await waitFor(async () => (await state()).gameTime >= 0.95, 'banner1 trigger');
const s1 = await state();
console.log('banner1', JSON.stringify({ hintText: s1.hintText, hintTimer: s1.hintTimer }));
console.log('CHECK banner1', s1.hintText.includes('左半屏拖动') ? 'OK' : 'FAIL');
await page.screenshot({ path: out('shot-dv-01-guide-move.png') });

// —— 引导②：等①播完，首次瞄准输入「松手轻点=单发，长按=连发」 ——
await waitFor(async () => {
  const s = await state();
  return s.gameTime > 4.2 && s.hintTimer <= 0;
}, 'banner1 end');
await page.mouse.move(900, 360);
await page.mouse.down();
await waitFor(async () => (await state()).hintText.includes('松手轻点'), 'banner2 trigger');
const s2 = await state();
console.log('banner2', JSON.stringify({ hintText: s2.hintText, hintTimer: s2.hintTimer }));
console.log('CHECK banner2', s2.hintText.includes('松手轻点') ? 'OK' : 'FAIL');
await page.screenshot({ path: out('shot-dv-02-guide-fire.png') });
await page.mouse.up();

// —— 战斗取证：给一只怪注血做多段受击（抓 18px 常规字），扫射抓 22px 秒杀字 + 粒子 ——
await page.evaluate(() => {
  const s = globalThis.game.scene.current;
  s.hintTimer = 0; // 清横幅，战斗截图更干净
});
// 注血靶怪：第 1 关 50s 才出 golem，等不了——把一只小怪 HP 抬到 40 造多段受击
await waitFor(async () => {
  return page.evaluate(() => {
    const s = globalThis.game.scene.current;
    const e = s.enemies.find((x) => !x.dead && !x.config.isBoss);
    if (!e) return false;
    if (e.hp < 40) {
      e.hp = 40;
      e.maxHp = 40;
    }
    return true;
  });
}, 'inject tanky dummy', 20000);

let shotKill = false;
let shotPart = false;
let saw18 = false;
let saw22 = false;
let lastKills = 0;
const cx = 640;
const cy = 360;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
await page.mouse.down();
// 阶段A：点靶怪（最高 HP）抓 18px 常规字；saw18 后转阶段B：点最脆的抓 22px 秒杀字 + 击杀粒子
for (let a = 0; a < 80 && !(shotKill && shotPart && saw18); a++) {
  const phase = saw18 ? 'squishy' : 'tank';
  const aim = await page.evaluate((ph) => {
    const g = globalThis.game;
    const s = g.scene.current;
    // 只取屏内敌人（出生点在视野外，鼠标移出视口打不中）
    const list = s.enemies.filter((x) => {
      if (x.dead || x.config.isBoss) return false;
      const sx = x.x - g.camera.x;
      const sy = x.y - g.camera.y;
      return sx > 40 && sx < 1240 && sy > 40 && sy < 680;
    });
    const e =
      ph === 'tank'
        ? [...list].sort((x, y) => y.hp - x.hp)[0]
        : [...list].sort((x, y) => x.hp - y.hp)[0];
    return e ? { x: e.x - g.camera.x, y: e.y - g.camera.y } : null;
  }, phase);
  if (aim) {
    await page.mouse.move(clamp(aim.x, 20, 1260), clamp(aim.y, 20, 700));
  } else {
    const ang = (a / 80) * Math.PI * 2;
    await page.mouse.move(cx + Math.cos(ang) * 280, cy + Math.sin(ang) * 280);
  }
  await sleep(80);
  const s = await state();
  for (const t of s.texts) {
    if (t.size === 18) saw18 = true;
    if (t.size === 22 && t.color === '#ffffff') saw22 = true;
  }
  // 同屏抓 18px + 22px 对比最佳；否则先抓 22px 秒杀字
  const has18 = s.texts.some((t) => t.size === 18);
  const has22 = s.texts.some((t) => t.size === 22 && t.color === '#ffffff');
  if (!shotKill && has22 && (has18 || saw18)) {
    await page.screenshot({ path: out('shot-dv-04-kill-text.png') });
    shotKill = true;
    console.log('kill-text sample', JSON.stringify(s.texts.slice(0, 10)));
  }
  // 粒子密度：击杀当帧立刻截（爆散最密），退化为粒子数 ≥20 时截
  const freshKill = s.killCount > lastKills;
  lastKills = s.killCount;
  if (!shotPart && (freshKill || s.particleCount >= 20)) {
    await page.screenshot({ path: out('shot-dv-05-particles.png') });
    shotPart = true;
    console.log('particle shot: freshKill', freshKill, 'particleCount', s.particleCount, 'killCount', s.killCount);
  }
}
await page.mouse.up();
const s3 = await state();
console.log('CHECK killText22', saw22 ? 'OK' : 'FAIL', 'normalText18', saw18 ? 'OK' : 'FAIL');
console.log('CHECK particleBurst>=20', shotPart ? 'OK' : 'FAIL', 'killCount', s3.killCount);

// —— 引导③：经验条 ≥85%（升级前）「即将升级！三选一强化你的武器」 ——
await page.evaluate(() => {
  const s = globalThis.game.scene.current;
  s.hintTimer = 0;
  s.guideLevelUpShown = false;
  s.player.nextLevelExp = 100000; // 防截屏瞬间被击杀经验顶过去升级弹窗
  s.player.exp = 86000; // 86% ≥ 85%
});
await waitFor(async () => (await state()).hintText.includes('即将升级'), 'banner3 trigger');
const s4 = await state();
console.log('banner3', JSON.stringify({ hintText: s4.hintText, hintTimer: s4.hintTimer, exp: s4.exp, nextExp: s4.nextExp }));
console.log('CHECK banner3', s4.hintText.includes('即将升级') ? 'OK' : 'FAIL');
await page.screenshot({ path: out('shot-dv-03-guide-levelup.png') });

await browser.close();
console.log('done');
