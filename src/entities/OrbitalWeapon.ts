import { Weapon, type AimDir } from './Weapon.js';
import { Enemy } from './Enemy.js';
import { Player } from './Player.js';
import { WEAPON_TYPES } from '../config/weapons.js';

interface SphereHitRecord {
  /** 剩余受击冷却（秒），每帧随 dt 递减——P1-4/M7：与武器 cooldownTimer 同一 dt 体系，
   * 不再用 platform.now() 墙钟（墙钟与逻辑帧脱钩，掉帧/切后台回来会漂移） */
  remain: number;
}

/**
 * 星辰法球
 * 360 度环绕玩家旋转的近战护身符，对贴脸敌人造成连续击退与伤害
 */
export class OrbitalWeapon extends Weapon {
  private currentAngle = 0;
  // 记录每个怪的受击冷却，防止同一法球一帧内判定几十次
  private hitCooldowns: Map<number, SphereHitRecord> = new Map();

  // 外部提供的玩家坐标引用（每帧由外部更新，不再信 window）
  public playerRef: { x: number; y: number } | null = null;

  constructor() {
    super(WEAPON_TYPES.orbitalSpheres);
  }

  protected fire(_player: Player, _enemies: Enemy[], _aimDir: AimDir): boolean {
    return true;
  }

  public override update(dt: number, _player: Player, _enemies: Enemy[]): void {
    // 匀速旋转
    this.currentAngle += this.config.projectileSpeed * dt;
    if (this.currentAngle > Math.PI * 2) {
      this.currentAngle -= Math.PI * 2;
    }
  }

  public updateProjectiles(
    dt: number,
    enemies: Enemy[],
    onHit: (enemy: Enemy, damage: number, fromX?: number, fromY?: number) => void
  ): void {
    if (!this.playerRef) return;

    const count = this.config.projectileCount + Math.floor((this.level - 1) / 2);
    const radius = this.config.range + (this.level - 1) * 6;
    const hitCd = this.config.hitCooldown ?? 0.35;
    const sphereRadius = 8;
    const px = this.playerRef.x;
    const py = this.playerRef.y;

    // 受击冷却随 dt 递减；归零即删（死亡怪的记录同样会在 0.35s 内自然过期，
    // 不再需要每帧扫描 enemies 对照清理——P1-4 统一节拍后顺带消掉那次 O(n·m) 扫描）
    for (const [id, rec] of this.hitCooldowns) {
      rec.remain -= dt;
      if (rec.remain <= 0) this.hitCooldowns.delete(id);
    }

    // 检测每个法球对怪物的碰撞
    for (let i = 0; i < count; i++) {
      const angle = this.currentAngle + (i / count) * Math.PI * 2;
      const sphereX = px + Math.cos(angle) * radius;
      const sphereY = py + Math.sin(angle) * radius;

      for (const e of enemies) {
        if (e.dead) continue;
        const d = Math.hypot(e.x - sphereX, e.y - sphereY);
        if (d < e.config.radius + sphereRadius) {
          if (!this.hitCooldowns.has(e.id)) {
            this.hitCooldowns.set(e.id, { remain: hitCd });
            const dmg = this.config.damage + Math.floor(this.level * 0.8);
            onHit(e, dmg, sphereX, sphereY);
          }
        }
      }
    }
  }

  public renderProjectiles(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    if (!this.playerRef) return;

    const count = this.config.projectileCount + Math.floor((this.level - 1) / 2);
    const radius = this.config.range + (this.level - 1) * 6;
    const sphereRadius = 8;
    const px = this.playerRef.x;
    const py = this.playerRef.y;

    ctx.save();
    for (let i = 0; i < count; i++) {
      const angle = this.currentAngle + (i / count) * Math.PI * 2;
      const sx = px + Math.cos(angle) * radius - camX;
      const sy = py + Math.sin(angle) * radius - camY;

      // 拖尾光环
      ctx.beginPath();
      ctx.arc(sx, sy, sphereRadius * 1.8, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(139, 233, 253, 0.25)';
      ctx.fill();

      // 核心高光球
      ctx.beginPath();
      ctx.arc(sx, sy, sphereRadius, 0, Math.PI * 2);
      ctx.fillStyle = this.config.color;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(sx, sy, sphereRadius * 0.45, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }
    ctx.restore();
  }
}
