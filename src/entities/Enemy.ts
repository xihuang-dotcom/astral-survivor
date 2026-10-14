import type { EnemyConfig } from '../config/enemies.js';

let nextEnemyId = 1;

/**
 * 怪物实体
 * AI 极简：朝玩家直线移动（幸存者like经典行为）
 */
export class Enemy {
  public readonly id = nextEnemyId++;
  public x: number;
  public y: number;
  public hp: number;
  public readonly config: EnemyConfig;

  // 受击闪烁计时
  private hitFlash = 0;
  // 标识是否待回收（对象池复用的关键）
  public dead = false;

  constructor(config: EnemyConfig, x: number, y: number) {
    this.config = config;
    this.x = x;
    this.y = y;
    this.hp = config.hp;
  }

  public update(dt: number, targetX: number, targetY: number): void {
    // 朝目标直线移动
    const dx = targetX - this.x;
    const dy = targetY - this.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 1) {
      this.x += (dx / dist) * this.config.speed * dt;
      this.y += (dy / dist) * this.config.speed * dt;
    }

    if (this.hitFlash > 0) this.hitFlash -= dt;
  }

  /** 承受伤害，返回是否死亡 */
  public takeDamage(amount: number): boolean {
    this.hp -= amount;
    this.hitFlash = 0.1;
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

    // 身体（受击时闪白）
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = this.hitFlash > 0 ? '#ffffff' : color;
    ctx.fill();

    // 双眼，自带角色感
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
