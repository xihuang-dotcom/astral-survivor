import { Scene } from '../core/Scene.js';
import { platform } from '../platform/Platform.js';

export class BootScene extends Scene {
  public readonly sceneName = 'boot';
  public init(): void {
    console.log('[BootScene] 初始化游戏资源与基础设定...');
    // 后续可以在这里预加载精灵图和音频，目前直接切换进入主游戏
    setTimeout(() => {
      this.game.scene.start('menu');
    }, 100);
  }

  public update(_dt: number): void {}

  public render(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#282a36';
    ctx.fillRect(0, 0, platform.screenWidth(), platform.screenHeight());

    ctx.fillStyle = '#f8f8f2';
    ctx.font = '24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('游戏加载中...', platform.screenWidth() / 2, platform.screenHeight() / 2);
  }

  public destroy(): void {
    console.log('[BootScene] 卸载完成');
  }
}
