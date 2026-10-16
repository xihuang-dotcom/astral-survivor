/**
 * 微信小游戏入口（壳）
 *
 * 职责：
 * 1. 注册主画布：小游戏的 canvas 由框架托管，这里取出并挂到 GameGlobal，
 *    Game 构造时会优先读 GameGlobal.canvas（见 src/core/Game.ts）。
 * 2. 触摸桥接：小游戏没有 DOM 的 touch 事件流，需把 wx.onTouchStart/Move/End
 *    手动派发给 InputManager 的 canvas 监听器（InputManager 注册在
 *    GameGlobal.canvas 上，与网页路径同一套代码）。
 * 3. 加载构建产物：dist/assets/index-*.js 是 Vite 产出的 ES Module，
 *    小游戏不支持 import，故用 dynamic import 由本壳驱动。
 *
 * 使用方式见 docs/miniprogram-verify.md
 */

// 小游戏全局对象（weapp-adapter 或原生小游戏运行时都会提供 GameGlobal）
const GameGlobal = typeof window !== 'undefined' ? window : globalThis;

/** 创建并注册主画布 */
GameGlobal.canvas = wx.createCanvas();

// 让 Game 构造里的 document 查询能找到画布（weapp-adapter 环境下已由 adapter 提供）
if (typeof document !== 'undefined' && !document.getElementById('game-canvas')) {
  const holder = document.createElement('div');
  holder.id = 'game-canvas-holder';
  document.body && document.body.appendChild(holder);
  // 把真实 canvas 挂进 DOM 查询路径：Game 优先走 GameGlobal.canvas，这里兜底
  holder.appendChild(GameGlobal.canvas);
  GameGlobal.canvas.id = 'game-canvas';
}

/**
 * 触摸桥接：把 wx 的触摸事件翻译成 DOM TouchEvent 派发给 canvas。
 * InputManager 监听的是 canvas 的 touchstart/touchmove/touchend，
 * 所以这里构造等价事件对象即可，InputManager 代码零改动。
 */
function bridgeTouch(wxEvent: WechatMiniprogram.TouchEvent, domType: string): void {
  const canvas = GameGlobal.canvas;
  if (!canvas || typeof canvas.dispatchEvent !== 'function') return;

  const touches = (wxEvent.touches || []).map((t: any) => ({
    identifier: t.identifier,
    clientX: t.clientX,
    clientY: t.clientY,
    pageX: t.pageX,
    pageY: t.pageY,
  }));
  const changed = (wxEvent.changedTouches || []).map((t: any) => ({
    identifier: t.identifier,
    clientX: t.clientX,
    clientY: t.clientY,
    pageX: t.pageX,
    pageY: t.pageY,
  }));

  const evt: any = {
    type: domType,
    touches,
    targetTouches: touches,
    changedTouches: changed,
    preventDefault: () => wxEvent.preventDefault?.(),
    stopPropagation: () => {},
  };
  canvas.dispatchEvent(evt);
}

wx.onTouchStart((e) => bridgeTouch(e, 'touchstart'));
wx.onTouchMove((e) => bridgeTouch(e, 'touchmove'));
wx.onTouchEnd((e) => bridgeTouch(e, 'touchend'));
wx.onTouchCancel((e) => bridgeTouch(e, 'touchcancel'));

/** 启动：加载 Vite 构建产物（ES Module，需 dynamic import） */
async function bootstrap(): Promise<void> {
  try {
    // 构建产物由 tools/sync-miniprogram.mjs 同步到此目录
    await import('./game-main.js');
    console.log('[miniprogram] 游戏启动成功');
  } catch (err) {
    console.error('[miniprogram] 游戏启动失败', err);
  }
}

bootstrap();
