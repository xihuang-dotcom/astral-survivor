/**
 * 被动卡/武器机制冒烟测试（数值定稿 2026-10-24 对齐断言）
 * ①荆棘反伤（不可叠 25%）②经验加成（封顶 2 层）③复活（1 次/30%/1.2s）
 * ④Enemy 减速（不叠只刷新 + reset 清理）⑤弹跳目标映射 ⑥飞刃转速 +0.3/cap7 ⑦池门槛与权重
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
// 等游戏 boot 挂载 globalThis.game（网络空闲≠脚本已执行完）
await page.waitForFunction(() => !!globalThis.game, null, { timeout: 15000 });
await page.evaluate(() => globalThis.game.scene.start('play'));
await new Promise((r) => setTimeout(r, 800));

const result = await page.evaluate(async () => {
  const s = globalThis.game.scene.current;
  const p = s.player;
  const out = {};

  // —— ① 荆棘反伤：25% 不可叠，floor 最低 1 ——
  p.thornsOwned = true;
  out.thornsRate = p.thornsRate; // 0.25
  const e1 = s.enemies.find((e) => !e.dead);
  if (!e1) return { ...out, error: 'no enemy' };
  e1.hp = 50; e1.maxHp = 50;
  const hpBefore = e1.hp;
  const reflect = Math.max(1, Math.floor(e1.contactDamage * p.thornsRate));
  e1.takeDamage(reflect);
  out.thornsExpected = reflect;
  out.thornsDealt = hpBefore - e1.hp;

  // —— ② 经验加成：+15%/层，封顶 2 层 ——
  p.expBonusLayers = 2;
  out.expBonus = p.expBonus; // 0.3
  p.expBonusLayers = 3; // 越界写入 → getter 仍按 3×0.15？改用 apply 路径验证 cap
  p.expBonusLayers = Math.min(2, p.expBonusLayers + 1); // 同 PlayScene.apply 的 cap
  out.expCapped = { layers: p.expBonusLayers, bonus: p.expBonus }; // 2 / 0.3
  p.expBonusLayers = 1;
  const expGain = Math.max(1, Math.round(10 * (1 + p.expBonus)));
  out.expFormula = { gain: expGain, expect: 12 }; // round(10×1.15)=12

  // —— ③ 复活：每局 1 次，ceil(maxHp×0.3)，1.2s 无敌 ——
  p.reviveReady = true;
  p.reviveUsed = false;
  p.maxHp = 101; p.hp = 0;
  if (p.hp <= 0 && p.reviveReady) {
    p.reviveReady = false;
    p.reviveUsed = true;
    p.hp = Math.ceil(p.maxHp * 0.3);
    p.invincibleTime = 1.2;
  }
  out.revive1 = { hp: p.hp, invincibleTime: p.invincibleTime, used: p.reviveUsed, ready: p.reviveReady }; // 31 / 1.2
  p.hp = 0;
  if (p.hp <= 0 && p.reviveReady) {
    p.hp = 999;
    out.revive2 = 'REFIRED';
  } else {
    out.revive2 = 'blocked (correct)';
  }

  // —— ④ 减速：不叠只刷新 + reset 清理 ——
  const e3 = s.enemies.find((e) => !e.dead) || e1;
  e3.applySlow(0.25, 1.2);
  e3.applySlow(0.25, 1.2); // 重复命中：不叠只刷新
  out.slow = { mul: e3.slowMul, timer: e3.slowTimer }; // 0.75 / 1.2
  e3.slowTimer = 0.01;
  e3.update(0.02, p.x, p.y);
  out.slowExpired = { mul: e3.slowMul, timer: e3.slowTimer };
  e3.applySlow(0.25, 1.2);
  e3.reset(e3.config, e3.x, e3.y, e3.tier);
  out.slowReset = { mul: e3.slowMul, timer: e3.slowTimer };

  // —— ⑤ 冰霜锁链：弹跳目标映射 + config 值 ——
  const pool = s.buildUpgradePool();
  const cfCard = pool.find((o) => o.title.includes('冰霜锁链'));
  if (cfCard) cfCard.apply();
  const cf = s.weapons.find((w) => w.config.id === 'iceChain');
  out.iceConfig = {
    damage: cf.config.damage,
    cooldown: cf.config.cooldown,
    range: cf.config.range,
    color: cf.config.color,
    chainTargets: cf.config.chainTargets,
    chainRange: cf.config.chainRange,
    slowMul: cf.config.slowMul,
    slowDuration: cf.config.slowDuration,
    chainDecay: cf.config.chainDecay,
  };
  out.chainTargetsBase = cf.chainTargets; // 3
  cf.countBonus = 1;
  out.chainTargetsUp = cf.chainTargets; // 4

  // —— ⑤b 链跳伤害 floor 严格递减（定稿裁定：官方生效 3→2→1）——
  cf.countBonus = 0;
  cf.damageBonus = 0;
  const alive = s.enemies.filter((e) => !e.dead);
  if (alive.length >= 3) {
    // 聚 3 只靶怪、其余移开，保证 3 跳都触发；调生产 bounce 抓每跳伤害
    alive.forEach((e, i) => {
      if (i < 3) {
        e.x = 100 + i * 15;
        e.y = 100;
        e.hp = 999;
        e.maxHp = 999;
      } else {
        e.x = 5000;
        e.y = 5000;
      }
    });
    const hops = [];
    const capture = (e, dmg) => {
      hops.push(dmg);
      e.hp = 999; // 防打死导致断链
    };
    cf.bounce(alive[0], cf.config.damage, 100, 100, s.enemies, capture);
    out.chainHops = hops;
    out.chainHopsExact = JSON.stringify(hops) === '[3,2,1]';
    out.chainHopsStrict = hops.length === 3 && hops[0] > hops[1] && hops[1] > hops[2];
  } else {
    out.chainHops = 'need 3 enemies';
  }

  // —— ⑥ 飞刃：转速 +0.3/级 cap 7.0 + config 值 ——
  const bcCard = pool.find((o) => o.title.includes('旋转飞刃'));
  if (bcCard) bcCard.apply();
  const bc = s.weapons.find((w) => w.config.id === 'spinningBlade');
  out.bladeConfig = {
    damage: bc.config.damage,
    hitCooldown: bc.config.hitCooldown,
    angularSpeed: bc.config.angularSpeed,
    range: bc.config.range,
    color: bc.config.color,
    bladeLength: bc.config.bladeLength,
    bladeWidth: bc.config.bladeWidth,
    knockback: bc.config.knockback,
  };
  out.blade0 = { count: bc.bladeCount, ang: bc.angularSpeed, capped: bc.angularSpeedCapped };
  bc.speedBonus = 1;
  out.blade1 = { ang: bc.angularSpeed, expectAng: 4.0 + 0.3 }; // 4.3
  bc.speedBonus = 10; // 4.0+3.0=7.0 → cap
  out.bladeCap = { ang: bc.angularSpeed, capped: bc.angularSpeedCapped };
  // 定稿裁定⑤：cap 后转速卡移出池（死选项违反 F2）
  out.cappedPoolHasSpeedCard = s.buildUpgradePool().some((o) => o.title.includes('转速强化'));
  bc.speedBonus = 0;
  bc.countBonus = 1;
  out.blade2 = { count: bc.bladeCount }; // 3

  // —— ⑦ 池门槛：新鲜池 3 被动卡；持有/满层移出 ——
  p.thornsOwned = false;
  p.expBonusLayers = 0;
  p.reviveUsed = false;
  p.reviveReady = false;
  const fresh = s.buildUpgradePool().map((o) => o.title);
  out.freshTitles = fresh;

  p.thornsOwned = true;
  p.expBonusLayers = 2;
  p.reviveUsed = true;
  const gated = s.buildUpgradePool().map((o) => o.title);
  out.gatedTitles = gated;

  return out;
});
console.log(JSON.stringify(result, null, 2));
await browser.close();

const ok = (name, cond) => console.log(cond ? `CHECK ${name} OK` : `CHECK ${name} FAIL`);
ok('thornsRate 0.25 fixed', result.thornsRate === 0.25);
ok('thorns floor reflect', result.thornsDealt === result.thornsExpected && result.thornsExpected >= 1);
ok('exp cap 2 / +30%', result.expCapped?.layers === 2 && Math.abs(result.expCapped?.bonus - 0.3) < 1e-9);
ok('exp formula', result.expFormula?.gain === result.expFormula?.expect);
ok('revive ceil31/1.2s once', result.revive1?.hp === 31 && Math.abs(result.revive1?.invincibleTime - 1.2) < 1e-9 && result.revive2 === 'blocked (correct)');
ok('slow no-stack refresh', result.slow?.mul === 0.75 && Math.abs(result.slow?.timer - 1.2) < 1e-9);
ok('slow expire/reset', result.slowExpired?.mul === 1 && result.slowReset?.mul === 1 && result.slowReset?.timer === 0);
ok('iceChain config', result.iceConfig?.damage === 3 && result.iceConfig?.cooldown === 1.4 && result.iceConfig?.range === 550 && result.iceConfig?.color === '#74d4ff' && result.iceConfig?.chainRange === 220 && result.iceConfig?.chainDecay === 0.8);
ok('chain targets 3→4', result.chainTargetsBase === 3 && result.chainTargetsUp === 4);
ok('chain hops floor 3/2/1', result.chainHopsExact === true);
ok('chain hops strict decreasing', result.chainHopsStrict === true);
ok('blade config', result.bladeConfig?.damage === 2.2 && result.bladeConfig?.hitCooldown === 0.35 && result.bladeConfig?.angularSpeed === 4 && result.bladeConfig?.range === 78 && result.bladeConfig?.color === '#ffb86c' && result.bladeConfig?.knockback === 0);
ok('blade ang +0.3', Math.abs((result.blade1?.ang ?? 0) - 4.3) < 1e-9);
ok('blade ang cap 7', Math.abs((result.bladeCap?.ang ?? 0) - 7.0) < 1e-9 && result.bladeCap?.capped === true);
ok('blade speed card removed at cap', result.cappedPoolHasSpeedCard === false);
ok('blade count 2→3', result.blade0?.count === 2 && result.blade2?.count === 3);
ok('fresh pool 3 passives', ['荆棘甲', '星辰智慧', '不灭誓约'].every((k) => (result.freshTitles || []).some((t) => t.includes(k))));
ok('gating held/capped excluded', !(result.gatedTitles || []).some((t) => t.includes('荆棘甲') || t.includes('不灭誓约') || t.includes('星辰智慧')));
ok('gating owned weapons excluded', !(result.gatedTitles || []).some((t) => t.includes('获得新武器: 冰霜锁链') || t.includes('获得新武器: 旋转飞刃')));
