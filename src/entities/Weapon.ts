import type { WeaponConfig } from '../config/weapons.js';
import { Enemy } from './Enemy.js';
import { Player } from './Player.js';
import type { InputVector } from '../input/InputManager.js';

/** 命中反馈旁路参数（工程对齐 E5：飞刃 knockback=0 / 冰链冰晶粒子） */
export interface HitFx {
  /** 击退力度；0 = 无击退（飞刃）；缺省 = 默认 160 */
  knockbackPower?: number;
  /** 命中粒子颜色（缺省 #f1fa8c） */
  particleColor?: string;
  /** 命中粒子数量（缺省 5） */
  particleCount?: number;
  /** 命中粒子速度（缺省 90） */
  particleSpeed?: number;
}

export type OnHitCallback = (
  enemy: Enemy,
  damage: number,
  fromX?: number,
  fromY?: number,
  fx?: HitFx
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
  /** 伤害强化累计（每次【伤害强化】+N，独立于攻速/连发） */
  public damageBonus = 0;
  /** 连发强化累计（每次【连发强化】+1 发，独立于伤害/攻速） */
  public countBonus = 0;
  /** 攻速强化累计（每次【攻速强化】+1，每级冷却 ×0.88） */
  public speedBonus = 0;
  /** 皮肤弹道配色覆盖（null=用武器默认色）——PlayScene 按玩家皮肤注入 */
  public bulletTint: string | null = null;
  protected cooldownTimer = 0;
  /** 手动武器需要瞄准输入才开火 */
  public readonly manual: boolean;
  /** 单击预输入：冷却未就绪时缓存的一发（含开火方向），冷却到了立即补射 */
  private bufferedAim: AimDir = null;

  constructor(config: WeaponConfig, manual = false) {
    this.config = config;
    this.manual = manual;
  }

  /** 生效弹道色：皮肤覆盖优先，无覆盖用武器默认色 */
  protected get bulletColor(): string {
    return this.bulletTint ?? this.config.color;
  }

  /** 弹道色的 "r,g,b" 字符串（供 rgba() 组透明度用） */
  protected get bulletRGB(): string {
    const hex = this.bulletColor.replace('#', '');
    const n = parseInt(hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex, 16);
    return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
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
    // 攻速只由【攻速强化】驱动（每级 ×0.88），下限由 MIN_COOLDOWN 绝对值兜底。
    // 升级选项已拆分为 伤害/攻速/连发 三类独立强化（枫岚：不要捆绑大锅烩）。
    return Math.max(0, Math.pow(0.88, this.speedBonus));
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
