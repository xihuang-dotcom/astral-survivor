import { Scene } from '../core/Scene.js';
import { Player } from '../entities/Player.js';
import { Enemy } from '../entities/Enemy.js';
import { EnemyBullet } from '../entities/EnemyBullet.js';
import { ExpGem } from '../entities/ExpGem.js';
import { GoldCoin } from '../entities/GoldCoin.js';
import { Weapon, type HitFx } from '../entities/Weapon.js';
import { MagicMissile } from '../entities/MagicMissile.js';
import { OrbitalWeapon } from '../entities/OrbitalWeapon.js';
import { LightningWeapon } from '../entities/LightningWeapon.js';
import { IceChainWeapon } from '../entities/IceChainWeapon.js';
import { SpinningBladeWeapon } from '../entities/SpinningBladeWeapon.js';
import { Spawner } from '../systems/Spawner.js';
import { ParticleSystem } from '../systems/ParticleSystem.js';
import { DamageTextPool } from '../utils/DamageText.js';
import { ObjectPool } from '../utils/ObjectPool.js';
import { SaveManager } from '../core/SaveData.js';
import { platform } from '../platform/Platform.js';
import { STAGES, type StageConfig } from '../config/stages.js';
import { ParallaxBackground } from '../utils/ParallaxBackground.js';

const PREFIX = 'scene_play_';

/** 新手引导横幅文案（ENG-D-VISUAL-01：三条开局教学，每局各一次） */
const GUIDE_MOVE = '左半屏拖动移动，右半屏拖动瞄准';
const GUIDE_FIRE = '松手轻点=单发，长按=连发';
const GUIDE_LEVEL_UP = '即将升级！三选一强化你的武器';

interface UpgradeOption {
  title: string;
  desc: string;
  apply: () => void;
  /** 数值变化展示（如 "伤害: 3 → 4 (+33%)"） */
  statLines?: string[];
}

export class PlayScene extends Scene {
  public readonly sceneName = 'play';
  private player!: Player;
  private enemies: Enemy[] = [];
  private enemyBullets: EnemyBullet[] = [];
  private gems: ExpGem[] = [];
  private coins: GoldCoin[] = [];
  private weapons: Weapon[] = [];

  private spawner = new Spawner();
  private particles = new ParticleSystem();
  private damageTexts = new DamageTextPool();
  /** 敌弹对象池：release 时清 dead，保证离屏/命中弹不带状态进池 */
  private bulletPool = new ObjectPool<EnemyBullet>(
    EnemyBullet,
    (b) => {
      b.dead = true;
      b.life = 0;
      b.vx = 0;
      b.vy = 0;
    }
  );

  private gameTime = 0;
  private killCount = 0;
  private goldGained = 0;

  private currentStageConfig!: StageConfig;

  private activeBoss: Enemy | null = null;
  private bossWarningTimer = 0;
  private bossWarningText = '';
  private isVictory = false;
  private gameOver = false;
  /** 结算是否已兑现（防重复点击刷金币；胜利+50 赏金只发一次） */
  private claimed = false;

  private contactDamageCooldown = 0;
  /** 星辰爆发屏幕闪白计时器（秒），> 0 时叠加白色遮罩 */
  private screenFlashTime = 0;
  /** 受伤红边 vignette 计时器 */
  private damageFlashTime = 0;
  /** 擦弹金闪计时器（屏幕边缘） */
  private grazeFlashTime = 0;
  /** 星辰爆发时停计时器 */
  private timeStopTimer = 0;
  /** 时间缩放（0=冻结，1=正常） */
  private timeScale = 1;
  /** 死亡过渡计时器（粒子爆散+去色 0.6s 后才弹结算） */
  private dyingTimer = 0;
  private isLevelUpPaused = false;
  /** 玩家手动暂停（P1-1）：逻辑冻结、画面保留、点击遮罩恢复 */
  private isPaused = false;
  private upgradeOptions: UpgradeOption[] = [];
  /** 升级效果确认（枫岚要求）：选完强化后强制展示生效数值，点击【确认继续】才恢复战斗 */
  private appliedUpgrade: { title: string; desc: string; statLines: string[] } | null = null;
  /** 升级弹窗点击就绪时刻：弹窗出现后 400ms 内不接受点击（防"没看清就误触"） */
  private upgradeClickReadyAt = 0;
  /** B1：待弹出的升级次数（一次吃多颗宝石连升多级时排队，防吞级） */
  private pendingLevelUps = 0;
  /** T 层：教学横幅文本（开局提示 / 首次擦弹 / 首次爆发） */
  private hintText = '';
  /** T 层：教学横幅剩余显示秒数 */
  private hintTimer = 0;
  /** E-2：慢速教学弹剩余数——本关前 3 发敌弹 135px/s（正式弹 220），新手来得及贴弹 */
  private teachingShotsLeft = 3;
  /** 新手引导一次性 flag：开局移动/瞄准提示 */
  private guideMoveShown = false;
  /** 新手引导一次性 flag：轻点/长按开火提示 */
  private guideFireShown = false;
  /** 新手引导一次性 flag：即将升级提示 */
  private guideLevelUpShown = false;
  /** 引导横幅排队（引导互不打断，播完再上，保证 3s 展示时长不被截断） */
  private guideQueue: string[] = [];

  /* ========== 生命周期 ========== */
  public init(): void {
    console.log('[PlayScene] 战斗开启');
    this.initGameState();
    this.setupInput();
    // B2：切后台兜底存档钩子（visibilitychange 时写一次本地存档）
    this.setupVisibilitySave();
  }

  /**
   * B2：document 切到后台（hidden）时触发一次本地存档写入。
   * 用现成的 SaveManager.save()，不新造存档系统。
   * 仅网页端注册（小程序无 document）；destroy 时解绑防泄漏。
   */
  private setupVisibilitySave(): void {
    if (typeof document === 'undefined') return;
    document.addEventListener('visibilitychange', this.handleVisibilitySave);
    window.addEventListener('blur', this.handleVisibilitySave);
  }

  private handleVisibilitySave = (): void => {
    if (typeof document !== 'undefined' && document.hidden) {
      SaveManager.getInstance().save();
    }
  };

  private initGameState(): void {
    const stageId = this.game.context.selectedStageId || 1;
    this.currentStageConfig = STAGES.find((s) => s.id === stageId) || STAGES[0];

    this.player = new Player(0, 0);
    this.player.assets = this.game.assets; // Q 版位图小人装配（主角形象 A）
    this.enemies = [];
    this.enemyBullets = [];
    this.gems = [];
    this.coins = [];
    this.weapons = [];
    this.particles.clear();
    this.spawner.reset();

    this.weapons.push(new MagicMissile());

    this.gameTime = 0;
    this.killCount = 0;
    this.goldGained = 0;
    this.gameOver = false;
    this.isVictory = false;
    this.claimed = false;
    this.isLevelUpPaused = false;
    this.isPaused = false;
    this.appliedUpgrade = null;
    this.upgradeClickReadyAt = 0;
    this.activeBoss = null;
    this.bossWarningTimer = 0;
    this.contactDamageCooldown = 0;
    this.screenFlashTime = 0;
    this.damageFlashTime = 0;
    this.dyingTimer = 0;
    // 开局提示由 ENG-D-VISUAL-01 新手引导横幅接管（0.8s 后播 GUIDE_MOVE），
    // 原 T-1 一次性大段提示不再占用开局；擦弹/爆发教学仍由 T-2/T-3 事件触发。
    this.hintText = '';
    this.hintTimer = 0;
    this.guideMoveShown = false;
    this.guideFireShown = false;
    this.guideLevelUpShown = false;
    this.guideQueue = [];
    this.teachingShotsLeft = 3;

    this.game.context.playerX = this.player.x;
    this.game.context.playerY = this.player.y;
    this.game.context.paused = false;
    this.game.input.setUiCapture(false);
    this.game.input.clearAttack();
  }

  private setupInput(): void {
    this.game.bus.on(`${PREFIX}click`, (cx: number, cy: number) => {
      if (this.gameOver || this.isVictory) {
        this.handleGameOverClick(cx, cy);
        return;
      }
      if (this.isLevelUpPaused) {
        this.handleUpgradeClick(cx, cy);
        return;
      }
      // 暂停态：点击遮罩任意处恢复（P1-1）
      if (this.isPaused) {
        this.isPaused = false;
        this.game.input.setUiCapture(false);
        return;
      }
      // 非暂停态：左上角暂停按钮命中则进入暂停
      if (this.isPauseButtonHit(cx, cy)) {
        this.isPaused = true;
        this.game.input.setUiCapture(true);
      }
    });
  }

  /** 暂停按钮热区（左上角 40×40，与 HUD 计时/金币不重叠） */
  private isPauseButtonHit(cx: number, cy: number): boolean {
    return cx >= 12 && cx <= 52 && cy >= 12 && cy <= 52;
  }

