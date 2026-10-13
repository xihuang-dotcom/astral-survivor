import { Game } from './Game.js';

export abstract class Scene {
  protected game: Game;

  constructor(game: Game) {
    this.game = game;
  }

  // 场景初始化
  public abstract init(): void;

  // 场景逻辑更新 (dt: 秒)
  public abstract update(dt: number): void;

  // 场景渲染
  public abstract render(ctx: CanvasRenderingContext2D): void;

  // 场景销毁清理
  public abstract destroy(): void;
}
