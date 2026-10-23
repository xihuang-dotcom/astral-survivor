import { Enemy } from '../entities/Enemy.js';
import { ENEMY_TYPES, getBossConfig, type EnemyConfig } from '../config/enemies.js';
import type { StageConfig } from '../config/stages.js';
import { ObjectPool } from '../utils/ObjectPool.js';

export class Spawner {
  private timer = 0;
  private baseInterval = 1.1; // 兜底基础间隔（stage.spawnInterval 缺失时）；正式值由 stages.ts 分关配置
  private bossSpawned = false;

  /** 同屏存活上限兜底（回退 48）——正式值由 stage.maxAlive 分关配置（读屏可读性红线） */
  public static readonly MAX_ALIVE_FALLBACK = 48;
  /** 局内加速衰减比：局末间隔 = 起步 × 0.58（进度归一，短关也能感到加速） */
  private static readonly DECAY_RATIO = 0.42;

  /**
   * 怪物对象池：acquire 到脏实例后由 spawnOne 经 enemy.reset() 彻底重填；
   * release 时把残留行为状态清零，防"幽灵怪"（wantShoot/击退/闪白残留进池）。
   */
  private enemyPool = new ObjectPool<Enemy>(
    Enemy,
    (e) => {
      e.dead = true;
      e.wantShoot = false;
      e.knockbackVx = 0;
      e.knockbackVy = 0;
      e.hitFlash = 0;
    }
  );

  public update(
    dt: number,
    gameTime: number,
    centerX: number,
    centerY: number,
    viewRadius: number,
    out: Enemy[],
    stage: StageConfig,
    onBossSpawn?: (bossName: string) => void
  ): void {
    // 1. Boss 登场检查（按关查表，不再写死 BOSS_CONFIG.spawnAfter=90）
    const bossCfg = getBossConfig(stage.bossId);
    const spawnAfter = stage.spawnAfter ?? stage.targetTime ?? bossCfg.spawnAfter;
    if (!this.bossSpawned && gameTime >= spawnAfter) {
      this.bossSpawned = true;
      const boss = this.spawnOne(bossCfg, centerX, centerY, viewRadius * 0.9, gameTime);
      out.push(boss);
      onBossSpawn?.(bossCfg.name);
    }

    // 2. 常规怪潮刷新（同屏上限钳制）
    this.timer -= dt;
    if (this.timer > 0) return;

    // 难度定稿：进度归一加速（替换旧 gameTime/100——旧公式关1几乎不加速、关6直撞地板失控）
    // interval = max(floor, spawnInterval × (1 - 0.42×progress))；progress = min(1, gameTime/targetTime)
    const progress = Math.min(1, gameTime / (stage.targetTime || 90));
    const floor = stage.intervalFloor ?? 1.2;
    const interval = Math.max(
      floor,
      (stage.spawnInterval ?? this.baseInterval) * (1 - Spawner.DECAY_RATIO * progress)
    );
    this.timer = interval;

    const maxAlive = stage.maxAlive ?? Spawner.MAX_ALIVE_FALLBACK;
    if (out.length >= maxAlive) return;

    const available = ENEMY_TYPES.filter((e) => e.spawnAfter <= gameTime);
    if (available.length === 0) return;

    const totalWeight = available.reduce((s, e) => s + e.weight, 0);
    let r = Math.random() * totalWeight;
    let chosen: EnemyConfig = available[0];
    for (const e of available) {
      r -= e.weight;
      if (r <= 0) {
        chosen = e;
        break;
      }
    }

    // 难度定稿：波次规模——基础 3 只，每 75s +1（"一波一小堆"割草感，替换旧 1+floor(t/45)）
    const waveSize = 3 + Math.floor(gameTime / 75);
    const count = Math.min(waveSize, maxAlive - out.length);
    for (let i = 0; i < count; i++) {
      out.push(this.spawnOne(chosen, centerX, centerY, viewRadius, gameTime));
    }
  }

  private spawnOne(config: EnemyConfig, cx: number, cy: number, viewRadius: number, gameTime = 0): Enemy {
    const angle = Math.random() * Math.PI * 2;
    const dist = viewRadius + 50 + Math.random() * 80;
    const x = cx + Math.cos(angle) * dist;
    const y = cy + Math.sin(angle) * dist;
    const enemy = this.enemyPool.acquire();
    // 血量档位滚动：随游戏时间提升高 tier 概率（Boss 不走此路径，reset 内强制 tier=0）
    // 0~40s 只有 T0；40s 后出 T1（6% 起、封顶 20%）；100s 后出 T2（3% 起、封顶 10%）
    // 关2~6补偿定稿：T1 0.08/0.22 → 0.06/0.20，T2 0.05/0.12 → 0.03/0.10
    let tier = 0;
    const t = gameTime;
    const r = Math.random();
    if (t > 40) {
      const p1 = Math.min(0.2, 0.06 + (t - 40) / 600);
      const p2 = t > 100 ? Math.min(0.1, 0.03 + (t - 100) / 1200) : 0;
      if (r < p2) tier = 2;
      else if (r < p2 + p1) tier = 1;
    }
    enemy.reset(config, x, y, tier);
    return enemy;
  }

  /** 场景移除死亡/过期怪时回池（必须调用，否则池化失效变泄漏） */
  public releaseEnemy(e: Enemy): void {
    this.enemyPool.release(e);
  }

  /** 池内空闲数（监控/GC 观察用） */
  public get poolFree(): number {
    return this.enemyPool.size;
  }

  public reset(): void {
    this.timer = 0;
    this.bossSpawned = false;
  }
}
