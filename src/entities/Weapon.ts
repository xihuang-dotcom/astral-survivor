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

  constructor(config: WeaponConfig, manual = false) {
    this.config = config;
    this.manual = manual;
  }

  /**
   * @param fireNow 单击补枪：为 true 时忽略冷却强制开火一次（由 consumeClickShot 驱动），
   *                仅对 manual 武器生效；开火成功后照常重置冷却。
   */
  public update(dt: number, player: Player, enemies: Enemy[], aimDir: AimDir = null, fireNow = false): void {
    // A1：冷却常时走表——先减 dt，再判 manual 早退。
    // 否则无输入时整个 return，cooldownTimer 冻结，手感上"按了也放不出炮"。
    this.cooldownTimer -= dt;
    // 手动武器：没有瞄准输入就不开火（A2 例外：fireNow 强制开火时跳过此早退）
    if (this.manual && !aimDir && !fireNow) return;
    if (fireNow || this.cooldownTimer <= 0) {
      const fired = this.fire(player, enemies, aimDir);
      if (fired) {
        this.cooldownTimer = this.config.cooldown * this.cooldownScale();
      }
    }
  }

  protected cooldownScale(): number {
    return Math.max(0.35, 1 - (this.level - 1) * 0.08);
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
