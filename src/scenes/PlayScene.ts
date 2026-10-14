import { Scene } from '../core/Scene.js';
import { Player } from '../entities/Player.js';
import { Enemy } from '../entities/Enemy.js';
import { ExpGem } from '../entities/ExpGem.js';
import { Weapon } from '../entities/Weapon.js';
import { MagicMissile } from '../entities/MagicMissile.js';
import { Spawner } from '../systems/Spawner.js';
import { DamageTextPool } from '../utils/DamageText.js';

export class PlayScene extends Scene {
  private player!: Player;
  private enemies: Enemy[] = [];
  private gems: ExpGem[] = [];
  private weapons: Weapon[] = [];

  private spawner = new Spawner();
  private damageTexts = new DamageTextPool();

  private gameTime = 0;
  private killCount = 0;

  // 玩家死亡标志
  private gameOver = false;
  // 接触伤害无敌帧/冷却时间
  private contactDamageCooldown = 0;

  // 升级状态与待选升级项
  private isLevelUpPaused = false;
  private upgradeOptions: { title: string; desc: string; apply: () => void }[] = [];

  public init(): void {
    console.log('[PlayScene] 开启战斗主场景');
    this.player = new Player(0, 0);
    // 初始赠送核心武器：魔法飞弹
    this.weapons.push(new MagicMissile());
    this.enemies = [];
    this.gems = [];
    this.gameTime = 0;
    this.killCount = 0;
    this.gameOver = false;
    this.isLevelUpPaused = false;

    // 绑定点击/触屏选中升级项
    this.setupUpgradeInput();
  }

  private setupUpgradeInput(): void {
    const handleSelect = (clientX: number, clientY: number) => {
      if (!this.isLevelUpPaused || this.upgradeOptions.length === 0) return;

      const cardWidth = Math.min(320, window.innerWidth * 0.85);
      const cardHeight = 70;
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

    // 1. 玩家移动
    const moveInput = this.game.input.getMovement();
    this.player.update(dt, moveInput);

    // 2. 怪物刷新（难度随时间平滑递增）
    const viewRadius = Math.hypot(window.innerWidth, window.innerHeight) / 2;
    this.spawner.update(dt, this.gameTime, this.player.x, this.player.y, viewRadius, this.enemies);

    // 3. 怪物 AI 直线追逐
    for (const e of this.enemies) {
      e.update(dt, this.player.x, this.player.y);
    }

    // 4. 武器自动索敌与开火
    for (const w of this.weapons) {
      w.update(dt, this.player, this.enemies);
      w.updateProjectiles(dt, this.enemies, (enemy, damage) => this.onEnemyHit(enemy, damage));
    }

    // 5. 怪物触碰玩家造成伤害（内置 0.4s 受击无敌时间）
    this.contactDamageCooldown -= dt;
    if (this.contactDamageCooldown <= 0) {
      for (const e of this.enemies) {
        if (e.dead) continue;
        const dist = Math.hypot(e.x - this.player.x, e.y - this.player.y);
        if (dist < e.config.radius + this.player.radius) {
          this.player.hp -= e.config.damage;
          this.damageTexts.add(this.player.x, this.player.y, `-${e.config.damage}`, '#ff5555');
          this.contactDamageCooldown = 0.4;
          break;
        }
      }
    }

    // 6. 死亡怪物掉落经验晶石
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.dead) {
        this.gems.push(new ExpGem(e.x, e.y, e.config.expDrop));
        this.enemies.splice(i, 1);
        this.killCount++;
      }
    }

    // 7. 经验宝石磁吸与拾取判定
    for (let i = this.gems.length - 1; i >= 0; i--) {
      const g = this.gems[i];
      const collected = g.update(dt, this.player.x, this.player.y);
      if (collected) {
        this.player.exp += g.value;
        this.gems.splice(i, 1);

        // 升级检查
        if (this.player.exp >= this.player.nextLevelExp) {
          this.player.exp -= this.player.nextLevelExp;
          this.player.level += 1;
          this.player.nextLevelExp = Math.floor(this.player.nextLevelExp * 1.5);
          this.triggerLevelUp();
        }
      } else if (g.dead) {
        this.gems.splice(i, 1);
      }
    }

    // 8. 伤害与升级飘字更新
    this.damageTexts.update(dt);

    // 9. 摄像机跟随
    this.game.camera.follow(this.player.x, this.player.y);

