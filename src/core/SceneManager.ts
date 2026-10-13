import { Scene } from './Scene.js';
import { Game } from './Game.js';

export type SceneConstructor = new (game: Game) => Scene;

export class SceneManager {
  private game: Game;
  private sceneRegistry: Map<string, SceneConstructor> = new Map();
  private currentScene: Scene | null = null;

  constructor(game: Game) {
    this.game = game;
  }

  public register(name: string, sceneClass: SceneConstructor): void {
    this.sceneRegistry.set(name, sceneClass);
  }

  public start(name: string): void {
    const SceneClass = this.sceneRegistry.get(name);
    if (!SceneClass) {
      console.error(`场景 "${name}" 未注册！`);
      return;
    }

    if (this.currentScene) {
      this.currentScene.destroy();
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