  private handleGameOverClick(cx: number, cy: number): void {
    const bx = (platform.screenWidth() - 180) / 2;
    const by = (platform.screenHeight() / 2) + 75;
    if (cx >= bx && cx <= bx + 180 && cy >= by && cy <= by + 45) {
      if (this.claimed) return;
      this.claimed = true;
      // 胜利赏金 +50：与 renderVictory 文案「含通关赏金」兑现一致
      const payout = this.goldGained + (this.isVictory ? 50 : 0);
      SaveManager.getInstance().addGold(payout);
      if (this.isVictory) {
        const save = SaveManager.getInstance().data;
        const next = this.currentStageConfig.id + 1;
        if (next <= STAGES.length && save.unlockedStages < next) {
          save.unlockedStages = next;
          SaveManager.getInstance().save();
        }
      }
      this.game.scene.start('menu');
    }
  }

  private handleUpgradeClick(cx: number, cy: number): void {
    // 防误触：弹窗出现后 400ms 内不接受任何点击（玩家还没看清选项）
    if (performance.now() < this.upgradeClickReadyAt) return;

    // 阶段2：效果确认——只认【确认继续】按钮，点其他处无效（强制玩家看清升级效果）
    if (this.appliedUpgrade) {
      const bw = 200, bh = 48;
      const bx = (platform.screenWidth() - bw) / 2;
      const by = platform.screenHeight() / 2 + 40;
      if (cx >= bx && cx <= bx + bw && cy >= by && cy <= by + bh) {
        this.appliedUpgrade = null;
        this.pendingLevelUps = Math.max(0, this.pendingLevelUps - 1);
        if (this.pendingLevelUps > 0) {
          this.triggerLevelUp();
        } else {
          this.isLevelUpPaused = false;
          this.game.input.setUiCapture(false);
          // 升级弹窗结束：清掉已过时的「即将升级」引导（弹窗本身就是三选一教学）
          if (this.hintText === GUIDE_LEVEL_UP) this.hintTimer = 0;
          this.guideQueue = this.guideQueue.filter((t) => t !== GUIDE_LEVEL_UP);
        }
      }
      return;
    }

    // 阶段1：选强化卡 → 应用并进入效果确认，不直接恢复战斗
    const cardWidth = Math.min(340, platform.screenWidth() * 0.88);
    const cardHeight = this.upgradeOptions.some((o) => o.statLines?.length) ? 100 : 72;
    const startY = (platform.screenHeight() - this.upgradeOptions.length * (cardHeight + 16)) / 2;

    for (let i = 0; i < this.upgradeOptions.length; i++) {
      const px = (platform.screenWidth() - cardWidth) / 2;
      const py = startY + i * (cardHeight + 16);
      if (cx >= px && cx <= px + cardWidth && cy >= py && cy <= py + cardHeight) {
        const opt = this.upgradeOptions[i];
        opt.apply();
        // 记录生效内容供确认面板展示
        this.appliedUpgrade = {
          title: opt.title,
          desc: opt.desc,
          statLines: opt.statLines ?? [],
        };
        this.upgradeOptions = [];
        return;
      }
    }
  }

  private triggerLevelUp(): void {
    this.isLevelUpPaused = true;
    this.game.input.setUiCapture(true);
    // 防误触（枫岚实测：弹窗跳出瞬间手指还按在攻击键上，抬手即误选）：
    // 吞掉弹窗出现前已按住的手指的抬起事件，且 400ms 内点击一律忽略（看清楚再选）
    this.game.swallowActiveTouches();
    this.upgradeClickReadyAt = performance.now() + 400;
    this.upgradeOptions = this.pickUpgradeOptions(this.buildUpgradePool());
  }

