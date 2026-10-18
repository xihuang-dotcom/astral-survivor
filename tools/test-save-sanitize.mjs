/**
 * 存档清洗回归测试（P1-3 / 审查项 M4）
 *
 * 验证 SaveManager.sanitize 对「F12 改 localStorage 刷钱」的拦截：
 *   - gold 改 999999999 → 钳到上限 1000 万
 *   - unlockedStages 改 999 → 钳到实际关卡数
 *   - talents.strength 改 1e9 → 钳到 50
 *   - 不存在的皮肤 id → 过滤/回退默认皮
 *   - 正常存档 → 原样保留（不误伤）
 *
 * 做法：先把 src/core/SaveData.ts 及其依赖用 tsc 单独编译到临时目录，
 * 再在 node 里桩掉 localStorage（WebPlatform 读它），动态 import 后断言。
 *
 * 用法：node tools/test-save-sanitize.mjs   退出码 0 = 全过
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const tmpDir = path.join(root, '.tmp-sanitize-test');
const modUrl = (rel) => pathToFileURL(path.join(tmpDir, rel)).href;

/* ========== 1. 编译 SaveData + 依赖到临时目录 ========== */

fs.rmSync(tmpDir, { recursive: true, force: true });
try {
  execFileSync(
    process.execPath,
    [
      path.join(root, 'node_modules', 'typescript', 'bin', 'tsc'),
      path.join('src', 'core', 'SaveData.ts'),
      '--ignoreConfig', // TS6：命令行指定文件时禁止加载 tsconfig（否则报 TS5112）
      '--outDir', tmpDir,
      '--module', 'esnext',
      '--moduleResolution', 'bundler',
      '--target', 'es2022',
      '--skipLibCheck',
    ],
    { cwd: root, stdio: 'inherit' }
  );
} catch {
  console.error('❌ tsc 编译 SaveData 失败，测试终止');
  process.exit(1);
}

/* ========== 2. 桩 localStorage（WebPlatform 读它做存储） ========== */

let storage = {};
globalThis.localStorage = {
  getItem: (k) => (k in storage ? storage[k] : null),
  setItem: (k, v) => { storage[k] = String(v); },
};

const { SaveManager, saveKey } = await import(modUrl(path.join('core', 'SaveData.js')));
const { STAGES } = await import(modUrl(path.join('config', 'stages.js')));

/* ========== 3. 断言 ========== */

let failures = 0;
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${ok ? '  ✅' : '  ❌'} ${name}${ok ? '' : ` — 实际 ${JSON.stringify(actual)} ≠ 预期 ${JSON.stringify(expected)}`}`);
  if (!ok) failures++;
}

console.log('\n[存档清洗回归] 模拟 F12 改档…\n');

// 场景 A：恶意改档
storage = {
  glm_game_save_v1: JSON.stringify({
    gold: 999999999,
    unlockedStages: 999,
    currentSkin: 'fake_skin',
    unlockedSkins: ['fake_skin', 'dark_witch', 'default_pink'],
    talents: { strength: 1e9, vitality: -5, agility: 'abc' },
    junkKey: 'x',
  }),
};
let d = SaveManager.getInstance().data;
check('刷钱 gold 999999999 → 钳 1000 万', d.gold, 10_000_000);
check('越权关卡 999 → 钳最后一关', d.unlockedStages, STAGES.length);
check('天赋 strength 1e9 → 钳 50', d.talents.strength, 50);
check('天赋 vitality -5 → 钳 0', d.talents.vitality, 0);
check('天赋 agility 非数 → 回默认 0', d.talents.agility, 0);
check('假皮肤过滤 + 默认皮兜底', d.unlockedSkins.sort(), ['dark_witch', 'default_pink']);
check('佩戴假皮肤 → 收回默认皮', d.currentSkin, 'default_pink');
// 三块砖（二期预留）：版本号/时间戳钳制（2026-10-18 P2）
check('超前 schemaVersion 99 → 钳当前 1', d.schemaVersion, 1);
check('缺 updatedAt → 回默认 0', d.updatedAt, 0);

// 场景 B：正常存档不误伤（单例已创建，直接改 data 走一遍等价路径）
storage = {
  glm_game_save_v1: JSON.stringify({
    gold: 1234,
    unlockedStages: 2,
    currentSkin: 'dark_witch',
    unlockedSkins: ['default_pink', 'dark_witch'],
    talents: { strength: 3, vitality: 1, agility: 2 },
    schemaVersion: 1,
    updatedAt: 1750000000000,
  }),
};
const { SaveManager: SM2 } = await import(modUrl(path.join('core', 'SaveData.js')) + '?fresh=1');
d = SM2.getInstance().data;
check('正常金币原样保留', d.gold, 1234);
check('正常关卡原样保留', d.unlockedStages, 2);
check('正常皮肤原样保留', d.currentSkin, 'dark_witch');
check('正常天赋原样保留', d.talents, { strength: 3, vitality: 1, agility: 2 });
check('合法 updatedAt 原样保留', d.updatedAt, 1750000000000);

// 场景 C：完全坏档（非 JSON）→ 整档回默认
storage = { glm_game_save_v1: '{broken json!!' };
const { SaveManager: SM3 } = await import(modUrl(path.join('core', 'SaveData.js')) + '?fresh=2');
d = SM3.getInstance().data;
check('坏 JSON → 金币回默认 50', d.gold, 50);

// 场景 D：saveKey 键函数化（单机期与旧常量逐字节一致；二期 uid 天然隔离）
check('saveKey() 无参 = 旧常量', saveKey(), 'glm_game_save_v1');
check('saveKey(uid) = base_uid', saveKey('abc123'), 'glm_game_save_v1_abc123');

fs.rmSync(tmpDir, { recursive: true, force: true });
console.log(
  failures === 0
    ? '\n🎉 存档清洗回归全部通过：改档刷钱路径已封死\n'
    : `\n💥 ${failures} 项失败\n`
);
process.exit(failures === 0 ? 0 : 1);
