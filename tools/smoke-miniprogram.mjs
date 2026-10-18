/**
 * 小程序无头冒烟测试（不需要微信开发者工具）
 *
 * 用 node:vm 模拟小游戏全局环境：
 *   - 提供 wx（createCanvas / onTouchStart 等触摸事件 / getStorageSync / getWindowInfo…）
 *   - 提供 GameGlobal，且**故意不提供 window/document**（与真机一致）
 * 完整执行 miniprogram/game.js 壳 + game-main.js 产物，验证：
 *   1. 壳能注册主画布、桥接触摸（L4 风险点）
 *   2. 游戏构造不抛错（启动链路，含 canvas 获取/DPR/场景注册）
 *   3. 主循环跑帧、boot → menu 场景切换（真定时器驱动）
 *   4. 触摸桥接链（wx 事件 → canvas dispatchEvent → InputManager）不抛错
 *
 * 用法：node tools/smoke-miniprogram.mjs
 * 退出码：0 = 全部通过；1 = 有失败项
 */

import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const miniDir = path.join(__dirname, '..', 'miniprogram');

let failures = 0;
function check(name, cond, extra = '') {
  const ok = !!cond;
  console.log(`${ok ? '  ✅' : '  ❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!ok) failures++;
}

/* ========== 小程序环境替身 ========== */

const listeners = {};
const ctxStub = new Proxy(
  {},
  {
    get(t, k) {
      if (k === 'measureText') return () => ({ width: 0 });
      if (k === 'createLinearGradient' || k === 'createRadialGradient') {
        return () => ({ addColorStop() {} });
      }
      if (k === 'getImageData') return () => ({ data: [] });
      if (typeof t[k] !== 'undefined') return t[k];
      return () => {};
    },
    set(t, k, v) {
      t[k] = v;
      return true;
    },
  }
);
const canvasStub = {
  id: '',
  style: {},
  width: 0,
  height: 0,
  addEventListener(type, fn) {
    (listeners[type] = listeners[type] || []).push(fn);
  },
  removeEventListener() {},
  dispatchEvent(evt) {
    (listeners[evt.type] || []).slice().forEach((fn) => fn(evt));
    return true;
  },
  getContext() {
    return ctxStub;
  },
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 375, height: 667 };
  },
};

const touchHandlers = {};
const wxStub = {
  createCanvas: () => canvasStub,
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

let rafCount = 0;
const sandbox = {
  wx: wxStub,
  console,
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  Date,
  Math,
  JSON,
  performance,
  // 只调度前 120 帧（约 2s）：链路 boot→notice(2.5s 自动/点击跳过)→menu→play，
  // 帧预算同步加长，保证进程可退出前各场景都有帧可跑
  requestAnimationFrame: (cb) => {
    rafCount++;
    if (rafCount <= 120) setTimeout(() => cb(Date.now()), 16);
    return rafCount;
  },
};
vm.createContext(sandbox);

/* ========== 1. 执行壳 + 产物 ========== */

console.log('\n[冒烟] 模拟小游戏环境执行 miniprogram/game.js + game-main.js …\n');

try {
  const gameJs = fs.readFileSync(path.join(miniDir, 'game.js'), 'utf8');
  // 壳里的 require('./game-main.js') 由本替身实现：同上下文执行产物
  sandbox.require = (p) => {
    const code = fs.readFileSync(path.join(miniDir, p), 'utf8');
    vm.runInContext(code, sandbox, { filename: p });
  };
  vm.runInContext(gameJs, sandbox, { filename: 'game.js' });
  check('game.js 壳执行无异常', true);
} catch (err) {
  check('game.js 壳执行无异常', false, String(err && err.stack ? err.stack.split('\n').slice(0, 3).join(' | ') : err));
  console.log('\n❌ 启动即失败，后续断言全部跳过\n');
  process.exit(1);
}

/* ========== 2. 启动链路断言 ========== */

check('GameGlobal.canvas 已注册（主画布链路）', !!sandbox.GameGlobal && !!sandbox.GameGlobal.canvas);
check('game 实例已挂载（main.ts 顶层执行成功）', !!sandbox.game);
check('scene/bus/input 就绪', !!sandbox.game?.scene && !!sandbox.game?.bus && !!sandbox.game?.input);

// game 能构造出来本身就证明 platform.detect() 走了 MiniPlatform：
// 若误判为 WebPlatform，Game.ts 会走 document.querySelector，而沙箱无 document 必抛错
const currentScene = () => sandbox.game?.scene?.currentScene?.sceneName ?? null;
check('首场景为 boot', currentScene() === 'boot', `实际: ${currentScene()}`);

/* ========== 3. 触摸桥接链 ========== */

try {
  const t = { identifier: 1, clientX: 100, clientY: 300, pageX: 100, pageY: 300 };
  touchHandlers.touchstart?.({ touches: [t], changedTouches: [t] });
  check('wx.onTouchStart → 桥接注入无异常', true);
  check('InputManager 收到 touchstart（监听器已注册）', (listeners.touchstart || []).length > 0);
  check('触摸注入链：左半屏触摸 → moveStick 激活', sandbox.game?.input?.moveStick?.active === true);
  touchHandlers.touchmove?.({
    touches: [{ ...t, clientX: 130, clientY: 300 }],
    changedTouches: [{ ...t, clientX: 130, clientY: 300 }],
  });
  check('touchmove/touchend 桥接无异常', true);
  check('摇杆向量随触摸位移更新', (sandbox.game?.input?.moveStick?.vecX ?? 0) > 0);
  touchHandlers.touchend?.({ touches: [], changedTouches: [t] });
  check('touchend 后摇杆释放', sandbox.game?.input?.moveStick?.active === false);
} catch (err) {
  check('触摸桥接链无异常', false, String(err));
}

/* ========== 4. 主循环 + boot→menu 切换 ========== */

await new Promise((r) => setTimeout(r, 500));
check('主循环已调度帧（requestAnimationFrame 被调用）', rafCount > 0, `共 ${rafCount} 帧`);
check('boot → notice 切换成功（健康游戏忠告页）', currentScene() === 'notice', `实际: ${currentScene()}`);

/* ========== 4.5 忠告页点击跳过（覆盖 notice → menu 链路） ========== */
try {
  canvasStub.dispatchEvent({ type: 'click', clientX: 187, clientY: 300 });
  await new Promise((r) => setTimeout(r, 300));
  check('notice 点击跳过 → 进入 menu', currentScene() === 'menu', `实际: ${currentScene()}`);
} catch (err) {
  check('忠告页点击跳过无异常', false, String(err));
}

/* ========== 5. 菜单点击链路（L1 修复的核心路径） ========== */
// Game.bindClicks 挂 canvas 的 click/touchend → emitSceneClick → bus.emit(scene_menu_click)
// → MenuScene.handleClick 命中「踏入秘境」→ scene.start('play')
// 按钮区（375×667 屏）：x∈[87.5,287.5] y∈[567,617]，取中心 (187,592)
try {
  canvasStub.dispatchEvent({ type: 'click', clientX: 187, clientY: 592 });
  await new Promise((r) => setTimeout(r, 300));
  check('canvas click → 菜单 → 踏入秘境 → 进入 play（L1 全链路）', currentScene() === 'play', `实际: ${currentScene()}`);
} catch (err) {
  check('菜单点击进入战斗无异常', false, String(err));
}

/* ========== 6. play 场景跑帧稳定性 ========== */

await new Promise((r) => setTimeout(r, 500));
check('play 场景持续跑帧无异常', currentScene() === 'play', `实际: ${currentScene()}，总帧数 ${rafCount}`);

/* ========== 汇总 ========== */

console.log(
  failures === 0
    ? '\n🎉 冒烟全部通过：启动链路/忠告页/场景切换/触摸桥接在小程序模拟环境下正常\n'
    : `\n💥 ${failures} 项失败，见上方 ❌\n`
);
process.exit(failures === 0 ? 0 : 1);
