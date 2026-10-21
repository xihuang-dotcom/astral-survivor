import { Enemy } from '../entities/Enemy.js';
import { ENEMY_TYPES, getBossConfig, type EnemyConfig } from '../config/enemies.js';
import type { StageConfig } from '../config/stages.js';
import { ObjectPool } from '../utils/ObjectPool.js';

export class Spawner {
  private timer = 0;
  private baseInterval = 1.1; // 怪密度：0.9 过密（枫岚实测），回调 1.1（比原始 1.3 仍密约 18%），同屏上限不动
  private bossSpawned = false;

  /** 同屏存活上限：怪潮不再无上限刷怪，Boss 登场不受此限（保证胜利可达） */
  public static readonly MAX_ALIVE = 120;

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

    const interval = Math.max(0.18, (stage.spawnInterval ?? this.baseInterval) - gameTime / 100);
    this.timer = interval;

    if (out.length >= Spawner.MAX_ALIVE) return;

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

    const want = 1 + Math.floor(gameTime / 45);
    const count = Math.min(want, Spawner.MAX_ALIVE - out.length);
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
    // 0~40s 只有 T0；40~100s 出 T1（8~18%）；100s 后 T1 达 22%、T2 5~12%
    let tier = 0;
    const t = gameTime;
    const r = Math.random();
    if (t > 40) {
      const p1 = Math.min(0.22, 0.08 + (t - 40) / 600);
      const p2 = t > 100 ? Math.min(0.12, 0.05 + (t - 100) / 1200) : 0;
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
