import { Enemy } from '../entities/Enemy.js';
import { ENEMY_TYPES, BOSS_CONFIG, type EnemyConfig } from '../config/enemies.js';

export class Spawner {
  private timer = 0;
  private baseInterval = 1.3;
  private bossSpawned = false;

  public update(
    dt: number,
    gameTime: number,
    centerX: number,
    centerY: number,
    viewRadius: number,
    out: Enemy[],
    onBossSpawn?: (bossName: string) => void
  ): void {
    // 1. Boss 登场检查 (存活到 90 秒时降临)
    if (!this.bossSpawned && gameTime >= BOSS_CONFIG.spawnAfter) {
      this.bossSpawned = true;
      const boss = this.spawnOne(BOSS_CONFIG, centerX, centerY, viewRadius * 0.9);
      out.push(boss);
      onBossSpawn?.(BOSS_CONFIG.name);
    }

    // 2. 常规怪潮刷新
    this.timer -= dt;
    if (this.timer > 0) return;

    const interval = Math.max(0.18, this.baseInterval - gameTime / 100);
    this.timer = interval;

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

    const count = 1 + Math.floor(gameTime / 45);
    for (let i = 0; i < count; i++) {
      out.push(this.spawnOne(chosen, centerX, centerY, viewRadius));
    }
  }

  private spawnOne(config: EnemyConfig, cx: number, cy: number, viewRadius: number): Enemy {
    const angle = Math.random() * Math.PI * 2;
    const dist = viewRadius + 50 + Math.random() * 80;
    const x = cx + Math.cos(angle) * dist;
    const y = cy + Math.sin(angle) * dist;
    const enemy = new Enemy();
    enemy.reset(config, x, y);
    return enemy;
  }

  public reset(): void {
    this.timer = 0;
    this.bossSpawned = false;
  }
}