  /**
   * 构建本次升级完整候选池（与「抽 3」分离，便于取证/调试直接取整池真实卡）。
   * 每把武器 3 类独立强化 + 新武器卡 + 功能卡/被动卡。
   */
  private buildUpgradePool(): UpgradeOption[] {
    const pool: UpgradeOption[] = [];

    // 每把武器提供 3 类独立强化（枫岚：加攻速 / 加伤害 / 连发，不要大锅烩）：
    // ①伤害强化 ②攻速强化 ③连发强化——三选一时各有取舍，build 决策才有意义
    for (const w of this.weapons) {
      const wname = w.config.name;

      // ① 伤害强化：单发伤害 +2（冰链附「衰减同步提升」说明，定稿 §3.3）
      const curDmg = w.config.damage + w.damageBonus;
      const dmgStatLines = [`伤害: ${curDmg.toFixed(1)} → ${(curDmg + 2).toFixed(1)} (+2)`];
      if (w instanceof IceChainWeapon) dmgStatLines.push('弹跳衰减 ×0.80 同步提升');
      pool.push({
        title: `⚔️ 伤害强化: ${wname}`,
        desc: '单发伤害提升，打高血怪更有感',
        statLines: dmgStatLines,
        apply: () => {
          w.damageBonus += 2;
          w.level += 1;
          this.damageTexts.add(this.player.x, this.player.y - 25, `${wname} 伤害提升!`, w.config.color);
        },
      });

      // ② 攻速强化：冷却 ×0.88（约 -12%）；旋转飞刃特例=转速 +0.3 rad/s（cap 7.0，文案写「转速」）
      if (w instanceof SpinningBladeWeapon) {
        // 定稿裁定⑤：角速 cap 后转速卡移出池（死选项=浪费成长机会，F2 红线）
        if (!w.angularSpeedCapped) {
          const curAng = w.angularSpeed;
          const nextAng = Math.min(7.0, curAng + 0.3); // ANGULAR_SPEED_CAP
          pool.push({
            title: `⚡ 转速强化: ${wname}`,
            desc: '飞刃转速提升，切割节拍更密',
            statLines: [`转速: ${curAng.toFixed(2)} → ${nextAng.toFixed(2)} rad/s`],
            apply: () => {
              w.speedBonus += 1;
              w.level += 1;
              this.damageTexts.add(this.player.x, this.player.y - 25, `${wname} 转速提升!`, '#8be9fd');
            },
          });
        }
      } else {
        const curCd = Math.max(Weapon.MIN_COOLDOWN, w.config.cooldown * Math.pow(0.88, w.speedBonus));
        const nextCd = Math.max(Weapon.MIN_COOLDOWN, w.config.cooldown * Math.pow(0.88, w.speedBonus + 1));
        pool.push({
          title: `⚡ 攻速强化: ${wname}`,
          desc: '攻击间隔缩短，输出节拍更密',
          statLines: [`冷却: ${curCd.toFixed(2)}s → ${nextCd.toFixed(2)}s`],
          apply: () => {
            w.speedBonus += 1;
            w.level += 1;
            this.damageTexts.add(this.player.x, this.player.y - 25, `${wname} 攻速提升!`, '#8be9fd');
          },
        });
      }

      // ③ 连发/弹跳强化：countBonus 语义按武器映射
      //    （飞弹=平行弹 / 法球=+1 球 / 神雷=+1 落点 / 锁链=+1 弹跳 / 飞刃=+1 刃）
      let cntTitle: string;
      let cntDesc: string;
      let cntStatLines: string[];
      if (w instanceof IceChainWeapon) {
        const curT = w.chainTargets;
        cntTitle = `🔱 弹跳强化: ${wname}`;
        cntDesc = '弹跳目标数 +1（链条更长）';
        cntStatLines = [`弹跳目标: ${curT} → ${curT + 1}`];
      } else if (w instanceof SpinningBladeWeapon) {
        const curB = w.bladeCount;
        cntTitle = `🔱 连发强化: ${wname}`;
        cntDesc = '环绕飞刃数量 +1';
        cntStatLines = [`刃数: ${curB} → ${curB + 1}`];
      } else if (w instanceof OrbitalWeapon) {
        const curCnt = w.config.projectileCount + w.countBonus;
        cntTitle = `🔱 连发强化: ${wname}`;
        cntDesc = '环绕法球数量 +1';
        cntStatLines = [`连发数: ${curCnt} → ${curCnt + 1}`];
      } else if (w instanceof LightningWeapon) {
        const curCnt = w.config.projectileCount + w.countBonus;
        cntTitle = `🔱 连发强化: ${wname}`;
        cntDesc = '雷击目标 +1';
        cntStatLines = [`连发数: ${curCnt} → ${curCnt + 1}`];
      } else {
        const curCnt = w.config.projectileCount + w.countBonus;
        cntTitle = `🔱 连发强化: ${wname}`;
        cntDesc = '每次多发 1 枚平行飞弹';
        cntStatLines = [`连发数: ${curCnt} → ${curCnt + 1}`];
      }
      pool.push({
        title: cntTitle,
        desc: cntDesc,
        statLines: cntStatLines,
        apply: () => {
          w.countBonus += 1;
          w.level += 1;
          this.damageTexts.add(this.player.x, this.player.y - 25, `${wname} 连发提升!`, '#f1fa8c');
        },
      });
    }

    if (!this.weapons.some((w) => w instanceof OrbitalWeapon)) {
      pool.push({
        title: '🌟 获得新武器: 星辰法球 (Lv.1)',
        desc: '召唤围绕自身旋转的护体星球，极强贴身防守',
        apply: () => {
          const orb = new OrbitalWeapon();
          this.weapons.push(orb);
          (orb as OrbitalWeapon).playerRef = this.player;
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
    // 首批扩展武器（数值定稿 2026-10-24）
    if (!this.weapons.some((w) => w instanceof IceChainWeapon)) {
      pool.push({
        title: '❄️ 获得新武器: 冰霜锁链 (Lv.1)',
        desc: '命中弹跳 3 目标并减速 25%，锁住一片怪群',
        apply: () => {
          if (this.weapons.some((w) => w instanceof IceChainWeapon)) return; // 防重入
          this.weapons.push(new IceChainWeapon());
          this.damageTexts.add(this.player.x, this.player.y - 25, '领悟: 冰霜锁链!', '#74d4ff');
        },
      });
    }
    if (!this.weapons.some((w) => w instanceof SpinningBladeWeapon)) {
      pool.push({
        title: '🌀 获得新武器: 旋转飞刃 (Lv.1)',
        desc: '2 刃环绕穿透切割，无击退持续绞肉',
        apply: () => {
          if (this.weapons.some((w) => w instanceof SpinningBladeWeapon)) return; // 防重入
          const blade = new SpinningBladeWeapon();
          blade.playerRef = this.player;
          this.weapons.push(blade);
          this.damageTexts.add(this.player.x, this.player.y - 25, '领悟: 旋转飞刃!', '#ffb86c');
        },
      });
    }

    pool.push({
      title: '🍃 疾风步法: 游走身法',
      desc: '玩家移动速度提升 15%',
      statLines: [`移速: ${Math.round(this.player.speed)} → ${Math.round(this.player.speed * 1.15)} (+15%)`],
      apply: () => {
        this.player.speed *= 1.15;
        this.damageTexts.add(this.player.x, this.player.y - 25, '移速暴增!', '#50fa7b');
      },
    });
    pool.push({
      title: '💖 祝福甘霖: 生命恩典',
      desc: '生命上限增加 30 点，并瞬间充满生命值',
      statLines: [`生命上限: ${this.player.maxHp} → ${this.player.maxHp + 30} (+30)`, `HP: 回满`],
      apply: () => {
        this.player.maxHp += 30;
        this.player.hp = this.player.maxHp;
        this.damageTexts.add(this.player.x, this.player.y - 25, '生命回满!', '#ff79c6');
      },
    });

    // —— 被动升级卡 ×3（数值定稿 2026-10-24 §5；不做地面拾取，纯升级卡形态）——

    // 🛡 荆棘甲：接触反伤 25%（仅接触，弹幕不反）。定稿：不可叠，持有后移出池
    if (!this.player.thornsOwned) {
      pool.push({
        title: '🛡 荆棘甲: 反伤之刺',
        desc: '被怪撞击时，将接触伤害的 25% 反弹给攻击者',
        statLines: ['荆棘反伤: 受到接触伤害的 25% 会反弹给攻击者', '仅接触伤害生效（不可叠加）'],
        apply: () => {
          this.player.thornsOwned = true;
          this.damageTexts.add(this.player.x, this.player.y - 25, '荆棘反伤!', '#9ccc65');
        },
      });
    }

    // 📖 星辰智慧：经验加成 +15%/层，封顶 2 层（+30%）。定稿权重 ×0.7
    if (this.player.expBonusLayers < 2) {
      const nextBonus = this.player.expBonus + 0.15;
      pool.push({
        title: '📖 星辰智慧: 经验加成',
        desc: '击杀经验 +15%，升级更快',
        statLines: [
          this.player.expBonusLayers === 0
            ? '经验加成: +15%（击杀经验提升）'
            : `经验加成: +${Math.round(nextBonus * 100)}%（已达上限）`,
          `层数: ${this.player.expBonusLayers} → ${this.player.expBonusLayers + 1} / 2`,
        ],
        apply: () => {
          this.player.expBonusLayers = Math.min(2, this.player.expBonusLayers + 1);
          this.damageTexts.add(this.player.x, this.player.y - 25, '经验加成!', '#34d399');
        },
      });
    }

    // ✨ 不灭誓约：复活（每局 1 次，硬编码不可叠；持有或已触发均不进池）。定稿权重 ×0.9
    if (!this.player.reviveReady && !this.player.reviveUsed) {
      pool.push({
        title: '✨ 不灭誓约: 复活',
        desc: '死亡时以 30% 生命复活（每局限 1 次）',
        statLines: ['复活: 死亡时以 30% 生命复活（每局限 1 次）', '不可叠加'],
        apply: () => {
          this.player.reviveReady = true;
          this.damageTexts.add(this.player.x, this.player.y - 25, '不灭誓约!', '#ffd700');
        },
      });
    }

    return pool;
  }

  /**
   * 加权无放回抽 3 张（定稿 §6.2）：新武器卡 ×1.5 / 经验 ×0.7 / 复活 ×0.9 / 其余 ×1.0。
   * 不改 UpgradeOption 结构，只在抽取前加权；防双卡同屏/重复 apply。
   */
  private pickUpgradeOptions(pool: UpgradeOption[]): UpgradeOption[] {
    const weighted = pool.map((opt) => {
      let w = 1.0;
      if (opt.title.includes('获得新武器')) w = 1.5;
      else if (opt.title.includes('星辰智慧')) w = 0.7;
      else if (opt.title.includes('不灭誓约')) w = 0.9;
      return { opt, w };
    });
    const picked: UpgradeOption[] = [];
    for (let n = 0; n < 3 && weighted.length > 0; n++) {
      let total = 0;
      for (const item of weighted) total += item.w;
      let r = Math.random() * total;
      let idx = weighted.length - 1;
      for (let i = 0; i < weighted.length; i++) {
        r -= weighted[i].w;
        if (r <= 0) {
          idx = i;
          break;
        }
      }
      picked.push(weighted[idx].opt);
      weighted.splice(idx, 1);
    }
    return picked;
  }

  private onEnemyHit = (enemy: Enemy, damage: number, fromX?: number, fromY?: number, fx?: HitFx): void => {
    const talentBonus = SaveManager.getInstance().data.talents.strength * 0.04; // 系统总纲 D2：+15%/级→+4%/级（拆"力量主导"）
    const finalDamage = Math.round(damage * (1 + talentBonus));
    // 飘字加强（爽感基线）：常规伤害 18px；秒杀（伤害≥剩余HP）22px 白色加粗、位置略高
    const isKill = finalDamage >= enemy.hp;
    this.damageTexts.add(
      enemy.x,
      enemy.y - (isKill ? 14 : 0),
      String(finalDamage),
      isKill ? '#ffffff' : '#f1fa8c',
      isKill ? 22 : 18
    );
    // 命中粒子：fx 可覆盖颜色/数量/速度（冰链冰晶 4 个/110 速）；默认 5/90
    this.particles.emitBurst(
      enemy.x,
      enemy.y,
      fx?.particleColor ?? '#f1fa8c',
      fx?.particleCount ?? 5,
      fx?.particleSpeed ?? 90,
      2.5,
      0.25
    );
    // 击退旁路（工程对齐 E5）：飞刃 knockbackPower=0；其余默认 160
    enemy.takeDamage(finalDamage, fromX, fromY, fx?.knockbackPower ?? 160);
  };

  /**
   * 擦弹成功统一入口（F-3 连击 + T-2 首次强化）。
   * 任何擦弹路径（弹幕/身体）都调这里，保证连击计数与首次反馈只写一份。
   */
  private onGrazeSuccess(): void {
    // F-3 连击：3 秒窗口续期
    this.player.grazeCombo += 1;
    this.player.grazeComboTimer = 3.0;
    // T-2 首次擦弹强化：慢放 0.25s + 大字，成就感锚定
    if (!this.player.firstGrazeShown) {
      this.player.firstGrazeShown = true;
      this.timeScale = 0.3;
      this.timeStopTimer = 0.25;
      this.hintText = '✨ 擦弹成功！就是这种贴着弹幕的感觉！';
      this.hintTimer = 2.0;
    }
  }

  /**
   * 星辰爆发：擦弹能量满额自动触发，能量清零。
   * 对半径 200px 内所有敌人造成 50 + 等级*10 点伤害，
   * 玩家获得 0.5s 无敌帧，附带大范围粒子爆发、屏幕闪白与飘字。
   */
  private triggerStarBurst(): void {
    this.player.grazeEnergy = 0;
    // T-3 首次爆发教学：让玩家理解"攒 → 爆"资源循环
    if (!this.player.firstBurstShown) {
      this.player.firstBurstShown = true;
      this.hintText = '🌟 星辰爆发！能量攒满会自动释放';
      this.hintTimer = 2.5;
    }
    this.player.invincibleTime = 0.5;
    // 满额时停 0.1s（戏剧感：先冻结再爆发）
    this.timeScale = 0.0;
    this.timeStopTimer = 0.1;

    // 范围伤害（半径 200px）
    const burstRadius = 200;
    const burstDamage = 50 + this.player.level * 10;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - this.player.x, e.y - this.player.y);
      if (d <= burstRadius) {
        // 飘字加强：与 onEnemyHit 同款——常规 18px，秒杀 22px 白色加粗略高
        const isKill = burstDamage >= e.hp;
        this.damageTexts.add(
          e.x,
          e.y - (isKill ? 14 : 0),
          String(burstDamage),
          isKill ? '#ffffff' : '#ffd700',
          isKill ? 22 : 18
        );
        e.takeDamage(burstDamage, this.player.x, this.player.y, 200);
      }
    }

    // 视觉：大范围金色粒子爆发 + 屏幕闪白 + 飘字
    this.particles.emitBurst(this.player.x, this.player.y, '#ffd700', 40, 320, 5, 0.7);
    this.particles.emitBurst(this.player.x, this.player.y, '#fff6a3', 24, 220, 4, 0.55);
    this.screenFlashTime = 0.25;
    this.damageTexts.add(this.player.x, this.player.y - 40, '🌟 星辰爆发!', '#ffd700');
    // 系统总纲 D3：爆发回血 12+2×level 封顶 30（"残血爆发捡回一口气"；非连击回血）
    const healAmount = Math.min(30, 12 + 2 * this.player.level);
    const missing = this.player.maxHp - this.player.hp;
    if (missing > 0) {
      const healed = Math.min(healAmount, missing);
      this.player.hp += healed;
      this.damageTexts.add(this.player.x, this.player.y - 58, `+${healed}`, '#50fa7b');
    }
    this.game.camera.shake(0.5);
  }

  /**
   * 新手引导横幅统一入口（ENG-D-VISUAL-01）。
   * 三条引导互不打断：正在播引导则排队，播完再上（保证 3s 展示时长不被截断）。
   */
  private showGuideBanner(text: string): void {
    const guideActive =
      this.hintTimer > 0 &&
      (this.hintText === GUIDE_MOVE || this.hintText === GUIDE_FIRE || this.hintText === GUIDE_LEVEL_UP);
    if (guideActive) {
      if (!this.guideQueue.includes(text)) this.guideQueue.push(text);
      return;
    }
    this.hintText = text;
    this.hintTimer = 3;
  }

  /* ========== 主循环 ========== */
  public update(dt: number): void {
    // 攻击长按检测（每帧轮询，弹窗期也需运行以便状态正确）
    this.game.input.update();
    // 死亡过渡计时（必须在早退之前递减）
    if (this.dyingTimer > 0) {
      this.dyingTimer -= dt;
      if (this.dyingTimer <= 0) {
        this.gameOver = true;
        this.game.input.setUiCapture(true);
      }
    }
    // 星辰爆发时停（0.1s 冻结后恢复）
    if (this.timeStopTimer > 0) {
      this.timeStopTimer -= dt;
      if (this.timeStopTimer <= 0) {
        this.timeScale = 1;
      }
    }
    if (this.gameOver || this.isVictory || this.isLevelUpPaused || this.isPaused || this.dyingTimer > 0) return;

    // 时间缩放（星辰爆发时停效果）
    dt *= this.timeScale;
    this.gameTime += dt;

    this.game.context.playerX = this.player.x;
    this.game.context.playerY = this.player.y;

    const moveInput = this.game.input.getMovement();
    this.player.update(dt, moveInput);

    this.game.camera.update(dt);

    const viewRadius = Math.hypot(platform.screenWidth(), platform.screenHeight()) / 2;
    this.spawner.update(
      dt, this.gameTime,
      this.player.x, this.player.y,
      viewRadius, this.enemies,
      this.currentStageConfig,
      (bossName) => {
        this.bossWarningTimer = 3.5;
        this.bossWarningText = `⚠️ ${bossName} 降临！⚠️`;
        this.game.camera.shake(0.65);
      }
    );
    if (this.bossWarningTimer > 0) this.bossWarningTimer -= dt;

    this.activeBoss = this.enemies.find((e) => e.config.isBoss && !e.dead) || null;

    for (const e of this.enemies) e.update(dt, this.player.x, this.player.y);

    // 射手怪发射毒液弹（走 bulletPool 复用，防每发 new 一次 GC 尖峰）
    for (const e of this.enemies) {
      if (e.wantShoot && !e.dead) {
        e.wantShoot = false;
        const dir = e.shootDir;
        const b = this.bulletPool.acquire();
        // E-2 教学慢弹：每关前 3 发 135px/s（正式 220），擦弹窗口 ~215ms，新手来得及贴
        const teaching = this.teachingShotsLeft > 0;
        if (teaching) this.teachingShotsLeft--;
        b.reset(e.x, e.y, dir.x, dir.y, teaching ? 135 : 220);
        this.enemyBullets.push(b);
      }
    }

    // 攻击输入（v3）：右半屏轻点=单发（自动瞄准）/ 长按拖动=连发，统一 PC+移动端
    const playerScreen = {
      x: this.player.x - this.game.camera.x,
      y: this.player.y - this.game.camera.y,
    };
    const attack = this.game.input.getAttack(playerScreen);
    // 新手引导2：首次瞄准输入（右屏拖动/PC 鼠标按下）教轻点/长按（每局一次）
    if (!this.guideFireShown && attack) {
      this.guideFireShown = true;
      this.showGuideBanner(GUIDE_FIRE);
    }
    let fireAim = attack ? { x: attack.aimX, y: attack.aimY } : null;
    // 轻点单发方向已改为落点方向（InputManager 内解析），此处不再走 autoAim

    for (const w of this.weapons) {
      // 皮肤弹道配色：每帧同步（含升级解锁的新武器自动跟色）
      w.bulletTint = this.player.skin.bulletColor;
      // 只有单击（hold=false 的一次性 firing）才登记预输入；长按由 aimDir 驱动冷却节拍连射
      w.update(dt, this.player, this.enemies, fireAim, attack?.firing === true && attack?.hold === false && w.manual);
      w.updateProjectiles(dt, this.enemies, this.onEnemyHit);
    }

    // 敌方子弹更新 + 命中/擦弹判定（无敌帧可躲；离场/命中弹回 bulletPool）
    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      const b = this.enemyBullets[i];
      b.update(dt);
      if (b.dead) {
        this.enemyBullets.splice(i, 1);
        this.bulletPool.release(b);
        continue;
      }
      const d = Math.hypot(b.x - this.player.x, b.y - this.player.y);
      const hitRadius = b.radius + this.player.radius;
      if (d < hitRadius) {
        b.dead = true;
        this.enemyBullets.splice(i, 1);
        this.bulletPool.release(b);
        if (!this.player.invincible) {
          this.player.hp -= b.damage;
          // 受伤断连：擦弹连击惩罚明确
          this.player.grazeCombo = 0;
          this.player.grazeComboTimer = 0;
          this.damageTexts.add(this.player.x, this.player.y, `-${b.damage}`, '#a3e635');
          this.particles.emitBurst(this.player.x, this.player.y, '#a3e635', 8, 120);
          this.game.camera.shake(0.2);
          this.damageFlashTime = 0.25;
          this.player.hitFlashTime = 0.15;
        } else {
          // 完美闪避！
          this.damageTexts.add(this.player.x, this.player.y - 20, '闪避!', '#8be9fd');
        }
      } else if (d < this.player.grazeRadius && !b.grazed) {
        // 擦弹：差一点命中（距离 < 擦弹半径且 >= 碰撞半径），每颗子弹只计一次
        b.grazed = true;
        this.player.grazeEnergy += 8;
        // 强视觉反馈：金色扩散圆环 + 屏幕边缘金闪 + 飘字聚合
        this.particles.emitBurst(b.x, b.y, '#ffd700', 12, 140, 3, 0.35);
        this.particles.emitBurst(b.x, b.y, '#fff6a3', 6, 100, 2.5, 0.25);
        this.damageTexts.add(this.player.x, this.player.y - 20, '✨ 擦弹! +8', '#ffd700');
        // 屏幕边缘金闪 0.15s
        this.grazeFlashTime = 0.15;
        this.onGrazeSuccess();
        // 能量满自动触发星辰爆发（清零能量）
        if (this.player.grazeEnergy >= this.player.grazeEnergyMax) {
          this.triggerStarBurst();
        }
      }
    }

    this.contactDamageCooldown -= dt;
    if (this.contactDamageCooldown <= 0 && !this.player.invincible) {
      for (const e of this.enemies) {
        if (e.dead) continue;
        const dist = Math.hypot(e.x - this.player.x, e.y - this.player.y);
        const hitDist = e.config.radius + this.player.radius;
        // 身体擦弹：距离在 [碰撞半径, 擦弹半径) 时计一次
        if (dist >= hitDist && dist < this.player.grazeRadius) {
          // 每 0.4s 每个敌人最多计一次身体擦弹（独立 bodyGrazeCd 冷却，防持续贴身刷能量）
          if (e.bodyGrazeCd <= 0) {
            e.bodyGrazeCd = 0.4;
            this.player.grazeEnergy += 4;
            this.particles.emitBurst(e.x, e.y, '#ffd700', 8, 100, 2.5, 0.3);
            this.damageTexts.add(this.player.x, this.player.y - 20, '✨ 擦弹! +4', '#ffd700');
            this.grazeFlashTime = 0.15;
            this.onGrazeSuccess();
            if (this.player.grazeEnergy >= this.player.grazeEnergyMax) {
              this.triggerStarBurst();
            }
          }
        }
        if (dist < hitDist) {
          this.player.hp -= e.contactDamage;
          // 受伤断连
          this.player.grazeCombo = 0;
          this.player.grazeComboTimer = 0;
          this.damageTexts.add(this.player.x, this.player.y, `-${e.contactDamage}`, '#ff5555');
          this.particles.emitBurst(this.player.x, this.player.y, '#ff5555', 10, 140);
          this.game.camera.shake(0.25);
          this.damageFlashTime = 0.25;
          this.player.hitFlashTime = 0.15;
          this.contactDamageCooldown = 0.45;
          // 荆棘反伤：floor(接触伤害×0.25) 最低 1，反给该怪（仅接触，弹幕不反——定稿 §5.1）
          if (this.player.thornsRate > 0) {
            const reflect = Math.max(1, Math.floor(e.contactDamage * this.player.thornsRate));
            e.takeDamage(reflect); // 无击退：不传 fromX/fromY
            this.damageTexts.add(e.x, e.y - 10, `${reflect} 荆棘`, '#9ccc65');
            this.particles.emitBurst(e.x, e.y, '#9ccc65', 4, 90, 2, 0.25);
          }
          break;
        }
      }
    }

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e.dead) continue;

      // 体验快改（用户拍板：拾取物"不飞直加"）——击杀即时入账，死亡位飘字。
      // 不再创建 ExpGem/GoldCoin 飞行实体：飞行轨迹视觉上像怪冲撞（体验红线：拾取物和怪物混淆=返工）。
      if (e.expReward > 0) {
        // 星辰智慧：exp = max(1, round(base × (1 + 0.15×layers)))（定稿 §5.2）
        const expGain = Math.max(1, Math.round(e.expReward * (1 + this.player.expBonus)));
        this.player.exp += expGain;
        this.damageTexts.add(e.x, e.y - 8, `+${expGain} EXP`, '#34d399');
      }
      let goldDrop = 0;
      if (e.config.isBoss) {
        goldDrop = 160; // 原 8×20 金币直加入账
        // M2：Boss 死与玩家死同帧时胜利优先——先到手的胜利不能被 gameOver 覆盖。
        // 结算金币由 claimed 锁单次兑现（点击结算按钮），不在此处直接 addGold，
        // 避免同一帧既算胜利又算失败的重复/丢失路径。
        this.isVictory = true;
        this.gameOver = false;
        this.game.camera.shake(0.9);
      } else if (Math.random() < 0.35) {
        goldDrop = 5;
      }
      if (goldDrop > 0) {
        this.goldGained += goldDrop;
        this.damageTexts.add(e.x, e.y + 10, `+${goldDrop} 💰`, '#f1fa8c');
      }
      // 升级结算（原宝石拾取路径同款；B1 吞级队列保留，一次多级不吞）
      while (this.player.exp >= this.player.nextLevelExp) {
        this.player.exp -= this.player.nextLevelExp;
        this.player.level += 1;
        this.player.nextLevelExp = Math.floor(this.player.nextLevelExp * 1.5); // D方案：×1.45 → ×1.50（防升级弹窗风暴）
        this.pendingLevelUps += 1;
      }
      // 击杀粒子：小怪 12 → 20（爽感基线）；Boss 60 不动
      this.particles.emitBurst(e.x, e.y, e.config.color, e.config.isBoss ? 60 : 20, 180, e.config.isBoss ? 6 : 3, 0.6);
      this.enemies.splice(i, 1);
      this.spawner.releaseEnemy(e);
      this.killCount++;
    }
    // 击杀入账后统一弹升级（一帧多杀时 pendingLevelUps 排队，triggerLevelUp 内部锁 isLevelUpPaused）
    if (this.pendingLevelUps > 0 && !this.isLevelUpPaused) {
      this.triggerLevelUp();
    }

