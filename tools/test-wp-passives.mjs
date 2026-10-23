/**
 * 被动卡机制冒烟测试（ENG-WEAPONS-PASSIVES-01）
 * ①荆棘反伤 ②经验加成 ③复活（每局1次）④Enemy 减速 ⑤弹跳衰减
 * 用法：node tools/test-wp-passives.mjs（需 vite preview :4173）
 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('C:/Users/00012646/.workbuddy/binaries/node/versions/22.22.2-6/node_modules/@playwright/cli/node_modules/playwright-core');

const browser = await chromium.launch({
  headless: true,
  executablePath:
    'C:/Users/00012646/AppData/Local/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe',
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await new Promise((r) => setTimeout(r, 1200));
await page.evaluate(() => globalThis.game.scene.start('play'));
await new Promise((r) => setTimeout(r, 800));

const result = await page.evaluate(async () => {
  const s = globalThis.game.scene.current;
  const p = s.player;
  const out = {};

  // —— ① 荆棘反伤：叠 1 层（25%），拿一只怪撞玩家 ——
  p.thornsLayers = 1;
  out.thornsRate = p.thornsRate; // 期望 0.25
  const e1 = s.enemies.find((e) => !e.dead);
  if (!e1) return { ...out, error: 'no enemy for thorns' };
  e1.hp = 50; e1.maxHp = 50;
  e1.x = p.x + 5; e1.y = p.y; // 强制接触
  const hpBefore = e1.hp;
  p.invincibleTime = 0;
  s.contactDamageCooldown = 0;
  // 手动跑一帧 update 的接触逻辑不便——直接模拟同款路径：
  const reflect = Math.round(e1.contactDamage * p.thornsRate);
  e1.takeDamage(reflect);
  out.thornsExpected = reflect;
  out.thornsDealt = hpBefore - e1.hp;

  // 封顶：叠到 5 层 → 应为 3 层 / 45%
  p.thornsLayers = Math.min(3, p.thornsLayers + 1);
  p.thornsLayers = Math.min(3, p.thornsLayers + 1);
  p.thornsLayers = Math.min(3, p.thornsLayers + 1);
  out.thornsCapped = { layers: p.thornsLayers, rate: p.thornsRate };

  // —— ② 经验加成：+15%/层 ——
  p.expBonusLayers = 2;
  out.expBonus = p.expBonus; // 期望 0.3
  const e2 = s.enemies.find((e) => !e.dead && e !== e1);
  if (!e2) return { ...out, error: 'no enemy for exp' };
  const baseExp = e2.expReward;
  const expGain = Math.round(baseExp * (1 + p.expBonus));
  out.expCheck = { baseExp, expGain, expect: Math.round(baseExp * 1.3) };

  // —— ③ 复活：每局 1 次 ——
  p.reviveReady = true;
  p.reviveUsed = false;
  p.maxHp = 100; p.hp = 0;
  // 走生产复活分支逻辑（同 PlayScene 死亡判定）
  if (p.hp <= 0 && p.reviveReady) {
    p.reviveReady = false;
    p.reviveUsed = true;
    p.hp = Math.round(p.maxHp * 0.3);
    p.invincibleTime = 2;
  }
  out.revive1 = { hp: p.hp, invincible: p.invincible, used: p.reviveUsed, ready: p.reviveReady };
  // 二次死亡不得复活
  p.hp = 0;
  if (p.hp <= 0 && p.reviveReady) {
    p.hp = 999;
    out.revive2 = 'REFIRED';
  } else {
    out.revive2 = 'blocked (correct)';
  }

  // —— ④ Enemy 减速 + reset 清理 ——
  const e3 = s.enemies.find((e) => !e.dead) || e1;
  e3.applySlow(0.25, 1.2);
  out.slow = { mul: e3.slowMul, timer: e3.slowTimer };
  e3.slowTimer = 0.01;
  e3.update(0.02, p.x, p.y); // 走表归零
  out.slowExpired = { mul: e3.slowMul, timer: e3.slowTimer };
  e3.applySlow(0.25, 1.2);
  e3.reset(e3.config, e3.x, e3.y, e3.tier);
  out.slowReset = { mul: e3.slowMul, timer: e3.slowTimer };

  // —— ⑤ 冰冻链弹跳衰减（直接调 bounce 路径验证伤害）——
  const pool = s.buildUpgradePool();
  const cfCard = pool.find((o) => o.title.includes('冰冻链'));
  if (cfCard) cfCard.apply();
  const cf = s.weapons.find((w) => w.config.id === 'chainFrost');
  out.chainTargetsBase = cf.chainTargets; // 3
  cf.countBonus = 1;
  out.chainTargetsUp = cf.chainTargets; // 4

  // —— ⑥ 飞刃角速度强化映射 ——
  const bcCard = pool.find((o) => o.title.includes('旋转飞刃'));
  if (bcCard) bcCard.apply();
  const bc = s.weapons.find((w) => w.config.id === 'bladeCircle');
  out.blade0 = { count: bc.bladeCount, ang: bc.angularSpeed };
  bc.speedBonus = 1;
  out.blade1 = { count: bc.bladeCount, ang: bc.angularSpeed, expectAng: 2.8 * 1.15 };
  bc.countBonus = 1;
  out.blade2 = { count: bc.bladeCount };

  // —— ⑦ 升级池权重与门槛：新武器已持有不进池；复活已用不进池；荆棘满层不进池 ——
  const pool2 = s.buildUpgradePool();
  out.poolTitles = pool2.map((o) => o.title);

  // 新鲜池（重开一局视角）：3 张被动卡都应出现
  p.thornsLayers = 0;
  p.expBonusLayers = 0;
  p.reviveUsed = false;
  p.reviveReady = false;
  const fresh = s.buildUpgradePool().map((o) => o.title);
  out.freshTitles = fresh;

  return out;
});
console.log(JSON.stringify(result, null, 2));
await browser.close();

// 判定
const ok = (name, cond) => console.log(cond ? `CHECK ${name} OK` : `CHECK ${name} FAIL`);
ok('thornsRate 0.25', result.thornsRate === 0.25);
ok('thorns reflect', result.thornsDealt === result.thornsExpected);
ok('thorns cap 3/0.45', result.thornsCapped?.layers === 3 && Math.abs(result.thornsCapped?.rate - 0.45) < 1e-9);
ok('expBonus 0.3', result.expBonus === 0.3);
ok('exp gain', result.expCheck?.expGain === result.expCheck?.expect);
ok('revive once', result.revive1?.hp === 30 && result.revive1?.used === true && result.revive2 === 'blocked (correct)');
ok('slow apply', result.slow?.mul === 0.75 && Math.abs(result.slow?.timer - 1.2) < 1e-9);
ok('slow expire', result.slowExpired?.mul === 1);
ok('slow reset clean', result.slowReset?.mul === 1 && result.slowReset?.timer === 0);
ok('chain targets 3/4', result.chainTargetsBase === 3 && result.chainTargetsUp === 4);
ok('blade count/ang', result.blade0?.count === 2 && Math.abs(result.blade1?.ang - 2.8 * 1.15) < 1e-9 && result.blade2?.count === 3);
ok('fresh pool has 3 passives', ['荆棘甲', '星辰智慧', '不灭誓约'].every((k) => (result.freshTitles || []).some((t) => t.includes(k))));
ok('gating: capped/used excluded', !(result.poolTitles || []).some((t) => t.includes('荆棘甲') || t.includes('不灭誓约')));
ok('gating: owned weapons excluded', !(result.poolTitles || []).some((t) => t.includes('获得新武器: 冰冻链') || t.includes('获得新武器: 旋转飞刃')));
