import { Game } from './Game.js';

export abstract class Scene {
  protected game: Game;
  /** 场景名称，子类必须赋值 */
  public readonly sceneName: string = 'abstract';

  constructor(game: Game) {
    this.game = game;
  }

  /** 场景初始化（注册完第一次调用） */
  public abstract init(): void;

  /** 每帧逻辑更新 */
  public abstract update(dt: number): void;

  /** 每帧画面渲染 */
  public abstract render(ctx: CanvasRenderingContext2D): void;

  /**
   * 清理本场景注册的所有事件监听
   * 相当于"离开这个场景时的自动收拾"
   */
  public cleanup(): void {
    // 默认实现：通过事件总线自动清除本场景前缀的事件
    this.game.bus.clear(`scene_${this.sceneName}_`);
  }

  /** 场景销毁（切换场景时调用，必须执行清理） */
  public abstract destroy(): void;
}
