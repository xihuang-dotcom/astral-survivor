import { Weapon, type AimDir, type HitFx } from './Weapon.js';
import { Enemy } from './Enemy.js';
import { Player } from './Player.js';
import { WEAPON_TYPES } from '../config/weapons.js';

/** 角速度上限（定稿 §4.2：再快视觉糊成圆环 = 红线）。旋钮：7.0 → 6.0 */
const ANGULAR_SPEED_CAP = 7.0;
/** speedBonus → 角速度增量（rad/s/级），不走 cooldownScale（定稿 §4.3 特例） */
const ANGULAR_SPEED_PER_BONUS = 0.3;
/** 无击退（定稿：与法球的核心差异——怪留环内反复切割） */
const HIT_FX: HitFx = { knockbackPower: 0 };

interface BladeHitRecord {
  /** 剩余受击冷却（秒），每帧随 dt 递减（同 OrbitalWeapon 的 dt 节拍体系） */
  remain: number;
}

/**
 * 旋转飞刃 spinningBlade（OrbitalWeapon 变体，数值定稿 2026-10-24 §4）
 * 2 刃环绕玩家旋转，**无限穿透**——线段碰撞不消耗、不击退，
 * 唯一限制 = 每目标 hitCooldown 节拍。
 * 与星辰法球区分（定稿 §1.1）：
 * - 法球=击退贴脸（防御安全垫）；飞刃=无击退持续切割（进攻绞肉环）
 * - 飞刃半径 78 > 法球 62，判定体为 30×5px 切线线段（比圆点更稳）
 * - speedBonus 映射为角速度 +0.3 rad/s（cap 7.0），不走 cooldownScale
 */
export class SpinningBladeWeapon extends Weapon {
  private currentAngle = 0;
  // 记录每个怪的受击冷却，防止同一刃一帧内判定多次
  private hitCooldowns: Map<number, BladeHitRecord> = new Map();

  // 外部提供的玩家坐标引用（每帧由外部更新，同 OrbitalWeapon）
  public playerRef: { x: number; y: number } | null = null;

  constructor() {
    super(WEAPON_TYPES.spinningBlade);
  }

  /** 当前刃数（config.projectileCount + countBonus，连发强化 → 刃数+1） */
  public get bladeCount(): number {
    return this.config.projectileCount + this.countBonus;
  }

  /** 生效角速度（rad/s）：基础 + 0.3×speedBonus，cap 7.0 */
  public get angularSpeed(): number {
    const base = this.config.angularSpeed ?? this.config.projectileSpeed;
    return Math.min(ANGULAR_SPEED_CAP, base + ANGULAR_SPEED_PER_BONUS * this.speedBonus);
  }

  /** 是否已到角速度上限（升级卡 statLine 显示「已达上限」用） */
  public get angularSpeedCapped(): boolean {
    return this.angularSpeed >= ANGULAR_SPEED_CAP - 1e-9;
  }

  protected fire(_player: Player, _enemies: Enemy[], _aimDir: AimDir): boolean {
    return true;
  }

  public override update(dt: number, _player: Player, _enemies: Enemy[]): void {
    // 匀速旋转（角速度随转速强化提升，cap 7.0）
    this.currentAngle += this.angularSpeed * dt;
    if (this.currentAngle > Math.PI * 2) {
      this.currentAngle -= Math.PI * 2;
    }
  }

  public updateProjectiles(
    dt: number,
    enemies: Enemy[],
    onHit: (enemy: Enemy, damage: number, fromX?: number, fromY?: number, fx?: HitFx) => void
  ): void {
    if (!this.playerRef) return;

    const count = this.bladeCount;
    const radius = this.config.range;
    const hitCd = this.config.hitCooldown ?? 0.35;
    // 线段判定：长 bladeLength、宽 bladeWidth（定稿 30×5），沿切线方向扫过环带
    const halfLen = (this.config.bladeLength ?? 30) / 2;
    const halfWid = (this.config.bladeWidth ?? 5) / 2;
    const px = this.playerRef.x;
    const py = this.playerRef.y;

    // 受击冷却随 dt 递减；归零即删（同 OrbitalWeapon）
    for (const [id, rec] of this.hitCooldowns) {
      rec.remain -= dt;
      if (rec.remain <= 0) this.hitCooldowns.delete(id);
    }

    for (let i = 0; i < count; i++) {
      const angle = this.currentAngle + (i / count) * Math.PI * 2;
      const cx = px + Math.cos(angle) * radius;
      const cy = py + Math.sin(angle) * radius;
      // 切线方向（刃的朝向）
      const heading = angle + Math.PI / 2;
      const tx = Math.cos(heading);
      const ty = Math.sin(heading);
      // 线段两端点
      const ax = cx - tx * halfLen;
      const ay = cy - ty * halfLen;
      const bx = cx + tx * halfLen;
      const by = cy + ty * halfLen;

      for (const e of enemies) {
        if (e.dead) continue;
        const d = distToSegment(e.x, e.y, ax, ay, bx, by);
        if (d < e.config.radius + halfWid) {
          if (!this.hitCooldowns.has(e.id)) {
            this.hitCooldowns.set(e.id, { remain: hitCd });
            const dmg = this.config.damage + this.damageBonus;
            // 无击退：knockbackPower=0（工程对齐 E5 旁路参数）
            onHit(e, dmg, cx, cy, HIT_FX);
          }
        }
      }
    }
  }

  public renderProjectiles(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    if (!this.playerRef) return;

    const count = this.bladeCount;
    const radius = this.config.range;
    const halfLen = (this.config.bladeLength ?? 30) / 2;
    const halfWid = (this.config.bladeWidth ?? 5) / 2;
    const px = this.playerRef.x;
    const py = this.playerRef.y;

    ctx.save();
    for (let i = 0; i < count; i++) {
      const angle = this.currentAngle + (i / count) * Math.PI * 2;
      const sx = px + Math.cos(angle) * radius - camX;
      const sy = py + Math.sin(angle) * radius - camY;

      // 刃身：切线方向长条（定稿 30×5px，不透明度 0.85，拖尾 ≤0.5）
      // 颜色跟皮肤弹道 tint（bulletColor，team-lead 确认保持现状）；无 tint 时回退 config #ffb86c
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(angle + Math.PI / 2);

      // 克制拖尾（≤0.5）
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = this.bulletColor;
      ctx.fillRect(-halfLen - 4, -halfWid * 0.7, halfLen * 2 + 8, halfWid * 1.4);
      ctx.globalAlpha = 0.85;

      // 刃身主体（两端收尖的长条）
      ctx.beginPath();
      ctx.moveTo(halfLen, 0);
      ctx.lineTo(halfLen * 0.55, halfWid);
      ctx.lineTo(-halfLen * 0.55, halfWid);
      ctx.lineTo(-halfLen, 0);
      ctx.lineTo(-halfLen * 0.55, -halfWid);
      ctx.lineTo(halfLen * 0.55, -halfWid);
      ctx.closePath();
      ctx.fillStyle = this.bulletColor;
      ctx.fill();

      // 白芯高光
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-halfLen * 0.35, -halfWid * 0.28, halfLen * 0.9, halfWid * 0.56);

      ctx.restore();
    }
    ctx.restore();
  }
}

/** 点到线段距离（线段命中判定用） */
function distToSegment(
  px: number, py: number,
  ax: number, ay: number,
  bx: number, by: number
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * abx + (py - ay) * aby) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
}
