/**
 * 经验宝石
 * 怪物死亡后掉落，玩家靠近自动吸附（幸存者like核心手感）
 */
export class ExpGem {
  public x: number;
  public y: number;
  public value: number;
  public dead = false;

  private animTimer: number;

  // 吸附参数（枫岚：自动拾取——全屏磁吸，经验直接飞向玩家）
  private readonly magnetRadius = 9999; // 全屏自动拾取
  private readonly collectRadius = 20;  // 进入此范围实际拾取
  private readonly magnetSpeed = 520;

  constructor(x: number, y: number, value: number) {
    this.x = x;
    this.y = y;
    this.value = value;
    this.animTimer = Math.random() * Math.PI * 2;
  }

  /** 更新，返回 true 表示被玩家拾取 */
  public update(dt: number, playerX: number, playerY: number): boolean {
    this.animTimer += dt;

    const dx = playerX - this.x;
    const dy = playerY - this.y;
    const dist = Math.hypot(dx, dy);

    if (dist < this.collectRadius) {
      this.dead = true;
      return true;
    }

    // 进入磁吸范围就向玩家飞（dist≥collectRadius>0，除法安全；仍加保护防未来改小收集半径）
    if (dist < this.magnetRadius) {
      const inv = dist > 0.001 ? 1 / dist : 0;
      this.x += dx * inv * this.magnetSpeed * dt;
      this.y += dy * inv * this.magnetSpeed * dt;
    }

    return false;
  }

  public render(ctx: CanvasRenderingContext2D, screenX: number, screenY: number): void {
    const float = Math.sin(this.animTimer * 3) * 2;
    ctx.save();
    ctx.translate(screenX, screenY + float);
    // 菱形宝石
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#34d399';
    ctx.fillRect(-5, -5, 10, 10);
    ctx.strokeStyle = '#a7f3d0';
    ctx.lineWidth = 2;
    ctx.strokeRect(-5, -5, 10, 10);
    ctx.restore();
  }
}
