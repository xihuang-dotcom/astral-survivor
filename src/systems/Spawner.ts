import { Enemy } from '../entities/Enemy.js';
import { ENEMY_TYPES, type EnemyConfig } from '../config/enemies.js';

/**
 * 怪物生成器
 * 按时间推进控制难度曲线：
 *   - 存活越久 → 可用怪物种类越多、生成越快、数量越多
 * 生成位置：屏幕可视范围外环形区域
 */
export class Spawner {
  private timer = 0;
  private baseInterval = 1.4; // 初始生成间隔（秒）

  /**
   * 每帧调用，可能生成一个或多个敌人
   */
  public update(
    dt: number,
    gameTime: number,
    centerX: number,
    centerY: number,
    viewRadius: number,
    out: Enemy[]
  ): void {
    this.timer -= dt;
    if (this.timer > 0) return;

    // 难度曲线：间隔从 1.4s 逐步缩短到 0.2s
    const interval = Math.max(0.2, this.baseInterval - gameTime / 120);
    this.timer = interval;

    // 按时间解锁新种类
    const available = ENEMY_TYPES.filter(e => e.spawnAfter <= gameTime);
    if (available.length === 0) return;

    // 按权重随机选一种
    const totalWeight = available.reduce((s, e) => s + e.weight, 0);
    let r = Math.random() * totalWeight;
    let chosen: EnemyConfig = available[0];
    for (const e of available) {
      r -= e.weight;
      if (r <= 0) { chosen = e; break; }
    }

    // 一次生1只，后期逐步生一群
    const count = 1 + Math.floor(gameTime / 60);
    for (let i = 0; i < count; i++) {
      out.push(this.spawnOne(chosen, centerX, centerY, viewRadius));
    }
  }

  private spawnOne(config: EnemyConfig, cx: number, cy: number, viewRadius: number): Enemy {
    // 在玩家周围环形区域生成（在可视范围外一点点）
    const angle = Math.random() * Math.PI * 2;
    const dist = viewRadius + 60 + Math.random() * 80;
    const x = cx + Math.cos(angle) * dist;
    const y = cy + Math.sin(angle) * dist;
    return new Enemy(config, x, y);
  }
}
