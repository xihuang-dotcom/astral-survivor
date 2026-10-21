import { platform } from '../platform/Platform.js';

export interface InputVector {
  x: number;
  y: number;
}

/** 统一攻击接口：PC 鼠标 + 移动端点按/长按，全屏可点 */
export interface AttackState {
  firing: boolean; // 有攻击输入（单击瞬间 true / 长按持续 true）
  hold: boolean;   // 长按连发中（true 时 firing 持续为 true）；单击瞬间为 false
  aimX: number;    // 瞄准方向（归一化），从玩家指向触点/鼠标
  aimY: number;
}

/**
 * 浮动生成式移动摇杆（仅左半屏拖拽时激活）
 * originX/Y = 手指落点（摇杆中心），vecX/Y = 归一化移动向量
 */
interface MoveStick {
  active: boolean;
  pending: boolean;    // 已落指但未超拖拽死区（潜在移动）
  touchId: number | null;
  originX: number;
  originY: number;
  dragStartX: number;
  dragStartY: number;
  vecX: number;
  vecY: number;
}

/**
 * 攻击状态机（全屏任意位置，tap=单发 / hold=连发）
 * touchId: 追踪的触控 ID（-1 = 鼠标）
 */
interface AttackTouch {
  active: boolean;
  touchId: number;
  startX: number;
  startY: number;
  startTime: number;
  isFiring: boolean;   // 连发中
  firedOnce: boolean;  // 单发已触发（防重复）
}

/** 触摸的最小数据结构：小游戏桥接层直接注入，不经过 DOM 事件 */
export interface TouchLike {
  identifier: number;
  clientX: number;
  clientY: number;
}

/**
 * 输入管理器 v2 —— 浮动摇杆 + 全屏攻击
 *
 * 移动：左半屏拖拽 >8px → 浮动摇杆（指尖生成，拖拽方向 = 移动方向）
 * 攻击：全屏任意位置 —— 快速点按（<300ms）= 单发，长按（>300ms）= 连发
 * 隔离：同一手指拖拽=移动（不射击），点按/长按=射击（不移动）
 * PC：WASD 移动 + 鼠标单击/长按射击（与移动端行为一致）
 */
export class InputManager {
  private keys: Set<string> = new Set();
  private readonly maxRadius = 60;

  // 浮动移动摇杆
  private moveStick: MoveStick = {
    active: false, pending: false, touchId: null,
    originX: 0, originY: 0, dragStartX: 0, dragStartY: 0, vecX: 0, vecY: 0,
  };

  // 攻击状态（全屏，单一攻击触控）
  private attack: AttackTouch = {
    active: false, touchId: -1,
    startX: 0, startY: 0, startTime: 0,
    isFiring: false, firedOnce: false,
  };

  // UI 捕获（升级/暂停/结算弹窗期间屏蔽攻击）
  private uiCapture = false;

  // 拖拽死区（超过此距离才激活移动摇杆）
  private readonly dragDeadzone = 8;
  // tap 阈值（毫秒）——移动端 300ms，PC 鼠标 150ms
  private readonly tapThreshold = 300;
  private readonly mouseTapThreshold = 150;

  /* ========== 事件绑定 ========== */

  private boundKeyDown = (e: KeyboardEvent) => {
    this.keys.add(e.code);
    if (e.code === 'Space') e.preventDefault();
  };
  private boundKeyUp = (e: KeyboardEvent) => this.keys.delete(e.code);
  private boundTouchStart = (e: TouchEvent) => { this.preventDefaultSafe(e); this.handleTouchStart(this.eventTouches(e)); };
  private boundTouchMove = (e: TouchEvent) => { this.preventDefaultSafe(e); this.handleTouchMove(this.eventTouches(e)); };
  private boundTouchEnd = (e: TouchEvent) => this.handleTouchEnd(this.eventTouches(e));
  private boundTouchCancel = (e: TouchEvent) => this.handleTouchEnd(this.eventTouches(e));

  private boundMouseDown = (e: MouseEvent) => {
    if (e.button !== 0) return;
    if (this.uiCapture) return;
    this.attack.active = true;
    this.attack.touchId = -1;
    this.attack.startX = e.clientX;
    this.attack.startY = e.clientY;
    this.attack.startTime = performance.now();
    this.attack.isFiring = false;
    this.attack.firedOnce = false;
  };
  private boundMouseUp = (e: MouseEvent) => {
    if (e.button !== 0) return;
    if (this.attack.touchId !== -1) return;
    const dur = performance.now() - this.attack.startTime;
    // 快速点击 = 单发（未连发且未触发过）
    if (!this.attack.firedOnce && dur < this.mouseTapThreshold && !this.attack.isFiring) {
      this.attack.firedOnce = true; // 标记为已触发（getAttack 返回 firing=true 一次）
    }
    // 松开结束连发
    this.attack.active = false;
    this.attack.isFiring = false;
    // firedOnce 保持 true 让下一帧 getAttack 返回一次单发信号，然后重置
  };
  private boundMouseMove = (e: MouseEvent) => {
    this.attack.startX = e.clientX;
    this.attack.startY = e.clientY;
  };

