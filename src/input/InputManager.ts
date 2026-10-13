export interface InputVector {
  x: number;
  y: number;
}

/**
 * 输入管理器
 * 整合 PC 键盘按键与手机端触控虚拟摇杆
 */
export class InputManager {
  private keys: Set<string> = new Set();
  
  // 摇杆状态
  private joystickActive = false;
  private touchId: number | null = null;
  private basePos = { x: 0, y: 0 };
  private stickPos = { x: 0, y: 0 };
  private maxRadius = 60; // 摇杆最大偏移半径

  // 输出的向量 (-1 ~ 1)
  private moveVector: InputVector = { x: 0, y: 0 };

  constructor(canvas: HTMLCanvasElement) {
    this.setupKeyboard();
    this.setupTouch(canvas);
  }

  private setupKeyboard(): void {
    window.addEventListener('keydown', (e) => this.keys.add(e.code));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
  }

  private setupTouch(canvas: HTMLCanvasElement): void {
    // 监听触摸事件
    canvas.addEventListener('touchstart', (e) => this.handleTouchStart(e), { passive: false });
    canvas.addEventListener('touchmove', (e) => this.handleTouchMove(e), { passive: false });
    canvas.addEventListener('touchend', (e) => this.handleTouchEnd(e), { passive: false });
    canvas.addEventListener('touchcancel', (e) => this.handleTouchEnd(e), { passive: false });
  }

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
      if (touch.identifier === this.touchId) {
        const dx = touch.clientX - this.basePos.x;
        const dy = touch.clientY - this.basePos.y;
        const distance = Math.hypot(dx, dy);

        if (distance > this.maxRadius) {
          const angle = Math.atan2(dy, dx);
          this.stickPos = {
            x: this.basePos.x + Math.cos(angle) * this.maxRadius,
            y: this.basePos.y + Math.sin(angle) * this.maxRadius,
          };
        } else {
          this.stickPos = { x: touch.clientX, y: touch.clientY };
        }

        // 归一化输入向量
        const finalDist = Math.min(distance, this.maxRadius);
        const normAngle = Math.atan2(dy, dx);
        this.moveVector = {
          x: (Math.cos(normAngle) * finalDist) / this.maxRadius,
          y: (Math.sin(normAngle) * finalDist) / this.maxRadius,
        };
        break;
      }
    }
  }

  private handleTouchEnd(e: TouchEvent): void {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === this.touchId) {
        this.joystickActive = false;
        this.touchId = null;
        this.moveVector = { x: 0, y: 0 };
        break;
      }
    }
  }

  /**
   * 获取当前归一化移动方向 (-1 ~ 1)
   */
  public getMovement(): InputVector {
    if (this.joystickActive) {
      return this.moveVector;
    }

    // 键盘备用检测
    let kx = 0;
    let ky = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;

    // 向量归一化防止对角线加速
    const len = Math.hypot(kx, ky);
    if (len > 0) {
      return { x: kx / len, y: ky / len };
    }
    return { x: 0, y: 0 };
  }

  /**
   * 绘制移动端虚拟摇杆UI
   */
  public renderJoystick(ctx: CanvasRenderingContext2D): void {
    if (!this.joystickActive) return;

    ctx.save();
    // 底座外圈
    ctx.beginPath();
    ctx.arc(this.basePos.x, this.basePos.y, this.maxRadius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 摇杆操纵点
    ctx.beginPath();
    ctx.arc(this.stickPos.x, this.stickPos.y, 25, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.fill();
    ctx.restore();
  }
}
