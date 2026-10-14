import { Scene } from '../core/Scene.js';
import { Player } from '../entities/Player.js';
import { Enemy } from '../entities/Enemy.js';
import { ExpGem } from '../entities/ExpGem.js';
import { GoldCoin } from '../entities/GoldCoin.js';
import { Weapon } from '../entities/Weapon.js';
import { MagicMissile } from '../entities/MagicMissile.js';
import { OrbitalWeapon } from '../entities/OrbitalWeapon.js';
import { LightningWeapon } from '../entities/LightningWeapon.js';
import { Spawner } from '../systems/Spawner.js';
import { ParticleSystem } from '../systems/ParticleSystem.js';
import { DamageTextPool } from '../utils/DamageText.js';
import { SaveManager } from '../core/SaveData.js';
import { STAGES, type StageConfig } from '../config/stages.js';

export class PlayScene extends Scene {
  private player!: Player;
  private enemies: Enemy[] = [];
  private gems: ExpGem[] = [];
  private coins: GoldCoin[] = [];
  private weapons: Weapon[] = [];

  private spawner = new Spawner();
  private particles = new ParticleSystem();
  private damageTexts = new DamageTextPool();

  private gameTime = 0;
  private killCount = 0;
  private goldGained = 0;

  private currentStageConfig!: StageConfig;

  // Boss 与通关结算
  private activeBoss: Enemy | null = null;
  private bossWarningTimer = 0;
  private bossWarningText = '';
  private isVictory = false;

  private gameOver = false;
  private contactDamageCooldown = 0;

  // 升级面板
  private isLevelUpPaused = false;
  private upgradeOptions: { title: string; desc: string; apply: () => void }[] = [];

  public init(): void {
    console.log('[PlayScene] 战斗开启');
    const stageId = (window as any)._selectedStageId || 1;
    this.currentStageConfig = STAGES.find((s) => s.id === stageId) || STAGES[0];

    this.player = new Player(0, 0);
    this.enemies = [];
    this.gems = [];
    this.coins = [];
    this.weapons = [];
    this.particles.clear();
    this.spawner.reset();

    // 初始武器
    this.weapons.push(new MagicMissile());

    this.gameTime = 0;
    this.killCount = 0;
    this.goldGained = 0;
    this.gameOver = false;
    this.isVictory = false;
    this.isLevelUpPaused = false;
    this.activeBoss = null;
    this.bossWarningTimer = 0;

    this.setupUpgradeInput();
  }

  private setupUpgradeInput(): void {
    const handleSelect = (clientX: number, clientY: number) => {
      // 结算时返回主菜单
      if (this.gameOver || this.isVictory) {
        const btnW = 180;
        const btnH = 45;
        const bx = (window.innerWidth - btnW) / 2;
        const by = window.innerHeight / 2 + 100;
        if (clientX >= bx && clientX <= bx + btnW && clientY >= by && clientY <= by + btnH) {
          // 保存本次金币
          SaveManager.getInstance().addGold(this.goldGained);
          if (this.isVictory) {
            const save = SaveManager.getInstance().data;
            if (save.unlockedStages < 2) {
              save.unlockedStages = 2;
              SaveManager.getInstance().save();
            }
          }
          this.game.scene.start('menu');
          return;
        }
      }

      // 三选一升级卡片点击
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
    if (this.gameOver || this.isVictory || this.isLevelUpPaused) return;

    this.gameTime += dt;

    (window as any)._playerX = this.player.x;
    (window as any)._playerY = this.player.y;

    // 1. 玩家移动
    const moveInput = this.game.input.getMovement();
    this.player.update(dt, moveInput);

    // 2. 摄像机
    this.game.camera.update(dt);

    // 3. 刷怪与 Boss 降临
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
        this.game.camera.shake(0.65);
      }
    );

    if (this.bossWarningTimer > 0) this.bossWarningTimer -= dt;

    this.activeBoss = this.enemies.find((e) => e.config.isBoss && !e.dead) || null;

    // 4. 怪物 AI
    for (const e of this.enemies) {
      e.update(dt, this.player.x, this.player.y);
    }

    // 5. 武器自动攻击
    for (const w of this.weapons) {
      w.update(dt, this.player, this.enemies);
      w.updateProjectiles(dt, this.enemies, (enemy, damage, fromX, fromY) => {
        this.onEnemyHit(enemy, damage, fromX, fromY);
      });
    }

    // 6. 怪物触碰伤害
    this.contactDamageCooldown -= dt;
    if (this.contactDamageCooldown <= 0) {
      for (const e of this.enemies) {
        if (e.dead) continue;
        const dist = Math.hypot(e.x - this.player.x, e.y - this.player.y);
        if (dist < e.config.radius + this.player.radius) {
          this.player.hp -= e.config.damage;
          this.damageTexts.add(this.player.x, this.player.y, `-${e.config.damage}`, '#ff5555');
          this.particles.emitBurst(this.player.x, this.player.y, '#ff5555', 10, 140);
          this.game.camera.shake(0.25);
          this.contactDamageCooldown = 0.45;
          break;
        }
      }
    }

