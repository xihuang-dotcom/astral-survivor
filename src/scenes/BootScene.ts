import { Scene } from '../core/Scene.js';
import { platform } from '../platform/Platform.js';

export class BootScene extends Scene {
  public readonly sceneName = 'boot';
  /** N2：启动跳转定时器存成员，快速切场景时可在 destroy 里取消，防“闪跳” */
  private navTimer: ReturnType<typeof setTimeout> | null = null;

  public init(): void {
    console.log('[BootScene] 初始化游戏资源与基础设定...');
    // 后续可以在这里预加载精灵图和音频，目前直接切换进入健康游戏忠告页
    this.navTimer = setTimeout(() => {
      this.game.scene.start('notice');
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
    // N2：场景销毁时若跳转还没发生，取消它（100ms 内被切走就不会再“闪跳”）
    if (this.navTimer !== null) {
      clearTimeout(this.navTimer);
      this.navTimer = null;
    }
    console.log('[BootScene] 卸载完成');
  }
}
