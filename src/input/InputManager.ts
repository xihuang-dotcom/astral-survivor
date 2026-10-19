import { platform } from '../platform/Platform.js';

export interface InputVector {
  x: number;
  y: number;
}

interface StickState {
  active: boolean;
  touchId: number | null;
  baseX: number;
  baseY: number;
  stickX: number;
  stickY: number;
  vecX: number;
  vecY: number;
}

function makeStick(): StickState {
  return { active: false, touchId: null, baseX: 0, baseY: 0, stickX: 0, stickY: 0, vecX: 0, vecY: 0 };
}
/**
 * 双摇杆输入管理器（移动端优先）
 * 左半屏触摸 = 移动摇杆，右半屏触摸 = 瞄准/开火摇杆（推住才开火）
 * PC：WASD 移动 + 鼠标指向瞄准（单击或按住左键开火）+ 空格翻滚
 */

/** 触摸的最小数据结构：小游戏桥接层直接注入，不经过 DOM 事件 */
export interface TouchLike {
  identifier: number;
  clientX: number;
  clientY: number;
}

export class InputManager {
  private keys: Set<string> = new Set();
  private readonly maxRadius = 60;

  private moveStick: StickState = makeStick();
  private aimStick: StickState = makeStick();

  // PC 鼠标瞄准
  private mouseDown = false;
  private mouseX = 0;
  private mouseY = 0;

  // 翻滚请求队列（供 Player 消费一次）
  private dodgeQueued = false;
  // 单击补枪队列（A2：单击左键必须立即出一发，不受冷却限制）
  private clickQueued = false;
  // 翻滚按钮区域（右下角，由 PlayScene 每帧同步）
  public dodgeButton = { x: 0, y: 0, r: 44 };

  private boundKeyDown = (e: KeyboardEvent) => {
    this.keys.add(e.code);
    if (e.code === 'Space') {
      // A6：e.repeat 过滤——长按空格时浏览器会持续触发 keydown（repeat=true），
      // 不过滤会让 dodgeQueued 被反复置 true，翻滚在冷却未到时被"排队"吞掉，
      // 表现为"按住空格翻滚发不出/翻滚时灵时不灵"。只在真实首次按下时排队。
      if (!e.repeat) this.dodgeQueued = true;
      e.preventDefault();
    }
  };
  private boundKeyUp = (e: KeyboardEvent) => this.keys.delete(e.code);
  private boundTouchStart = (e: TouchEvent) => { this.preventDefaultSafe(e); this.handleTouchStart(this.eventTouches(e)); };
  private boundTouchMove = (e: TouchEvent) => { this.preventDefaultSafe(e); this.handleTouchMove(this.eventTouches(e)); };
  private boundTouchEnd = (e: TouchEvent) => this.handleTouchEnd(this.eventTouches(e));
  private boundTouchCancel = (e: TouchEvent) => this.handleTouchEnd(this.eventTouches(e));
  private boundMouseDown = (e: MouseEvent) => {
    if (e.button === 0) {
      this.mouseDown = true;
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      this.clickQueued = true; // A2：单击必触发一次补枪
    }
  };
  private boundMouseUp = (e: MouseEvent) => {
    if (e.button === 0) this.mouseDown = false;
  };
  private boundMouseMove = (e: MouseEvent) => {
    this.mouseX = e.clientX;
    this.mouseY = e.clientY;
  };
  // A5：失焦清输入——切窗口/切后台后 mouseDown/keys 卡住会导致回来看到角色乱走乱开火
  private boundBlur = () => this.clearInputState();
  private boundVisibility = () => {
    if (typeof document !== 'undefined' && document.hidden) this.clearInputState();
  };

  /** 清空持续型输入状态（失焦/切后台兜底，防止输入卡住） */
  private clearInputState(): void {
    this.mouseDown = false;
    this.keys.clear();
    this.moveStick.active = false;
    this.moveStick.touchId = null;
    this.moveStick.vecX = 0;
    this.moveStick.vecY = 0;
    this.aimStick.active = false;
    this.aimStick.touchId = null;
    this.aimStick.vecX = 0;
    this.aimStick.vecY = 0;
    // 单击/翻滚这类一次性请求若卡在队列里，失焦后不应补触发
    this.clickQueued = false;
    this.dodgeQueued = false;
  }

