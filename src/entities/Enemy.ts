import type { EnemyConfig } from '../config/enemies.js';

let nextEnemyId = 1;

/**
 * 怪物实体
 * 包含基础 AI 追踪与击退力学（Knockback）
 */
export class Enemy {
  public readonly id = nextEnemyId++;
  public x: number;
  public y: number;
  public hp: number;
  public maxHp: number;
  public readonly config: EnemyConfig;

  // 击退受击冲量 (Knockback velocity)
  private knockbackVx = 0;
  private knockbackVy = 0;

  // 受击闪烁计时
  private hitFlash = 0;
  // 标识是否待回收
  public dead = false;

  constructor(config: EnemyConfig, x: number, y: number) {
    this.config = config;
    this.x = x;
    this.y = y;
    this.hp = config.hp;
    this.maxHp = config.hp;
  }

  public update(dt: number, targetX: number, targetY: number): void {
    // 1. 常规向目标移动
    const dx = targetX - this.x;
    const dy = targetY - this.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 1) {
      this.x += (dx / dist) * this.config.speed * dt;
      this.y += (dy / dist) * this.config.speed * dt;
    }

    // 2. 叠加热力击退物理
    if (this.knockbackVx !== 0 || this.knockbackVy !== 0) {
      this.x += this.knockbackVx * dt;
      this.y += this.knockbackVy * dt;
      // 快速阻尼衰减
      this.knockbackVx *= 0.82;
      this.knockbackVy *= 0.82;
      if (Math.hypot(this.knockbackVx, this.knockbackVy) < 5) {
        this.knockbackVx = 0;
        this.knockbackVy = 0;
      }
    }

    if (this.hitFlash > 0) this.hitFlash -= dt;
  }

  /**
   * 承受伤害并施加击退力
   * @param amount 伤害数值
   * @param fromX 攻击来源 X
   * @param fromY 攻击来源 Y
   * @param knockbackPower 击退强度
   */
  public takeDamage(
    amount: number,
    fromX?: number,
    fromY?: number,
    knockbackPower = 140
  ): boolean {
    this.hp -= amount;
    this.hitFlash = 0.12;

    if (fromX !== undefined && fromY !== undefined) {
      const kdx = this.x - fromX;
      const kdy = this.y - fromY;
      const klen = Math.hypot(kdx, kdy);
      if (klen > 0) {
        this.knockbackVx = (kdx / klen) * knockbackPower;
        this.knockbackVy = (kdy / klen) * knockbackPower;
      }
    }

    if (this.hp <= 0) {
      this.dead = true;
      return true;
    }
    return false;
  }

  public render(ctx: CanvasRenderingContext2D, screenX: number, screenY: number): void {
    const { radius, color, eyeColor } = this.config;

    ctx.save();
    ctx.translate(screenX, screenY);

    // 阴影
    ctx.beginPath();
    ctx.ellipse(0, radius * 0.85, radius * 0.8, radius * 0.35, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fill();

    // 身体（受击闪白）
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = this.hitFlash > 0 ? '#ffffff' : color;
    ctx.fill();

    // 眼睛
    const eyeR = radius * 0.22;
    const eyeOff = radius * 0.35;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-eyeOff, -radius * 0.15, eyeR, 0, Math.PI * 2);
    ctx.arc(eyeOff, -radius * 0.15, eyeR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = eyeColor;
    ctx.beginPath();
    ctx.arc(-eyeOff, -radius * 0.15, eyeR * 0.5, 0, Math.PI * 2);
    ctx.arc(eyeOff, -radius * 0.15, eyeR * 0.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}
