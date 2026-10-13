import type { InputVector } from '../input/InputManager.js';

export class Player {
  public x = 0;
  public y = 0;
  public radius = 16;
  public speed = 240; // 像素/秒

  public hp = 100;
  public maxHp = 100;
  public level = 1;
  public exp = 0;
  public nextLevelExp = 10;

  // 动画状态
  private facingRight = true;
  private animTimer = 0;

  constructor(x = 0, y = 0) {
    this.x = x;
    this.y = y;
  }

  public update(dt: number, moveInput: InputVector): void {
    if (moveInput.x !== 0 || moveInput.y !== 0) {
      this.x += moveInput.x * this.speed * dt;
      this.y += moveInput.y * this.speed * dt;

      if (moveInput.x > 0) this.facingRight = true;
      else if (moveInput.x < 0) this.facingRight = false;

      this.animTimer += dt * 8;
    } else {
      this.animTimer += dt * 2; // 待机呼吸节奏
    }
  }

  public render(ctx: CanvasRenderingContext2D, screenX: number, screenY: number): void {
    ctx.save();
    ctx.translate(screenX, screenY);

    const bobbing = Math.sin(this.animTimer) * 2;

    // 阴影
    ctx.beginPath();
    ctx.ellipse(0, 14, 14, 6, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.fill();

    // 身体（带有二次元魔法少女粉白配色基调）
    ctx.translate(0, bobbing);

    // 头发/兜帽
    ctx.beginPath();
    ctx.arc(0, -4, 15, 0, Math.PI * 2);
    ctx.fillStyle = '#ff79c6';
    ctx.fill();

    // 脸部
    ctx.beginPath();
    ctx.arc(this.facingRight ? 2 : -2, -2, 11, 0, Math.PI * 2);
    ctx.fillStyle = '#ffeedd';
    ctx.fill();

    // 眼睛
    const eyeOffsetX = this.facingRight ? 4 : -4;
    ctx.beginPath();
    ctx.arc(eyeOffsetX, -2, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = '#50fa7b';
    ctx.fill();

    // 魔法法袍底座
    ctx.beginPath();
    ctx.moveTo(-10, 8);
    ctx.lineTo(10, 8);
    ctx.lineTo(14, 18);
    ctx.lineTo(-14, 18);
    ctx.closePath();
    ctx.fillStyle = '#bd93f9';
    ctx.fill();

    ctx.restore();

    // 绘制血条
    this.renderHpBar(ctx, screenX, screenY - 24);
  }

  private renderHpBar(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    const width = 36;
    const height = 4;
    const hpRatio = Math.max(0, this.hp / this.maxHp);

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(x - width / 2, y, width, height);

    ctx.fillStyle = '#ff5555';
    ctx.fillRect(x - width / 2, y, width * hpRatio, height);
    ctx.restore();
  }
}
