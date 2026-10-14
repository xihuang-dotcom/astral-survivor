import { Scene } from '../core/Scene.js';
import { Player } from '../entities/Player.js';
import { Enemy } from '../entities/Enemy.js';
import { ExpGem } from '../entities/ExpGem.js';
import { Weapon } from '../entities/Weapon.js';
import { MagicMissile } from '../entities/MagicMissile.js';
import { OrbitalWeapon } from '../entities/OrbitalWeapon.js';
import { LightningWeapon } from '../entities/LightningWeapon.js';
import { Spawner } from '../systems/Spawner.js';
import { ParticleSystem } from '../systems/ParticleSystem.js';
import { DamageTextPool } from '../utils/DamageText.js';

export class PlayScene extends Scene {
  private player!: Player;
  private enemies: Enemy[] = [];
  private gems: ExpGem[] = [];
  private weapons: Weapon[] = [];

  private spawner = new Spawner();
  private particles = new ParticleSystem();
  private damageTexts = new DamageTextPool();

  private gameTime = 0;
  private killCount = 0;

  // Boss 警报与引用
  private activeBoss: Enemy | null = null;
  private bossWarningTimer = 0;
  private bossWarningText = '';

  // 玩家死亡标志
  private gameOver = false;
  private contactDamageCooldown = 0;

  // 升级状态与待选升级项
  private isLevelUpPaused = false;
  private upgradeOptions: { title: string; desc: string; apply: () => void }[] = [];

  public init(): void {
    console.log('[PlayScene] 开启战斗主场景 (第三阶段进化版)');
    this.player = new Player(0, 0);
    this.enemies = [];
    this.gems = [];
    this.weapons = [];
    this.particles.clear();
    this.spawner.reset();

    // 初始获得经典武器：魔法飞弹
    this.weapons.push(new MagicMissile());

    this.gameTime = 0;
    this.killCount = 0;
    this.gameOver = false;
    this.isLevelUpPaused = false;
    this.activeBoss = null;
    this.bossWarningTimer = 0;

    this.setupUpgradeInput();
  }

  private setupUpgradeInput(): void {
    const handleSelect = (clientX: number, clientY: number) => {
      if (!this.isLevelUpPaused || this.upgradeOptions.length === 0) return;

      const cardWidth = Math.min(340, window.innerWidth * 0.88);
      const cardHeight = 72;
      const startY = window.innerHeight / 2 - (this.upgradeOptions.length * (cardHeight + 16)) / 2;

      this.upgradeOptions.forEach((opt, index) => {
        const cardX = (window.innerWidth - cardWidth) / 2;
        const cardY = startY + index * (cardHeight + 16);

        if (
          clientX >= cardX &&
          clientX <= cardX + cardWidth &&
          clientY >= cardY &&
          clientY <= cardY + cardHeight
        ) {
          opt.apply();
          this.isLevelUpPaused = false;
          this.upgradeOptions = [];
        }
      });
    };

    window.addEventListener('click', (e) => handleSelect(e.clientX, e.clientY));
    window.addEventListener('touchend', (e) => {
      if (e.changedTouches.length > 0) {
        handleSelect(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
      }
    });
  }

  public update(dt: number): void {
    if (this.gameOver || this.isLevelUpPaused) return;

    this.gameTime += dt;

    // 暴露玩家全局坐标供环绕法球计算
    (window as any)._playerX = this.player.x;
    (window as any)._playerY = this.player.y;

    // 1. 玩家移动更新
    const moveInput = this.game.input.getMovement();
    this.player.update(dt, moveInput);

    // 2. 摄像机震屏更新
    this.game.camera.update(dt);

    // 3. 刷怪系统更新与 Boss 降临检测
    const viewRadius = Math.hypot(window.innerWidth, window.innerHeight) / 2;
    this.spawner.update(
      dt,
      this.gameTime,
      this.player.x,
      this.player.y,
      viewRadius,
      this.enemies,
      (bossName) => {
        this.bossWarningTimer = 3.5;
        this.bossWarningText = `⚠️ 警告！【${bossName}】降临战场 ⚠️`;
        this.game.camera.shake(0.6); // 震撼大震屏
      }
    );

    if (this.bossWarningTimer > 0) {
      this.bossWarningTimer -= dt;
    }

    // 追踪当前存活的 Boss
    this.activeBoss = this.enemies.find((e) => e.config.isBoss && !e.dead) || null;

    // 4. 怪物 AI 直线追逐与击退
    for (const e of this.enemies) {
      e.update(dt, this.player.x, this.player.y);
    }

    // 5. 多武器自动攻击与击退联动
    for (const w of this.weapons) {
      w.update(dt, this.player, this.enemies);
      w.updateProjectiles(dt, this.enemies, (enemy, damage, fromX, fromY) => {
        this.onEnemyHit(enemy, damage, fromX, fromY);
      });
    }

    // 6. 怪物触碰玩家受击（无敌帧保护）
    this.contactDamageCooldown -= dt;
    if (this.contactDamageCooldown <= 0) {
      for (const e of this.enemies) {
        if (e.dead) continue;
        const dist = Math.hypot(e.x - this.player.x, e.y - this.player.y);
        if (dist < e.config.radius + this.player.radius) {
          this.player.hp -= e.config.damage;
          this.damageTexts.add(this.player.x, this.player.y, `-${e.config.damage}`, '#ff5555');
          this.particles.emitBurst(this.player.x, this.player.y, '#ff5555', 10, 140);
          this.game.camera.shake(0.25); // 玩家受伤轻震
          this.contactDamageCooldown = 0.45;
          break;
        }
      }
    }

    // 7. 死亡怪物掉落宝石与死亡大爆炸粒子
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.dead) {
        this.gems.push(new ExpGem(e.x, e.y, e.config.expDrop));
        // 爆散死亡粒子
        const count = e.config.isBoss ? 50 : 12;
        const pSize = e.config.isBoss ? 6 : 3;
        this.particles.emitBurst(e.x, e.y, e.config.color, count, 180, pSize, 0.6);
        if (e.config.isBoss) {
          this.game.camera.shake(0.8); // 击杀 Boss 巨震
        }

        this.enemies.splice(i, 1);
        this.killCount++;
      }
    }

