export interface InputVector {
  x: number;
  y: number;
}

/**
 * 输入管理器
 * 整合 PC 键盘 + 皮肤触屏虚拟摇杆
 * 通过 bound 函数引用确保 destroy()槽除时安全detach事件
 */
export class InputManager {
  private keys: Set<string> = new Set();

  // 摇杆状态
  private joystickActive = false;
  private touchId: number | null = null;
  private basePos = { x: 0, y: 0 };
  private stickPos = { x: 0, y: 0 };
  private maxRadius = 60;

  private moveVector: InputVector = { x: 0, y: 0 };

  // bound 函数引用（用来防 leak）
  private boundKeyDown = (e: KeyboardEvent) => this.keys.add(e.code);
  private boundKeyUp = (e: KeyboardEvent) => this.keys.delete(e.code);
  private boundTouchStart = (e: TouchEvent) => this.handleTouchStart(e);
  private boundTouchMove = (e: TouchEvent) => this.handleTouchMove(e);
  private boundTouchEnd = (e: TouchEvent) => this.handleTouchEnd(e);
  private boundTouchCancel = (e: TouchEvent) => this.handleTouchEnd(e);

  constructor(canvas: HTMLCanvasElement) {
    this.setupKeyboard();
    this.setupTouch(canvas);
  }

  /** 安全解除所有事件订阅（供场景 destroy 调用） */
  public destroy(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    this.canvas.removeEventListener('touchstart', this.boundTouchStart);
    this.canvas.removeEventListener('touchmove', this.boundTouchMove);
    this.canvas.removeEventListener('touchend', this.boundTouchEnd);
    this.canvas.removeEventListener('touchcancel', this.boundTouchCancel);
  }

  /* ========== 键盘流始化 ========== */
  private setupKeyboard(): void {
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
  }

  private setupTouch(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('touchstart', this.boundTouchStart, { passive: false });
    canvas.addEventListener('touchmove', this.boundTouchMove, { passive: false });
    canvas.addEventListener('touchend', this.boundTouchEnd, { passive: false });
    canvas.addEventListener('touchcancel', this.boundTouchCancel, { passive: false });
  }

  /* ========== 摇杆事件处理 ========== */

  private handleTouchStart(e: TouchEvent): void {
    e.preventDefault();
    if (this.joystickActive) return;
    const touch = e.changedTouches[0];
    this.touchId = touch.identifier;
    this.joystickActive = true;
    this.basePos = { x: touch.clientX, y: touch.clientY };
    this.stickPos = { x: touch.clientX, y: touch.clientY };
  }

  private handleTouchMove(e: TouchEvent): void {
    e.preventDefault();
    if (!this.joystickActive) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const touch = e.changedTouches[i];
      if (touch.identifier !== this.touchId) continue;

      const dx = touch.clientX - this.basePos.x;
      const dy = touch.clientY - this.basePos.y;
      const dist = Math.hypot(dx, dy);
      const effectiveDist = Math.min(dist, this.maxRadius);
      const angle = Math.atan2(dy, dx);

      this.stickPos = {
        x: this.basePos.x + Math.cos(angle) * effectiveDist,
        y: this.basePos.y + Math.sin(angle) * effectiveDist,
      };

      this.moveVector = {
        x: (Math.cos(angle) * effectiveDist) / this.maxRadius,
        y: (Math.sin(angle) * effectiveDist) / this.maxRadius,
      };
      break;
    }
  }

  private handleTouchEnd(e: TouchEvent): void {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier !== this.touchId) continue;
      this.joystickActive = false;
      this.touchId = null;
      this.moveVector = { x: 0, y: 0 };
      break;
    }
  }

  /* ========== 公共接口 ========== */

  private get canvas(): HTMLCanvasElement {
    return document.querySelector('#game-canvas') as HTMLCanvasElement;
  }

  public getMovement(): InputVector {
    if (this.joystickActive) return this.moveVector;

    let kx = 0, ky = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;

    const len = Math.hypot(kx, ky);
    return len > 0 ? { x: kx / len, y: ky / len } : { x: 0, y: 0 };
  }

  public renderJoystick(ctx: CanvasRenderingContext2D): void {
    if (!this.joystickActive) return;
    ctx.save();
    ctx.beginPath();
    ctx.arc(this.basePos.x, this.basePos.y, this.maxRadius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(this.stickPos.x, this.stickPos.y, 25, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.fill();
    ctx.restore();
  }
}
