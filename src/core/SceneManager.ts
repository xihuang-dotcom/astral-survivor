import { Scene } from './Scene.js';
import { Game } from './Game.js';

export type SceneConstructor = new (game: Game) => Scene;

export class SceneManager {
  private game: Game;
  private sceneRegistry: Map<string, SceneConstructor> = new Map();
  private currentScene: Scene | null = null;

  /** N1：公开只读访问器，替代 Game.ts 里 (this.scene as any).currentScene 的强类型旁路 */
  public get current(): Scene | null {
    return this.currentScene;
  }

  constructor(game: Game) {
    this.game = game;
  }

  public register(name: string, sceneClass: SceneConstructor): void {
    this.sceneRegistry.set(name, sceneClass);
  }

  /** 切换场景：先走旧场景的 cleanup(事件清理)，再走新场景的 init */
  public start(name: string): void {
    const SceneClass = this.sceneRegistry.get(name);
    if (!SceneClass) {
      console.error(`场景 "${name}" 未注册！`);
      return;
    }

    if (this.currentScene) {
      this.currentScene.cleanup();  // ← 自动清理该场景在事件总线上的订阅
      this.currentScene.destroy();
      this.currentScene = null;
    }

    this.currentScene = new SceneClass(this.game);
    this.currentScene.init();
  }

  public update(dt: number): void {
    this.currentScene?.update(dt);
  }

  public render(ctx: CanvasRenderingContext2D): void {
    this.currentScene?.render(ctx);
  }
}
