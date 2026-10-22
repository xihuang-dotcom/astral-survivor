export class GoldCoin {
  public x: number;
  public y: number;
  public value: number;
  public dead = false;

  private animTimer: number;
  private readonly magnetRadius = 9999; // 全屏自动拾取（枫岚：拾取风险>收益，改自动）
  private readonly collectRadius = 22;
  private readonly magnetSpeed = 560;

  constructor(x: number, y: number, value = 5) {
    this.x = x;
    this.y = y;
    this.value = value;
    this.animTimer = Math.random() * Math.PI * 2;
  }

  public update(dt: number, playerX: number, playerY: number): boolean {
    this.animTimer += dt * 4;

    const dx = playerX - this.x;
    const dy = playerY - this.y;
    const dist = Math.hypot(dx, dy);

    if (dist < this.collectRadius) {
      this.dead = true;
      return true;
    }

    if (dist < this.magnetRadius) {
      const inv = dist > 0.001 ? 1 / dist : 0;
      this.x += dx * inv * this.magnetSpeed * dt;
      this.y += dy * inv * this.magnetSpeed * dt;
    }

    return false;
  }

  public render(ctx: CanvasRenderingContext2D, screenX: number, screenY: number): void {
    const float = Math.sin(this.animTimer) * 2.5;
    const scaleX = Math.cos(this.animTimer); // 金币自转 3D 效果

    ctx.save();
    ctx.translate(screenX, screenY + float);

    // 金色光环
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.abs(scaleX) * 7 + 2, 7 + 2, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(241, 250, 140, 0.3)';
    ctx.fill();

    // 硬币本体（白描边与怪物体区分）
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.max(1, Math.abs(scaleX) * 7), 7, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#f1fa8c';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // 币面星纹（一眼识别是钱，不是怪）
    ctx.fillStyle = '#e2b342';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★', 0, 1);
    ctx.textBaseline = 'alphabetic';

    ctx.restore();
  }
}
