/**
 * 伤害飘字
 * 怪物被打时数字弹出来，向上飘并淡出
 */
export interface DamageTextItem {
  x: number;
  y: number;
  text: string;
  life: number;      // 剩余寿命
  maxLife: number;
  vy: number;        // 上升速度
  color: string;
}

export class DamageTextPool {
  private items: DamageTextItem[] = [];

  public add(x: number, y: number, text: string, color = '#fca5a5'): void {
    this.items.push({
      x: x + (Math.random() - 0.5) * 20,
      y: y - 10,
      text,
      life: 0.7,
      maxLife: 0.7,
      vy: -60,
      color,
    });
  }

  public update(dt: number): void {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.life -= dt;
      it.y += it.vy * dt;
      if (it.life <= 0) this.items.splice(i, 1);
    }
  }

  public render(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    ctx.save();
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    for (const it of this.items) {
      const alpha = it.life / it.maxLife;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = it.color;
      ctx.fillText(it.text, it.x - camX, it.y - camY);
    }
    ctx.restore();
  }
}
