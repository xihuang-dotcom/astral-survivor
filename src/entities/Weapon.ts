import type { WeaponConfig } from '../config/weapons.js';
import { Enemy } from './Enemy.js';
import { Player } from './Player.js';
import type { InputVector } from '../input/InputManager.js';

export type OnHitCallback = (
  enemy: Enemy,
  damage: number,
  fromX?: number,
  fromY?: number
) => void;

/** 瞄准方向：手动武器开火用；null 表示没有开火输入 */
export type AimDir = InputVector | null;

/**
 * 武器抽象基类
 * manual=true 的武器（魔法飞弹）只在有瞄准输入时开火，朝瞄准方向发射；
 * manual=false 的武器（星辰法球、天罚神雷）是被动/自动索敌，保持原行为。
 */
export abstract class Weapon {
  public readonly config: WeaponConfig;
  public level = 1;
  protected cooldownTimer = 0;
  /** 手动武器需要瞄准输入才开火 */
  public readonly manual: boolean;
  /** 单击预输入：冷却未就绪时缓存的一发（含开火方向），冷却到了立即补射 */
  private bufferedAim: AimDir = null;

  constructor(config: WeaponConfig, manual = false) {
    this.config = config;
    this.manual = manual;
  }

  /**
   * @param tapShot 单击预输入：为 true 时登记一发待射（含方向）。
   *                冷却就绪 → 当帧立即开火；冷却未就绪 → 排队至冷却结束后补射（最多缓存 1 发）。
   *                无论哪种情况都重置冷却——**绝不绕过冷却**，杜绝长按/连点疯狂输出。
   *                长按连射不走此参数：由 aimDir 持续存在驱动，严格按冷却节拍开火。
   */
  public update(dt: number, player: Player, enemies: Enemy[], aimDir: AimDir = null, tapShot = false): void {
    // A1：冷却常时走表——先减 dt，再判 manual 早退。
    // 否则无输入时整个 return，cooldownTimer 冻结，手感上"按了也放不出炮"。
    this.cooldownTimer -= dt;

    // 单击预输入：登记一发待射（覆盖旧缓存，最多 1 发）
    if (tapShot && aimDir) this.bufferedAim = aimDir;

    // 手动武器：既无瞄准输入又无预输入缓存 → 不开火（冷却继续走表）
    if (this.manual && !aimDir && !this.bufferedAim) return;

    // 开火门槛只看冷却——长按=冷却节拍连射，单击=就绪即发/未就绪排队
    if (this.cooldownTimer <= 0) {
      // 自动武器恒可开火；手动武器需要瞄准输入或预输入缓存
      const wantFire = !this.manual || aimDir !== null || this.bufferedAim !== null;
      if (!wantFire) return;
      // 开火方向：优先当前瞄准，其次预输入缓存
      const fireAim = aimDir ?? this.bufferedAim;
      const fired = this.fire(player, enemies, fireAim);
      if (fired) {
        // 绝对下限 0.2s（枫岚拍板"后期快速开火也没啥"）——按秒数兜底，换初档基准也不会漂
        this.cooldownTimer = Math.max(Weapon.MIN_COOLDOWN, this.config.cooldown * this.cooldownScale());
        this.bufferedAim = null; // 预输入消费掉
      }
    }
  }

  /** 冷却绝对下限（秒） */
  public static readonly MIN_COOLDOWN = 0.2;

  protected cooldownScale(): number {
    // 方案一：局内升级加攻速。每级 -8%（枫岚："攻速升级后加的多一些"），实际下限由 MIN_COOLDOWN 绝对值兜底（0.2s）。
    // 将来方案三演进：天赋树加的是初档基础值，此成长曲线不动。
    return Math.max(0, 1 - (this.level - 1) * 0.08);
  }

  protected abstract fire(player: Player, enemies: Enemy[], aimDir: AimDir): boolean;

  public abstract updateProjectiles(
    dt: number,
    enemies: Enemy[],
    onHit: OnHitCallback
  ): void;

  public abstract renderProjectiles(
    ctx: CanvasRenderingContext2D,
    camX: number,
    camY: number
  ): void;
}
