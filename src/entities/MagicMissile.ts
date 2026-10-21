import { Weapon, type AimDir } from './Weapon.js';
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
 * 魔法飞弹（手动瞄准武器）
 * 推住右摇杆 / 按住鼠标左键才开火，朝瞄准方向扇形发射。
 * 无瞄准输入时不开火——这就是操作量与挑战性的来源。
 */
export class MagicMissile extends Weapon {
  private projectiles: Projectile[] = [];

  constructor() {
    super(WEAPON_TYPES.magicMissile, true);
  }

  protected fire(player: Player, _enemies: Enemy[], aimDir: AimDir): boolean {
    if (!aimDir) return false;

    // 连发数（基础 1 + 连发强化每级 +1），伤害随伤害强化累加
    const count = this.config.projectileCount + this.countBonus;
    const dmg = this.config.damage + this.damageBonus;
    const baseAngle = Math.atan2(aimDir.y, aimDir.x);

    // 连发=同向平行多发（垂直微错开列队），不是斜向散射——枫岚：斜着飞调方向就没意义
    const perpX = Math.cos(baseAngle + Math.PI / 2);
    const perpY = Math.sin(baseAngle + Math.PI / 2);
    for (let i = 0; i < count; i++) {
      const offset = (i - (count - 1) / 2) * 11;
      this.projectiles.push({
        x: player.x + perpX * offset,
        y: player.y + perpY * offset,
        vx: Math.cos(baseAngle) * this.config.projectileSpeed,
        vy: Math.sin(baseAngle) * this.config.projectileSpeed,
        life: 1.5,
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
