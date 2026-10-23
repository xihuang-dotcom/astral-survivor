import { Weapon, type AimDir } from './Weapon.js';
import { Enemy } from './Enemy.js';
import { Player } from './Player.js';
import { WEAPON_TYPES } from '../config/weapons.js';

interface BladeHitRecord {
  /** 剩余受击冷却（秒），每帧随 dt 递减（同 OrbitalWeapon 的 dt 节拍体系） */
  remain: number;
}

/**
 * 旋转飞刃（OrbitalWeapon 变体）
 * 2 刃环绕玩家旋转，**穿透**——刃是持续接触判定，按 hitCooldown 节拍打伤害，不销毁。
 * 与星辰法球区分（注释定稿）：
 * - 飞刃半径更远（70 vs 法球 62）
 * - 穿透节拍 hitCooldown 0.4s（法球 0.35s），刃常驻切割而非一次性弹
 * - **无击退**（onHit 不传 fromX/fromY，走 takeDamage 无击退分支）——法球是击退贴脸
 * - 视觉更克制：细长菱形刃，不画拖尾光环
 */
export class BladeCircle extends Weapon {
  private currentAngle = 0;
  // 记录每个怪的受击冷却，防止同一刃一帧内判定多次
  private hitCooldowns: Map<number, BladeHitRecord> = new Map();

  // 外部提供的玩家坐标引用（每帧由外部更新，同 OrbitalWeapon）
  public playerRef: { x: number; y: number } | null = null;

  constructor() {
    super(WEAPON_TYPES.bladeCircle);
  }

  /** 当前刃数（基础 2 + 连发强化每级 +1） */
  public get bladeCount(): number {
    return this.config.projectileCount + this.countBonus;
  }

  /** 生效角速度（rad/s）：基础 × 1.15^speedBonus——攻速强化卡映射为角速提升 */
  public get angularSpeed(): number {
    return this.config.projectileSpeed * Math.pow(1.15, this.speedBonus);
  }

  protected fire(_player: Player, _enemies: Enemy[], _aimDir: AimDir): boolean {
    return true;
  }

  public override update(dt: number, _player: Player, _enemies: Enemy[]): void {
    // 匀速旋转（角速度随攻速强化提升）
    this.currentAngle += this.angularSpeed * dt;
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

    const count = this.bladeCount;
    const radius = this.config.range;
    const hitCd = this.config.hitCooldown ?? 0.4;
    const bladeRadius = 8;
    const px = this.playerRef.x;
    const py = this.playerRef.y;

    // 受击冷却随 dt 递减；归零即删（同 OrbitalWeapon）
    for (const [id, rec] of this.hitCooldowns) {
      rec.remain -= dt;
      if (rec.remain <= 0) this.hitCooldowns.delete(id);
    }

    for (let i = 0; i < count; i++) {
      const angle = this.currentAngle + (i / count) * Math.PI * 2;
      const bladeX = px + Math.cos(angle) * radius;
      const bladeY = py + Math.sin(angle) * radius;

      for (const e of enemies) {
        if (e.dead) continue;
        const d = Math.hypot(e.x - bladeX, e.y - bladeY);
        if (d < e.config.radius + bladeRadius) {
          if (!this.hitCooldowns.has(e.id)) {
            this.hitCooldowns.set(e.id, { remain: hitCd });
            const dmg = this.config.damage + this.damageBonus;
            // 无击退：不传 fromX/fromY（takeDamage 跳过击退分支）
            onHit(e, dmg);
          }
        }
      }
    }
  }

  public renderProjectiles(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    if (!this.playerRef) return;

    const count = this.bladeCount;
    const radius = this.config.range;
    const px = this.playerRef.x;
    const py = this.playerRef.y;

    ctx.save();
    for (let i = 0; i < count; i++) {
      const angle = this.currentAngle + (i / count) * Math.PI * 2;
      const sx = px + Math.cos(angle) * radius - camX;
      const sy = py + Math.sin(angle) * radius - camY;

      // 细长菱形刃，沿切线方向（视觉红线：轨迹克制，不画大拖尾）
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(angle + Math.PI / 2);

      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(0, 3.2);
      ctx.lineTo(-8, 0);
      ctx.lineTo(0, -3.2);
      ctx.closePath();
      ctx.fillStyle = this.bulletColor;
      ctx.fill();

      // 白芯高光
      ctx.beginPath();
      ctx.moveTo(5, 0);
      ctx.lineTo(0, 1.4);
      ctx.lineTo(-3, 0);
      ctx.lineTo(0, -1.4);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.fill();

      ctx.restore();
    }
    ctx.restore();
  }
}
