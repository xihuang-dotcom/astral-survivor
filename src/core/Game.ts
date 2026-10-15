import { GameConfig } from '../config/GameConfig.js';
import { SceneManager } from './SceneManager.js';
import { InputManager } from '../input/InputManager.js';
import { Camera } from './Camera.js';
import { EventEmitter } from '../utils/EventEmitter.js';
import { GameContext } from './GameContext.js';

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

  private lastTime = 0;
  private isRunning = false;
  /** DPR 物理像素比例 */
  private dpr = window.devicePixelRatio || 1;

  constructor(config: GameConfig) {
    this.config = config;
    this.bus = new EventEmitter();
    this.context = new GameContext();

    let canvas = document.querySelector<HTMLCanvasElement>('#game-canvas');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'game-canvas';
      document.body.appendChild(canvas);
    }
    this.canvas = canvas;

    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法初始化 Canvas 2D 上下文');
    this.ctx = ctx;

    this.bindResize(false);

    this.scene = new SceneManager(this);
    this.input = new InputManager(this.canvas);
    this.camera = new Camera(window.innerWidth, window.innerHeight);

    this.bindResize(true);
    this.bindClicks();

    this.startLoop();
  }

  /* ========== 生命周期 ========== */

  public pause(): void {
    this.isRunning = false;
  }

  public resume(): void {
    this.isRunning = true;
    this.lastTime = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  }

  /* ========== 统一点击事件（非 canvas 摇杆） ========== */
  private bindClicks(): void {
    window.addEventListener('click', (e) => {
      this.emitSceneClick(e.clientX, e.clientY);
    });
    window.addEventListener('touchend', (e) => {
      if (e.changedTouches.length > 0) {
        this.emitSceneClick(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
      }
    });
  }

  /** 根据当前场景名派发点击（如 scene_menu_click、scene_play_click） */
  private emitSceneClick(clientX: number, clientY: number): void {
    const scene = (this.scene as any).currentScene;
    if (scene?.sceneName) {
      this.bus.emit(`scene_${scene.sceneName}_click`, clientX, clientY);
    }
  }

  /* ========== DPR 高清屏自适应 ========== */

  private bindResize(applyCamera = false): void {
    const doResize = () => {
      this.dpr = window.devicePixelRatio || 1;
      this.canvas.width = window.innerWidth * this.dpr;
      this.canvas.height = window.innerHeight * this.dpr;
      this.canvas.style.width = `${window.innerWidth}px`;
      this.canvas.style.height = `${window.innerHeight}px`;

      // 每次先归一化变换（防止多次 resize 叠加）
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // camera 可能尚未创建（构造早期只做 canvas 尺寸初始化）
      if (applyCamera) {
        this.camera.resize(window.innerWidth, window.innerHeight);
      }
    };

    doResize();
    window.addEventListener('resize', doResize);
  }

  /* ========== 主循环 ========== */

  private startLoop(): void {
    this.isRunning = true;
    this.lastTime = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  }

  private loop(currentTime: number): void {
    if (!this.isRunning) return;

    const dt = Math.min((currentTime - this.lastTime) / 1000, 0.1);
    this.lastTime = currentTime;

    // 逻辑更新
    this.scene.update(dt);

    // 画面重置与渲染
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    this.scene.render(this.ctx);

    // 全局 UI（虚拟摇杆等）
    this.input.renderJoystick(this.ctx);

    requestAnimationFrame((t) => this.loop(t));
  }
}
