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
  /** 减速剩余时长（秒）——冰冻链 debuff；归零恢复原速 */
  public slowTimer = 0;
  /** 减速移速乘区（1=原速；0.75=减速 25%）——与 slowTimer 成对出现 */
  public slowMul = 1;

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
    // 减速 debuff 清零（对象池复用防幽灵状态——调研 §2.3）
    this.slowTimer = 0;
    this.slowMul = 1;
    this.isElite = false;
    this.dead = false;
    // 行为状态机清零
    this.aiTimer = 0;
    this.aiState = 0;
    this.aiDirX = 0;
    this.aiDirY = 0;
    this.wantShoot = false;
    // 渲染用瞬时速度清零（仅侧倾动画用）
    this.visVx = 0;
    this.visVy = 0;
  }

  // —— 聪明敌人行为状态机 ——
  private aiTimer = 0;   // 状态计时
  private aiState = 0;   // 子状态（dasher：0追击/1蓄力/2突刺）
  private aiDirX = 0;    // 锁定方向（突刺/环绕用）
  private aiDirY = 0;
  /** 渲染用瞬时速度（本帧位移/dt，含击退合成；仅供 bat 侧倾动画，不参与任何逻辑） */
  private visVx = 0;
  private visVy = 0;
  /** 本帧是否想发射子弹（archer），由 PlayScene 消费后清零 */
  public wantShoot = false;

  /** 生效移速：基础速度 × 减速乘区（所有行为模式统一走这里） */
  private get moveSpeed(): number {
    return this.config.speed * this.slowMul;
  }

  /**
   * 施加减速 debuff（冰冻链用）。
   * @param slowAmount 减速比例 0~1：0.25 = 减速 25%（移速 ×0.75）。
   *                   取语义是「减速掉多少」而非「剩多少」——与调研定稿「减速 25%」对齐。
   * @param duration 持续秒数（重复命中取更长时长，减速幅度取更强，不叠乘）
   */
  public applySlow(slowAmount: number, duration: number): void {
    const mul = Math.max(0, 1 - slowAmount);
    this.slowMul = this.slowTimer > 0 ? Math.min(this.slowMul, mul) : mul;
    this.slowTimer = Math.max(this.slowTimer, duration);
  }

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
    const prevX = this.x;
    const prevY = this.y;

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
          this.x += nx * this.moveSpeed * dt;
          this.y += ny * this.moveSpeed * dt;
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
    // 减速走表：归零恢复原速
    if (this.slowTimer > 0) {
      this.slowTimer -= dt;
      if (this.slowTimer <= 0) {
        this.slowTimer = 0;
        this.slowMul = 1;
      }
    }

    // 渲染用瞬时速度（本帧实际位移/dt，行为+击退合成；只动画皮不动骨相）
    if (dt > 0) {
      this.visVx = (this.x - prevX) / dt;
      this.visVy = (this.y - prevY) / dt;
    }
  }

  /**
   * 冲刺怪：接近到 260px 内 → 蓄力 0.6s（减速+闪红预警）
   * → 朝锁定方向高速突刺 0.45s → 回到追击
   */
  private updateDasher(dt: number, nx: number, ny: number, dist: number): void {
    this.aiTimer -= dt;
    if (this.aiState === 0) {
      // 追击
      this.x += nx * this.moveSpeed * dt;
      this.y += ny * this.moveSpeed * dt;
      if (dist < 260) {
        this.aiState = 1;
        this.aiTimer = 0.6;
      }
    } else if (this.aiState === 1) {
      // 蓄力：减速 creep + 闪红
      this.x += nx * this.moveSpeed * 0.25 * dt;
      this.y += ny * this.moveSpeed * 0.25 * dt;
      this.hitFlash = 0.05; // 持续闪烁预警
      if (this.aiTimer <= 0) {
        this.aiState = 2;
        this.aiTimer = 0.45;
        this.aiDirX = nx;
        this.aiDirY = ny;
      }
    } else {
      // 突刺：3.2 倍速直线冲锋
      this.x += this.aiDirX * this.moveSpeed * 3.2 * dt;
      this.y += this.aiDirY * this.moveSpeed * 3.2 * dt;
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
      this.x -= nx * this.moveSpeed * dt;
      this.y -= ny * this.moveSpeed * dt;
    } else if (dist > ideal + 40) {
      // 太远，追击
      this.x += nx * this.moveSpeed * dt;
      this.y += ny * this.moveSpeed * dt;
    } else {
      // 合适距离，左右横移走位
      const t = platform.now() / 1000 + this.id;
      this.x += Math.cos(t * 1.5) * this.moveSpeed * 0.7 * dt;
      this.y += ny * this.moveSpeed * 0.2 * dt;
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

    this.x += (tx * 0.9 + nx * radial) * this.moveSpeed * dt;
    this.y += (ty * 0.9 + ny * radial) * this.moveSpeed * dt;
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

  /* ============================================================
   * 渲染（果冻软糖 Q 萌风 · 规范：星界幸存者-怪物可爱化视觉规范）
   * 只动"画皮"：半径/碰撞/hitFlash/血条/预警圈/数值逻辑全部不动
   * ========================================================== */

  public render(ctx: CanvasRenderingContext2D, screenX: number, screenY: number): void {
    const { radius: r, color, eyeColor, behavior, id } = this.config;
    const t = platform.now() / 1000 + this.id * 0.61;

    ctx.save();
    ctx.translate(screenX, screenY);

    // 脚下阴影（浅一档 rgba(0,0,0,0.22)）
    ctx.beginPath();
    ctx.ellipse(0, r * 0.85, r * 0.8, r * 0.35, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fill();

    // T2 外扩双层光晕（垫在体后，细环不压剪影）
    // 小飞菌恒 T0：渲染层抑制全部档位装饰（含外晕），TIER_MULT 数值倍率照常
    const hideTierDecor = id === 'bat';
    if (this.tier === 2 && !this.config.isBoss && !hideTierDecor) {
      ctx.strokeStyle = 'rgba(255,201,77,0.50)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, r + 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,201,77,0.22)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r + 9, 0, Math.PI * 2);
      ctx.stroke();
    }

    // T2 体色加深已废除：体色只受 hitFlash 影响
    const bodyFill = this.hitFlash > 0 ? '#ffffff' : color;

    // 果冻呼吸 squash & stretch（史莱姆幅度最大）
    const breathe = Math.sin(t * 2.2);
    const bigSquash = id === 'slime';
    const sy = 1 + breathe * (bigSquash ? 0.06 : 0.04);
    const sx = 1 - breathe * (bigSquash ? 0.05 : 0.03);
    ctx.save();
    ctx.scale(sx, sy);

    // —— 主体形态：五怪各自剪影差异（萌脸/高光/档位装饰走公共函数）——
    if (id === 'slime') {
      this.drawSlime(ctx, r, bodyFill, eyeColor);
    } else if (id === 'bat') {
      this.drawGerm(ctx, r, bodyFill, eyeColor);
    } else if (id === 'golem') {
      this.drawGolem(ctx, r, bodyFill, eyeColor);
    } else if (id === 'dasher') {
      this.drawDasher(ctx, r, bodyFill, eyeColor);
    } else if (id === 'spitter') {
      this.drawSpitter(ctx, r, bodyFill, eyeColor);
    } else {
      // Boss 兜底：大果冻圆 + 大独眼 + 圆头触手
      this.drawBoss(ctx, r, bodyFill, eyeColor);
    }
    ctx.restore();

    // —— tier 装饰：T1 小光环+光点 / T2 小皇冠+星星（分档只靠装饰不动体色）——
    // 枫岚拍板：小飞菌（bat）恒 T0 不画装饰（量最大的速杀小怪，装饰信息价值≈0、噪点大），
    // 仅渲染层抑制，TIER_MULT 数值倍率照常生效
    if (this.tier >= 1 && !this.config.isBoss && !hideTierDecor) {
      this.drawTierDecor(ctx, r, this.tier, t);
    }

    // 蓄力预警圈（dasher 突刺前摇）
    if (behavior === 'dasher' && this.aiState === 1) {
      ctx.beginPath();
      ctx.arc(0, 0, r + 6, 0, Math.PI * 2);
      ctx.strokeStyle = '#ff5555';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#ff5555';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('!', 0, -r - 12);
    }

    // 减速 debuff 视觉：冰蓝细环（克制，不抢怪物可读性——调研红线）
    if (this.slowTimer > 0) {
      ctx.beginPath();
      ctx.arc(0, 0, r + 3, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(139, 233, 253, 0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // 头顶血条（受击后 2s 显示，高 tier 常显）
    if (this.hpBarTimer > 0 || this.tier >= 1) {
      const barW = 28;
      const barH = 3;
      const barX = -barW / 2;
      const barY = -r - 18;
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

  /* ---------- 公共绘制函数（规范§6.1） ---------- */

  /** 通用萌脸：大眼 + 双高光 + 腮红 + 嘴（规范§1.3） */
  private drawCuteFace(
    ctx: CanvasRenderingContext2D,
    r: number,
    pupilHex: string,
    mouth: 'dot' | 'smile' | 'omega',
    blush: string,
    eyeR = 0.30,
    eyeOff = 0.275
  ): void {
    const er = r * eyeR;
    const eo = r * eyeOff;
    const eyeY = -r * 0.10;
    const pupilR = er * 0.65;
    const pupilY = eyeY + r * 0.02;

    // 眼白
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-eo, eyeY, er, 0, Math.PI * 2);
    ctx.arc(eo, eyeY, er, 0, Math.PI * 2);
    ctx.fill();
    // 瞳孔（占眼白 65%，略偏下）
    ctx.fillStyle = pupilHex;
    ctx.beginPath();
    ctx.arc(-eo, pupilY, pupilR, 0, Math.PI * 2);
    ctx.arc(eo, pupilY, pupilR, 0, Math.PI * 2);
    ctx.fill();
    // 每眼 2 个高光：大高光（左上）+ 小高光（右下）
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-eo - er * 0.16, pupilY - er * 0.18, er * 0.22, 0, Math.PI * 2);
    ctx.arc(eo - er * 0.16, pupilY - er * 0.18, er * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(-eo + er * 0.20, pupilY + er * 0.18, er * 0.12, 0, Math.PI * 2);
    ctx.arc(eo + er * 0.20, pupilY + er * 0.18, er * 0.12, 0, Math.PI * 2);
    ctx.fill();
    // 腮红（眼下外侧）
    ctx.fillStyle = blush;
    ctx.beginPath();
    ctx.ellipse(-eo - er * 1.05, eyeY + er * 1.25, r * 0.16, r * 0.10, 0, 0, Math.PI * 2);
    ctx.ellipse(eo + er * 1.05, eyeY + er * 1.25, r * 0.16, r * 0.10, 0, 0, Math.PI * 2);
    ctx.fill();

    // 嘴
    ctx.strokeStyle = pupilHex;
    ctx.fillStyle = pupilHex;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    if (mouth === 'dot') {
      ctx.beginPath();
      ctx.arc(0, r * 0.42, r * 0.06, 0, Math.PI * 2);
      ctx.fill();
    } else if (mouth === 'smile') {
      ctx.beginPath();
      ctx.arc(0, r * 0.30, r * 0.13, Math.PI * 0.18, Math.PI * 0.82);
      ctx.stroke();
    } else {
      // ω 形嘴：两小段相连圆弧
      ctx.beginPath();
      ctx.moveTo(-r * 0.13, r * 0.34);
      ctx.quadraticCurveTo(-r * 0.10, r * 0.48, 0, r * 0.36);
      ctx.quadraticCurveTo(r * 0.10, r * 0.48, r * 0.13, r * 0.34);
      ctx.stroke();
    }
  }

  /** 顶部月牙高光（规范§1.1） */
  private drawCuteHighlight(ctx: CanvasRenderingContext2D, r: number): void {
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = r * 0.18;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(-r * 0.12, -r * 0.06, r * 0.52, Math.PI * 1.12, Math.PI * 1.52);
    ctx.stroke();
  }

  /** 血量档位装饰：T1 小光环+光点 / T2 小皇冠+环绕星星（规范§3，体色不加深） */
  private drawTierDecor(ctx: CanvasRenderingContext2D, r: number, tier: number, t: number): void {
    // 各剪影头顶锚点（供光环/皇冠定位，避免压血条）
    const topRatio =
      this.config.id === 'slime' ? -1.23
        : this.config.id === 'bat' ? -1.30
          : this.config.id === 'golem' ? -1.18
            : this.config.id === 'dasher' ? -1.10
              : this.config.id === 'spitter' ? -1.25
                : -1.0;
    const topY = r * topRatio;

    if (tier === 1) {
      // 头顶小光环（悬浮 + 缓慢浮动；线宽随半径缩放且 ≥1.5px，小怪不糊成实心条）
      const haloY = topY - r * 0.35 + Math.sin(t * 1.6) * 2;
      ctx.strokeStyle = '#FFE08A';
      ctx.lineWidth = Math.max(1.5, r * 0.13);
      ctx.beginPath();
      ctx.ellipse(0, haloY, r * 0.55, r * 0.22, 0, 0, Math.PI * 2);
      ctx.stroke();
      // 身侧 2 颗小光点
      ctx.fillStyle = '#FFF6D0';
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(s * r * 1.02, -r * 0.12 + Math.sin(t * 2.1 + s * 1.7) * 1.6, r * 0.12, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    // T2：小皇冠 + 环绕小星星公转
    this.drawCrown(ctx, r, topY);
    ctx.fillStyle = '#FFE08A';
    const starN = 4;
    const orbR = r * 1.28;
    for (let i = 0; i < starN; i++) {
      const a = t * 1.3 + (i * Math.PI * 2) / starN;
      this.drawStar(ctx, Math.cos(a) * orbR, Math.sin(a) * orbR, r * 0.12);
    }
  }

  /** T2 小皇冠：圆角底座 + 3 个圆头小凸（凸头加宽，小尺寸下剪影可读） */
  private drawCrown(ctx: CanvasRenderingContext2D, r: number, topY: number): void {
    const baseY = topY + r * 0.10;
    const w = r * 0.9;
    const h = r * 0.32;
    ctx.fillStyle = '#FFC94D';
    // 底座（薄带）
    ctx.beginPath();
    ctx.roundRect(-w / 2, baseY - h * 0.30, w, h * 0.30, h * 0.12);
    ctx.fill();
    // 3 个圆头小凸（圆头大于凸干，保证轮廓读得出"皇冠"）
    for (const s of [-1, 0, 1]) {
      const bx = s * w * 0.34;
      const bumpH = s === 0 ? h * 0.72 : h * 0.55;
      ctx.beginPath();
      ctx.roundRect(bx - r * 0.08, baseY - bumpH, r * 0.16, bumpH, r * 0.07);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(bx, baseY - bumpH, r * 0.13, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** 小四角星 ✦（最小绝对尺寸：对角跨度 ≥2px） */
  private drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
    const s = Math.max(size, 1.1);
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.quadraticCurveTo(s * 0.18, -s * 0.18, s, 0);
    ctx.quadraticCurveTo(s * 0.18, s * 0.18, 0, s);
    ctx.quadraticCurveTo(-s * 0.18, s * 0.18, -s, 0);
    ctx.quadraticCurveTo(-s * 0.18, -s * 0.18, 0, -s);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /* ---------- 五怪剪影（只写差异，表情/装饰走公共函数） ---------- */

  /** 粘液史莱姆：果冻布丁 + 波浪裙边 + 圆头果冻尖（规范§2.1） */
  private drawSlime(ctx: CanvasRenderingContext2D, r: number, fill: string, pupil: string): void {
    // 底部三瓣果冻波浪裙边（先画，上沿被身体盖住；中瓣略低做波浪相位）
    ctx.fillStyle = fill;
    for (const s of [-1, 0, 1]) {
      ctx.beginPath();
      ctx.arc(s * r * 0.62, r * (s === 0 ? 1.02 : 0.98), r * 0.30, 0, Math.PI * 2);
      ctx.fill();
    }
    // 果冻布丁主体
    ctx.beginPath();
    ctx.ellipse(0, r * 0.06, r * 1.06, r * 0.94, 0, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    // 腹部透亮（辅色）
    ctx.beginPath();
    ctx.ellipse(0, r * 0.42, r * 0.60, r * 0.34, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#C9F8E3';
    ctx.fill();
    // 头顶圆头小果冻尖（水滴凸起，圆头非尖角）
    ctx.fillStyle = '#9BF5D2';
    ctx.beginPath();
    ctx.moveTo(-r * 0.225, -r * 0.85);
    ctx.quadraticCurveTo(-r * 0.24, -r * 1.16, 0, -r * 1.20);
    ctx.quadraticCurveTo(r * 0.24, -r * 1.16, r * 0.225, -r * 0.85);
    ctx.closePath();
    ctx.fill();
    this.drawCuteHighlight(ctx, r);
    this.drawCuteFace(ctx, r, pupil, 'dot', 'rgba(255,150,170,0.45)');
  }

  /** 小飞菌（原 bat）：小圆菌体 + 扑扇小翅 + 1 根短鞭毛（规范§2.2） */
  private drawGerm(ctx: CanvasRenderingContext2D, r: number, fill: string, pupil: string): void {
    const flap = Math.sin(platform.now() / 160 + this.id) * 0.3;

    // 环走倾斜（相位对齐约束）：±0.15 rad 跟随瞬时速度方向 atan2(vy,vx)（含击退合成速度），
    // 不锁固定 sin 相位——被击退"弹开又晃回"时倾斜方向与实际运动一致不穿帮；
    // 倾斜符号按 id 奇偶取向（环绕方向顺/逆各半）。果冻呼吸+翼扇 160ms 各自独立节拍。
    const v = Math.hypot(this.visVx, this.visVy);
    ctx.save();
    if (v > 4) {
      const ang = Math.atan2(this.visVy, this.visVx);
      const sign = this.id % 2 === 0 ? 1 : -1;
      ctx.rotate(sign * 0.15 * Math.cos(ang));
    }
    // 两侧扑扇小翅（浅紫半透明，翼缘圆头）
    ctx.fillStyle = 'rgba(228,218,255,0.85)';
    for (const s of [-1, 1]) {
      ctx.save();
      ctx.translate(s * r * 0.70, -r * 0.12);
      ctx.rotate(s * (0.30 + flap));
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(s * r * 0.52, -r * 0.50, s * r * 0.75, -r * 0.12);
      ctx.quadraticCurveTo(s * r * 0.58, r * 0.22, 0, r * 0.24);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    // 1 根短鞭毛（身后圆头波浪线 + 末端小圆球）
    ctx.strokeStyle = '#B39DF5';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.82, r * 0.16);
    ctx.quadraticCurveTo(-r * 1.28, r * 0.42, -r * 1.32, r * 0.10);
    ctx.stroke();
    ctx.fillStyle = '#B39DF5';
    ctx.beginPath();
    ctx.arc(-r * 1.32, r * 0.10, r * 0.10, 0, Math.PI * 2);
    ctx.fill();
    // 小圆菌体
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.0, r * 0.92, 0, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    // 头顶小卷须呆毛（圆头）
    ctx.strokeStyle = fill;
    ctx.lineWidth = r * 0.14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(r * 0.06, -r * 0.86);
    ctx.quadraticCurveTo(r * 0.18, -r * 1.30, r * 0.34, -r * 1.16);
    ctx.stroke();
    this.drawCuteHighlight(ctx, r);
    // 全组最大一号萌眼
    this.drawCuteFace(ctx, r, pupil, 'dot', 'rgba(255,150,170,0.45)', 0.34, 0.29);
    ctx.restore(); // 侧倾变换收尾
  }

  /** 岩石魔像：软方砖 + 头顶双石揪揪（规范§2.3，裂纹已删） */
  private drawGolem(ctx: CanvasRenderingContext2D, r: number, fill: string, pupil: string): void {
    ctx.fillStyle = fill;
    // 头顶两块小圆石揪揪
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(s * r * 0.35, -r * 0.90, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
    }
    // 两侧小短手（半圆贴体侧，收进体缘内只露一小瓣，保住方形剪影）
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(s * r * 0.82, r * 0.10, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
    }
    // 底部 2 个小半圆脚
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(s * r * 0.40, r * 0.92, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
    // 大圆角软方砖主体（棉花方块）
    ctx.beginPath();
    ctx.roundRect(-r * 0.92, -r * 0.92, r * 1.84, r * 1.84, r * 0.42);
    ctx.fillStyle = fill;
    ctx.fill();
    // 浅色小圆斑石纹（替代裂纹）
    ctx.fillStyle = '#FFE3D6';
    ctx.beginPath();
    ctx.arc(-r * 0.42, r * 0.30, r * 0.16, 0, Math.PI * 2);
    ctx.arc(r * 0.38, -r * 0.28, r * 0.13, 0, Math.PI * 2);
    ctx.arc(r * 0.18, r * 0.52, r * 0.11, 0, Math.PI * 2);
    ctx.fill();
    this.drawCuteHighlight(ctx, r);
    this.drawCuteFace(ctx, r, pupil, 'smile', 'rgba(255,140,130,0.42)');
  }

  /** 疾影刺客：圆头小彗星 + 双飘带 + 头巾结（规范§2.4，预警圈保留） */
  private drawDasher(ctx: CanvasRenderingContext2D, r: number, fill: string, pupil: string): void {
    const dashing = this.aiState === 2;
    const stretch = dashing ? 1.3 : 1;
    ctx.save();
    // 突刺时朝锁定方向倾斜
    if (dashing && (this.aiDirX !== 0 || this.aiDirY !== 0)) {
      ctx.rotate(Math.atan2(this.aiDirY, this.aiDirX));
    }
    // 后端递减小圆收尾（圆头彗尾）
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(-r * 1.22 * stretch, 0, r * 0.30, 0, Math.PI * 2);
    ctx.arc(-r * 1.58 * stretch, 0, r * 0.18, 0, Math.PI * 2);
    ctx.fill();
    // 身后双飘带（圆角，压在彗尾之上保证可读；突刺时拉长）
    ctx.fillStyle = '#FFD1E8';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(-r * 0.30, s * r * 0.22);
      ctx.quadraticCurveTo(-r * 1.10 * stretch, s * r * 1.05, -r * 1.75 * stretch, s * r * 0.55);
      ctx.quadraticCurveTo(-r * 1.10 * stretch, s * r * 0.35, -r * 0.30, s * r * 0.62);
      ctx.closePath();
      ctx.fill();
    }
    // 圆头小彗星主体
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.18, r * 0.90, 0, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    // 头顶小头巾结（双圆 + 中心小圆）
    ctx.fillStyle = '#FFD1E8';
    ctx.beginPath();
    ctx.arc(-r * 0.18, -r * 0.86, r * 0.22, 0, Math.PI * 2);
    ctx.arc(r * 0.18, -r * 0.86, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -r * 0.80, r * 0.12, 0, Math.PI * 2);
    ctx.fill();
    this.drawCuteHighlight(ctx, r);
    this.drawCuteFace(ctx, r, pupil, 'omega', 'rgba(255,120,150,0.40)');
    // 2 短眉微凶萌（圆头短线）
    ctx.strokeStyle = pupil;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * r * 0.16, -r * 0.48);
      ctx.lineTo(s * r * 0.42, -r * 0.40);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** 毒液射手：小胖梨 + 三瓣花苞喷口 + 气泡斑（规范§2.5） */
  private drawSpitter(ctx: CanvasRenderingContext2D, r: number, fill: string, pupil: string): void {
    // 顶部小圆凸
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(0, -r * 0.82, r * 0.35, 0, Math.PI * 2);
    ctx.fill();
    // 头顶三瓣小花苞喷口
    ctx.fillStyle = '#9ADF4A';
    for (const a of [-0.85, 0, 0.85]) {
      ctx.save();
      ctx.translate(0, -r * 1.02);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.arc(0, -r * 0.16, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // 小胖梨主体
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.02, r * 0.94, 0, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    // 气泡圆斑
    ctx.fillStyle = 'rgba(255,255,255,0.30)';
    ctx.beginPath();
    ctx.arc(-r * 0.42, r * 0.30, r * 0.15, 0, Math.PI * 2);
    ctx.arc(r * 0.36, r * 0.42, r * 0.12, 0, Math.PI * 2);
    ctx.arc(r * 0.52, -r * 0.10, r * 0.13, 0, Math.PI * 2);
    ctx.fill();
    // 肚部浅斑（辅色）
    ctx.fillStyle = '#E8FBC8';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.40, r * 0.34, r * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
    this.drawCuteHighlight(ctx, r);
    this.drawCuteFace(ctx, r, pupil, 'dot', 'rgba(255,150,170,0.42)');
  }

  /* ---------- Boss 兜底（规范§4：大果冻圆 + 大独眼 + 圆头触手） ---------- */

  private drawBoss(ctx: CanvasRenderingContext2D, r: number, fill: string, pupil: string): void {
    // 3 根圆头触手（对称下垂小扇形，末端小圆球）
    ctx.fillStyle = fill;
    for (const a of [-0.62, 0, 0.62]) {
      const bx = Math.sin(a) * r * 0.75;
      const by = r * 0.70;
      const tx = Math.sin(a) * r * 1.35;
      const ty = r * 1.55;
      ctx.strokeStyle = fill;
      ctx.lineWidth = r * 0.16;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.quadraticCurveTo(Math.sin(a) * r * 1.15, r * 1.15, tx, ty);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(tx, ty, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
    }

    // 各 Boss 圆头化识别物
    this.drawBossMark(ctx, r);

    // 大果冻圆主体
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    this.drawCuteHighlight(ctx, r);

    // 大独眼（眼白 65% 瞳 + 双高光）
    const eyeR = r * 0.34;
    const eyeY = -r * 0.08;
    const pupilR = eyeR * 0.65;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, eyeY, eyeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pupil;
    ctx.beginPath();
    ctx.arc(0, eyeY + r * 0.02, pupilR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-eyeR * 0.22, eyeY - eyeR * 0.24, eyeR * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(eyeR * 0.26, eyeY + eyeR * 0.22, eyeR * 0.12, 0, Math.PI * 2);
    ctx.fill();
    // 双腮红
    ctx.fillStyle = 'rgba(255,150,170,0.45)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.52, r * 0.30, r * 0.16, r * 0.10, 0, 0, Math.PI * 2);
    ctx.ellipse(r * 0.52, r * 0.30, r * 0.16, r * 0.10, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  /** 六 Boss 各 1 个圆头化识别物（规范§4） */
  private drawBossMark(ctx: CanvasRenderingContext2D, r: number): void {
    const id = this.config.id;
    if (id === 'boss_witch') {
      // 圆角小魔女帽
      ctx.fillStyle = '#8E6FE0';
      ctx.beginPath();
      ctx.roundRect(-r * 0.72, -r * 1.02, r * 1.44, r * 0.18, r * 0.09);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-r * 0.42, -r * 0.98);
      ctx.quadraticCurveTo(-r * 0.10, -r * 1.72, r * 0.12, -r * 1.48);
      ctx.quadraticCurveTo(r * 0.28, -r * 1.30, r * 0.42, -r * 0.98);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FFE08A';
      ctx.beginPath();
      ctx.arc(r * 0.10, -r * 1.44, r * 0.09, 0, Math.PI * 2);
      ctx.fill();
    } else if (id === 'boss_inferno') {
      // 头顶 3 滴圆头小火苗
      ctx.fillStyle = '#FFD166';
      for (const s of [-1, 0, 1]) {
        const fx = s * r * 0.36;
        const fh = s === 0 ? r * 0.62 : r * 0.46;
        ctx.beginPath();
        ctx.moveTo(fx - r * 0.16, -r * 0.88);
        ctx.quadraticCurveTo(fx - r * 0.14, -r * 0.88 - fh, fx, -r * 0.88 - fh);
        ctx.quadraticCurveTo(fx + r * 0.14, -r * 0.88 - fh, fx + r * 0.16, -r * 0.88);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.arc(fx, -r * 0.88 - fh + r * 0.12, r * 0.11, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (id === 'boss_thorn') {
      // 头顶 2 片圆叶
      ctx.fillStyle = '#A8F0B8';
      for (const s of [-1, 1]) {
        ctx.save();
        ctx.translate(s * r * 0.30, -r * 0.98);
        ctx.rotate(s * 0.55);
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.22, r * 0.16, r * 0.30, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else if (id === 'boss_frost') {
      // 两只圆角小冰翅 + 身周雪点
      ctx.fillStyle = 'rgba(201,238,253,0.9)';
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(s * r * 0.98, -r * 0.10, r * 0.28, r * 0.48, s * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (const [dx, dy] of [[-1.35, -0.75], [1.35, -0.75], [-1.5, 0.35], [1.5, 0.35]] as const) {
        ctx.beginPath();
        ctx.arc(dx * r, dy * r, r * 0.08, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (id === 'boss_titan') {
      // 圆头小闪电呆毛 + 双肩圆石护肩
      ctx.fillStyle = '#FFE066';
      ctx.beginPath();
      ctx.moveTo(-r * 0.10, -r * 0.96);
      ctx.quadraticCurveTo(r * 0.18, -r * 1.30, r * 0.02, -r * 1.52);
      ctx.quadraticCurveTo(r * 0.32, -r * 1.22, r * 0.16, -r * 0.96);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#F0C64D';
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(s * r * 0.92, -r * 0.42, r * 0.26, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (id === 'boss_void') {
      // 身侧一圈椭圆小星环
      ctx.strokeStyle = 'rgba(232,213,255,0.85)';
      ctx.lineWidth = r * 0.07;
      ctx.beginPath();
      ctx.ellipse(0, r * 0.10, r * 1.32, r * 0.42, -0.28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#E8D5FF';
      for (const s of [-1, 1]) {
        this.drawStar(ctx, s * r * 1.28, r * 0.10 - s * r * 0.30, r * 0.14);
      }
    }
  }
}
