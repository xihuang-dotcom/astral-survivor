import type { EnemyConfig } from '../config/enemies.js';
import { platform } from '../platform/Platform.js';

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
  /** 精英变体标记（金色描边、常显血条） */
  public isElite = false;
  /** 血条显示计时器（受击后 2s 内显示） */
  public hpBarTimer = 0;
  /** 身体擦弹防刷冷却（每敌人独立 0.4s 节拍，步骤1 提前引入） */
  public bodyGrazeCd = 0;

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
    this.hpBarTimer = 0;
    this.bodyGrazeCd = 0;
    this.isElite = false;
    this.dead = false;
    // 行为状态机清零
    this.aiTimer = 0;
    this.aiState = 0;
    this.aiDirX = 0;
    this.aiDirY = 0;
    this.wantShoot = false;
  }

  // —— 聪明敌人行为状态机 ——
  private aiTimer = 0;   // 状态计时
  private aiState = 0;   // 子状态（dasher：0追击/1蓄力/2突刺）
  private aiDirX = 0;    // 锁定方向（突刺/环绕用）
  private aiDirY = 0;
  /** 本帧是否想发射子弹（archer），由 PlayScene 消费后清零 */
  public wantShoot = false;

  /** 射手怪锁定的射击方向（wantShoot 为 true 时有效） */
  public get shootDir(): { x: number; y: number } {
    return { x: this.aiDirX, y: this.aiDirY };
  }

  public update(dt: number, targetX: number, targetY: number): void {
    const behavior = this.config.behavior || 'chase';
    const dx = targetX - this.x;
    const dy = targetY - this.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = dx / dist;
    const ny = dy / dist;

    switch (behavior) {
      case 'dasher':
        this.updateDasher(dt, nx, ny, dist);
        break;
      case 'archer':
        this.updateArcher(dt, nx, ny, dist);
        break;
      case 'orbiter':
        this.updateOrbiter(dt, nx, ny, dist);
        break;
      case 'chase':
      default:
        if (dist > 1) {
          this.x += nx * this.config.speed * dt;
          this.y += ny * this.config.speed * dt;
        }
        break;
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
    if (this.hpBarTimer > 0) this.hpBarTimer -= dt;
    if (this.bodyGrazeCd > 0) this.bodyGrazeCd -= dt;
  }

  /**
   * 冲刺怪：接近到 260px 内 → 蓄力 0.6s（减速+闪红预警）
   * → 朝锁定方向高速突刺 0.45s → 回到追击
   */
  private updateDasher(dt: number, nx: number, ny: number, dist: number): void {
    this.aiTimer -= dt;
    if (this.aiState === 0) {
      // 追击
      this.x += nx * this.config.speed * dt;
      this.y += ny * this.config.speed * dt;
      if (dist < 260) {
        this.aiState = 1;
        this.aiTimer = 0.6;
      }
    } else if (this.aiState === 1) {
      // 蓄力：减速 creep + 闪红
      this.x += nx * this.config.speed * 0.25 * dt;
      this.y += ny * this.config.speed * 0.25 * dt;
      this.hitFlash = 0.05; // 持续闪烁预警
      if (this.aiTimer <= 0) {
        this.aiState = 2;
        this.aiTimer = 0.45;
        this.aiDirX = nx;
        this.aiDirY = ny;
      }
    } else {
      // 突刺：3.2 倍速直线冲锋
      this.x += this.aiDirX * this.config.speed * 3.2 * dt;
      this.y += this.aiDirY * this.config.speed * 3.2 * dt;
      if (this.aiTimer <= 0) {
        this.aiState = 0;
        this.aiTimer = 1.2; // 突刺后短暂硬直
      }
    }
  }

  /**
   * 射手怪：保持 280~340px 距离，太近后退、太远追击，
   * 每 2.2s 发射一颗毒液弹（通过 wantShoot 通知场景生成）。
   */
  private updateArcher(dt: number, nx: number, ny: number, dist: number): void {
    const ideal = 310;
    if (dist < ideal - 40) {
      // 太近，后退拉开
      this.x -= nx * this.config.speed * dt;
      this.y -= ny * this.config.speed * dt;
    } else if (dist > ideal + 40) {
      // 太远，追击
      this.x += nx * this.config.speed * dt;
      this.y += ny * this.config.speed * dt;
    } else {
      // 合适距离，左右横移走位
      const t = platform.now() / 1000 + this.id;
      this.x += Math.cos(t * 1.5) * this.config.speed * 0.7 * dt;
      this.y += ny * this.config.speed * 0.2 * dt;
    }

    this.aiTimer -= dt;
    if (this.aiTimer <= 0 && dist < 520) {
      this.aiTimer = 2.2;
      this.aiDirX = nx;
      this.aiDirY = ny;
      this.wantShoot = true;
    }
  }

  /**
   * 环绕怪：绕玩家做圆周游走，半径 150px，找机会贴脸。
   * 环绕方向按 id 奇偶决定，顺/逆时针都有。
   */
  private updateOrbiter(dt: number, nx: number, ny: number, dist: number): void {
    const dirSign = this.id % 2 === 0 ? 1 : -1;
    // 切向向量（法线旋转90度）
    const tx = -ny * dirSign;
    const ty = nx * dirSign;
    const targetR = 150;
    // 径向修正：太远靠近、太近拉开
    const radial = dist > targetR + 20 ? 0.6 : dist < targetR - 20 ? -0.6 : 0;

    this.x += (tx * 0.9 + nx * radial) * this.config.speed * dt;
    this.y += (ty * 0.9 + ny * radial) * this.config.speed * dt;
  }

  public takeDamage(
    amount: number,
    fromX?: number,
    fromY?: number,
    knockbackPower = 140
  ): boolean {
    this.hp -= amount;
    this.hitFlash = 0.12;
    this.hpBarTimer = 2; // 受击后显示血条 2s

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

    // 蓄力预警圈（dasher 突刺前摇）
    if (this.config.behavior === 'dasher' && this.aiState === 1) {
      ctx.beginPath();
      ctx.arc(0, 0, radius + 6, 0, Math.PI * 2);
      ctx.strokeStyle = '#ff5555';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#ff5555';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('!', 0, -radius - 8);
    }

    // 头顶血条（受击后 2s 显示，精英常显）
    if (this.hpBarTimer > 0 || this.isElite) {
      const barW = 28;
      const barH = 3;
      const barX = -barW / 2;
      const barY = -radius - 10;
      const ratio = Math.max(0, Math.min(1, this.hp / this.maxHp));
      // 底框
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
      // 填充
      ctx.fillStyle = this.isElite ? '#f1c40f' : '#ff5555';
      ctx.fillRect(barX, barY, barW * ratio, barH);
    }

    ctx.restore();
  }
}
