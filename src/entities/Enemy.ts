import type { EnemyConfig } from '../config/enemies.js';

export class Enemy {
  /** 对象池复用时递增的 id（无需自增生成器） */
  private static _nextId = 1;

  public id = 0;
  public x = 0;
  public y = 0;
  public hp = 0;
  public maxHp = 0;
  public config!: EnemyConfig;

  public knockbackVx = 0;
  public knockbackVy = 0;
  public hitFlash = 0;
  public dead = false;

  /**
   * 对象池复用时必须调用 reset() 彻底初始化
   * @param config 怪物配置
   * @param x 出生 X 世界坐标
   * @param y 出生 Y 世界坐标
   */
  public reset(config: EnemyConfig, x: number, y: number): void {
    this.id = Enemy._nextId++;
    this.config = config;
    this.x = x;
    this.y = y;
    this.hp = config.hp;
    this.maxHp = config.hp;
    this.knockbackVx = 0;
    this.knockbackVy = 0;
    this.hitFlash = 0;
    this.dead = false;
  }

  public update(dt: number, targetX: number, targetY: number): void {
    // AI：直线追踪目标
    const dx = targetX - this.x;
    const dy = targetY - this.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 1) {
      this.x += (dx / dist) * this.config.speed * dt;
      this.y += (dy / dist) * this.config.speed * dt;
    }

    // 击退物理动量
    if (this.knockbackVx !== 0 || this.knockbackVy !== 0) {
      this.x += this.knockbackVx * dt;
      this.y += this.knockbackVy * dt;
      this.knockbackVx *= 0.82;
      this.knockbackVy *= 0.82;
      if (Math.abs(this.knockbackVx) < 3 && Math.abs(this.knockbackVy) < 3) {
        this.knockbackVx = 0;
        this.knockbackVy = 0;
      }
    }

    if (this.hitFlash > 0) this.hitFlash -= dt;
  }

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

    // 主体（受击闪白）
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
