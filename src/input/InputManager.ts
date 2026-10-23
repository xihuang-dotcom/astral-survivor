import { platform } from '../platform/Platform.js';

export interface InputVector {
  x: number;
  y: number;
}

/** 统一攻击接口：PC 鼠标 + 移动端右半屏瞄准摇杆 */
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
 * 浮动瞄准摇杆（仅右半屏，方案B 双区）
 * originX/Y = 摇杆中心（落点），dirX/Y = 摇杆中心→当前触点的归一化瞄准向量（实时更新）
 */
interface AimStick {
  active: boolean;
  touchId: number | null;
  originX: number;
  originY: number;
  curX: number;
  curY: number;
  startTime: number;
  maxDisp: number;    // 落点以来最大位移（轻点判定 <8px）
  aiming: boolean;    // 瞄准/连发已确认（位移>8px 或时长>300ms）
  firedOnce: boolean; // 轻点单发已登记（getAttack 吐一次后消费）
  hasDir: boolean;    // 本次触摸是否已给出摇杆方向（死区内保持上一方向）
  dirX: number;
  dirY: number;
  fadeUntil: number;  // 抬指 0.2s 淡出截止时间戳（0 = 不淡出）
}

/**
 * PC 鼠标攻击状态（touchId 恒 -1；行为与旧版完全一致）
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
 * 输入管理器 v3 —— 方案B 双区浮动摇杆
 *
 * 移动：左半屏拖拽 >8px → 浮动摇杆（指尖生成，拖拽方向 = 移动方向）；左半屏手指永不登记攻击
 * 瞄准/攻击：右半屏 = 浮动瞄准摇杆
 *   - 落指进入瞄准态，摇杆中心→触点向量实时驱动弹道（拖动即改向）
 *   - 长按（>300ms）或拖出 8px = 连发，按 Weapon 冷却节拍开火
 *   - 轻点（<300ms 且位移<8px）= 单发，走 bufferedAim 预输入，方向=自动瞄准最近敌人
 * PC：WASD 移动 + 鼠标单击/长按射击（行为不变）
 */
export class InputManager {
  private keys: Set<string> = new Set();
  // 摇杆位移半径 50px——照抄 Sentry Sentaur Survivors（Apache 2.0）FloatingOnScreenStick._movementRange=50
  private readonly maxRadius = 50;
  /** 瞄准摇杆更小（枫岚：攻击虚拟摇杆调小一些） */
  private readonly aimRingRadius = 38;

  // 浮动移动摇杆（左半屏）
  private moveStick: MoveStick = {
    active: false, pending: false, touchId: null,
    originX: 0, originY: 0, dragStartX: 0, dragStartY: 0, vecX: 0, vecY: 0,
  };

  // 浮动瞄准摇杆（右半屏）
  private aimStick: AimStick = {
    active: false, touchId: null,
    originX: 0, originY: 0, curX: 0, curY: 0, startTime: 0,
    maxDisp: 0, aiming: false, firedOnce: false,
    hasDir: false, dirX: 1, dirY: 0, fadeUntil: 0,
  };

  // 最后瞄准朝向（跨触摸记忆：死区内保持上一方向 / 轻点单发兜底）
  private hasLastAim = false;
  private lastAimX = 1;
  private lastAimY = 0;

  // PC 鼠标攻击状态（单一攻击触控）
  private attack: AttackTouch = {
    active: false, touchId: -1,
    startX: 0, startY: 0, startTime: 0,
    isFiring: false, firedOnce: false,
  };

  // UI 捕获（升级/暂停/结算弹窗期间屏蔽攻击）
  private uiCapture = false;

