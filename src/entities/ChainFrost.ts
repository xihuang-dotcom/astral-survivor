import { Weapon, type AimDir } from './Weapon.js';
import { Enemy } from './Enemy.js';
import { Player } from './Player.js';
import { WEAPON_TYPES } from '../config/weapons.js';

// —— 机制参数（调研定稿 2026-10-23 §3.2 已锁，不要改）——
/** 链距半径：只弹到上一跳落点该半径内的未命中敌人 */
const CHAIN_RADIUS = 200;
/** 每跳伤害衰减 ×0.8（第 2 跳 80%、第 3 跳 64%）—— TODO(design): 待设计确认 */
const CHAIN_DAMAGE_FALLOFF = 0.8;
/** 每跳命中的减速：25% / 1.2s */
const SLOW_AMOUNT = 0.25;
const SLOW_DURATION = 1.2;
/** 链条绘制寿命（秒）——0.2s 内淡出 */
const LINK_LIFE = 0.2;
/** 链条透明度上限（调研红线：不得抢怪物可读性） */
const LINK_ALPHA_MAX = 0.7;

interface ChainProjectile {
  x: number;
  y: number;
  vx: number;   // 速度向量（复用 MagicMissile 直线弹道）
  vy: number;
  life: number; // 剩余存在时间（秒）
  damage: number;
  radius: number;
}

interface ChainLink {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
}

/**
 * 冰冻链（手动瞄准武器）
 * 直线弹道复用 MagicMissile 模式；命中后弹跳到附近未命中敌人（最多 3 目标），
 * 每跳命中施加减速 25%/1.2s，弹跳伤害 ×0.8/跳。
 * 与飞弹区分：伤害更低、攻速更慢，价值在链条控场（减速）而非单体点杀。
 */
export class ChainFrost extends Weapon {
  /** 弹跳目标数基数（含首目标；连发强化 countBonus 每级 +1） */
  public static readonly BASE_CHAIN_TARGETS = 3;

  private projectiles: ChainProjectile[] = [];
  /** 链条视觉段（0.2s 淡出，透明度 ≤0.7） */
  private links: ChainLink[] = [];

  constructor() {
    super(WEAPON_TYPES.chainFrost, true);
  }

  /** 当前弹跳目标数上限（含首目标） */
  public get chainTargets(): number {
    return ChainFrost.BASE_CHAIN_TARGETS + this.countBonus;
  }

  protected fire(player: Player, _enemies: Enemy[], aimDir: AimDir): boolean {
    if (!aimDir) return false;

    // countBonus 映射为弹跳目标数（连发强化卡 → 弹跳数+1），不加投射物
    const dmg = this.config.damage + this.damageBonus;
    const baseAngle = Math.atan2(aimDir.y, aimDir.x);
    this.projectiles.push({
      x: player.x,
      y: player.y,
      vx: Math.cos(baseAngle) * this.config.projectileSpeed,
      vy: Math.sin(baseAngle) * this.config.projectileSpeed,
      life: this.config.range / this.config.projectileSpeed,
      damage: dmg,
      radius: 7,
    });
    return true;
  }

  public updateProjectiles(
    dt: number,
    enemies: Enemy[],
    onHit: (enemy: Enemy, damage: number, fromX?: number, fromY?: number) => void
  ): void {
    // 链条视觉走表淡出
    for (let i = this.links.length - 1; i >= 0; i--) {
      this.links[i].life -= dt;
      if (this.links[i].life <= 0) this.links.splice(i, 1);
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;

      let hit: Enemy | null = null;
      for (const e of enemies) {
        if (e.dead) continue;
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d < e.config.radius + p.radius) {
          hit = e;
          break;
        }
      }

      if (hit) {
        this.bounce(hit, p.damage, p.x, p.y, enemies, onHit);
        this.projectiles.splice(i, 1);
      } else if (p.life <= 0) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  /** 命中弹跳：首目标全额，之后每跳 ×0.8，最多 chainTargets 个目标 */
  private bounce(
    first: Enemy,
    baseDamage: number,
    fromX: number,
    fromY: number,
    enemies: Enemy[],
    onHit: (enemy: Enemy, damage: number, fromX?: number, fromY?: number) => void
  ): void {
    const hitIds = new Set<number>([first.id]);
    // 首目标：全额伤害 + 减速
    onHit(first, baseDamage, fromX, fromY);
    first.applySlow(SLOW_AMOUNT, SLOW_DURATION);
    this.links.push({ x1: fromX, y1: fromY, x2: first.x, y2: first.y, life: LINK_LIFE });

    let prevX = first.x;
    let prevY = first.y;
    let dmg = baseDamage;
    let hitCount = 1;

    while (hitCount < this.chainTargets) {
      // 找上一跳落点 CHAIN_RADIUS 内最近的未命中活敌
      let best: Enemy | null = null;
      let bestD = CHAIN_RADIUS;
      for (const e of enemies) {
        if (e.dead || hitIds.has(e.id)) continue;
        const d = Math.hypot(e.x - prevX, e.y - prevY);
        if (d < bestD) {
          bestD = d;
          best = e;
        }
      }
      if (!best) break;

      dmg *= CHAIN_DAMAGE_FALLOFF;
      onHit(best, dmg, prevX, prevY);
      best.applySlow(SLOW_AMOUNT, SLOW_DURATION);
      hitIds.add(best.id);
      this.links.push({ x1: prevX, y1: prevY, x2: best.x, y2: best.y, life: LINK_LIFE });
      prevX = best.x;
      prevY = best.y;
      hitCount++;
    }
  }

  public renderProjectiles(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    ctx.save();

    // 链条：两点间线段，透明度上限 0.7，0.2s 内淡出（克制，不抢怪物可读性）
    // 链条色恒冰蓝（减速状态视觉，同 Enemy 减速环）——不跟皮肤弹道 tint，
    // 保证「冰冻=减速」读感在任何皮肤下成立；弹丸仍走皮肤 tint
    for (const l of this.links) {
      const a = LINK_ALPHA_MAX * (l.life / LINK_LIFE);
      ctx.strokeStyle = `rgba(139, 233, 253, ${a})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(l.x1 - camX, l.y1 - camY);
      ctx.lineTo(l.x2 - camX, l.y2 - camY);
      ctx.stroke();
    }

    // 弹丸：冰蓝辉光（同 MagicMissile 形态，换武器配色）
    for (const p of this.projectiles) {
      const sx = p.x - camX;
      const sy = p.y - camY;

      const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, p.radius * 2.2);
      grad.addColorStop(0, this.bulletColor);
      grad.addColorStop(1, 'rgba(139, 233, 253, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sx, sy, p.radius * 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(sx, sy, p.radius * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
