/**
 * 残缺环境回归测试（2026-10-18 双盲绿的教训）
 *
 * 背景：无头冒烟（smoke-miniprogram.mjs）的 stub 故意不提供 document/window，
 * 导致壳里两处环境假设从未被执行（盲绿）：① document.getElementById（DevTools
 * 有 document 但无此方法）② window≠globalThis（DevTools/Electron 特征）。
 *
 * 本测试把 DevTools 2.02 模拟器与真机运行时的三种残缺形态补进回归，任何一态
 * 壳/产物执行抛错或 canvas 挂错位置，本文件即失败：
 *   A. 原生小游戏运行时：无 window、无 document
 *   B. DevTools 模拟器：有 document 但无 getElementById/querySelector/createElement
 *   C. Electron 渲染进程：有 window 且 window !== globalThis
 *
 * 用法：node tools/test-env-quirks.mjs   退出码 0 = 三态全过
 */

import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const miniDir = path.join(root, 'miniprogram');

const gameJs = fs.readFileSync(path.join(miniDir, 'game.js'), 'utf8');
const gameMainJs = fs.readFileSync(path.join(miniDir, 'game-main.js'), 'utf8');

let failures = 0;
function check(name, ok, extra = '') {
  console.log(`${ok ? '  ✅' : '  ❌'} ${name}${ok ? '' : ' — ' + extra}`);
  if (!ok) failures++;
}

/* 每个环境一个 canvas stub（与冒烟测试同规格：addEventListener/dispatchEvent/getContext） */
function makeCanvasStub(listeners) {
  return {
    id: '',
    style: {},
    width: 0,
    height: 0,
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener() {},
    dispatchEvent(evt) { (listeners[evt.type] || []).slice().forEach((fn) => fn(evt)); return true; },
    getContext() {
      return new Proxy({}, {
        get(t, k) {
          if (k === 'measureText') return () => ({ width: 0 });
          if (typeof t[k] !== 'undefined') return t[k];
          return () => {};
        },
        set(t, k, v) { t[k] = v; return true; },
      });
    },
    getBoundingClientRect() { return { left: 0, top: 0, width: 375, height: 667 }; },
  };
}

const wxStub = {
  createCanvas: null, // 每个环境注入自己的 canvas
  onTouchStart: (fn) => { touchHandlers.touchstart = fn; },
  onTouchMove: (fn) => { touchHandlers.touchmove = fn; },
  onTouchEnd: (fn) => { touchHandlers.touchend = fn; },
  onTouchCancel: (fn) => { touchHandlers.touchcancel = fn; },
  onWindowResize: () => {},
  getStorageSync: () => null,
  setStorageSync: () => {},
  getWindowInfo: () => ({ windowWidth: 375, windowHeight: 667, pixelRatio: 2 }),
  vibrateShort: () => {},
};
const touchHandlers = {};

let rafCount = 0;
const baseSandbox = (extra) => ({
  wx: wxStub,
  console,
  setTimeout,
  clearTimeout,
  Date,
  Math,
  JSON,
  requestAnimationFrame: (cb) => { rafCount++; if (rafCount <= 40) setTimeout(() => cb(Date.now()), 16); },
  ...extra,
});

function runEnv(name, extra) {
  console.log(`\n[环境 ${name}]`);
  const listeners = {};
  const canvasStub = makeCanvasStub(listeners);
  wxStub.createCanvas = () => canvasStub;
  const sandbox = baseSandbox(extra);
  sandbox.require = (p) => {
    const code = p === './game-main.js' ? gameMainJs : fs.readFileSync(path.join(miniDir, p), 'utf8');
    vm.runInContext(code, sandbox, { filename: p });
  };
  vm.createContext(sandbox);

  let bootErr = null;
  try {
    vm.runInContext(gameJs, sandbox, { filename: 'game.js' });
  } catch (e) {
    bootErr = e;
  }
  check('壳 + 产物执行无异常', !bootErr, bootErr ? String(bootErr && bootErr.stack ? bootErr.stack.split('\n')[0] : bootErr) : '');
  // 核心断言：canvas 挂在 Game.ts 实际读取的 globalThis 上（C 环境专防挂到 window）
  const gg = sandbox.GameGlobal;
  check('GameGlobal.canvas 挂在 globalThis（挂载位置正确）', !!gg && gg.canvas === canvasStub,
    gg ? `canvas=${gg.canvas === canvasStub ? 'ok' : 'MISMATCH'}, window.canvas=${sandbox.window && sandbox.window.canvas === canvasStub ? '挂在window了' : 'n/a'}` : 'GameGlobal 未定义');
  check('game 实例挂载（产物执行成功）', !!sandbox.game);
  // 触摸注入链：壳把 wx 触摸直接注入 __gameInput（不走 dispatchEvent ——
  // 小游戏运行时严格校验 Event 类型，手搓对象会被拒，2026-10-18 第三个盲绿教训）
  try {
    const t = { identifier: 1, clientX: 100, clientY: 300, pageX: 100, pageY: 300 };
    touchHandlers.touchstart?.({ touches: [t], changedTouches: [t] });
    check('触摸注入：moveStick 激活', sandbox.game?.input?.moveStick?.active === true);
    touchHandlers.touchend?.({ touches: [], changedTouches: [t] });
    check('触摸注入：touchend 释放', sandbox.game?.input?.moveStick?.active === false);
  } catch (e) {
    check('触摸注入链无异常', false, String(e));
  }
  return sandbox;
}

/* A. 原生小游戏运行时：无 window、无 document */
runEnv('A 原生运行时（无 window/document）', {});

/* B. DevTools 模拟器：document 存在但方法残缺 */
runEnv('B DevTools 模拟器（残缺 document）', {
  document: {
    addEventListener: () => {},
    hidden: false,
    body: {},
    // 故意不提供 getElementById / querySelector / createElement（DevTools 2.02 实测特征）
  },
});

/* C. Electron 渲染进程：window 独立对象且 !== globalThis */
runEnv('C Electron（window≠globalThis）', {
  window: {
    addEventListener: () => {},
    removeEventListener: () => {},
    devicePixelRatio: 1,
    innerWidth: 375,
    innerHeight: 667,
  },
});

console.log(
  failures === 0
    ? '\n🎉 残缺环境三态全过：壳在原生/DevTools/Electron 环境下均不碰 document、canvas 挂位正确\n'
    : `\n💥 ${failures} 项失败\n`
);
process.exit(failures === 0 ? 0 : 1);