  // 拖拽死区（超过此距离才激活移动摇杆 / 确认瞄准拖动）
  private readonly dragDeadzone = 8;
  // 瞄准摇杆死区（8~12px：死区内保持上一方向）
  private readonly aimDeadzone = 10;
  // tap 阈值（毫秒）——移动端 300ms，PC 鼠标 150ms
  private readonly tapThreshold = 300;
  private readonly mouseTapThreshold = 150;
  // 抬指淡出时长（毫秒）
  private readonly aimFadeTime = 200;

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
    this.aimStick.active = false;
    this.aimStick.aiming = false;
    this.aimStick.firedOnce = false;
    this.aimStick.touchId = null;
    this.aimStick.fadeUntil = 0;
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
    const half = platform.screenWidth() / 2;
    for (let i = 0; i < touches.length; i++) {
      const t = touches[i];
      if (this.uiCapture) continue;

      if (t.clientX < half) {
        // 左半屏 = 只登记浮动移动摇杆（拖拽才激活）。
        // 左指永不登记为攻击——根除"同一手指双重身份"导致的摇杆/攻击冲突。
        if (!this.moveStick.active && !this.moveStick.pending) {
          this.moveStick.pending = true;
          this.moveStick.touchId = t.identifier;
          this.moveStick.dragStartX = t.clientX;
          this.moveStick.dragStartY = t.clientY;
        }
      } else {
        // 右半屏 = 浮动瞄准摇杆（落点即摇杆中心），进入瞄准/连发态
        if (!this.aimStick.active) {
          this.aimStick.active = true;
          this.aimStick.touchId = t.identifier;
          this.aimStick.originX = t.clientX;
          this.aimStick.originY = t.clientY;
          this.aimStick.curX = t.clientX;
          this.aimStick.curY = t.clientY;
          this.aimStick.startTime = performance.now();
          this.aimStick.maxDisp = 0;
          this.aimStick.aiming = false;
          this.aimStick.firedOnce = false;
          this.aimStick.hasDir = false; // 落点在死区内：保持上一方向
          this.aimStick.fadeUntil = 0;
        }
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

      // 瞄准摇杆：向量 = 摇杆中心→当前触点，实时更新（根治"长按拖动不改向"）
      if (this.aimStick.active && this.aimStick.touchId === t.identifier) {
        this.aimStick.curX = t.clientX;
        this.aimStick.curY = t.clientY;
        const dx = t.clientX - this.aimStick.originX;
        const dy = t.clientY - this.aimStick.originY;
        const dist = Math.hypot(dx, dy);
        if (dist > this.aimStick.maxDisp) this.aimStick.maxDisp = dist;
        // 拖出拖拽死区 = 瞄准/连发确认（与轻点单发消歧）
        if (dist > this.dragDeadzone) {
          this.aimStick.aiming = true;
        }
        // 摇杆死区外才更新方向；死区内保持上一方向
        if (dist > this.aimDeadzone) {
          const inv = 1 / dist;
          this.aimStick.dirX = dx * inv;
          this.aimStick.dirY = dy * inv;
          this.aimStick.hasDir = true;
          this.lastAimX = this.aimStick.dirX;
          this.lastAimY = this.aimStick.dirY;
          this.hasLastAim = true;
        }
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

      // 瞄准摇杆：轻点单发 vs 结束连发
      if (this.aimStick.touchId === id && this.aimStick.active) {
        const dur = performance.now() - this.aimStick.startTime;
        // 轻点单发：<300ms 且位移<8px → 方向=落点方向（点哪打哪）
        if (
          !this.aimStick.firedOnce && !this.aimStick.aiming &&
          dur < this.tapThreshold && this.aimStick.maxDisp < this.dragDeadzone
        ) {
          this.aimStick.firedOnce = true;
        }
        // 否则正常结束连发
        this.aimStick.active = false;
        this.aimStick.aiming = false;
        this.aimStick.touchId = null;
        // 抬指 0.2s 淡出（摇杆环 + 指示线）
        this.aimStick.fadeUntil = performance.now() + this.aimFadeTime;
      }
    }
  }

  /* ========== 长按检测（update 轮询）========== */

  /** 每帧调用一次，检测长按进入连发模式 */
  public update(): void {
    // PC 鼠标长按（150ms，行为不变）
    if (this.attack.active && !this.attack.isFiring) {
      const dur = performance.now() - this.attack.startTime;
      if (dur > this.mouseTapThreshold) {
        this.attack.isFiring = true;
      }
    }
    // 右半屏长按（>300ms）= 连发；拖动改向在 handleTouchMove 已提前确认
    if (this.aimStick.active && !this.aimStick.aiming) {
      const dur = performance.now() - this.aimStick.startTime;
      if (dur > this.tapThreshold) {
        this.aimStick.aiming = true;
      }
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
   * aimX/aimY = 瞄准方向（归一化）：PC 为玩家→鼠标；右摇杆为摇杆向量（实时）。
   */
  public getAttack(playerScreen: { x: number; y: number }): AttackState | null {
    if (this.uiCapture) return null;

    // PC 鼠标（行为完全不变）
    if (this.attack.active && this.attack.touchId === -1) {
      const dx = this.attack.startX - playerScreen.x;
      const dy = this.attack.startY - playerScreen.y;
      const len = Math.hypot(dx, dy);
      if (len < 4) return null; // 鼠标太近视为无效
      const aimX = dx / len;
      const aimY = dy / len;
      // 连发中持续返回 firing=true（hold=true）
      if (this.attack.isFiring) return { firing: true, hold: true, aimX, aimY };
      // 单发（firedOnce 由 mouseup 置位，返回一次后重置）
      if (this.attack.firedOnce) {
        this.attack.firedOnce = false;
        return { firing: true, hold: false, aimX, aimY };
      }
      return { firing: false, hold: false, aimX, aimY };
    }

    // 移动端右半屏：轻点单发（方向=落点方向，枫岚：点哪打哪，不强制锁最近敌人）
    if (this.aimStick.firedOnce) {
      this.aimStick.firedOnce = false;
      // 方向 = 玩家→落点（originX/Y 是 touchstart 落点）
      const dx = this.aimStick.originX - playerScreen.x;
      const dy = this.aimStick.originY - playerScreen.y;
      const len = Math.hypot(dx, dy);
      if (len > 4) {
        const aimX = dx / len;
        const aimY = dy / len;
        // 同步 lastAim（下次无输入时兜底）
        this.lastAimX = aimX;
        this.lastAimY = aimY;
        this.hasLastAim = true;
        return { firing: true, hold: false, aimX, aimY };
      }
      // 落点太近（<4px）：用最后朝向兜底
      const d = this.aimDir(playerScreen);
      return { firing: true, hold: false, aimX: d.x, aimY: d.y };
    }

    // 右半屏瞄准/连发：aimDir 持续存在，按 Weapon 冷却节拍连射
    if (this.aimStick.active && this.aimStick.aiming) {
      const d = this.aimDir(playerScreen);
      return { firing: true, hold: true, aimX: d.x, aimY: d.y };
    }

    // firedOnce 残留（mouseup 后 attack.active=false 但 firedOnce=true）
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

  /**
   * 当前瞄准方向：摇杆向量优先；死区内保持上一方向；
   * 从未瞄准过则用「玩家→摇杆中心」引导，再兜底朝右。
   */
  private aimDir(playerScreen: { x: number; y: number }): InputVector {
    if (this.aimStick.hasDir) return { x: this.aimStick.dirX, y: this.aimStick.dirY };
    if (this.hasLastAim) return { x: this.lastAimX, y: this.lastAimY };
    const dx = this.aimStick.originX - playerScreen.x;
    const dy = this.aimStick.originY - playerScreen.y;
    const len = Math.hypot(dx, dy);
    return len > 4 ? { x: dx / len, y: dy / len } : { x: 1, y: 0 };
  }

  /** 最后瞄准朝向（轻点单发自动瞄准的兜底方向；从未瞄准过返回 null） */
  public getLastAim(): InputVector | null {
    return this.hasLastAim ? { x: this.lastAimX, y: this.lastAimY } : null;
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
    this.aimStick.active = false;
    this.aimStick.aiming = false;
    this.aimStick.firedOnce = false;
    this.aimStick.touchId = null;
    this.aimStick.fadeUntil = performance.now() + this.aimFadeTime;
  }

  /* ========== 渲染 ========== */

  /** 瞄准摇杆整体透明度（激活=1，抬指后 0.2s 淡出到 0） */
  private aimStickAlpha(): number {
    if (this.aimStick.active) return 1;
    if (this.aimStick.fadeUntil <= 0) return 0;
    const t = (this.aimStick.fadeUntil - performance.now()) / this.aimFadeTime;
    return t > 0 ? t : 0;
  }

  /** 左：移动摇杆（绿）；右：瞄准摇杆（#ff79c6 粉环+圆钮，抬指 0.2s 淡出） */
  public renderJoystick(ctx: CanvasRenderingContext2D): void {
    // 移动摇杆
    if (this.moveStick.active || this.moveStick.pending) {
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

    // 瞄准摇杆（#ff79c6 系，比移动摇杆小——枫岚要求调小）
    const alpha = this.aimStickAlpha();
    if (alpha > 0) {
      const ox = this.aimStick.originX;
      const oy = this.aimStick.originY;
      // 圆钮位置：中心→触点向量，钳制在半径内；死区内贴中心
      let kx = ox;
      let ky = oy;
      if (this.aimStick.active) {
        const dx = this.aimStick.curX - ox;
        const dy = this.aimStick.curY - oy;
        const dist = Math.hypot(dx, dy);
        const eff = Math.min(dist, this.aimRingRadius);
        if (dist > 0.001) {
          kx = ox + (dx / dist) * eff;
          ky = oy + (dy / dist) * eff;
        }
      } else if (this.aimStick.hasDir) {
        kx = ox + this.aimStick.dirX * this.aimRingRadius * 0.6;
        ky = oy + this.aimStick.dirY * this.aimRingRadius * 0.6;
      }

      ctx.save();
      // 摇杆底盘
      ctx.beginPath();
      ctx.arc(ox, oy, this.aimRingRadius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 121, 198, ${0.12 * alpha})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(255, 121, 198, ${0.35 * alpha})`;
      ctx.lineWidth = 2;
      ctx.stroke();
      // 摇杆头（小一号）
      ctx.beginPath();
      ctx.arc(kx, ky, 15, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 121, 198, ${0.5 * alpha})`;
      ctx.fill();
      ctx.restore();
    }
  }

  /**
   * 攻击方向指示器：从擦弹圈边缘发出的小箭头图标（枫岚：不要长线，刚出擦弹圈即可，线尽量短）。
   * PC：鼠标按住瞄准时常显。
   * 移动端：AimStick 拖动时显示，抬指 0.2s 淡出（fadeUntil），轻点单发也短暂显示落点方向。
   * 只画箭头本体：短柄+三角头，起点 grazeR+4，尖端 grazeR+28（短柄版）。
   */
  public renderAimIndicator(
    ctx: CanvasRenderingContext2D,
    playerScreen: { x: number; y: number },
    grazeR: number
  ): void {
    // PC 鼠标瞄准：attack.active 且 touchId === -1（鼠标）
    const isMouseAim = this.attack.active && this.attack.touchId === -1;
    // 移动端：active 或抬指淡出中（aimStickAlpha 处理 fadeUntil）
    const touchAlpha = this.aimStickAlpha();

    let dx: number, dy: number, alpha: number;
    if (isMouseAim) {
      dx = this.attack.startX - playerScreen.x;
      dy = this.attack.startY - playerScreen.y;
      alpha = 1;
    } else if (touchAlpha > 0) {
      const d = this.aimDir(playerScreen);
      dx = d.x;
      dy = d.y;
      alpha = touchAlpha;
    } else {
      return;
    }

    const len = Math.hypot(dx, dy);
    if (len < 4) return;
    const nx = dx / len;
    const ny = dy / len;

    const r0 = grazeR + 4;
    const r1 = grazeR + 28; // 短柄版：尖端 grazeR+28（原 +34，枫岚要求线尽量短）
    const ang = Math.atan2(ny, nx);
    const tipX = playerScreen.x + nx * r1;
    const tipY = playerScreen.y + ny * r1;
    const baseX = playerScreen.x + nx * r0;
    const baseY = playerScreen.y + ny * r0;

    ctx.save();
    ctx.globalAlpha = Math.min(0.5, 0.45 * alpha);
    // 短柄
    ctx.strokeStyle = '#ff79c6';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(baseX, baseY);
    ctx.lineTo(tipX - nx * 8, tipY - ny * 8);
    ctx.stroke();
    // 三角箭头
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - Math.cos(ang - 0.5) * 11, tipY - Math.sin(ang - 0.5) * 11);
    ctx.lineTo(tipX - Math.cos(ang + 0.5) * 11, tipY - Math.sin(ang + 0.5) * 11);
    ctx.closePath();
    ctx.fillStyle = '#ff79c6';
    ctx.fill();
    ctx.restore();
  }
}