    // 7. 死亡怪物掉落宝石与金币
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.dead) {
        // 掉落经验
        this.gems.push(new ExpGem(e.x, e.y, e.config.expDrop));

        // 35% 几率掉落金币，Boss 必定爆出超级金币堆
        if (e.config.isBoss) {
          for (let c = 0; c < 8; c++) {
            this.coins.push(new GoldCoin(e.x + (Math.random() - 0.5) * 40, e.y + (Math.random() - 0.5) * 40, 20));
          }
          // 击杀 Boss 触发关卡胜利！
          this.isVictory = true;
          this.game.camera.shake(0.9);
        } else if (Math.random() < 0.35) {
          this.coins.push(new GoldCoin(e.x, e.y, 5));
        }

        const count = e.config.isBoss ? 60 : 12;
        this.particles.emitBurst(e.x, e.y, e.config.color, count, 180, e.config.isBoss ? 6 : 3, 0.6);

        this.enemies.splice(i, 1);
        this.killCount++;
      }
    }

    // 8. 经验宝石磁吸
    for (let i = this.gems.length - 1; i >= 0; i--) {
      const g = this.gems[i];
      if (g.update(dt, this.player.x, this.player.y)) {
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

    // 9. 金币磁吸与收集
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      if (c.update(dt, this.player.x, this.player.y)) {
        this.goldGained += c.value;
        this.damageTexts.add(c.x, c.y, `+${c.value} 💰`, '#f1fa8c');
        this.particles.emitBurst(c.x, c.y, '#f1fa8c', 6, 90, 2.5, 0.3);
        this.coins.splice(i, 1);
      } else if (c.dead) {
        this.coins.splice(i, 1);
      }
    }

    // 10. 粒子与飘字更新
    this.particles.update(dt);
    this.damageTexts.update(dt);

    // 11. 摄像机跟随
    this.game.camera.follow(this.player.x, this.player.y);

    // 12. 死亡判定
    if (this.player.hp <= 0) {
      this.gameOver = true;
      this.game.camera.shake(0.5);
    }
  }

  private onEnemyHit(enemy: Enemy, damage: number, fromX?: number, fromY?: number): void {
    // 局外天赋“力量法则”加成计算
    const talentBonus = SaveManager.getInstance().data.talents.strength * 0.15;
    const finalDamage = Math.round(damage * (1 + talentBonus));

    this.damageTexts.add(enemy.x, enemy.y, String(finalDamage), '#f1fa8c');
    this.particles.emitBurst(enemy.x, enemy.y, '#f1fa8c', 5, 90, 2.5, 0.25);
    enemy.takeDamage(finalDamage, fromX, fromY, 160);
  }

  private triggerLevelUp(): void {
    this.isLevelUpPaused = true;
    const pool: { title: string; desc: string; apply: () => void }[] = [];

    // 已有武器升级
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

    // 新武器解锁
    if (!this.weapons.some((w) => w instanceof OrbitalWeapon)) {
      pool.push({
        title: '🌟 获得新武器: 星辰法球 (Lv.1)',
        desc: '召唤围绕自身旋转的护体星球，极强贴身防守',
        apply: () => {
          this.weapons.push(new OrbitalWeapon());
          this.damageTexts.add(this.player.x, this.player.y - 25, '领悟: 星辰法球!', '#8be9fd');
        },
      });
    }

    if (!this.weapons.some((w) => w instanceof LightningWeapon)) {
      pool.push({
        title: '⚡ 获得新武器: 天罚神雷 (Lv.1)',
        desc: '从天而降贯穿雷击，全屏范围引爆怪堆',
        apply: () => {
          this.weapons.push(new LightningWeapon());
          this.damageTexts.add(this.player.x, this.player.y - 25, '领悟: 天罚神雷!', '#f1fa8c');
        },
      });
    }

    // 被动增益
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

    const shuffled = [...pool].sort(() => 0.5 - Math.random());
    this.upgradeOptions = shuffled.slice(0, 3);
  }

  public render(ctx: CanvasRenderingContext2D): void {
    const cam = this.game.camera;
    const camX = cam.x;
    const camY = cam.y;

    // 地面（根据关卡配置渲染相应主题颜色）
    this.renderGround(ctx, camX, camY);

    // 掉落经验宝石与金币
    for (const g of this.gems) g.render(ctx, g.x - camX, g.y - camY);
    for (const c of this.coins) c.render(ctx, c.x - camX, c.y - camY);

    // 粒子层
    this.particles.render(ctx, camX, camY);

    // 敌人与主角
    for (const e of this.enemies) e.render(ctx, e.x - camX, e.y - camY);
    this.player.render(ctx, this.player.x - camX, this.player.y - camY);

    // 武器弹道
    for (const w of this.weapons) w.renderProjectiles(ctx, camX, camY);

    // 飘字
    this.damageTexts.render(ctx, camX, camY);

    // HUD 仪表盘
    this.renderHUD(ctx);

    // Boss 状态栏
    this.renderBossBar(ctx);

    // 升级弹窗
    if (this.isLevelUpPaused) this.renderUpgradeModal(ctx);

    // 结算界面
    if (this.gameOver) this.renderGameOver(ctx);
    else if (this.isVictory) this.renderVictory(ctx);
  }

  private renderGround(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    ctx.fillStyle = this.currentStageConfig.themeColor;
    ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);

    const gridSize = 64;
    const offsetX = -(camX % gridSize);
    const offsetY = -(camY % gridSize);

    ctx.save();
    ctx.strokeStyle = this.currentStageConfig.gridColor;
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

    // 关卡名与存活时间
    const minutes = Math.floor(this.gameTime / 60).toString().padStart(2, '0');
    const seconds = Math.floor(this.gameTime % 60).toString().padStart(2, '0');
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${minutes}:${seconds}`, window.innerWidth / 2, 34);

    ctx.font = '12px sans-serif';
    ctx.fillStyle = '#8be9fd';
    ctx.fillText(this.currentStageConfig.name, window.innerWidth / 2, 50);

    // 经验进度条
    const expBarWidth = Math.min(480, window.innerWidth * 0.75);
    const expBarHeight = 8;
    const expBarX = (window.innerWidth - expBarWidth) / 2;
    const expBarY = 56;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(expBarX, expBarY, expBarWidth, expBarHeight);
    const ratio = Math.min(1, this.player.exp / this.player.nextLevelExp);
    ctx.fillStyle = '#50fa7b';
    ctx.fillRect(expBarX, expBarY, expBarWidth * ratio, expBarHeight);

    // 等级与金币
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f8f8f2';
    ctx.fillText(`Lv.${this.player.level}`, expBarX, 52);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#f1fa8c';
    ctx.fillText(`💰 收益: ${this.goldGained}`, window.innerWidth - 16, 26);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.fillText(`击杀: ${this.killCount}`, window.innerWidth - 16, 44);

    ctx.restore();
  }

  private renderBossBar(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    if (this.bossWarningTimer > 0) {
      const alpha = 0.5 + Math.sin(this.gameTime * 12) * 0.5;
      ctx.fillStyle = `rgba(255, 85, 85, ${alpha * 0.9})`;
      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.bossWarningText, window.innerWidth / 2, 95);
    }

    if (this.activeBoss) {
      const bossBarW = Math.min(400, window.innerWidth * 0.85);
      const bossBarH = 14;
      const bx = (window.innerWidth - bossBarW) / 2;
      const by = 80;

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
    ctx.font = 'bold 38px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('战 斗 结 束', window.innerWidth / 2, window.innerHeight / 2 - 40);

    const minutes = Math.floor(this.gameTime / 60).toString().padStart(2, '0');
    const seconds = Math.floor(this.gameTime % 60).toString().padStart(2, '0');
    ctx.fillStyle = '#f8f8f2';
    ctx.font = '16px sans-serif';
    ctx.fillText(`存活: ${minutes}:${seconds}   击败: ${this.killCount}   金币: +${this.goldGained} 💰`, window.innerWidth / 2, window.innerHeight / 2 + 10);
    ctx.fillText(`最终等级: Lv.${this.player.level}`, window.innerWidth / 2, window.innerHeight / 2 + 36);

    // 返回商会主菜单按钮
    this.renderReturnBtn(ctx, '返回星界主页');
    ctx.restore();
  }

  private renderVictory(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);

    ctx.fillStyle = '#50fa7b';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🎉 秘 境 胜 利 🎉', window.innerWidth / 2, window.innerHeight / 2 - 45);

    ctx.fillStyle = '#f1fa8c';
    ctx.font = '18px sans-serif';
    ctx.fillText(`成功斩杀首领！收获金币: +${this.goldGained + 50} 💰 (含通关赏金)`, window.innerWidth / 2, window.innerHeight / 2 + 5);

    ctx.fillStyle = '#8be9fd';
    ctx.font = '14px sans-serif';
    ctx.fillText('新探索关卡已解锁！', window.innerWidth / 2, window.innerHeight / 2 + 35);

    this.renderReturnBtn(ctx, '凯旋归来 (返回主页)');
    ctx.restore();
  }

  private renderReturnBtn(ctx: CanvasRenderingContext2D, text: string): void {
    const btnW = 180;
    const btnH = 45;
    const bx = (window.innerWidth - btnW) / 2;
    const by = window.innerHeight / 2 + 75;

    ctx.fillStyle = '#bd93f9';
    ctx.fillRect(bx, by, btnW, btnH);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx, by, btnW, btnH);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, bx + btnW / 2, by + 28);
  }

  public destroy(): void {
    this.enemies = [];
    this.gems = [];
    this.coins = [];
    this.weapons = [];
    this.particles.clear();
  }
}
