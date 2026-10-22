import type { InputVector } from '../input/InputManager.js';
import { SKINS, type SkinConfig } from '../config/skins.js';
import { SaveManager } from '../core/SaveData.js';

export class Player {
  public x = 0;
  public y = 0;
  public radius = 16;
  public speed = 240; // 基础像素/秒

  public hp = 100;
  public maxHp = 100;
  public level = 1;
  public exp = 0;
  public nextLevelExp = 10;

  // 皮肤配置
  public skin: SkinConfig;

  // 动画状态
  private facingRight = true;
  private animTimer = 0;

  // 擦弹能量（弹幕擦弹积累，满能量触发星辰爆发）
  public grazeEnergy = 0;
  /** 擦弹能量满额阈值 */
  public grazeEnergyMax = 100;
  /** 擦弹判定半径：子弹与玩家距离小于该值且未命中时计一次擦弹（52→44，枫岚：角色/擦弹圈/法球整体调小） */
  public grazeRadius = 44;
  /** 擦弹连击计数（3 秒窗口内再次擦弹则续期，受伤断连） */
  public grazeCombo = 0;
  /** 连击窗口倒计时（秒），归零断连 */
  public grazeComboTimer = 0;
  /** 是否已触发过首次擦弹（T-2 首次强化反馈用） */
  public firstGrazeShown = false;
  /** 是否已提示过首次星辰爆发（T-3 教学提示用） */
  public firstBurstShown = false;
  /** 星辰爆发无敌帧计时器（秒），> 0 时无敌 */
  public invincibleTime = 0;
  /** 受伤红闪计时器（秒），> 0 时角色闪红 */
  public hitFlashTime = 0;

  /** 是否处于无敌帧（星辰爆发护盾生效中） */
  public get invincible(): boolean {
    return this.invincibleTime > 0;
  }

  constructor(x = 0, y = 0) {
    this.x = x;
    this.y = y;

    // 读取已装备皮肤与局外天赋加成
    const save = SaveManager.getInstance().data;
    this.skin = SKINS[save.currentSkin] || SKINS.default_pink;

    // 天赋属性生效：生命上限与速度提升
    const bonusHp = save.talents.vitality * 20;
    this.maxHp = 100 + bonusHp;
    this.hp = this.maxHp;

    const bonusSpeed = save.talents.agility * 8; // 系统总纲 D2：+15/级→+8/级（拆"速度无敌化"）
    this.speed = 240 + bonusSpeed;
  }

  public update(dt: number, moveInput: InputVector): void {
    // 星辰爆发无敌帧倒计时
    if (this.invincibleTime > 0) this.invincibleTime -= dt;
    // 擦弹连击窗口倒计时（归零断连）
    if (this.grazeComboTimer > 0) {
      this.grazeComboTimer -= dt;
      if (this.grazeComboTimer <= 0) this.grazeCombo = 0;
    }

    if (moveInput.x !== 0 || moveInput.y !== 0) {
      this.x += moveInput.x * this.speed * dt;
      this.y += moveInput.y * this.speed * dt;

      if (moveInput.x > 0) this.facingRight = true;
      else if (moveInput.x < 0) this.facingRight = false;

      this.animTimer += dt * 8;
    } else {
      this.animTimer += dt * 2;
    }
  }

  public render(ctx: CanvasRenderingContext2D, screenX: number, screenY: number): void {
    ctx.save();
    ctx.translate(screenX, screenY);
    // 整体缩小（枫岚：角色调小一点，视觉更清爽）
    ctx.scale(0.85, 0.85);

    const bobbing = Math.sin(this.animTimer) * 2;

    // 星辰爆发无敌帧：半透明残影
    if (this.invincible) {
      ctx.globalAlpha = 0.55;
    }
    // 受伤红闪
    if (this.hitFlashTime > 0) {
      ctx.globalAlpha = 0.5 + Math.sin(this.hitFlashTime * 30) * 0.3;
    }

    // 阴影
    ctx.beginPath();
    ctx.ellipse(0, 14, 14, 6, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.fill();

    ctx.translate(0, bobbing);

    // 头发（受皮肤配置驱动）
    ctx.beginPath();
    ctx.arc(0, -4, 15, 0, Math.PI * 2);
    ctx.fillStyle = this.skin.hairColor;
    ctx.fill();

    // 脸部
    ctx.beginPath();
    ctx.arc(this.facingRight ? 2 : -2, -2, 11, 0, Math.PI * 2);
    ctx.fillStyle = '#ffeedd';
    ctx.fill();

    // 眼睛
    const eyeOffsetX = this.facingRight ? 4 : -4;
    ctx.beginPath();
    ctx.arc(eyeOffsetX, -2, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = this.skin.eyeColor;
    ctx.fill();
    // 眼中小白高光点（可爱化规范§5：r≈0.8px）
    ctx.beginPath();
    ctx.arc(eyeOffsetX - 0.8, -2.9, 0.8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fill();

    // 魔法长袍
    ctx.beginPath();
    ctx.moveTo(-10, 8);
    ctx.lineTo(10, 8);
    ctx.lineTo(14, 18);
    ctx.lineTo(-14, 18);
    ctx.closePath();
    ctx.fillStyle = this.skin.robeColor;
    ctx.fill();

    ctx.restore();

    // 绘制血条
    this.renderHpBar(ctx, screenX, screenY - 24);
  }

  private renderHpBar(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    const width = 36;
    const height = 4;
    const hpRatio = Math.max(0, this.hp / this.maxHp);

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(x - width / 2, y, width, height);

    ctx.fillStyle = '#ff5555';
    ctx.fillRect(x - width / 2, y, width * hpRatio, height);
    ctx.restore();
  }
}
