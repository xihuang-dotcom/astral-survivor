import { GameConfig } from '../config/GameConfig.js';
import { SceneManager } from './SceneManager.js';
import { InputManager } from '../input/InputManager.js';
import { Camera } from './Camera.js';

export class Game {
  public canvas: HTMLCanvasElement;
  public ctx: CanvasRenderingContext2D;
  public config: GameConfig;
  public scene: SceneManager;
  public input: InputManager;
  public camera: Camera;

  private lastTime = 0;
  private isRunning = false;

  constructor(config: GameConfig) {
    this.config = config;

    // 查找或创建 Canvas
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

    this.resizeCanvas();
    window.addEventListener('resize', () => this.resizeCanvas());

    this.scene = new SceneManager(this);
    this.input = new InputManager(this.canvas);
    this.camera = new Camera(this.config.width, this.config.height);

    this.startLoop();
  }

  private resizeCanvas(): void {
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = window.innerWidth * dpr;
    this.canvas.height = window.innerHeight * dpr;
    this.canvas.style.width = `${window.innerWidth}px`;
    this.canvas.style.height = `${window.innerHeight}px`;

    this.ctx.resetTransform?.();
    this.ctx.scale(dpr, dpr);

    this.config.updateDimensions();
    if (this.camera) {
      this.camera.resize(window.innerWidth, window.innerHeight);
    }
  }

  private startLoop(): void {
    this.isRunning = true;
    this.lastTime = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  }

  private loop(currentTime: number): void {
    if (!this.isRunning) return;

    // 计算增量时间（秒），上限 0.1s 防止页面切走切回引发物理穿模
    const dt = Math.min((currentTime - this.lastTime) / 1000, 0.1);
    this.lastTime = currentTime;

    // 1. 逻辑更新
    this.scene.update(dt);

    // 2. 渲染画布
    this.ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    this.scene.render(this.ctx);

    // 3. 渲染虚拟摇杆等全局 UI
    this.input.renderJoystick(this.ctx);

    requestAnimationFrame((t) => this.loop(t));
  }
}
