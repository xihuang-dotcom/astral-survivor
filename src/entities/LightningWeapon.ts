import { Weapon, type AimDir } from './Weapon.js';
import { Enemy } from './Enemy.js';
import { Player } from './Player.js';
import { WEAPON_TYPES } from '../config/weapons.js';

interface LightningBolt {
  targetX: number;
  targetY: number;
  life: number;
  maxLife: number;
}

/**
 * 天罚神雷
 * 周期性在敌人头顶召唤垂直劈下的贯穿雷击，造成小范围 AOE 伤害
 */
export class LightningWeapon extends Weapon {
  private activeBolts: LightningBolt[] = [];

  constructor() {
    super(WEAPON_TYPES.thunderStrike);
  }

  protected fire(_player: Player, enemies: Enemy[], _aimDir: AimDir): boolean {
    const aliveEnemies = enemies.filter((e) => !e.dead);
    if (aliveEnemies.length === 0) return false;

    // 随机选取 1~2 个敌人（N5：Fisher-Yates 无偏洗牌）
    const strikeCount = Math.min(aliveEnemies.length, 1 + Math.floor((this.level - 1) / 2));
    const shuffled = [...aliveEnemies];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    for (let i = 0; i < strikeCount; i++) {
      const target = shuffled[i];
      this.activeBolts.push({
        targetX: target.x,
        targetY: target.y,
        life: 0.25,
        maxLife: 0.25,
      });
    }
    return true;
  }

  public updateProjectiles(
    dt: number,
    enemies: Enemy[],
    onHit: (enemy: Enemy, damage: number, fromX?: number, fromY?: number) => void
  ): void {
    for (let i = this.activeBolts.length - 1; i >= 0; i--) {
      const bolt = this.activeBolts[i];
      // 刚触发的一帧造成伤害
      if (bolt.life === bolt.maxLife) {
        const aoeRadius = 55 + this.level * 5;
        const dmg = this.config.damage + (this.level - 1) * 3;
        for (const e of enemies) {
          if (e.dead) continue;
          const d = Math.hypot(e.x - bolt.targetX, e.y - bolt.targetY);
          if (d <= aoeRadius) {
            onHit(e, dmg, bolt.targetX, bolt.targetY);
          }
        }
      }

      bolt.life -= dt;
      if (bolt.life <= 0) {
        this.activeBolts.splice(i, 1);
      }
    }
  }

  public renderProjectiles(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    if (this.activeBolts.length === 0) return;

    ctx.save();
    for (const bolt of this.activeBolts) {
      const sx = bolt.targetX - camX;
      const sy = bolt.targetY - camY;
      const alpha = Math.max(0, bolt.life / bolt.maxLife);

      // 地面雷击光环
      ctx.beginPath();
      ctx.arc(sx, sy, 45, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(241, 250, 140, ${alpha * 0.35})`;
      ctx.fill();

      // 闪电天光射线（折线）
      ctx.beginPath();
      ctx.moveTo(sx + (Math.random() - 0.5) * 10, -50);
      ctx.lineTo(sx + (Math.random() - 0.5) * 20, sy * 0.4);
      ctx.lineTo(sx + (Math.random() - 0.5) * 20, sy * 0.7);
      ctx.lineTo(sx, sy);

      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.strokeStyle = `rgba(241, 250, 140, ${alpha * 0.7})`;
      ctx.lineWidth = 8;
      ctx.stroke();
    }
    ctx.restore();
  }
}