    for (let i = this.gems.length - 1; i >= 0; i--) {
      const g = this.gems[i];
      if (g.update(dt, this.player.x, this.player.y)) {
        this.player.exp += g.value;
        this.particles.emitBurst(g.x, g.y, '#50fa7b', 4, 80, 2, 0.25);
        this.gems.splice(i, 1);
        // B1：升级吞级队列——一次吃多颗宝石可能连升多级，逐级排队弹窗，
        // 不让后面的升级被"吞"掉（原版一次 triggerLevelUp 会覆盖前一次的 upgradeOptions）。
        while (this.player.exp >= this.player.nextLevelExp) {
          this.player.exp -= this.player.nextLevelExp;
          this.player.level += 1;
          this.player.nextLevelExp = Math.floor(this.player.nextLevelExp * 1.5); // D方案：×1.45 → ×1.50（防升级弹窗风暴）
          this.pendingLevelUps += 1;
        }
        if (this.pendingLevelUps > 0 && !this.isLevelUpPaused) {
          this.triggerLevelUp();
        }
      } else if (g.dead) {
        this.gems.splice(i, 1);
      }
    }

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

    // 屏幕闪白衰减（星辰爆发）
    if (this.screenFlashTime > 0) this.screenFlashTime -= dt;
    if (this.damageFlashTime > 0) this.damageFlashTime -= dt;
    if (this.grazeFlashTime > 0) this.grazeFlashTime -= dt;
    // 新手引导1：开局 0.8s 后教移动/瞄准（每局一次）
    if (!this.guideMoveShown && this.gameTime >= 0.8) {
      this.guideMoveShown = true;
      this.showGuideBanner(GUIDE_MOVE);
    }
    // 新手引导3：经验条 ≥85%（升级前）预告三选一（每局一次）
    if (!this.guideLevelUpShown && this.player.exp / this.player.nextLevelExp >= 0.85) {
      this.guideLevelUpShown = true;
      this.showGuideBanner(GUIDE_LEVEL_UP);
    }
    if (this.hintTimer > 0) {
      this.hintTimer -= dt;
      // 当前横幅播完后接排队的引导（若有）
      if (this.hintTimer <= 0 && this.guideQueue.length > 0) {
        this.hintText = this.guideQueue.shift()!;
        this.hintTimer = 3;
      }
    }
    if (this.player.hitFlashTime > 0) this.player.hitFlashTime -= dt;