  private boundBlur = () => this.clearInputState();
  private boundVisibility = () => {
    if (typeof document !== 'undefined' && document.hidden) this.clearInputState();
  };

  /** 清空持续型输入状态（失焦/切后台兜底） */
  private clearInputState(): void {
    this.keys.clear();
    this.moveStick.active = false;
    this.moveStick.pending = false;
    this.moveStick.touchId = null;
    this.moveStick.vecX = 0;
    this.moveStick.vecY = 0;
    this.attack.active = false;
    this.attack.isFiring = false;
    this.attack.firedOnce = false;
  }

  private readonly canvasRef: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvasRef = canvas;
    if (!platform.isMini) {
      this.setupKeyboard();
      this.setupMouse(canvas);
      this.setupBlurClear();
    }
    this.setupTouch(canvas);
  }

  public destroy(): void {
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

  private setupMouse(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('mousedown', this.boundMouseDown);
    window.addEventListener('mouseup', this.boundMouseUp);
    window.addEventListener('mousemove', this.boundMouseMove);
  }

  private setupBlurClear(): void {
    window.addEventListener('blur', this.boundBlur);
    document.addEventListener('visibilitychange', this.boundVisibility);
  }

  /* ========== 小游戏触摸注入通道 ========== */

  public injectTouch(type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel', touch: TouchLike): void {
    if (type === 'touchstart') this.handleTouchStart([touch]);
    else if (type === 'touchmove') this.handleTouchMove([touch]);
    else this.handleTouchEnd([touch]);
  }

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

  /* ========== 触摸手势处理 ========== */

  private handleTouchStart(touches: TouchLike[]): void {
    for (let i = 0; i < touches.length; i++) {
      const t = touches[i];
      if (this.uiCapture) continue;

      // 左半屏且没有活跃摇杆 → 登记为潜在移动（拖拽才激活）
      if (t.clientX < platform.screenWidth() / 2 && !this.moveStick.active && !this.moveStick.pending) {
        this.moveStick.pending = true;
        this.moveStick.touchId = t.identifier;
        this.moveStick.dragStartX = t.clientX;
        this.moveStick.dragStartY = t.clientY;
      }

      // 全屏：登记为潜在攻击（无拖拽 = tap/hold）
      if (!this.attack.active) {
        this.attack.active = true;
        this.attack.touchId = t.identifier;
        this.attack.startX = t.clientX;
        this.attack.startY = t.clientY;
        this.attack.startTime = performance.now();
        this.attack.isFiring = false;
        this.attack.firedOnce = false;
      }
    }
  }

  private handleTouchMove(touches: TouchLike[]): void {
    for (let i = 0; i < touches.length; i++) {
      const t = touches[i];

      // 移动摇杆：pending → 超过拖拽死区激活
      if (this.moveStick.pending && this.moveStick.touchId === t.identifier) {
        const dx = t.clientX - this.moveStick.dragStartX;
        const dy = t.clientY - this.moveStick.dragStartY;
        if (Math.hypot(dx, dy) > this.dragDeadzone) {
          this.moveStick.active = true;
          this.moveStick.pending = false;
          this.moveStick.originX = this.moveStick.dragStartX;
          this.moveStick.originY = this.moveStick.dragStartY;
          // 拖拽激活 → 取消该手指的攻击状态（同一手指不能既移又射）
          if (this.attack.touchId === t.identifier) {
            this.attack.active = false;
            this.attack.isFiring = false;
          }
        }
      }

      // 活跃摇杆更新向量
      if (this.moveStick.active && this.moveStick.touchId === t.identifier) {
        const dx = t.clientX - this.moveStick.originX;
        const dy = t.clientY - this.moveStick.originY;
        const dist = Math.hypot(dx, dy);
        const eff = Math.min(dist, this.maxRadius);
        const angle = Math.atan2(dy, dx);
        this.moveStick.vecX = (Math.cos(angle) * eff) / this.maxRadius;
        this.moveStick.vecY = (Math.sin(angle) * eff) / this.maxRadius;
      }

      // 攻击拖拽：不改方向（锁定落点方向），但更新触点供连发方向用
      if (this.attack.active && this.attack.touchId === t.identifier && !this.moveStick.active) {
        // 方向锁定在 touchstart 时的落点，拖拽不改变
      }
    }
  }

  private handleTouchEnd(touches: TouchLike[]): void {
    for (let i = 0; i < touches.length; i++) {
      const id = touches[i].identifier;

      // 移动摇杆
      if (this.moveStick.touchId === id) {
        this.moveStick.active = false;
        this.moveStick.pending = false;
        this.moveStick.touchId = null;
        this.moveStick.vecX = 0;
        this.moveStick.vecY = 0;
      }

      // 攻击：判断 tap（单发）vs hold（已连发）
      if (this.attack.touchId === id && this.attack.active) {
        const dur = performance.now() - this.attack.startTime;
        if (!this.attack.firedOnce && dur < this.tapThreshold && !this.attack.isFiring) {
          // tap = 单发（标记 firedOnce，getAttack 返回一次 firing=true）
          this.attack.firedOnce = true;
        }
        // 松开结束连发
        this.attack.active = false;
        this.attack.isFiring = false;
      }
    }
  }

  /* ========== 长按检测（update 轮询）========== */

  /** 每帧调用一次，检测长按进入连发模式 */
  public update(): void {
    if (!this.attack.active || this.attack.isFiring) return;
    // 如果该手指是移动摇杆，跳过
    if (this.attack.touchId === this.moveStick.touchId && (this.moveStick.active || this.moveStick.pending)) return;
    const dur = performance.now() - this.attack.startTime;
    const threshold = this.attack.touchId === -1 ? this.mouseTapThreshold : this.tapThreshold;
    if (dur > threshold) {
      this.attack.isFiring = true;
    }
  }

  /* ========== 公共接口 ========== */

  /** 移动向量（浮动摇杆 / WASD） */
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
   * 获取攻击状态（统一 PC + 移动端）。
   * 返回 null 表示无攻击输入。
   * firing=true 表示应立即开火（单发瞬间 / 连发中）。
   * aimX/aimY = 从玩家指向触点/鼠标的归一化方向。
   */
  public getAttack(playerScreen: { x: number; y: number }): AttackState | null {
    if (this.uiCapture) return null;

    // PC 鼠标
    if (this.attack.active && this.attack.touchId === -1) {
      const dx = this.attack.startX - playerScreen.x;
      const dy = this.attack.startY - playerScreen.y;
      const len = Math.hypot(dx, dy);
      if (len < 4) return null; // 鼠标太近视为无效
      const aimX = dx / len;
      const aimY = dy / len;
      // 连发中持续返回 firing=true（hold=true）
      if (this.attack.isFiring) return { firing: true, hold: true, aimX, aimY };
      // 单发（firedOnce 由 touchend/mouseup 置位，返回一次后重置）
      if (this.attack.firedOnce) {
        this.attack.firedOnce = false;
        return { firing: true, hold: false, aimX, aimY };
      }
      return { firing: false, hold: false, aimX, aimY };
    }

    // 移动端触控攻击
    if (this.attack.active && this.attack.touchId !== -1) {
      // 如果该手指是移动摇杆，不算攻击
      if (this.attack.touchId === this.moveStick.touchId && (this.moveStick.active || this.moveStick.pending)) return null;
      const dx = this.attack.startX - playerScreen.x;
      const dy = this.attack.startY - playerScreen.y;
      const len = Math.hypot(dx, dy);
      if (len < 4) return { firing: false, hold: false, aimX: 1, aimY: 0 }; // 触点太近，默认朝右
      const aimX = dx / len;
      const aimY = dy / len;
      if (this.attack.isFiring) return { firing: true, hold: true, aimX, aimY };
      return { firing: false, hold: false, aimX, aimY };
    }

    // firedOnce 残留（mouseup/touchend 后 attack.active=false 但 firedOnce=true）
    if (this.attack.firedOnce) {
      this.attack.firedOnce = false;
      const dx = this.attack.startX - playerScreen.x;
      const dy = this.attack.startY - playerScreen.y;
      const len = Math.hypot(dx, dy);
      const aimX = len > 4 ? dx / len : 1;
      const aimY = len > 4 ? dy / len : 0;
      return { firing: true, hold: false, aimX, aimY };
    }

    return null;
  }

  /** UI 捕获（弹窗期间屏蔽攻击） */
  public setUiCapture(on: boolean): void {
    this.uiCapture = on;
    if (on) this.clearAttack();
  }

  /** 清除攻击状态 */
  public clearAttack(): void {
    this.attack.active = false;
    this.attack.isFiring = false;
    this.attack.firedOnce = false;
  }

  /* ========== 渲染 ========== */

  /** 只画移动摇杆（攻击不再画摇杆） */
  public renderJoystick(ctx: CanvasRenderingContext2D): void {
    if (!this.moveStick.active && !this.moveStick.pending) return;
    const ox = this.moveStick.active ? this.moveStick.originX : this.moveStick.dragStartX;
    const oy = this.moveStick.active ? this.moveStick.originY : this.moveStick.dragStartY;
    const sx = this.moveStick.active ? ox + this.moveStick.vecX * this.maxRadius : ox;
    const sy = this.moveStick.active ? oy + this.moveStick.vecY * this.maxRadius : oy;

    ctx.save();
    // 摇杆底盘
    ctx.beginPath();
    ctx.arc(ox, oy, this.maxRadius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // 摇杆头
    ctx.beginPath();
    ctx.arc(sx, sy, 24, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(80, 250, 123, 0.5)';
    ctx.fill();
    ctx.restore();
  }
}
