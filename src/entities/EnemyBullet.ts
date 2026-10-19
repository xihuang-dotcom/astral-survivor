/**
 * 敌方子弹（毒液射手发射）
 * 直线飞行，命中玩家造成伤害，可被无敌帧躲开；
 * 贴身掠过（未命中）时可触发一次擦弹，为玩家积累星辰能量。
 */
export class EnemyBullet {
  public x: number;
  public y: number;
  public vx: number;
  public vy: number;
  public life: number;
  public damage: number;
  public radius = 6;
  public dead = false;
  /** 是否已计过擦弹（每颗子弹只计一次，防持续贴身反复刷能量） */
  public grazed = false;

  constructor(x: number, y: number, dirX: number, dirY: number, speed = 220, damage = 8, life = 3) {
    this.x = x;
    this.y = y;
    const len = Math.hypot(dirX, dirY) || 1;
    this.vx = (dirX / len) * speed;
    this.vy = (dirY / len) * speed;
    this.damage = damage;
    this.life = life;
  }

  /**
   * 对象池复用入口：acquire 到脏实例后必须调用本方法彻底重填，
   * 与构造函数同语义（归一化方向、防零向量）。
   */
  public reset(x: number, y: number, dirX: number, dirY: number, speed = 220, damage = 8, life = 3): void {
    this.x = x;
    this.y = y;
    const len = Math.hypot(dirX, dirY) || 1;
    this.vx = (dirX / len) * speed;
    this.vy = (dirY / len) * speed;
    this.damage = damage;
    this.life = life;
    this.dead = false;
    this.grazed = false;
  }

  public update(dt: number): void {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.life -= dt;
    if (this.life <= 0) this.dead = true;
  }

  public render(ctx: CanvasRenderingContext2D, screenX: number, screenY: number): void {
    ctx.save();
    const grad = ctx.createRadialGradient(screenX, screenY, 0, screenX, screenY, this.radius * 2);
    grad.addColorStop(0, '#a3e635');
    grad.addColorStop(1, 'rgba(163, 230, 53, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(screenX, screenY, this.radius * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#365314';
    ctx.beginPath();
    ctx.arc(screenX, screenY, this.radius * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
