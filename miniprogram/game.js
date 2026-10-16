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

// 小游戏全局对象（weapp-adapter 或原生小游戏运行时都会提供 GameGlobal）
var GameGlobal = typeof window !== 'undefined' ? window : globalThis;

/** 创建并注册主画布（小游戏首次 wx.createCanvas() 返回上屏主画布） */
GameGlobal.canvas = wx.createCanvas();

// 让 Game 构造里的 document 查询能找到画布（weapp-adapter 环境下已由 adapter 提供）
if (typeof document !== 'undefined' && !document.getElementById('game-canvas')) {
  var holder = document.createElement('div');
  holder.id = 'game-canvas-holder';
  if (document.body) document.body.appendChild(holder);
  // 把真实 canvas 挂进 DOM 查询路径：Game 优先走 GameGlobal.canvas，这里兜底
  holder.appendChild(GameGlobal.canvas);
  GameGlobal.canvas.id = 'game-canvas';
}

/**
 * 触摸桥接：把 wx 的触摸事件翻译成 DOM TouchEvent 派发给 canvas。
 * InputManager 监听的是 canvas 的 touchstart/touchmove/touchend，
 * 所以这里构造等价事件对象即可，InputManager 代码零改动。
 */
function bridgeTouch(wxEvent, domType) {
  var canvas = GameGlobal.canvas;
  if (!canvas || typeof canvas.dispatchEvent !== 'function') return;

  function map(t) {
    return {
      identifier: t.identifier,
      clientX: t.clientX,
      clientY: t.clientY,
      pageX: t.pageX,
      pageY: t.pageY,
    };
  }
  var touches = (wxEvent.touches || []).map(map);
  var changed = (wxEvent.changedTouches || []).map(map);

  var evt = {
    type: domType,
    touches: touches,
    targetTouches: touches,
    changedTouches: changed,
    preventDefault: function () {
      if (wxEvent.preventDefault) wxEvent.preventDefault();
    },
    stopPropagation: function () {},
  };
  canvas.dispatchEvent(evt);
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
