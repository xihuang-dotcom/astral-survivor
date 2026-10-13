import { Scene } from '../core/Scene.js';
import { Player } from '../entities/Player.js';

export class PlayScene extends Scene {
  private player!: Player;
  private gameTime = 0;

  public init(): void {
    console.log('[PlayScene] 开启战斗主场景');
    this.player = new Player(0, 0);
  }

  public update(dt: number): void {
    this.gameTime += dt;

    // 1. 获取输入并更新玩家坐标
    const moveInput = this.game.input.getMovement();
    this.player.update(dt, moveInput);

    // 2. 摄像机锁定玩家
    this.game.camera.follow(this.player.x, this.player.y);
  }

  public render(ctx: CanvasRenderingContext2D): void {
    const cam = this.game.camera;

    // 1. 绘制带有格子的无限大地图地面（复古二次元暗色网格）
    this.renderGround(ctx, cam.x, cam.y);

    // 2. 渲染主角（转换为屏幕相对坐标）
    const screenX = this.player.x - cam.x;
    const screenY = this.player.y - cam.y;
    this.player.render(ctx, screenX, screenY);

    // 3. 渲染顶部 HUD 信息（存活时间、等级、手机端提示）
    this.renderHUD(ctx);
  }

  private renderGround(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    ctx.fillStyle = '#1e1f29';
    ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);

    const gridSize = 64;
    const offsetX = -(camX % gridSize);
    const offsetY = -(camY % gridSize);

    ctx.save();
    ctx.strokeStyle = '#2b2d42';
    ctx.lineWidth = 1;

    ctx.beginPath();
    for (let x = offsetX; x < window.innerWidth; x += gridSize) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, window.innerHeight);
    }
    for (let y = offsetY; y < window.innerHeight; y += gridSize) {
      ctx.moveTo(0, y);
      ctx.lineTo(window.innerWidth, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  private renderHUD(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    // 存活时间
    const minutes = Math.floor(this.gameTime / 60)
      .toString()
      .padStart(2, '0');
    const seconds = Math.floor(this.gameTime % 60)
      .toString()
      .padStart(2, '0');

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${minutes}:${seconds}`, window.innerWidth / 2, 32);

    // 等级与经验条
    const expBarWidth = window.innerWidth * 0.7;
    const expBarHeight = 8;
    const expBarX = (window.innerWidth - expBarWidth) / 2;
    const expBarY = 46;

    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(expBarX, expBarY, expBarWidth, expBarHeight);

    const ratio = this.player.exp / this.player.nextLevelExp;
    ctx.fillStyle = '#50fa7b';
    ctx.fillRect(expBarX, expBarY, expBarWidth * ratio, expBarHeight);

    ctx.font = '14px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`Lv.${this.player.level}`, expBarX, 40);

    // 移动操作提示
    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('移动: 触屏滑动摇杆 或 键盘 WASD', 16, window.innerHeight - 16);

    ctx.restore();
  }

  public destroy(): void {
    console.log('[PlayScene] 卸载战斗主场景');
  }
}
