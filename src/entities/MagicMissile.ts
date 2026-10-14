import { Weapon } from './Weapon.js';
import { Enemy } from './Enemy.js';
import { Player } from './Player.js';
import { WEAPON_TYPES } from '../config/weapons.js';

interface Projectile {
  x: number;
  y: number;
  vx: number;   // 速度向量
  vy: number;
  life: number; // 剩余存在时间（秒）
  damage: number;
  radius: number;
}

/**
 * 魔法飞弹
 * 幸存者like经典武器：自动追踪最近的敌人，发射追踪光弹
 */
export class MagicMissile extends Weapon {
  private projectiles: Projectile[] = [];

  constructor() {
    super(WEAPON_TYPES.magicMissile);
  }

  protected fire(player: Player, enemies: Enemy[]): boolean {
    if (enemies.length === 0) return false;

    // 找射程内最近的敌人
    let nearest: Enemy | null = null;
    let minDist = this.config.range;
    for (const e of enemies) {
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      if (d < minDist) {
        minDist = d;
        nearest = e;
      }
    }
    if (!nearest) return false;

    // 朝目标发射（多少弹 = 基础数 + 升级加成）
    const count = this.config.projectileCount + Math.floor((this.level - 1) / 2);
    // 伤害随等级提升
    const dmg = this.config.damage + (this.level - 1);

    for (let i = 0; i < count; i++) {
      const spread = count > 1 ? (i / (count - 1) - 0.5) * 0.6 : 0;
      const baseAngle = Math.atan2(nearest.y - player.y, nearest.x - player.x);
      const angle = baseAngle + spread;
      this.projectiles.push({
        x: player.x,
        y: player.y,
        vx: Math.cos(angle) * this.config.projectileSpeed,
        vy: Math.sin(angle) * this.config.projectileSpeed,
        life: 1.2 + minDist / this.config.projectileSpeed, // 保证至少能飞到位
        damage: dmg,
        radius: 6,
      });
    }
    return true;
  }

  public updateProjectiles(
    dt: number,
    enemies: Enemy[],
    onHit: (enemy: Enemy, damage: number, fromX?: number, fromY?: number) => void
  ): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;

      let hit = false;
      // 跟所有活着的敌人做圆形碰撞
      for (const e of enemies) {
        if (e.dead) continue;
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d < e.config.radius + p.radius) {
          onHit(e, p.damage, p.x, p.y);
          hit = true;
          break;
        }
      }

      if (hit || p.life <= 0) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  public renderProjectiles(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    ctx.save();
    for (const p of this.projectiles) {
      const sx = p.x - camX;
      const sy = p.y - camY;

      // 发辉光弹丸
      const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, p.radius * 2.2);
      grad.addColorStop(0, this.config.color);
      grad.addColorStop(1, 'rgba(244,114,182,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sx, sy, p.radius * 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(sx, sy, p.radius * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