  private readonly canvasRef: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    // 构造时即持有画布引用：destroy 直接用它解绑，不走 document.querySelector 重找
    // （重找在小程序无 document 会抛错，在 canvas 被替换时还会漏解绑旧监听）
    this.canvasRef = canvas;
    // 键盘/鼠标是 PC 专属通道，小程序无物理键且触摸走 canvas 组件，不注册
    if (!platform.isMini) {
      this.setupKeyboard();
      this.setupMouse(canvas);
      this.setupBlurClear();
    }
    this.setupTouch(canvas);
  }

  public destroy(): void {
    // window 是网页专属全局——小程序没有 window，window 监听直接跳过；
    // canvas 上的触摸监听（双端都注册过）必须两边都清，故不能像旧版那样
    // 在小程序分支整个 return（那会导致进出战斗 touch 监听泄漏）
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.boundKeyDown);
      window.removeEventListener('keyup', this.boundKeyUp);
      window.removeEventListener('mouseup', this.boundMouseUp);
      window.removeEventListener('mousemove', this.boundMouseMove);
      window.removeEventListener('blur', this.boundBlur);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.boundVisibility);
    }
    const c = this.canvasRef;
    c.removeEventListener('touchstart', this.boundTouchStart);
    c.removeEventListener('touchmove', this.boundTouchMove);
    c.removeEventListener('touchend', this.boundTouchEnd);
    c.removeEventListener('touchcancel', this.boundTouchCancel);
    c.removeEventListener('mousedown', this.boundMouseDown);
  }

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

  /* ========== 小游戏触摸注入通道（不经过 DOM 事件） ========== */

  /**
   * 供 miniprogram/game.js 桥接层直接调用：小游戏运行时的
   * canvas.dispatchEvent 严格校验参数必须是 Event 实例，手搓普通对象会被拒
   * （2026-10-18 真机实测：parameter 1 is not of type 'Event'，触摸全废）。
   * 桥接层因此绕过 DOM 事件，直接注入本方法——handler 复用，逻辑零改动。
   */
  public injectTouch(type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel', touch: TouchLike): void {
    if (type === 'touchstart') this.handleTouchStart([touch]);
    else if (type === 'touchmove') this.handleTouchMove([touch]);
    else this.handleTouchEnd([touch]); // touchcancel 等同 touchend
  }

  /** DOM 事件 → TouchLike[]（网页端 touch 设备路径） */
  private eventTouches(e: TouchEvent): TouchLike[] {
    const out: TouchLike[] = [];
    const list = e.changedTouches;
    for (let i = 0; i < list.length; i++) {
      out.push({ identifier: list[i].identifier, clientX: list[i].clientX, clientY: list[i].clientY });
    }
    return out;
  }

  private preventDefaultSafe(e: TouchEvent): void {
    if (typeof e.preventDefault === 'function') e.preventDefault();
  }

  private setupMouse(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('mousedown', this.boundMouseDown);
    window.addEventListener('mouseup', this.boundMouseUp);
    window.addEventListener('mousemove', this.boundMouseMove);
  }

  /** A5：失焦/切后台清输入（仅网页端注册，小程序无 window/document） */
  private setupBlurClear(): void {
    window.addEventListener('blur', this.boundBlur);
    document.addEventListener('visibilitychange', this.boundVisibility);
  }

  /* ========== 触摸：左右半屏分流 ========== */

  private pickStick(clientX: number): StickState {
    return clientX < platform.screenWidth() / 2 ? this.moveStick : this.aimStick;
  }

  private startStick(s: StickState, id: number, x: number, y: number): void {
    s.active = true;
    s.touchId = id;
    s.baseX = x; s.baseY = y;
    s.stickX = x; s.stickY = y;
    s.vecX = 0; s.vecY = 0;
  }

  private moveStickTo(s: StickState, x: number, y: number): void {
    const dx = x - s.baseX;
    const dy = y - s.baseY;
    const dist = Math.hypot(dx, dy);
    const eff = Math.min(dist, this.maxRadius);
    const angle = Math.atan2(dy, dx);
    s.stickX = s.baseX + Math.cos(angle) * eff;
    s.stickY = s.baseY + Math.sin(angle) * eff;
    s.vecX = (Math.cos(angle) * eff) / this.maxRadius;
    s.vecY = (Math.sin(angle) * eff) / this.maxRadius;
  }

  private handleTouchStart(touches: TouchLike[]): void {
    for (let i = 0; i < touches.length; i++) {
      const t = touches[i];
      // 先检查是否点中翻滚按钮
      const ddx = t.clientX - this.dodgeButton.x;
      const ddy = t.clientY - this.dodgeButton.y;
      if (Math.hypot(ddx, ddy) < this.dodgeButton.r + 12) {
        this.dodgeQueued = true;
        continue;
      }
      const s = this.pickStick(t.clientX);
      if (s.active) continue;
      this.startStick(s, t.identifier, t.clientX, t.clientY);
    }
  }

  private handleTouchMove(touches: TouchLike[]): void {
    for (let i = 0; i < touches.length; i++) {
      const t = touches[i];
      for (const s of [this.moveStick, this.aimStick]) {
        if (s.active && s.touchId === t.identifier) {
          this.moveStickTo(s, t.clientX, t.clientY);
          break;
        }
      }
    }
  }

  private handleTouchEnd(touches: TouchLike[]): void {
    for (let i = 0; i < touches.length; i++) {
      const id = touches[i].identifier;
      for (const s of [this.moveStick, this.aimStick]) {
        if (s.active && s.touchId === id) {
          s.active = false;
          s.touchId = null;
          s.vecX = 0; s.vecY = 0;
          break;
        }
      }
    }
  }

  /* ========== 公共接口 ========== */

  /** 移动向量（左摇杆 / WASD） */
  public getMovement(): InputVector {
    if (this.moveStick.active) return { x: this.moveStick.vecX, y: this.moveStick.vecY };

    let kx = 0, ky = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;

    const len = Math.hypot(kx, ky);
    return len > 0 ? { x: kx / len, y: ky / len } : { x: 0, y: 0 };
  }

  /**
   * 瞄准向量（右摇杆 / 鼠标方向）。
   * 返回 null 表示当前没有开火输入（武器不应开火）。
   * mouseRef: 玩家屏幕坐标，供 PC 鼠标计算方向用。
   */
  public getAim(mouseRef?: { x: number; y: number }): InputVector | null {
    if (this.aimStick.active) {
      const len = Math.hypot(this.aimStick.vecX, this.aimStick.vecY);
      // 推杆幅度太小视为误触，不开火
      if (len < 0.25) return null;
      return { x: this.aimStick.vecX / len, y: this.aimStick.vecY / len };
    }
    if (this.mouseDown && mouseRef) {
      const dx = this.mouseX - mouseRef.x;
      const dy = this.mouseY - mouseRef.y;
      const len = Math.hypot(dx, dy);
      if (len < 4) return null;
      return { x: dx / len, y: dy / len };
    }
    return null;
  }

  /** 是否正在开火（右摇杆推出 / 鼠标左键按下） */
  public isFiring(mouseRef?: { x: number; y: number }): boolean {
    return this.getAim(mouseRef) !== null;
  }

  /** 消费一次翻滚请求（空格 / 翻滚按钮） */
  public consumeDodge(): boolean {
    if (this.dodgeQueued) {
      this.dodgeQueued = false;
      return true;
    }
    return false;
  }

  /** 消费一次单击补枪请求（A2：单击左键必立即射出一发） */
  public consumeClickShot(): boolean {
    if (this.clickQueued) {
      this.clickQueued = false;
      return true;
    }
    return false;
  }

  /** 翻滚冷却比例 0~1（供按钮 UI 显示，供外部写入） */
  public dodgeCooldownRatio = 0;

  /* ========== 渲染 ========== */

  public renderJoystick(ctx: CanvasRenderingContext2D): void {
    this.renderStick(ctx, this.moveStick, 'rgba(80, 250, 123, 0.5)');
    this.renderStick(ctx, this.aimStick, 'rgba(255, 121, 198, 0.5)');
  }

  private renderStick(ctx: CanvasRenderingContext2D, s: StickState, accent: string): void {
    if (!s.active) return;
    ctx.save();
    ctx.beginPath();
    ctx.arc(s.baseX, s.baseY, this.maxRadius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(s.stickX, s.stickY, 24, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.restore();
  }

  /** 翻滚按钮（移动端右下角） */
  public renderDodgeButton(ctx: CanvasRenderingContext2D): void {
    const { x, y, r } = this.dodgeButton;
    if (x === 0 && y === 0) return;
    ctx.save();
    // 冷却扇形
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
    ctx.fill();
    ctx.strokeStyle = this.dodgeCooldownRatio <= 0 ? '#50fa7b' : '#6272a4';
    ctx.lineWidth = 3;
    ctx.stroke();
    if (this.dodgeCooldownRatio > 0) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * this.dodgeCooldownRatio);
      ctx.closePath();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.fill();
    }
    ctx.fillStyle = this.dodgeCooldownRatio <= 0 ? '#50fa7b' : '#9ca3af';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('翻滚', x, y + 5);
    ctx.restore();
  }
}
