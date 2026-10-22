import { GameConfig } from '../config/GameConfig.js';
import { SceneManager } from './SceneManager.js';
import { InputManager } from '../input/InputManager.js';
import { Camera } from './Camera.js';
import { EventEmitter } from '../utils/EventEmitter.js';
import { GameContext } from './GameContext.js';
import { platform } from '../platform/Platform.js';
import { AssetManager } from './AssetManager.js';

export class Game {
  public canvas: HTMLCanvasElement;
  public ctx: CanvasRenderingContext2D;
  public config: GameConfig;
  public scene: SceneManager;
  public input: InputManager;
  public camera: Camera;
  /** 全局事件总线 */
  public bus: EventEmitter;
  /** 全局运行上下文，替代 window 全局污染 */
  public context: GameContext;
  /** 位图资产加载器（美术资产接入 P0）：失败 get() 返回 null，渲染层走矢量回退 */
  public assets: AssetManager;

  private lastTime = 0;
  private isRunning = false;
  /** 循环代际 token：pause 时自增作废旧 rAF 链，resume 后旧回调进来即被丢弃，
   * 防止「切后台时残留回调 + resume 新开链」并发成双主循环（P1-1） */
  private loopToken = 0;
  /** DPR 物理像素比例（小程序为 1，无需高清缩放） */
  private dpr = platform.pixelRatio();

  constructor(config: GameConfig) {
    this.config = config;
    this.bus = new EventEmitter();
    this.context = new GameContext();
    this.assets = new AssetManager();

    // 画布获取：小程序由小游戏框架托管（GameGlobal.canvas），网页走 DOM
    let canvas: HTMLCanvasElement | null = null;
    if (platform.isMini) {
      canvas = ((globalThis as any).GameGlobal?.canvas as HTMLCanvasElement) ?? null;
    }
    // DOM 兜底仅网页端有效；探测时防「document 存在但方法残缺」的环境
    // （DevTools 2.02 小游戏模拟器即是：有 document、无 querySelector/getElementById）
    if (!canvas && typeof document !== 'undefined') {
      const q = (document as any).querySelector;
      if (typeof q === 'function') canvas = q.call(document, '#game-canvas') ?? null;
    }
    if (!canvas && typeof document !== 'undefined') {
      const c = (document as any).createElement;
      if (typeof c === 'function') {
        canvas = c.call(document, 'canvas') as HTMLCanvasElement;
        canvas.id = 'game-canvas';
        platform.mountCanvas(canvas);
      }
    }
    if (!canvas) throw new Error('无法获取画布：GameGlobal.canvas 与 DOM 兜底路径均失败');
    this.canvas = canvas;

    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法初始化 Canvas 2D 上下文');
    this.ctx = ctx;

    platform.mountCanvas(canvas);
    this.bindResize(false);

    this.scene = new SceneManager(this);
    this.input = new InputManager(this.canvas);
    // 暴露给小游戏壳（miniprogram/game.js 触摸桥接用）：壳在产物前执行，
    // 拿不到模块内的 this.input，只能经 globalThis。网页端无此需求，挂上无害
    (globalThis as any).__gameInput = this.input;
    this.camera = new Camera(platform.screenWidth(), platform.screenHeight());

    this.bindResize(true);
    this.bindClicks();
    this.bindVisibility();

    this.startLoop();
  }

  /* ========== 生命周期 ========== */

  public pause(): void {
    this.isRunning = false;
    this.loopToken++; // 作废在途 rAF 回调，链彻底断掉
  }

  public resume(): void {
    if (this.isRunning) return; // 幂等：已在跑就不再开链（防 visibility 抖动造成双循环）
    this.startLoop();
  }

  /** P1-1 真暂停接线：切后台 pause（省电防掉帧漂移），回前台 resume。
   * pause/resume 由此获得真实调用者——此前这对 API 是无人调用的死代码 */
  private bindVisibility(): void {
    platform.onVisibilityChange((hidden) => {
      if (hidden) this.pause();
      else this.resume();
    });
  }

