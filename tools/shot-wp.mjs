/**
 * 一次性 Playwright 取证脚本（ENG-WEAPONS-PASSIVES-01 首批扩展：武器×2 + 被动卡×3）
 *   1. 冰霜锁链：弹跳链条视觉 + 受击怪减速冰蓝环（shot-wp-01）
 *   2. 旋转飞刃：环绕 2 刃 + 穿透切割（shot-wp-02）
 *   3. 3 张被动卡升级弹窗（shot-wp-03）——真实 buildUpgradePool 卡面（含 statLine）
 * 用法：node tools/shot-wp.mjs   （需先 vite preview :4173）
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
    const cf = s?.weapons?.find((w) => w.config?.id === 'iceChain');
    const bc = s?.weapons?.find((w) => w.config?.id === 'spinningBlade');
    return {
      scene: String(s?.sceneName),
      gameTime: s?.gameTime ?? -1,
      enemyCount: s?.enemies?.filter((e) => !e.dead).length ?? -1,
      weapons: (s?.weapons || []).map((w) => w.config?.id),
      chainLinks: cf ? cf.links.length : -1,
      slowed: s?.enemies?.filter((e) => !e.dead && e.slowTimer > 0).length ?? -1,
      blades: bc ? bc.bladeCount : -1,
      bladeHits: bc ? bc.hitCooldowns.size : -1,
      hintTimer: s?.hintTimer ?? -1,
    };
  });

const waitFor = async (fn, label, timeoutMs = 10000) => {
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
await sleep(400);

// —— 装配：走真实升级卡 apply() 拿武器（非硬塞 weapons 数组）——
const grant = await page.evaluate(() => {
  const s = globalThis.game.scene.current;
  const pool = s.buildUpgradePool();
  const cf = pool.find((o) => o.title.includes('冰霜锁链'));
  const bc = pool.find((o) => o.title.includes('旋转飞刃'));
  if (!cf || !bc) return { ok: false, titles: pool.map((o) => o.title) };
  cf.apply();
  bc.apply();
  s.hintTimer = 0;
  s.timeScale = 0.4; // 放慢 2.5 倍，便于抓 0.2s 链条淡出视觉
  return {
    ok: true,
    weapons: s.weapons.map((w) => w.config.id),
    passives: pool.filter((o) => /荆棘甲|星辰智慧|不灭誓约/.test(o.title)).map((o) => ({
      title: o.title,
      desc: o.desc,
      statLines: o.statLines,
    })),
  };
});
console.log('grant weapons:', JSON.stringify(grant, null, 1));
if (!grant.ok) throw new Error('weapon cards not found in pool');

// —— 等怪并捏一团靶怪（抬血防秒杀、聚在 100px 内便于弹跳）——
await waitFor(async () => {
  return page.evaluate(() => {
    const s = globalThis.game.scene.current;
    const alive = s.enemies.filter((e) => !e.dead && !e.config.isBoss);
    if (alive.length < 4) return false;
    const p = s.player;
    alive.slice(0, 8).forEach((e, i) => {
      if (e.hp < 40) {
        e.hp = 40;
        e.maxHp = 40;
      }
      const ang = (i / 8) * Math.PI * 2 + 0.4;
      e.x = p.x + Math.cos(ang) * 95;
      e.y = p.y + Math.sin(ang) * 95;
    });
    return true;
  });
}, 'cluster enemies', 30000);

// —— ①冰霜锁链：按住鼠标瞄怪开火，抓链条+减速同框 ——
let gotChain = false;
await page.mouse.down();
for (let a = 0; a < 100 && !gotChain; a++) {
  const aim = await page.evaluate(() => {
    const g = globalThis.game;
    const s = g.scene.current;
    const list = s.enemies.filter((x) => {
      if (x.dead || x.config.isBoss) return false;
      const sx = x.x - g.camera.x;
      const sy = x.y - g.camera.y;
      return sx > 40 && sx < 1240 && sy > 40 && sy < 680;
    });
    if (list.length === 0) return null;
    // 瞄最靠近玩家的怪（链跳起点），且持续把怪捏回玩家身边
    const p = s.player;
    list.forEach((e, i) => {
      const ang = (i / list.length) * Math.PI * 2 + 0.4;
      e.x = p.x + Math.cos(ang) * 95;
      e.y = p.y + Math.sin(ang) * 95;
    });
    const e = list[0];
    return { x: e.x - g.camera.x, y: e.y - g.camera.y };
  });
  if (aim) {
    await page.mouse.move(Math.max(20, Math.min(1260, aim.x)), Math.max(20, Math.min(700, aim.y)));
  }
  await sleep(60);
  const s = await state();
  if (a % 10 === 0) console.log('chain probe', a, JSON.stringify(s));
  // 链条≥2 段且至少 2 怪带减速环（弹跳已发生）→ 同框最能说明机制
  if (s.chainLinks >= 2 && s.slowed >= 2) {
    await page.screenshot({ path: out('shot-wp-01-chain-frost.png') });
    gotChain = true;
    console.log('CHAIN SHOT', JSON.stringify(s));
  }
}
await page.mouse.up();
if (!gotChain) {
  // 退化：有链条就抓（哪怕减速环刚好在下一拍）
  await page.mouse.down();
  for (let a = 0; a < 40 && !gotChain; a++) {
    const s = await state();
    if (s.chainLinks >= 1) {
      await page.screenshot({ path: out('shot-wp-01-chain-frost.png') });
      gotChain = true;
      console.log('CHAIN SHOT (fallback)', JSON.stringify(s));
    }
    await sleep(50);
  }
  await page.mouse.up();
}
console.log('CHECK iceChain', gotChain ? 'OK' : 'FAIL');

// —— ②旋转飞刃：环绕 2 刃 + 穿透切割 ——
await waitFor(async () => {
  return page.evaluate(() => {
    const s = globalThis.game.scene.current;
    const p = s.player;
    const alive = s.enemies.filter((e) => !e.dead && !e.config.isBoss);
    if (alive.length < 3) return false;
    alive.slice(0, 6).forEach((e, i) => {
      if (e.hp < 40) {
        e.hp = 40;
        e.maxHp = 40;
      }
      const ang = (i / 6) * Math.PI * 2;
      // 放在飞刃环带（半径 70）附近，利于穿透节拍命中
      e.x = p.x + Math.cos(ang) * 70;
      e.y = p.y + Math.sin(ang) * 70;
    });
    return true;
  });
}, 'blade targets', 20000);
let gotBlade = false;
for (let a = 0; a < 60 && !gotBlade; a++) {
  await page.evaluate(() => {
    const s = globalThis.game.scene.current;
    const p = s.player;
    const alive = s.enemies.filter((e) => !e.dead && !e.config.isBoss);
    alive.slice(0, 6).forEach((e, i) => {
      const ang = (i / 6) * Math.PI * 2;
      e.x = p.x + Math.cos(ang) * 70;
      e.y = p.y + Math.sin(ang) * 70;
    });
  });
  await sleep(60);
  const s = await state();
  // 有怪吃到穿透节拍（hitCooldowns>0）时抓最能说明「穿透」
  if (s.blades >= 2 && s.bladeHits >= 1) {
    await page.screenshot({ path: out('shot-wp-02-blade-circle.png') });
    gotBlade = true;
    console.log('BLADE SHOT', JSON.stringify(s));
  }
}
if (!gotBlade) {
  await page.screenshot({ path: out('shot-wp-02-blade-circle.png') });
  console.log('BLADE SHOT (fallback)', JSON.stringify(await state()));
}
console.log('CHECK spinningBlade', gotBlade ? 'OK' : 'FALLBACK');

// —— ③被动卡升级弹窗：真实 buildUpgradePool 卡面（含 statLine）——
const passives = await page.evaluate(() => {
  const s = globalThis.game.scene.current;
  const pool = s.buildUpgradePool();
  const cards = pool.filter((o) => /荆棘甲|星辰智慧|不灭誓约/.test(o.title));
  s.upgradeOptions = cards;
  s.isLevelUpPaused = true;
  s.game.input.setUiCapture(true);
  s.appliedUpgrade = null;
  s.upgradeClickReadyAt = 0;
  s.hintTimer = 0;
  return cards.map((o) => ({ title: o.title, desc: o.desc, statLines: o.statLines }));
});
console.log('passive cards:', JSON.stringify(passives, null, 1));
if (passives.length !== 3) throw new Error('expect 3 passive cards, got ' + passives.length);
for (const c of passives) {
  if (!c.statLines || c.statLines.length === 0) throw new Error('missing statLines: ' + c.title);
}
await sleep(300);
await page.screenshot({ path: out('shot-wp-03-passives.png') });
console.log('CHECK passives OK');

await browser.close();
console.log('done');
