import type { WeaponConfig } from '../config/weapons.js';
import { Enemy } from './Enemy.js';
import { Player } from './Player.js';

export type OnHitCallback = (
  enemy: Enemy,
  damage: number,
  fromX?: number,
  fromY?: number
) => void;

/**
 * 武器抽象基类
 */
export abstract class Weapon {
  public readonly config: WeaponConfig;
  public level = 1;
  protected cooldownTimer = 0;

  constructor(config: WeaponConfig) {
    this.config = config;
  }

  public update(dt: number, player: Player, enemies: Enemy[]): void {
    this.cooldownTimer -= dt;
    if (this.cooldownTimer <= 0) {
      const fired = this.fire(player, enemies);
      if (fired) {
        this.cooldownTimer = this.config.cooldown * this.cooldownScale();
      }
    }
  }

  protected cooldownScale(): number {
    return Math.max(0.35, 1 - (this.level - 1) * 0.08);
  }

  protected abstract fire(player: Player, enemies: Enemy[]): boolean;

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
