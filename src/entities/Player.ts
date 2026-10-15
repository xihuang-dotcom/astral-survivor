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

  // 翻滚闪避（抄《土豆兄弟》：突进 + 无敌帧 + 冷却）
  public dodgeCooldown = 0;
  public readonly dodgeCooldownMax = 2.0;
  public dodgeTime = 0;
  public readonly dodgeDuration = 0.35;
  public dodgeDirX = 1;
  public dodgeDirY = 0;
  private readonly dodgeSpeed = 620;

  /** 是否处于无敌帧（翻滚中） */
  public get invincible(): boolean {
    return this.dodgeTime > 0;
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

    const bonusSpeed = save.talents.agility * 15;
    this.speed = 240 + bonusSpeed;
  }

  public update(dt: number, moveInput: InputVector): void {
    if (this.dodgeCooldown > 0) this.dodgeCooldown -= dt;

    // 翻滚中：沿翻滚方向高速突进，无视移动输入
    if (this.dodgeTime > 0) {
      this.dodgeTime -= dt;
      this.x += this.dodgeDirX * this.dodgeSpeed * dt;
      this.y += this.dodgeDirY * this.dodgeSpeed * dt;
      this.animTimer += dt * 16;
      return;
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

  /**
   * 尝试翻滚。冷却中或已在翻滚则返回 false。
   * @param dirX/dirY 翻滚方向（通常取当前移动方向）
   */
  public tryDodge(dirX: number, dirY: number): boolean {
    if (this.dodgeCooldown > 0 || this.dodgeTime > 0) return false;
    const len = Math.hypot(dirX, dirY);
    if (len < 0.01) {
      // 原地翻滚：朝面向方向
      dirX = this.facingRight ? 1 : -1;
      dirY = 0;
    } else {
      dirX /= len;
      dirY /= len;
    }
    this.dodgeDirX = dirX;
    this.dodgeDirY = dirY;
    this.dodgeTime = this.dodgeDuration;
    this.dodgeCooldown = this.dodgeCooldownMax;
    return true;
  }

  public render(ctx: CanvasRenderingContext2D, screenX: number, screenY: number): void {
    ctx.save();
    ctx.translate(screenX, screenY);

    const bobbing = Math.sin(this.animTimer) * 2;

    // 翻滚无敌帧：半透明残影
    if (this.invincible) {
      ctx.globalAlpha = 0.55;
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

    // 翻滚冷却指示（冷却中画灰色小环）
    if (this.dodgeCooldown > 0 && !this.invincible) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(screenX, screenY + 22, 5, 0, Math.PI * 2 * (1 - this.dodgeCooldown / this.dodgeCooldownMax));
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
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
