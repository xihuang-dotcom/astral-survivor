import type { EnemyConfig } from '../config/enemies.js';
import { TIER_MULT } from '../config/enemies.js';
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

  /** 血量档位：0 普通 / 1 精英 / 2 精锐（装饰特征区分，见 render） */
  public tier = 0;
  /** 本体伤害（含 tier 加成，触碰伤害消费此值而非 config.damage） */
  public contactDamage = 0;
  /** 击杀经验（含 tier 加成） */
  public expReward = 0;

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
   * @param tier 血量档位（0/1/2），Boss 恒为 0（有自己的数值）
   */
  public reset(config: EnemyConfig, x: number, y: number, tier = 0): void {
    this.id = Enemy._nextId++;
    this.config = config;
    this.x = x;
    this.y = y;
    this.tier = config.isBoss ? 0 : tier;
    const m = TIER_MULT[this.tier] ?? TIER_MULT[0];
    this.hp = Math.round(config.hp * m.hp);
    this.maxHp = this.hp;
    this.contactDamage = Math.round(config.damage * m.damage);
    this.expReward = Math.round(config.expDrop * m.exp);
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
    const { radius, color, eyeColor, behavior, id } = this.config;

    ctx.save();
    ctx.translate(screenX, screenY);

    // 阴影
    ctx.beginPath();
    ctx.ellipse(0, radius * 0.85, radius * 0.8, radius * 0.35, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fill();

    const bodyFill = this.hitFlash > 0 ? '#ffffff' : this.tier === 2 ? this.darken(color, 0.75) : color;

    // —— 主体形态：按怪种区分剪影（细菌/蝠翼/岩块/梭形/胶囊）——
    if (id === 'slime') {
      this.drawBacterium(ctx, radius, bodyFill, eyeColor);
    } else if (id === 'bat') {
      this.drawBat(ctx, radius, bodyFill, eyeColor);
    } else if (id === 'golem') {
      this.drawGolem(ctx, radius, bodyFill, eyeColor);
    } else if (id === 'dasher') {
      this.drawDasher(ctx, radius, bodyFill, eyeColor);
    } else if (id === 'spitter') {
      this.drawSpitter(ctx, radius, bodyFill, eyeColor);
    } else {
      // Boss 兜底：大圆 + 独眼
      this.drawBoss(ctx, radius, bodyFill, eyeColor);
    }

    // —— tier 装饰：光环/角/王冠（区分血量档位，不靠大小）——
    if (this.tier >= 1 && !this.config.isBoss) {
      // T1/T2：金色光环
      ctx.beginPath();
      ctx.arc(0, 0, radius + 5, 0, Math.PI * 2);
      ctx.strokeStyle = this.tier === 2 ? 'rgba(255, 200, 60, 0.85)' : 'rgba(255, 215, 0, 0.55)';
      ctx.lineWidth = this.tier === 2 ? 3 : 2;
      ctx.stroke();
      // 小角（两只）
      ctx.fillStyle = this.tier === 2 ? '#c084fc' : '#e2b342';
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(s * radius * 0.45, -radius * 0.75);
        ctx.lineTo(s * radius * 0.7, -radius * 1.35);
        ctx.lineTo(s * radius * 0.2, -radius * 0.85);
        ctx.closePath();
        ctx.fill();
      }
    }
    if (this.tier === 2 && !this.config.isBoss) {
      // T2：双层外环 + 荆棘王冠
      ctx.beginPath();
      ctx.arc(0, 0, radius + 9, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 120, 40, 0.4)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#f97362';
      for (let i = -2; i <= 2; i++) {
        const a = -Math.PI / 2 + i * 0.38;
        const bx = Math.cos(a) * radius * 0.72;
        const by = Math.sin(a) * radius * 0.72 - radius * 0.35;
        ctx.beginPath();
        ctx.moveTo(bx - 3, by + 3);
        ctx.lineTo(bx, by - 7);
        ctx.lineTo(bx + 3, by + 3);
        ctx.closePath();
        ctx.fill();
      }
    }

    // 蓄力预警圈（dasher 突刺前摇）
    if (behavior === 'dasher' && this.aiState === 1) {
      ctx.beginPath();
      ctx.arc(0, 0, radius + 6, 0, Math.PI * 2);
      ctx.strokeStyle = '#ff5555';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#ff5555';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('!', 0, -radius - 12);
    }

    // 头顶血条（受击后 2s 显示，高 tier 常显）
    if (this.hpBarTimer > 0 || this.tier >= 1) {
      const barW = 28;
      const barH = 3;
      const barX = -barW / 2;
      const barY = -radius - 18;
      const ratio = Math.max(0, Math.min(1, this.hp / this.maxHp));
      // 底框
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
      // 填充
      ctx.fillStyle = this.tier === 2 ? '#f97362' : this.tier === 1 ? '#f1c40f' : '#ff5555';
      ctx.fillRect(barX, barY, barW * ratio, barH);
    }

    ctx.restore();
  }

  /** 孢子细菌：胶囊体 + 荚膜 + 拟核斑点 + 鞭毛（与圆形金币/菱形宝石拉开形态差） */
  private drawBacterium(ctx: CanvasRenderingContext2D, r: number, fill: string, eye: string): void {
    const wob = Math.sin(platform.now() / 300 + this.id) * 0.12;
    // 荚膜（半透明外膜）
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.3, r * 1.05, wob, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(110, 231, 183, 0.18)';
    ctx.fill();
    // 鞭毛 ×2
    ctx.strokeStyle = fill;
    ctx.lineWidth = 2;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(-r * 0.9, s * r * 0.35);
      ctx.quadraticCurveTo(-r * 1.7, s * r * 0.7 + wob * 12, -r * 2.1, s * r * 0.15 + wob * 18);
      ctx.stroke();
    }
    // 胶囊体
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.15, r * 0.88, wob, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = 'rgba(6, 95, 70, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // 拟核斑点
    ctx.fillStyle = 'rgba(6, 95, 70, 0.45)';
    ctx.beginPath();
    ctx.arc(-r * 0.3, r * 0.15, r * 0.22, 0, Math.PI * 2);
    ctx.arc(r * 0.25, -r * 0.2, r * 0.16, 0, Math.PI * 2);
    ctx.arc(r * 0.1, r * 0.32, r * 0.12, 0, Math.PI * 2);
    ctx.fill();
    // 单核眼
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, -r * 0.1, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = eye;
    ctx.beginPath();
    ctx.arc(r * 0.06, -r * 0.1, r * 0.15, 0, Math.PI * 2);
    ctx.fill();
  }

  /** 蝙蝠：三角翼 + 圆身 */
  private drawBat(ctx: CanvasRenderingContext2D, r: number, fill: string, eye: string): void {
    const flap = Math.sin(platform.now() / 160 + this.id) * 0.35;
    ctx.fillStyle = this.hitFlash > 0 ? '#ffffff' : this.darken(fill, 0.8);
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * r * 0.3, 0);
      ctx.lineTo(s * r * 2.1, -r * (0.6 + flap));
      ctx.lineTo(s * r * 1.6, r * 0.5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = 'rgba(76, 29, 149, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // 耳朵
    ctx.fillStyle = fill;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * r * 0.35, -r * 0.75);
      ctx.lineTo(s * r * 0.55, -r * 1.35);
      ctx.lineTo(s * r * 0.1, -r * 0.85);
      ctx.closePath();
      ctx.fill();
    }
    this.drawEyes(ctx, r, eye);
  }

  /** 岩石魔像：方甲壳 + 裂纹 */
  private drawGolem(ctx: CanvasRenderingContext2D, r: number, fill: string, eye: string): void {
    ctx.beginPath();
    const rr = r * 0.25;
    ctx.roundRect(-r * 0.95, -r * 0.95, r * 1.9, r * 1.9, rr);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = 'rgba(153, 27, 27, 0.55)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // 裂纹
    ctx.strokeStyle = 'rgba(120, 30, 30, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-r * 0.5, -r * 0.7);
    ctx.lineTo(-r * 0.15, -r * 0.2);
    ctx.lineTo(-r * 0.45, r * 0.35);
    ctx.moveTo(r * 0.35, -r * 0.55);
    ctx.lineTo(r * 0.55, r * 0.1);
    ctx.stroke();
    this.drawEyes(ctx, r, eye);
  }

  /** 疾影刺客：尖头梭形 */
  private drawDasher(ctx: CanvasRenderingContext2D, r: number, fill: string, eye: string): void {
    ctx.beginPath();
    ctx.moveTo(r * 1.45, 0);
    ctx.quadraticCurveTo(r * 0.3, -r * 1.15, -r * 1.1, -r * 0.5);
    ctx.quadraticCurveTo(-r * 1.35, 0, -r * 1.1, r * 0.5);
    ctx.quadraticCurveTo(r * 0.3, r * 1.15, r * 1.45, 0);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = 'rgba(131, 24, 67, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    this.drawEyes(ctx, r * 0.85, eye);
  }

  /** 毒液射手：胶囊体 + 喷口突起 */
  private drawSpitter(ctx: CanvasRenderingContext2D, r: number, fill: string, eye: string): void {
    // 喷口
    ctx.beginPath();
    ctx.moveTo(r * 1.3, -r * 0.28);
    ctx.lineTo(r * 1.95, -r * 0.12);
    ctx.lineTo(r * 1.95, r * 0.12);
    ctx.lineTo(r * 1.3, r * 0.28);
    ctx.closePath();
    ctx.fillStyle = this.darken(fill, 0.7);
    ctx.fill();
    // 胶囊体
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.1, r * 0.9, 0, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = 'rgba(54, 83, 20, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // 毒囊斑
    ctx.fillStyle = 'rgba(54, 83, 20, 0.35)';
    ctx.beginPath();
    ctx.arc(-r * 0.35, r * 0.25, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
    this.drawEyes(ctx, r * 0.9, eye);
  }

  /** Boss 兜底形态：大圆 + 独眼 + 环纹 */
  private drawBoss(ctx: CanvasRenderingContext2D, r: number, fill: string, eye: string): void {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0,0,0,0.2)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // 独眼
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, -r * 0.08, r * 0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = eye;
    ctx.beginPath();
    ctx.arc(0, -r * 0.08, r * 0.17, 0, Math.PI * 2);
    ctx.fill();
    // 三根触须
    ctx.strokeStyle = fill;
    ctx.lineWidth = 3;
    for (const a of [-0.7, 0, 0.7]) {
      ctx.beginPath();
      ctx.moveTo(Math.cos(a + Math.PI / 2) * r * 0.8, Math.sin(a + Math.PI / 2) * r * 0.8 + r * 0.3);
      ctx.quadraticCurveTo(Math.cos(a) * r * 1.4, r * 1.25, Math.cos(a) * r * 1.55, r * 1.7);
      ctx.stroke();
    }
  }

  /** 通用双眼 */
  private drawEyes(ctx: CanvasRenderingContext2D, r: number, eyeColor: string): void {
    const eyeR = r * 0.22;
    const eyeOff = r * 0.35;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-eyeOff, -r * 0.15, eyeR, 0, Math.PI * 2);
    ctx.arc(eyeOff, -r * 0.15, eyeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = eyeColor;
    ctx.beginPath();
    ctx.arc(-eyeOff, -r * 0.15, eyeR * 0.5, 0, Math.PI * 2);
    ctx.arc(eyeOff, -r * 0.15, eyeR * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  /** 颜色加深（T2 体色区分用） */
  private darken(hex: string, mul: number): string {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex);
    if (!m) return hex;
    const n = parseInt(m[1], 16);
    const r = Math.round(((n >> 16) & 255) * mul);
    const g = Math.round(((n >> 8) & 255) * mul);
    const b = Math.round((n & 255) * mul);
    return `rgb(${r},${g},${b})`;
  }
}
