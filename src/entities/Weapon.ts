import type { WeaponConfig } from '../config/weapons.js';
import { Enemy } from './Enemy.js';
import { Player } from './Player.js';

/**
 * 武器基类
 * 定义幸存者like武器的通用行为：按冷却自动索敌并开火
 * 子类只需要实现 fire()
 */
export abstract class Weapon {
  public readonly config: WeaponConfig;
  public level = 1;
  protected cooldownTimer = 0;

  constructor(config: WeaponConfig) {
    this.config = config;
  }

  /** 更新冷却，冷却就绪时回调子类的 fire */
  public update(dt: number, player: Player, enemies: Enemy[]): void {
    this.cooldownTimer -= dt;
    if (this.cooldownTimer <= 0) {
      const fired = this.fire(player, enemies);
      if (fired) {
        this.cooldownTimer = this.config.cooldown * this.cooldownScale();
      }
    }
  }

  /** 升级时提高冷却效率，默认每级-5%冷却 */
  protected cooldownScale(): number {
    return Math.max(0.4, 1 - (this.level - 1) * 0.05);
  }

  /** 子类实现：朝指定方向发射弹道。返回 true 表示成功开火（没找到目标可不开火） */
  protected abstract fire(player: Player, enemies: Enemy[]): boolean;

  public abstract updateProjectiles(dt: number, enemies: Enemy[], onHit: (enemy: Enemy, damage: number) => void): void;
  public abstract renderProjectiles(ctx: CanvasRenderingContext2D, camX: number, camY: number): void;
}
