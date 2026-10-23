import { Weapon, type AimDir, type HitFx } from './Weapon.js';
import { Enemy } from './Enemy.js';
import { Player } from './Player.js';
import { WEAPON_TYPES } from '../config/weapons.js';

/** 链条绘制透明度上限（红线 ≤0.7 → 定稿定 0.55） */
const LINK_ALPHA_MAX = 0.55;
/** 链条线寿命（秒）——定稿 0.15s 内淡出 */
const LINK_LIFE = 0.15;
/** 命中冰晶粒子（定稿 §3.2 视觉行：4 个 / 110 速） */
const HIT_FX: HitFx = { particleColor: '#74d4ff', particleCount: 4, particleSpeed: 110 };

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
 * 冰霜锁链 iceChain（手动瞄准武器，数值定稿 2026-10-24 §3）
 * 直线弹道复用 MagicMissile 模式；命中后弹跳到附近未命中敌人（chainTargets，含首目标），
 * 每跳命中施加减速（不叠只刷新）并按 chainDecay 衰减伤害。
 * 机制锁定：3 跳 / 减速 25%×1.2s——只调 config 数字，不改锁定语义。
 */
export class IceChainWeapon extends Weapon {
  private projectiles: ChainProjectile[] = [];
  /** 链条视觉段（0.15s 淡出，透明度 ≤0.55） */
  private links: ChainLink[] = [];

  constructor() {
    super(WEAPON_TYPES.iceChain, true);
  }

  /** 当前弹跳目标数上限（含首目标）：config.chainTargets + countBonus */
  public get chainTargets(): number {
    return (this.config.chainTargets ?? 3) + this.countBonus;
  }

  protected fire(player: Player, _enemies: Enemy[], aimDir: AimDir): boolean {
    if (!aimDir) return false;

    // countBonus 映射为弹跳目标数（弹跳强化卡 → 弹跳数+1），不加平行链弹
    const dmg = this.config.damage + this.damageBonus;
    const baseAngle = Math.atan2(aimDir.y, aimDir.x);
    const speed = this.config.projectileSpeed;
    this.projectiles.push({
      x: player.x,
      y: player.y,
      vx: Math.cos(baseAngle) * speed,
      vy: Math.sin(baseAngle) * speed,
      life: this.config.range / speed,
      damage: dmg,
      radius: 7,
    });
    return true;
  }

  public updateProjectiles(
    dt: number,
    enemies: Enemy[],
    onHit: (enemy: Enemy, damage: number, fromX?: number, fromY?: number, fx?: HitFx) => void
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

  /** 命中弹跳：首目标全额，之后每跳 ×chainDecay，最多 chainTargets 个目标 */
  private bounce(
    first: Enemy,
    baseDamage: number,
    fromX: number,
    fromY: number,
    enemies: Enemy[],
    onHit: (enemy: Enemy, damage: number, fromX?: number, fromY?: number, fx?: HitFx) => void
  ): void {
    const cfg = this.config;
    const chainRange = cfg.chainRange ?? 220;
    const decay = cfg.chainDecay ?? 0.8;
    const slowAmount = cfg.slowMul ?? 0.25;
    const slowDuration = cfg.slowDuration ?? 1.2;

    const hitIds = new Set<number>([first.id]);
    // 链跳取整口径（定稿裁定 floor）：floor(max(1, ·))，官方生效 3/2/1——
    // 防 round 把 1.92→2 反超 2.4→2 的「第 3 跳比第 2 跳疼」衰减叙事破碎。
    // 在链跳路径预 floor 后再传 onHit，避免与 onEnemyHit 全局 round 双重取整；
    // 其余武器不受影响。chainDecay=0.80 常量不变（理论 3→2.4→1.92）。
    // n=1 也走 floor（白板 3 为整数，行为不变）。
    onHit(first, Math.max(1, Math.floor(baseDamage)), fromX, fromY, HIT_FX);
    first.applySlow(slowAmount, slowDuration);
    this.links.push({ x1: fromX, y1: fromY, x2: first.x, y2: first.y, life: LINK_LIFE });

    let prevX = first.x;
    let prevY = first.y;
    let dmg = baseDamage;
    let hitCount = 1;

    while (hitCount < this.chainTargets) {
      // 找上一跳落点 chainRange 内最近的未命中活敌
      let best: Enemy | null = null;
      let bestD = chainRange;
      for (const e of enemies) {
        if (e.dead || hitIds.has(e.id)) continue;
        const d = Math.hypot(e.x - prevX, e.y - prevY);
        if (d < bestD) {
          bestD = d;
          best = e;
        }
      }
      if (!best) break;

      dmg *= decay;
      onHit(best, Math.max(1, Math.floor(dmg)), prevX, prevY, HIT_FX);
      best.applySlow(slowAmount, slowDuration);
      hitIds.add(best.id);
      this.links.push({ x1: prevX, y1: prevY, x2: best.x, y2: best.y, life: LINK_LIFE });
      prevX = best.x;
      prevY = best.y;
      hitCount++;
    }
  }

  public renderProjectiles(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    ctx.save();

    // 链条：两点间线段，透明度上限 0.55，0.15s 内淡出（红线：不抢怪物可读性）
    // 链条色恒用武器 config.color（冰蓝），不吃皮肤弹道 tint——「冰冻=减速」读感恒成立
    const hex = this.config.color.replace('#', '');
    const n = parseInt(hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex, 16);
    const rgb = `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
    for (const l of this.links) {
      const a = LINK_ALPHA_MAX * (l.life / LINK_LIFE);
      ctx.strokeStyle = `rgba(${rgb}, ${a})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(l.x1 - camX, l.y1 - camY);
      ctx.lineTo(l.x2 - camX, l.y2 - camY);
      ctx.stroke();
    }

    // 弹丸：辉光（同 MagicMissile 形态，跟皮肤弹道 tint；链条线才是恒冰蓝签名色）
    for (const p of this.projectiles) {
      const sx = p.x - camX;
      const sy = p.y - camY;

      const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, p.radius * 2.2);
      grad.addColorStop(0, this.bulletColor);
      grad.addColorStop(1, 'rgba(116, 212, 255, 0)');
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
