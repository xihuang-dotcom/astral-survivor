/**
 * 微信小游戏入口（壳）—— 必须是纯 JavaScript，禁止 TypeScript 语法！
 *
 * 背景：小游戏运行时直接执行本文件，没有编译环节，
 * 任何类型注解（: string / <T> / as any）都会是 SyntaxError 黑屏。
 * （2026-10-16 真机预验：原版带 WechatMiniprogram.TouchEvent 注解，已重写）
 *
 * 职责：
 * 1. 注册主画布：小游戏的 canvas 由框架托管，这里取出并挂到 GameGlobal，
 *    Game 构造时会优先读 GameGlobal.canvas（见 src/core/Game.ts）。
 * 2. 触摸桥接：小游戏没有 DOM 的 touch 事件流，需把 wx.onTouchStart/Move/End
 *    手动派发给 InputManager 的 canvas 监听器（InputManager 注册在
 *    GameGlobal.canvas 上，与网页路径同一套代码）。
 * 3. 加载构建产物：dist/assets/index-*.js 由 tools/sync-miniprogram.mjs
 *    同步为 game-main.js（IIFE 单包，无 import/export），require 直接执行。
 *
 * 使用方式见 docs/miniprogram-verify.md
 */

// 小游戏全局对象：直接挂 globalThis —— 小游戏运行时的规范全局，Game.ts 也从
// globalThis.GameGlobal 读它，两边必须是同一个对象。
// （旧写法 typeof window !== 'undefined' ? window : globalThis 在 DevTools 2.02
// 模拟器里有 window，但该环境的 window 与 globalThis 非同一对象，canvas 会挂错地方，
// 导致 Game 构造读 GameGlobal.canvas 落空、连锁黑屏——2026-10-18 实测）
var GameGlobal = globalThis;

/** 创建并注册主画布（小游戏首次 wx.createCanvas() 返回上屏主画布） */
GameGlobal.canvas = wx.createCanvas();

// 注意：这里不要碰 document。DevTools 2.02 模拟器环境里存在 document 对象但不完整
// （无 getElementById），触碰即抛错黑屏（2026-10-18 实测）；真机小游戏运行时更是没有
// document。Game 构造优先读 GameGlobal.canvas，document 查询路径永远走不到，
// 早年的 weapp-adapter holder 注入兼容段已确认多余，删除。

/**
 * 触摸桥接：wx 的触摸事件 → InputManager.injectTouch 直接注入。
 * 不走 canvas.dispatchEvent：小游戏运行时严格校验派发参数必须是 Event 实例，
 * 手搓普通对象会被拒（2026-10-18 真机实测：parameter 1 is not of type 'Event'，
 * 触摸全废）。InputManager（挂载于 globalThis.__gameInput，Game 构造时设置）
 * 的 handler 与网页路径同一套代码，直接注入即复用。
 */
function bridgeTouch(wxEvent, domType) {
  var input = GameGlobal.__gameInput;
  if (!input || typeof input.injectTouch !== 'function') return;
  var list = wxEvent.changedTouches || wxEvent.touches || [];
  for (var i = 0; i < list.length; i++) {
    var t = list[i];
    input.injectTouch(domType, {
      identifier: t.identifier,
      clientX: t.clientX,
      clientY: t.clientY,
    });
  }
}

wx.onTouchStart(function (e) { bridgeTouch(e, 'touchstart'); });
wx.onTouchMove(function (e) { bridgeTouch(e, 'touchmove'); });
wx.onTouchEnd(function (e) { bridgeTouch(e, 'touchend'); });
wx.onTouchCancel(function (e) { bridgeTouch(e, 'touchcancel'); });

/** 启动：加载 Vite 构建产物 */
function bootstrap() {
  try {
    // 构建产物由 tools/sync-miniprogram.mjs 同步到此目录。
    // 产物为 IIFE 单包（无 import/export/import.meta，vite.config.ts 已禁 modulepreload），
    // 小游戏模块系统是 CommonJS 风格，require 在所有基础库版本可用。
    require('./game-main.js');
    console.log('[miniprogram] 游戏启动成功');
  } catch (err) {
    console.error('[miniprogram] 游戏启动失败', err);
  }
}

bootstrap();