  /* ========== 统一点击事件（非 canvas 摇杆） ========== */
  private bindClicks(): void {
    // 监听 canvas 而非 window：小程序没有 window，platform.addGlobalListener 在 mini 端
    // 是 no-op（菜单点击会全废，即验证清单里的 L1）；canvas 则两条路都通——
    // 网页：鼠标 click + 触摸 touchend 直达 canvas（canvas 为 100vw/100vh 全屏）；
    // 小程序：触摸由 miniprogram/game.js 桥接后同样派发到 canvas。
    // MenuScene/PlayScene 的 scene_*_click 零改动。
    //
    // A4：双触发去重——触屏浏览器一次点击会同时派发 touchend + click（合成鼠标事件），
    // 导致 scene_*_click 被触发两次（点一次升级卡、点一次暂停会"跳两下"）。
    // 解法：touchend 派发后在短时间内忽略随后的合成 click。
    this.canvas.addEventListener('click', (e) => {
      // A4：touchend 后短窗内的合成 click 才吞掉，不影响后续真实鼠标 click
      if (Date.now() < this.suppressClickUntil) {
        return;
      }
      this.emitSceneClick(e.clientX, e.clientY);
    });
    this.canvas.addEventListener('touchend', (e) => {
      const t = e.changedTouches?.[0];
      if (t) {
        // 弹窗吞触点：弹窗出现前已按住的手指，抬起不算点击（防误触选卡）
        this.activeTouchIds.delete(t.identifier);
        if (this.swallowedTouchIds.has(t.identifier)) {
          this.swallowedTouchIds.delete(t.identifier);
          return;
        }
        // A4：标记 500ms 窗口，窗口内吞掉随后的合成 click（不影响窗口外真实 click）
        this.suppressClickUntil = Date.now() + 500;
        this.emitSceneClick(t.clientX, t.clientY);
      }
    });
    // 触点跟踪：记录当前按住的手指（供 swallowActiveTouches 吞抬手）
    this.canvas.addEventListener('touchstart', (e) => {
      const list = e.changedTouches;
      if (list) {
        for (let i = 0; i < list.length; i++) this.activeTouchIds.add(list[i].identifier);
      }
    }, { passive: true });
    this.canvas.addEventListener('touchcancel', (e) => {
      const list = e.changedTouches;
      if (list) {
        for (let i = 0; i < list.length; i++) {
          this.activeTouchIds.delete(list[i].identifier);
          this.swallowedTouchIds.delete(list[i].identifier);
        }
      }
    }, { passive: true });
  }

  /** A4：双触发去重——touchend 后 500ms 内吞掉合成 click，窗口外不拦 */
  private suppressClickUntil = 0;

  /** 触点跟踪（防升级弹窗误触）：当前按住的手指 id */
  private activeTouchIds = new Set<number>();
  /** 弹窗弹出瞬间已按住的手指 id——这些手指抬起不算点击 */
  private swallowedTouchIds = new Set<number>();

  /**
   * 弹窗弹出时调用：吞掉"弹窗出现前就已按下"的手指的抬起事件。
   * 防止战斗中按住攻击的手指在弹窗出现后抬手时误触选卡（枫岚实测痛点）。
   */
  public swallowActiveTouches(): void {
    for (const id of this.activeTouchIds) this.swallowedTouchIds.add(id);
    this.activeTouchIds.clear();
  }

  /** 根据当前场景名派发点击（如 scene_menu_click、scene_play_click） */
  private emitSceneClick(clientX: number, clientY: number): void {
    const scene = this.scene.current;
    if (scene?.sceneName) {
      this.bus.emit(`scene_${scene.sceneName}_click`, clientX, clientY);
    }
  }

  /* ========== DPR 高清屏自适应 ========== */

  /** 逻辑视口宽高（CSS 像素），走 Platform 屏蔽端差异 */
  private get viewW(): number {
    return platform.screenWidth();
  }
  private get viewH(): number {
    return platform.screenHeight();
  }

  private bindResize(applyCamera = false): void {
    const doResize = () => {
      this.dpr = platform.pixelRatio();
      this.canvas.width = this.viewW * this.dpr;
      this.canvas.height = this.viewH * this.dpr;
      this.canvas.style.width = `${this.viewW}px`;
      this.canvas.style.height = `${this.viewH}px`;

      // 每次先归一化变换（防止多次 resize 叠加）
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // camera 可能尚未创建（构造早期只做 canvas 尺寸初始化）
      if (applyCamera) {
        this.camera.resize(this.viewW, this.viewH);
      }
    };

    doResize();
    platform.onScreenResize(doResize);
  }

  /* ========== 主循环 ========== */

  private startLoop(): void {
    this.isRunning = true;
    this.lastTime = platform.now();
    const token = ++this.loopToken;
    platform.requestFrame((t) => this.loop(t, token));
  }

  private loop(currentTime: number, token: number): void {
    // 代际校验：token 不匹配 = 这条链已被 pause/startLoop 作废，静默退出
    if (!this.isRunning || token !== this.loopToken) return;

    const dt = Math.min((currentTime - this.lastTime) / 1000, 0.1);
    this.lastTime = currentTime;

    // 逻辑更新
    this.scene.update(dt);

    // 画面重置与渲染
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.clearRect(0, 0, this.viewW, this.viewH);
    this.scene.render(this.ctx);

    // 全局 UI（虚拟摇杆等）
    this.input.renderJoystick(this.ctx);

    platform.requestFrame((t) => this.loop(t, token));
  }
}