    // 8. 经验宝石磁吸与升级检测
    for (let i = this.gems.length - 1; i >= 0; i--) {
      const g = this.gems[i];
      const collected = g.update(dt, this.player.x, this.player.y);
      if (collected) {
        this.player.exp += g.value;
        this.particles.emitBurst(g.x, g.y, '#50fa7b', 4, 80, 2, 0.25);
        this.gems.splice(i, 1);

        if (this.player.exp >= this.player.nextLevelExp) {
          this.player.exp -= this.player.nextLevelExp;
          this.player.level += 1;
          this.player.nextLevelExp = Math.floor(this.player.nextLevelExp * 1.45);
          this.triggerLevelUp();
        }
      } else if (g.dead) {
        this.gems.splice(i, 1);
      }
    }

    // 9. 特效与飘字
    this.particles.update(dt);
    this.damageTexts.update(dt);

    // 10. 摄像机锁定玩家
    this.game.camera.follow(this.player.x, this.player.y);

    // 11. 死亡结算
    if (this.player.hp <= 0) {
      this.gameOver = true;
      this.game.camera.shake(0.5);
    }
  }

  private onEnemyHit(enemy: Enemy, damage: number, fromX?: number, fromY?: number): void {
    this.damageTexts.add(enemy.x, enemy.y, String(damage), '#f1fa8c');
    // 受击爆火花粒子
    this.particles.emitBurst(enemy.x, enemy.y, '#f1fa8c', 5, 90, 2.5, 0.25);
    // 施加击退动量
    enemy.takeDamage(damage, fromX, fromY, 160);
  }

  /**
   * 触发进阶版三选一（包含新武器获取、现有武器强化、被动属性）
   */
  private triggerLevelUp(): void {
    this.isLevelUpPaused = true;
    const pool: { title: string; desc: string; apply: () => void }[] = [];

    // 1. 已有武器升级
    for (const w of this.weapons) {
      pool.push({
        title: `强化: ${w.config.name} (Lv.${w.level + 1})`,
        desc: `威力提升，冷却缩短，提升射速与范围`,
        apply: () => {
          w.level += 1;
          this.damageTexts.add(this.player.x, this.player.y - 25, `${w.config.name} 进阶!`, w.config.color);
        },
      });
    }

    // 2. 解锁新武器候选
    const hasOrbital = this.weapons.some((w) => w instanceof OrbitalWeapon);
    if (!hasOrbital) {
      pool.push({
        title: '🌟 获得新武器: 星辰法球 (Lv.1)',
        desc: '召唤围绕自身旋转的护体星球，极强贴身防守',
        apply: () => {
          this.weapons.push(new OrbitalWeapon());
          this.damageTexts.add(this.player.x, this.player.y - 25, '领悟: 星辰法球!', '#8be9fd');
        },
      });
    }

    const hasLightning = this.weapons.some((w) => w instanceof LightningWeapon);
    if (!hasLightning) {
      pool.push({
        title: '⚡ 获得新武器: 天罚神雷 (Lv.1)',
        desc: '从天而降贯穿雷击，全屏范围引爆怪堆',
        apply: () => {
          this.weapons.push(new LightningWeapon());
          this.damageTexts.add(this.player.x, this.player.y - 25, '领悟: 天罚神雷!', '#f1fa8c');
        },
      });
    }

    // 3. 被动属性卡
    pool.push({
      title: '🍃 疾风步法: 游走身法',
      desc: '玩家移动速度提升 15%',
      apply: () => {
        this.player.speed *= 1.15;
        this.damageTexts.add(this.player.x, this.player.y - 25, '移速暴增!', '#50fa7b');
      },
    });

    pool.push({
      title: '💖 祝福甘霖: 生命恩典',
      desc: '生命上限增加 30 点，并瞬间充满生命值',
      apply: () => {
        this.player.maxHp += 30;
        this.player.hp = this.player.maxHp;
        this.damageTexts.add(this.player.x, this.player.y - 25, '全员满血!', '#ff79c6');
      },
    });

    // 从候选池中随机抽取 3 张不重复的卡片
    const shuffled = [...pool].sort(() => 0.5 - Math.random());
    this.upgradeOptions = shuffled.slice(0, 3);
  }

  public render(ctx: CanvasRenderingContext2D): void {
    const cam = this.game.camera;
    const camX = cam.x;
    const camY = cam.y;

    // 地面暗色网格
    this.renderGround(ctx, camX, camY);

    // 掉落经验宝石
    for (const g of this.gems) {
      g.render(ctx, g.x - camX, g.y - camY);
    }

    // 粒子特效层（在敌人下层也有光影）
    this.particles.render(ctx, camX, camY);

    // 怪物群渲染
    for (const e of this.enemies) {
      e.render(ctx, e.x - camX, e.y - camY);
    }

    // 主角渲染
    this.player.render(ctx, this.player.x - camX, this.player.y - camY);

    // 武器弹道渲染
    for (const w of this.weapons) {
      w.renderProjectiles(ctx, camX, camY);
    }

    // 伤害飘字
    this.damageTexts.render(ctx, camX, camY);

    // 顶部 HUD 仪表盘
    this.renderHUD(ctx);

    // Boss 专属警报与巨型血条
    this.renderBossBar(ctx);

    // 三选一升级面板
    if (this.isLevelUpPaused) {
      this.renderUpgradeModal(ctx);
    }

    // 死亡结算
    if (this.gameOver) {
      this.renderGameOver(ctx);
    }
  }

  private renderGround(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    ctx.fillStyle = '#181920';
    ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);

    const gridSize = 64;
    const offsetX = -(camX % gridSize);
    const offsetY = -(camY % gridSize);

    ctx.save();
    ctx.strokeStyle = '#232431';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = offsetX; x < window.innerWidth; x += gridSize) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, window.innerHeight);
    }
    for (let y = offsetY; y < window.innerHeight; y += gridSize) {
      ctx.moveTo(0, y);
      ctx.lineTo(window.innerWidth, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  private renderHUD(ctx: CanvasRenderingContext2D): void {
    ctx.save();

    // 1. 存活时间
    const minutes = Math.floor(this.gameTime / 60).toString().padStart(2, '0');
    const seconds = Math.floor(this.gameTime % 60).toString().padStart(2, '0');
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${minutes}:${seconds}`, window.innerWidth / 2, 34);

    // 2. 经验进度条
    const expBarWidth = Math.min(480, window.innerWidth * 0.75);
    const expBarHeight = 8;
    const expBarX = (window.innerWidth - expBarWidth) / 2;
    const expBarY = 46;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(expBarX, expBarY, expBarWidth, expBarHeight);
    const ratio = Math.min(1, this.player.exp / this.player.nextLevelExp);
    ctx.fillStyle = '#50fa7b';
    ctx.fillRect(expBarX, expBarY, expBarWidth * ratio, expBarHeight);

    // 等级
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f8f8f2';
    ctx.fillText(`Lv.${this.player.level}`, expBarX, 42);

    // 右上角击杀与武器栏
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.font = '13px sans-serif';
    ctx.fillText(`击杀: ${this.killCount}`, window.innerWidth - 16, 26);

    const weaponSummary = this.weapons.map((w) => `${w.config.name} Lv.${w.level}`).join(' | ');
    ctx.font = '11px sans-serif';
    ctx.fillStyle = '#bd93f9';
    ctx.fillText(weaponSummary, window.innerWidth - 16, 46);

    ctx.restore();
  }

  private renderBossBar(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    // 1. Boss 登场警报闪烁
    if (this.bossWarningTimer > 0) {
      const alpha = 0.5 + Math.sin(this.gameTime * 12) * 0.5;
      ctx.fillStyle = `rgba(255, 85, 85, ${alpha * 0.9})`;
      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.bossWarningText, window.innerWidth / 2, 90);
    }

    // 2. Boss 顶部霸气长血条
    if (this.activeBoss) {
      const bossBarW = Math.min(400, window.innerWidth * 0.85);
      const bossBarH = 14;
      const bx = (window.innerWidth - bossBarW) / 2;
      const by = 75;

      ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
      ctx.fillRect(bx - 2, by - 2, bossBarW + 4, bossBarH + 4);

      const hpRatio = Math.max(0, this.activeBoss.hp / this.activeBoss.maxHp);
      ctx.fillStyle = '#ff5555';
      ctx.fillRect(bx, by, bossBarW * hpRatio, bossBarH);

      ctx.strokeStyle = '#bd93f9';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx - 2, by - 2, bossBarW + 4, bossBarH + 4);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${this.activeBoss.config.name} (${this.activeBoss.hp}/${this.activeBoss.maxHp})`, window.innerWidth / 2, by + 11);
    }
    ctx.restore();
  }

  private renderUpgradeModal(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.fillStyle = 'rgba(15, 16, 22, 0.78)';
    ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);

    ctx.fillStyle = '#f1fa8c';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('✨ 领悟觉醒！选择一项成长 ✨', window.innerWidth / 2, window.innerHeight / 2 - 145);

    const cardWidth = Math.min(340, window.innerWidth * 0.88);
    const cardHeight = 72;
    const startY = window.innerHeight / 2 - (this.upgradeOptions.length * (cardHeight + 16)) / 2;

    this.upgradeOptions.forEach((opt, index) => {
      const cardX = (window.innerWidth - cardWidth) / 2;
      const cardY = startY + index * (cardHeight + 16);

      ctx.fillStyle = '#21222c';
      ctx.fillRect(cardX, cardY, cardWidth, cardHeight);

      ctx.strokeStyle = '#bd93f9';
      ctx.lineWidth = 2;
      ctx.strokeRect(cardX, cardY, cardWidth, cardHeight);

      ctx.fillStyle = '#50fa7b';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(opt.title, cardX + 16, cardY + 28);

      ctx.fillStyle = '#f8f8f2';
      ctx.font = '12px sans-serif';
      ctx.fillText(opt.desc, cardX + 16, cardY + 52);
    });

    ctx.restore();
  }

  private renderGameOver(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
    ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);

    ctx.fillStyle = '#ff5555';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('战斗结束', window.innerWidth / 2, window.innerHeight / 2 - 35);

    const minutes = Math.floor(this.gameTime / 60).toString().padStart(2, '0');
    const seconds = Math.floor(this.gameTime % 60).toString().padStart(2, '0');
    ctx.fillStyle = '#f8f8f2';
    ctx.font = '16px sans-serif';
    ctx.fillText(`存活时间: ${minutes}:${seconds}   击破强敌: ${this.killCount}`, window.innerWidth / 2, window.innerHeight / 2 + 15);
    ctx.fillText(`最终等级: Lv.${this.player.level}   习得法术: ${this.weapons.length} 门`, window.innerWidth / 2, window.innerHeight / 2 + 42);

    ctx.fillStyle = '#6272a4';
    ctx.font = '14px sans-serif';
    ctx.fillText('点击或触摸屏幕重新开始', window.innerWidth / 2, window.innerHeight / 2 + 85);
    ctx.restore();

    const restart = () => {
      window.removeEventListener('click', restart);
      window.removeEventListener('touchend', restart);
      this.init();
    };
    window.addEventListener('click', restart, { once: true });
    window.addEventListener('touchend', restart, { once: true });
  }

  public destroy(): void {
    this.enemies = [];
    this.gems = [];
    this.weapons = [];
    this.particles.clear();
  }
}