    // 10. 死亡判定
    if (this.player.hp <= 0) {
      this.gameOver = true;
    }
  }

  /**
   * 触发三选一升级系统
   */
  private triggerLevelUp(): void {
    this.isLevelUpPaused = true;
    const missile = this.weapons[0];

    this.upgradeOptions = [
      {
        title: `升级: ${missile.config.name} (Lv.${missile.level + 1})`,
        desc: '弹丸数量增加，威力提升，冷却缩短',
        apply: () => {
          missile.level += 1;
          this.damageTexts.add(this.player.x, this.player.y - 20, '飞弹强化!', '#ff79c6');
        },
      },
      {
        title: '身法领悟: 敏捷之风',
        desc: '主角移动速度提升 15%',
        apply: () => {
          this.player.speed *= 1.15;
          this.damageTexts.add(this.player.x, this.player.y - 20, '速度提升!', '#8be9fd');
        },
      },
      {
        title: '神圣祷告: 生命祝福',
        desc: '最大生命值增加 25 点，并立即回满生命',
        apply: () => {
          this.player.maxHp += 25;
          this.player.hp = this.player.maxHp;
          this.damageTexts.add(this.player.x, this.player.y - 20, '生命回满!', '#50fa7b');
        },
      },
    ];
  }

  private onEnemyHit(enemy: Enemy, damage: number): void {
    this.damageTexts.add(enemy.x, enemy.y, String(damage), '#f1fa8c');
    enemy.takeDamage(damage);
  }

  public render(ctx: CanvasRenderingContext2D): void {
    const cam = this.game.camera;
    const camX = cam.x;
    const camY = cam.y;

    // 地面暗黑二次元网格
    this.renderGround(ctx, camX, camY);

    // 掉落经验宝石
    for (const g of this.gems) {
      g.render(ctx, g.x - camX, g.y - camY);
    }

    // 怪物群
    for (const e of this.enemies) {
      e.render(ctx, e.x - camX, e.y - camY);
    }

    // 主角
    this.player.render(ctx, this.player.x - camX, this.player.y - camY);

    // 武器与弹道
    for (const w of this.weapons) {
      w.renderProjectiles(ctx, camX, camY);
    }

    // 伤害与状态飘字
    this.damageTexts.render(ctx, camX, camY);

    // 顶部 HUD 界面
    this.renderHUD(ctx);

    // 三选一升级弹窗界面
    if (this.isLevelUpPaused) {
      this.renderUpgradeModal(ctx);
    }

    // 游戏结束结算面板
    if (this.gameOver) {
      this.renderGameOver(ctx);
    }
  }

  private renderGround(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    ctx.fillStyle = '#1e1f29';
    ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);

    const gridSize = 64;
    const offsetX = -(camX % gridSize);
    const offsetY = -(camY % gridSize);

    ctx.save();
    ctx.strokeStyle = '#282a36';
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

    // 2. 经验条
    const expBarWidth = Math.min(480, window.innerWidth * 0.75);
    const expBarHeight = 8;
    const expBarX = (window.innerWidth - expBarWidth) / 2;
    const expBarY = 46;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(expBarX, expBarY, expBarWidth, expBarHeight);
    const ratio = Math.min(1, this.player.exp / this.player.nextLevelExp);
    ctx.fillStyle = '#50fa7b';
    ctx.fillRect(expBarX, expBarY, expBarWidth * ratio, expBarHeight);

    // 3. 等级标签
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f8f8f2';
    ctx.fillText(`Lv.${this.player.level}`, expBarX, 42);

    // 4. 右上角状态
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.font = '13px sans-serif';
    ctx.fillText(`击杀: ${this.killCount}`, window.innerWidth - 16, 26);
    ctx.fillText(`敌人: ${this.enemies.length}`, window.innerWidth - 16, 46);

    ctx.restore();
  }

  /**
   * 渲染肉鸽经典升级弹窗
   */
  private renderUpgradeModal(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    // 半透明背景遮罩
    ctx.fillStyle = 'rgba(18, 18, 24, 0.75)';
    ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);

    ctx.fillStyle = '#f1fa8c';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('等级提升！选择一个强化', window.innerWidth / 2, window.innerHeight / 2 - 140);

    const cardWidth = Math.min(320, window.innerWidth * 0.85);
    const cardHeight = 70;
    const startY = window.innerHeight / 2 - (this.upgradeOptions.length * (cardHeight + 16)) / 2;

    this.upgradeOptions.forEach((opt, index) => {
      const cardX = (window.innerWidth - cardWidth) / 2;
      const cardY = startY + index * (cardHeight + 16);

      // 卡片底色
      ctx.fillStyle = '#282a36';
      ctx.fillRect(cardX, cardY, cardWidth, cardHeight);

      // 边框
      ctx.strokeStyle = '#bd93f9';
      ctx.lineWidth = 2;
      ctx.strokeRect(cardX, cardY, cardWidth, cardHeight);

      // 标题
      ctx.fillStyle = '#50fa7b';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(opt.title, cardX + 16, cardY + 28);

      // 描述
      ctx.fillStyle = '#f8f8f2';
      ctx.font = '12px sans-serif';
      ctx.fillText(opt.desc, cardX + 16, cardY + 50);
    });

    ctx.restore();
  }

  private renderGameOver(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
    ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);

    ctx.fillStyle = '#ff5555';
    ctx.font = 'bold 38px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('战斗结束', window.innerWidth / 2, window.innerHeight / 2 - 30);

    const minutes = Math.floor(this.gameTime / 60).toString().padStart(2, '0');
    const seconds = Math.floor(this.gameTime % 60).toString().padStart(2, '0');
    ctx.fillStyle = '#f8f8f2';
    ctx.font = '16px sans-serif';
    ctx.fillText(`存活时间: ${minutes}:${seconds}   总击败: ${this.killCount}`, window.innerWidth / 2, window.innerHeight / 2 + 15);
    ctx.fillText(`最终等级: Lv.${this.player.level}`, window.innerWidth / 2, window.innerHeight / 2 + 40);

    ctx.fillStyle = '#6272a4';
    ctx.font = '14px sans-serif';
    ctx.fillText('点击或触摸屏幕重新开始', window.innerWidth / 2, window.innerHeight / 2 + 80);
    ctx.restore();

    // 重新开始事件监听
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
  }
}
