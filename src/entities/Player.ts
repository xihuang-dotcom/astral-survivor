import type { InputVector } from '../input/InputManager.js';
import { SKINS, type SkinConfig } from '../config/skins.js';
import { SaveManager } from '../core/SaveData.js';
import type { AssetManager } from '../core/AssetManager.js';

export class Player {
  /** 皮肤 id → 位图键（stand/walk 两张）。不同角色用不同底名，变体用后缀 */
  private static readonly SKIN_SPRITE_KEY: Record<string, string> = {
    default_pink: 'player',           // player_stand / player_walk（粉发见习生）
    dark_witch: 'player',             // 同角色变体走 suffix
    azure_valkyrie: 'player',
    violet_mage: 'player_violet',     // 独立角色：紫发星辉魔女
    frost_saint: 'player_frost',      // 独立角色：银发霜雪圣女
  };
  /** 变体后缀（同角色换色系）；独立角色不需要后缀 */
  private static readonly SKIN_SPRITE_SUFFIX: Record<string, string> = {
    default_pink: '',
    dark_witch: '_dark',
    azure_valkyrie: '_azure',
    violet_mage: '',
    frost_saint: '',
  };

  public x = 0;
  public y = 0;
  public radius = 16;
  public speed = 240; // 基础像素/秒

  public hp = 100;
  public maxHp = 100;
  public level = 1;
  public exp = 0;
  public nextLevelExp = 5; // D方案：10 → 5（首次升级 ~7s）

  /** 美术资产引用（PlayScene 装配），用于 Q 版位图小人渲染 */
  public assets: AssetManager | null = null;

  // 皮肤配置
  public skin: SkinConfig;

  // 动画状态
  private facingRight = true;
  private animTimer = 0;
  /** 当前帧移动分量（渲染层判断走/站帧切换用） */
  private moveX = 0;
  private moveY = 0;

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

  // —— 被动升级卡状态（调研定稿 2026-10-23 §3.2 首批被动卡×3）——
  /** 荆棘甲层数（封顶 3）——接触反伤用 */
  public thornsLayers = 0;
  /** 星辰智慧层数（封顶 3）——经验加成用 */
  public expBonusLayers = 0;
  /** 不灭誓约：持有且未使用（复活触发后清 false） */
  public reviveReady = false;
  /** 不灭誓约：本局已触发过（硬编码每局 1 次，触发后不再进升级池） */
  public reviveUsed = false;

  /** 荆棘反伤系数：接触伤害 × thornsRate 反给该怪。
   *  1 层 25%，每多 1 层 +10%（2 层 35%、3 层 45%）—— TODO(design): 待数值定稿确认 */
  public get thornsRate(): number {
    return this.thornsLayers <= 0 ? 0 : 0.25 + 0.1 * (this.thornsLayers - 1);
  }

  /** 经验加成乘区：入账 ×(1 + expBonus)。+15%/层 —— TODO(design): 待数值定稿确认 */
  public get expBonus(): number {
    return 0.15 * this.expBonusLayers;
  }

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
      this.moveX = moveInput.x;
      this.moveY = moveInput.y;
      this.x += moveInput.x * this.speed * dt;
      this.y += moveInput.y * this.speed * dt;

      if (moveInput.x > 0) this.facingRight = true;
      else if (moveInput.x < 0) this.facingRight = false;

      this.animTimer += dt * 8;
    } else {
      this.moveX = 0;
      this.moveY = 0;
      this.animTimer += dt * 2;
    }
  }

  public render(ctx: CanvasRenderingContext2D, screenX: number, screenY: number): void {
    // 主角形象 A：优先 Q 版位图小人（按皮肤选变体），失败回退矢量
    // 皮肤变体键：default_pink→原图 / dark_witch→_dark / azure_valkyrie→_azure
    // 变体图加载失败 → 回退默认位图（不回退矢量，避免换肤把人换成矢量小人）
    const base = Player.SKIN_SPRITE_KEY[this.skin.id] ?? 'player';
    const suffix = Player.SKIN_SPRITE_SUFFIX[this.skin.id] ?? '';
    const standKey = `${base}_stand${suffix}`;
    const walkKey = `${base}_walk${suffix}`;
    // 变体/独立角色图加载失败 → 回退默认粉发位图（不回退矢量，避免换肤把人换成矢量小人）
    const img = this.assets?.get(standKey) ?? this.assets?.get('player_stand') ?? null;
    const walkImg = this.assets?.get(walkKey) ?? this.assets?.get('player_walk') ?? null;

    ctx.save();
    ctx.translate(screenX, screenY);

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
    ctx.ellipse(0, 16, 16, 7, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.fill();

    if (img) {
      // ---- Q 版位图渲染 ----
      // 简单走跑交替：移动时切换 walk 帧，静止用 stand 帧
      const isMoving = Math.abs(this.moveX) > 0.01 || Math.abs(this.moveY) > 0.01;
      const activeImg = isMoving && walkImg ? walkImg : img;
      const spriteH = 52; // 屏上高度（与原矢量 ~36px 视觉权重相当）
      const ratio = activeImg.width / activeImg.height;
      const spriteW = spriteH * ratio;

      // 面向翻转（左移时水平镜像）
      const flip = !this.facingRight;
      ctx.save();
      if (flip) ctx.scale(-1, 1);
      // 轻微上下浮动（保留原果冻感）
      const bobbing = Math.sin(this.animTimer) * 1.5;
      ctx.drawImage(activeImg, -spriteW / 2, -spriteH / 2 + bobbing - 2, spriteW, spriteH);
      ctx.restore();
    } else {
      // ---- 矢量回退（AssetManager fail-open 路径）----
      ctx.scale(0.85, 0.85);
      const bobbing = Math.sin(this.animTimer) * 2;
      ctx.translate(0, bobbing);
      // 头发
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
      ctx.beginPath();
      ctx.arc(eyeOffsetX - 0.8, -2.9, 0.8, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.fill();
      // 长袍
      ctx.beginPath();
      ctx.moveTo(-10, 8);
      ctx.lineTo(10, 8);
      ctx.lineTo(14, 18);
      ctx.lineTo(-14, 18);
      ctx.closePath();
      ctx.fillStyle = this.skin.robeColor;
      ctx.fill();
    }

    ctx.restore();

    // 血条
    this.renderHpBar(ctx, screenX, screenY - 32);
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