    this.particles.update(dt);
    this.damageTexts.update(dt);
    this.game.camera.follow(this.player.x, this.player.y);

    // 死亡两段式：先粒子爆散+去色 0.6s，再弹结算（递减在 update 开头处理）
    if (this.player.hp <= 0 && this.dyingTimer <= 0 && !this.gameOver) {
      // 不灭誓约：死亡结算前触发复活（每局 1 次，硬编码不可叠）
      // 定稿 §5.3：ceil(maxHp×0.3) + 1.2s 无敌 + 闪白 0.3s + 大字；不清场不击退
      if (this.player.reviveReady) {
        this.player.reviveReady = false;
        this.player.reviveUsed = true;
        this.player.hp = Math.ceil(this.player.maxHp * 0.3);
        this.player.invincibleTime = 1.2;
        this.damageTexts.add(this.player.x, this.player.y - 28, '复活!', '#ffd700', 22);
        this.particles.emitBurst(this.player.x, this.player.y, '#ffd700', 16, 150, 3, 0.5);
        this.game.camera.shake(0.3);
        this.screenFlashTime = 0.3;
      } else {
        this.dyingTimer = 0.6;
        this.game.camera.shake(0.5);
        // 死亡粒子爆散
        this.particles.emitBurst(this.player.x, this.player.y, '#ff5555', 30, 200, 3, 0.6);
        this.particles.emitBurst(this.player.x, this.player.y, '#ffffff', 15, 150, 2.5, 0.5);
      }
    }
  }

  /* ========== 渲染 ========== */
  public render(ctx: CanvasRenderingContext2D): void {
    const camX = this.game.camera.x;
    const camY = this.game.camera.y;

    this.renderGround(ctx, camX, camY);

    for (const g of this.gems) g.render(ctx, g.x - camX, g.y - camY);
    for (const c of this.coins) c.render(ctx, c.x - camX, c.y - camY);
    this.particles.render(ctx, camX, camY);
    for (const e of this.enemies) e.render(ctx, e.x - camX, e.y - camY);
    for (const b of this.enemyBullets) b.render(ctx, b.x - camX, b.y - camY);
    this.renderGrazeRing(ctx, camX, camY);
    this.player.render(ctx, this.player.x - camX, this.player.y - camY);
    for (const w of this.weapons) w.renderProjectiles(ctx, camX, camY);
    this.damageTexts.render(ctx, camX, camY);

    // 攻击方向指示器（擦弹圈边缘的小箭头图标）
    this.game.input.renderAimIndicator(
      ctx,
      { x: this.player.x - camX, y: this.player.y - camY },
      this.player.grazeRadius
    );

    this.renderHUD(ctx);
    this.renderBossBar(ctx);
    this.renderBossEdgeArrow(ctx, camX, camY);
    this.renderHintBanner(ctx);
    this.renderOrientationHint(ctx);

    // 星辰爆发屏幕闪白（覆盖整个画面，随时间衰减）
    if (this.screenFlashTime > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(1, this.screenFlashTime / 0.25)})`;
      ctx.fillRect(0, 0, platform.screenWidth(), platform.screenHeight());
      ctx.restore();
    }
    // 受伤红边 vignette（0.25s 衰减）
    if (this.damageFlashTime > 0) {
      const dv = Math.min(1, this.damageFlashTime / 0.25);
      const grad = ctx.createRadialGradient(
        platform.screenWidth() / 2, platform.screenHeight() / 2,
        Math.min(platform.screenWidth(), platform.screenHeight()) * 0.35,
        platform.screenWidth() / 2, platform.screenHeight() / 2,
        Math.max(platform.screenWidth(), platform.screenHeight()) * 0.65
      );
      grad.addColorStop(0, 'rgba(255, 0, 0, 0)');
      grad.addColorStop(1, `rgba(255, 0, 0, ${dv * 0.45})`);
      ctx.save();
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, platform.screenWidth(), platform.screenHeight());
      ctx.restore();
    }
    // 死亡去色过渡（dyingTimer 期间变暗）
    if (this.dyingTimer > 0) {
      const dark = 1 - (this.dyingTimer / 0.6);
      ctx.save();
      ctx.fillStyle = `rgba(0, 0, 0, ${dark * 0.5})`;
      ctx.fillRect(0, 0, platform.screenWidth(), platform.screenHeight());
      ctx.restore();
    }
    // 擦弹金闪（屏幕边缘，0.15s）
    if (this.grazeFlashTime > 0) {
      const gv = Math.min(1, this.grazeFlashTime / 0.15);
      const grad = ctx.createRadialGradient(
        platform.screenWidth() / 2, platform.screenHeight() / 2,
        Math.min(platform.screenWidth(), platform.screenHeight()) * 0.3,
        platform.screenWidth() / 2, platform.screenHeight() / 2,
        Math.max(platform.screenWidth(), platform.screenHeight()) * 0.6
      );
      grad.addColorStop(0, 'rgba(255, 215, 0, 0)');
      grad.addColorStop(1, `rgba(255, 215, 0, ${gv * 0.3})`);
      ctx.save();
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, platform.screenWidth(), platform.screenHeight());
      ctx.restore();
    }

    // 暂停按钮（P1-1：战斗中常驻左上角；升级弹窗/结算页让位不画）
    if (!this.gameOver && !this.isVictory && !this.isLevelUpPaused) {
      this.renderPauseButton(ctx);
    }
    if (this.isPaused) this.renderPauseOverlay(ctx);

    if (this.isLevelUpPaused) this.renderUpgradeModal(ctx);
    if (this.gameOver) this.renderGameOver(ctx);
    else if (this.isVictory) this.renderVictory(ctx);
  }

  /* ---------- 渲染私有方法 ---------- */

  /**
   * S 层：擦弹判定环可视化（嵌入第一层——把判定带画出来）。
   * 空间语言：红内 = 中弹区，金带 = 擦弹区，环外 = 安全区。
   * S-3：敌弹进入环内时金环亮度 ×1.6 并脉冲闪动。
   */
  private renderGrazeRing(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    const px = this.player.x - camX;
    const py = this.player.y - camY;
    const grazeR = this.player.grazeRadius;
    const hitR = this.player.radius;

    // S-3 逼近脉冲：环内有敌弹时增亮脉冲
    let bulletNear = false;
    for (const b of this.enemyBullets) {
      const d = Math.hypot(b.x - this.player.x, b.y - this.player.y);
      if (d < grazeR) { bulletNear = true; break; }
    }
    const pulse = bulletNear ? 1.6 + Math.sin(this.gameTime * 18) * 0.5 : 1;

    ctx.save();
    // S-2 危险区（命中区内圈红/橙）
    ctx.beginPath();
    ctx.arc(px, py, hitR, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 100, 60, ${0.22 * Math.min(pulse, 1.4)})`;
    ctx.fill();

    // S-1 擦弹环（金色细环 = 擦弹半径，常驻低透明）
    ctx.beginPath();
    ctx.arc(px, py, grazeR, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 215, 0, ${0.3 * pulse})`;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  private renderGround(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    const W = platform.screenWidth();
    const H = platform.screenHeight();
    // 方案F 双层视差：远层星空 0.35× + 近层程序化 0.9×，产生"在世界里穿行"纵深感。
    // 无图回退纯色+网格（白屏零容忍）；P1 起按 stageId 分图
    const bg = this.currentStageConfig.id === 1 ? this.game.assets.get('bg_star') : null;

    if (bg) {
      // z0: 远层星空位图 mirror-tile 视差滚动（相机 × 0.35 反向偏移，无限平铺）
      ParallaxBackground.drawFar(ctx, bg, camX, camY, W, H);
      // z1: 暗色罩 rgba(themeColor, 0.50)——压暗保粉彩怪物剪影可读（强制项）
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = this.currentStageConfig.themeColor;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    } else {
      // 回退：现纯色底
      ctx.fillStyle = this.currentStageConfig.themeColor;
      ctx.fillRect(0, 0, W, H);

      // z2: 网格——仅无图回退时绘制（纯色底需要坐标感）。
      // 体验快改：位图背景加载成功时完全跳过网格线（用户："背景还有很多线条，观感不好"）。
      const gridSize = 64;
      ctx.save();
      ctx.strokeStyle = this.currentStageConfig.gridColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = -(camX % gridSize); x < W; x += gridSize) {
        ctx.moveTo(x, 0); ctx.lineTo(x, H);
      }
      for (let y = -(camY % gridSize); y < H; y += gridSize) {
        ctx.moveTo(0, y); ctx.lineTo(W, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // z3: 近层程序化前景（光点/暗色几何，0.9× 快速滚动）——补足近处掠过感
    ParallaxBackground.drawNear(ctx, camX, camY, W, H);
  }

  private renderHUD(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    const W = platform.screenWidth();
    const minutes = Math.floor(this.gameTime / 60).toString().padStart(2, '0');
    const seconds = Math.floor(this.gameTime % 60).toString().padStart(2, '0');

    // —— 行1（y=30）：计时居中；收益/击杀右上（暂停键 12~52 让开左侧）——
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 20px "Segoe UI", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(`${minutes}:${seconds}`, W / 2, 30);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f1fa8c'; ctx.font = 'bold 12px sans-serif';
    ctx.fillText(`💰 ${this.goldGained}`, W - 14, 22);
    ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.font = '11px sans-serif';
    ctx.fillText(`击杀 ${this.killCount}`, W - 14, 40);

    // —— 行2（y=54）：关卡名居中独占一行（不再与 Lv/星辰 同行，根治重叠）——
    ctx.font = '11px sans-serif'; ctx.fillStyle = '#8be9fd'; ctx.textAlign = 'center';
    ctx.fillText(this.currentStageConfig.name, W / 2, 54);

    // —— 行3（y=66）：大血条（宽度自适应，右侧留出 Lv 空间）——
    const hpBarW = Math.min(220, W * 0.52);
    const hpBarH = 14;
    const hpBarX = 16;
    const hpBarY = 66;
    const hpRatio = Math.max(0, Math.min(1, this.player.hp / this.player.maxHp));
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(hpBarX - 1, hpBarY - 1, hpBarW + 2, hpBarH + 2);
    const isLowHp = hpRatio < 0.3;
    const pulse = isLowHp ? 0.6 + Math.sin(this.gameTime * 8) * 0.4 : 1;
    const hpGrad = ctx.createLinearGradient(hpBarX, hpBarY, hpBarX, hpBarY + hpBarH);
    if (isLowHp) {
      hpGrad.addColorStop(0, `rgba(255, 60, 60, ${pulse})`);
      hpGrad.addColorStop(1, `rgba(200, 30, 30, ${pulse})`);
    } else {
      hpGrad.addColorStop(0, '#50fa7b');
      hpGrad.addColorStop(1, '#2ecc71');
    }
    ctx.fillStyle = hpGrad;
    ctx.fillRect(hpBarX, hpBarY, hpBarW * hpRatio, hpBarH);
    ctx.strokeStyle = isLowHp ? `rgba(255, 60, 60, ${pulse})` : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(hpBarX - 1, hpBarY - 1, hpBarW + 2, hpBarH + 2);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(`${Math.ceil(this.player.hp)}/${this.player.maxHp}`, hpBarX + hpBarW / 2, hpBarY + 10);

    // Lv 标签（血条右侧同行，不压暂停键）
    ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#f8f8f2';
    ctx.fillText(`Lv.${this.player.level}`, hpBarX + hpBarW + 12, hpBarY + 11);

    // 不灭誓约状态指示（定稿 §5.3：持有中显示，复活消耗后消失——状态可读）
    if (this.player.reviveReady) {
      ctx.font = 'bold 11px sans-serif';
      ctx.fillStyle = '#ffd700';
      ctx.fillText('✨复活', hpBarX + hpBarW + 64, hpBarY + 11);
    }

    // 不灭誓约 HUD 指示（定稿 §5.3：持有显示，消耗后消失——状态可读）
    if (this.player.reviveReady) {
      ctx.font = 'bold 12px sans-serif';
      ctx.fillStyle = '#ffd700';
      ctx.fillText('✨复活×1', hpBarX + hpBarW + 58, hpBarY + 11);
    }

    // —— 行4（y=90）：经验条（Lv 右侧起，宽度自适应）——
    const expBarX = hpBarX;
    const expBarY = 90;
    const expBarW = Math.min(300, W * 0.62);
    const expBarH = 7;
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(expBarX, expBarY, expBarW, expBarH);
    ctx.fillStyle = '#50fa7b';
    ctx.fillRect(expBarX, expBarY, expBarW * Math.min(1, this.player.exp / this.player.nextLevelExp), expBarH);

    // —— 行5（y=106）：星辰能量条（独占一行，标签左、连击右）——
    const grazeBarX = expBarX + 48;
    const grazeBarY = 106;
    const grazeBarW = Math.min(180, W * 0.42);
    const grazeBarH = 9;
    const grazeRatio = Math.max(0, Math.min(1, this.player.grazeEnergy / this.player.grazeEnergyMax));
    ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#ffd700';
    ctx.fillText('⭐ 星辰', expBarX, grazeBarY + 8);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.fillRect(grazeBarX, grazeBarY, grazeBarW, grazeBarH);
    if (grazeRatio > 0) {
      const flash = grazeRatio >= 1 ? 0.55 + Math.sin(this.gameTime * 12) * 0.45 : 1;
      const grad = ctx.createLinearGradient(grazeBarX, grazeBarY, grazeBarX + grazeBarW, grazeBarY);
      grad.addColorStop(0, `rgba(255, 184, 0, ${flash})`);
      grad.addColorStop(1, `rgba(255, 235, 150, ${flash})`);
      ctx.fillStyle = grad;
      ctx.fillRect(grazeBarX, grazeBarY, grazeBarW * grazeRatio, grazeBarH);
    }
    // F-3 连击显示：能量条尾部"擦弹 ×N"
    if (this.player.grazeCombo >= 2) {
      const comboAlpha = Math.min(1, this.player.grazeComboTimer / 1.0);
      const comboColor = this.player.grazeComboTimer > 1 ? '#ffd700' : '#aaaaaa';
      ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'left';
      ctx.fillStyle = comboColor;
      ctx.globalAlpha = 0.5 + comboAlpha * 0.5;
      ctx.fillText(`擦弹 ×${this.player.grazeCombo}`, grazeBarX + grazeBarW + 8, grazeBarY + 8);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  /**
   * T 层：教学横幅（开局提示 / 首次擦弹 / 首次爆发）。
   * 顶部横幅式，轻量不打断战斗；展示时间到点自动淡出。
   */
  private renderHintBanner(ctx: CanvasRenderingContext2D): void {
    if (this.hintTimer <= 0 || !this.hintText) return;
    ctx.save();
    // 淡入淡出（首尾 0.3s）
    const alpha = Math.min(1, this.hintTimer / 0.3);
    ctx.globalAlpha = alpha;

    // 竖屏自适应：字号随屏宽缩，长文本折两行（根治窄屏截断）
    const screenW = platform.screenWidth();
    const isPortrait = platform.screenHeight() > screenW;
    let fontPx = isPortrait ? 13 : 15;
    const maxTextW = screenW * (isPortrait ? 0.92 : 0.88) - 24;
    ctx.font = `bold ${fontPx}px sans-serif`;

    // 折行：超出最大宽度则按中点（或最近空格）折成两行
    let lines: string[] = [this.hintText];
    if (ctx.measureText(this.hintText).width > maxTextW) {
      // 尝试找空格折行；无空格按字数折半
      const mid = Math.floor(this.hintText.length / 2);
      let splitAt = this.hintText.lastIndexOf('，', mid);
      if (splitAt < mid * 0.4) splitAt = this.hintText.lastIndexOf('、', mid);
      if (splitAt < mid * 0.4) splitAt = this.hintText.indexOf('，', mid);
      if (splitAt < mid * 0.4) splitAt = mid;
      lines = [this.hintText.slice(0, splitAt + 1), this.hintText.slice(splitAt + 1)];
      // 仍超宽则逐级缩字号
      while (
        (ctx.measureText(lines[0]).width > maxTextW || ctx.measureText(lines[1]).width > maxTextW) &&
        fontPx > 10
      ) {
        fontPx -= 1;
        ctx.font = `bold ${fontPx}px sans-serif`;
      }
    }

    const lineH = fontPx + 4;
    const h = lineH * lines.length + 14;
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const w = Math.min(screenW * (isPortrait ? 0.92 : 0.88), widest + 28);
    const x = (screenW - w) / 2;
    const yTop = 126; // 下移避开 HUD 行5
    // 半透明底条
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(x, yTop, w, h);
    ctx.strokeStyle = 'rgba(255, 215, 0, 0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, yTop, w, h);
    // 文字（居中，逐行）
    ctx.fillStyle = '#ffe9a3';
    ctx.textAlign = 'center';
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], screenW / 2, yTop + 12 + fontPx + i * lineH);
    }
    ctx.restore();
  }

  /**
   * 横屏引导：竖屏时右下角轻提示「横屏体验更佳」（不强制，可忽略）。
   * 只在战斗场景显示，手机竖屏最常见问题的低成本缓解。
   */
  private renderOrientationHint(ctx: CanvasRenderingContext2D): void {
    const W = platform.screenWidth();
    const H = platform.screenHeight();
    if (H <= W) return; // 横屏不提示
    ctx.save();
    ctx.globalAlpha = 0.45;
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#c9d1d9';
    ctx.fillText('🔄 横屏体验更佳', W - 12, H - 14);
    ctx.restore();
  }

  private renderBossBar(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    if (this.bossWarningTimer > 0) {
      const alpha = 0.5 + Math.sin(this.gameTime * 12) * 0.5;
      // 竖屏自适应字号（22px 窄屏截断 → 按屏宽缩到 16）
      const screenW = platform.screenWidth();
      let warnPx = 22;
      ctx.font = `bold ${warnPx}px sans-serif`;
      while (ctx.measureText(this.bossWarningText).width > screenW * 0.9 && warnPx > 16) {
        warnPx -= 1;
        ctx.font = `bold ${warnPx}px sans-serif`;
      }
      ctx.fillStyle = `rgba(255, 85, 85, ${alpha * 0.9})`;
      ctx.textAlign = 'center';
      ctx.fillText(this.bossWarningText, screenW / 2, 95);
    }
    // 体验快改：Boss 活着即血条常显（activeBoss 每帧刷新、无进屏判定，不用等 Boss 进屏）
    if (this.activeBoss) {
      const bw = Math.min(400, platform.screenWidth() * 0.85);
      const bh = 14;
      const bx = (platform.screenWidth() - bw) / 2;
      const by = 80;
      ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
      ctx.fillStyle = '#ff5555';
      ctx.fillRect(bx, by, bw * Math.max(0, this.activeBoss.hp / this.activeBoss.maxHp), bh);
      ctx.strokeStyle = '#bd93f9'; ctx.lineWidth = 1.5; ctx.strokeRect(bx - 2, by - 2, bw + 4, bh + 4);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(`${this.activeBoss.config.name} (${this.activeBoss.hp}/${this.activeBoss.maxHp})`, platform.screenWidth() / 2, by + 11);
    }
    ctx.restore();
  }

  /**
   * 体验快改：Boss 屏幕外时贴屏幕边缘画方向箭头（用户拍板：边缘箭头，不做地图——无地形幸存者定位禁改项）。
   * 指向 Boss 世界坐标相对玩家/相机的方向；沿用 renderAimIndicator 的三角箭头+半透明风格。
   */
  private renderBossEdgeArrow(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    const boss = this.activeBoss;
    if (!boss || boss.dead) return;

    const W = platform.screenWidth();
    const H = platform.screenHeight();
    const sx = boss.x - camX;
    const sy = boss.y - camY;

    // 屏内（含边距）不画箭头——血条+本体已够指引
    const inset = 28;
    if (sx >= inset && sx <= W - inset && sy >= inset && sy <= H - inset) return;

    // 相对屏幕中心（相机跟随玩家，中心≈玩家）的方向
    const cx = W / 2;
    const cy = H / 2;
    const dx = sx - cx;
    const dy = sy - cy;
    const dist = Math.hypot(dx, dy);
    if (dist < 1) return;

    // 射线与屏幕内缩矩形求交 → 边缘锚点
    const ux = dx / dist;
    const uy = dy / dist;
    const halfW = W / 2 - inset;
    const halfH = H / 2 - inset;
    const tx = Math.abs(ux) > 0.0001 ? halfW / Math.abs(ux) : Infinity;
    const ty = Math.abs(uy) > 0.0001 ? halfH / Math.abs(uy) : Infinity;
    const t = Math.min(tx, ty);
    const ex = cx + ux * t;
    const ey = cy + uy * t;

    const ang = Math.atan2(uy, ux);
    const size = 15;

    ctx.save();
    // 半透明底衬——防箭头和星空背景混色（体验铁律可读性）
    ctx.beginPath();
    ctx.arc(ex, ey, size + 7, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.fill();
    // 三角箭头（指离屏幕指向 Boss）
    ctx.beginPath();
    ctx.moveTo(ex + Math.cos(ang) * size, ey + Math.sin(ang) * size);
    ctx.lineTo(ex + Math.cos(ang - 2.45) * size, ey + Math.sin(ang - 2.45) * size);
    ctx.lineTo(ex + Math.cos(ang + 2.45) * size, ey + Math.sin(ang + 2.45) * size);
    ctx.closePath();
    ctx.fillStyle = '#f97362';
    ctx.fill();
    // 白描边圆头——与 renderAimIndicator 同风格，边缘清晰
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }

  private renderPauseButton(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(12, 12, 40, 40);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(12, 12, 40, 40);
    // ⏸ 用两条竖线手绘（字体缺符号时仍可见）
    ctx.fillStyle = '#f8f8f2';
    ctx.fillRect(24, 23, 5, 18);
    ctx.fillRect(34, 23, 5, 18);
    ctx.restore();
  }

  private renderPauseOverlay(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.fillStyle = 'rgba(15, 16, 22, 0.72)';
    ctx.fillRect(0, 0, platform.screenWidth(), platform.screenHeight());
    ctx.fillStyle = '#f1fa8c';
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⏸ 已 暂 停 ⏸', platform.screenWidth() / 2, platform.screenHeight() / 2 - 10);
    ctx.fillStyle = '#9ca3af';
    ctx.font = '14px sans-serif';
    ctx.fillText('点击屏幕任意处继续', platform.screenWidth() / 2, platform.screenHeight() / 2 + 26);
    ctx.restore();
  }

  private renderUpgradeModal(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.fillStyle = 'rgba(15, 16, 22, 0.78)';
    ctx.fillRect(0, 0, platform.screenWidth(), platform.screenHeight());

    // 阶段2：升级效果确认——强制看清生效数值，点【确认继续】才恢复战斗
    if (this.appliedUpgrade) {
      const w = platform.screenWidth();
      const cy = platform.screenHeight() / 2;
      ctx.fillStyle = '#50fa7b'; ctx.font = 'bold 26px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🌟 升 级 生 效 🌟', w / 2, cy - 130);

      // 效果卡片
      const cw = Math.min(340, w * 0.88);
      const cx = (w - cw) / 2;
      const ch = this.appliedUpgrade.statLines.length > 0 ? 110 : 80;
      const top = cy - 105;
      ctx.fillStyle = '#21222c'; ctx.fillRect(cx, top, cw, ch);
      ctx.strokeStyle = '#50fa7b'; ctx.lineWidth = 2.5; ctx.strokeRect(cx, top, cw, ch);
      ctx.fillStyle = '#50fa7b'; ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(`✅ ${this.appliedUpgrade.title}`, cx + 16, top + 28);
      ctx.fillStyle = '#f8f8f2'; ctx.font = '12px sans-serif';
      ctx.fillText(this.appliedUpgrade.desc, cx + 16, top + 50);
      if (this.appliedUpgrade.statLines.length > 0) {
        ctx.fillStyle = '#8be9fd'; ctx.font = 'bold 12px monospace';
        this.appliedUpgrade.statLines.forEach((line, j) => {
          ctx.fillText(line, cx + 16, top + 74 + j * 17);
        });
      }

      // 确认按钮（热区与 handleUpgradeClick 一致：y=cy+40，200×48）
      const bw = 200, bh = 48, bx = (w - bw) / 2, by = cy + 40;
      ctx.fillStyle = '#bd93f9'; ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5; ctx.strokeRect(bx, by, bw, bh);
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 17px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('确认继续', bx + bw / 2, by + 31);

      ctx.fillStyle = '#9ca3af'; ctx.font = '12px sans-serif';
      ctx.fillText('点此按钮返回战斗', w / 2, by + bh + 24);
      ctx.restore();
      return;
    }

    // 阶段1：三选一强化卡
    ctx.fillStyle = '#f1fa8c'; ctx.font = 'bold 24px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('✨ 领 悟 星 辰！ ✨', platform.screenWidth() / 2, platform.screenHeight() / 2 - 165);

    const cw = Math.min(340, platform.screenWidth() * 0.88);
    const ch = this.upgradeOptions.some((o) => o.statLines?.length) ? 100 : 72;
    const startY = (platform.screenHeight() - this.upgradeOptions.length * (ch + 16)) / 2;
    this.upgradeOptions.forEach((opt, i) => {
      const cx = (platform.screenWidth() - cw) / 2, cy = startY + i * (ch + 16);
      ctx.fillStyle = '#21222c'; ctx.fillRect(cx, cy, cw, ch);
      ctx.strokeStyle = '#bd93f9'; ctx.lineWidth = 2; ctx.strokeRect(cx, cy, cw, ch);
      ctx.fillStyle = '#50fa7b'; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(opt.title, cx + 16, cy + 24);
      ctx.fillStyle = '#f8f8f2'; ctx.font = '12px sans-serif';
      ctx.fillText(opt.desc, cx + 16, cy + 44);
      // 数值变化行
      if (opt.statLines && opt.statLines.length > 0) {
        ctx.fillStyle = '#8be9fd'; ctx.font = 'bold 11px monospace';
        opt.statLines.forEach((line, j) => {
          ctx.fillText(line, cx + 16, cy + 64 + j * 16);
        });
      }
    });
    ctx.restore();
  }

  private renderGameOver(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.85)'; ctx.fillRect(0, 0, platform.screenWidth(), platform.screenHeight());
    ctx.fillStyle = '#ff5555'; ctx.font = 'bold 38px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('战 斗 结 束', platform.screenWidth() / 2, platform.screenHeight() / 2 - 40);
    const min = Math.floor(this.gameTime / 60).toString().padStart(2, '0');
    const sec = Math.floor(this.gameTime % 60).toString().padStart(2, '0');
    ctx.fillStyle = '#f8f8f2'; ctx.font = '16px sans-serif';
    ctx.fillText(`存活: ${min}:${sec}   击杀: ${this.killCount}   金币: +${this.goldGained} 💰`, platform.screenWidth() / 2, platform.screenHeight() / 2 + 10);
    ctx.fillText(`最终等级: Lv.${this.player.level}`, platform.screenWidth() / 2, platform.screenHeight() / 2 + 36);
    ctx.fillStyle = '#6272a4'; ctx.font = '14px sans-serif';
    ctx.fillText('点击按钮返回主页', platform.screenWidth() / 2, platform.screenHeight() / 2 + 65);
    this.renderReturnBtn(ctx, '返回星界主页');
    ctx.restore();
  }

  private renderVictory(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)'; ctx.fillRect(0, 0, platform.screenWidth(), platform.screenHeight());
    ctx.fillStyle = '#50fa7b'; ctx.font = 'bold 40px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('🎉 秘 境 胜 利 🎉', platform.screenWidth() / 2, platform.screenHeight() / 2 - 45);
    ctx.fillStyle = '#f1fa8c'; ctx.font = '18px sans-serif';
    ctx.fillText(`成功斩杀首领！收获金币: +${this.goldGained + 50} 💰（含通关赏金）`, platform.screenWidth() / 2, platform.screenHeight() / 2 + 5);
    ctx.fillStyle = '#8be9fd'; ctx.font = '14px sans-serif';
    ctx.fillText('新探索关卡已解锁！', platform.screenWidth() / 2, platform.screenHeight() / 2 + 35);
    this.renderReturnBtn(ctx, '凯旋归来（返回主页）');
    ctx.restore();
  }

  private renderReturnBtn(ctx: CanvasRenderingContext2D, text: string): void {
    const w = 180, h = 45, bx = (platform.screenWidth() - w) / 2, by = platform.screenHeight() / 2 + 75;
    ctx.fillStyle = '#bd93f9'; ctx.fillRect(bx, by, w, h);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5; ctx.strokeRect(bx, by, w, h);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(text, bx + w / 2, by + 28);
  }

  public destroy(): void {
    this.game.input.setUiCapture(false);
    this.game.input.clearAttack();
    // B2：解绑切后台存档钩子，防监听泄漏
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilitySave);
      window.removeEventListener('blur', this.handleVisibilitySave);
    }
    this.enemies = [];
    this.enemyBullets = [];
    this.gems = [];
    this.coins = [];
    this.weapons = [];
    this.particles.clear();
  }
}
