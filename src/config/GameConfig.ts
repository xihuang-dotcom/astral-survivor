/**
 * 游戏全局配置单例
 * 负责画布尺寸计算、游戏基础速率和调试模式设置
 */
import { platform } from '../platform/Platform.js';

export class GameConfig {
  private static instance: GameConfig;

  // 基础设计分辨率（支持自适应缩放）
  public width = 800;
  public height = 600;

  // 调试开关（N3：发布默认关闭；网页地址带 ?debug 时自动开启，方便排查线上问题）
  public debug = typeof location !== 'undefined' && typeof location.search === 'string'
    ? location.search.includes('debug')
    : false;

  // 游戏版本
  public readonly version = '0.1.0';

  private constructor() {
    this.updateDimensions();
    platform.onScreenResize(() => this.updateDimensions());
  }

  public static getInstance(): GameConfig {
    if (!GameConfig.instance) {
      GameConfig.instance = new GameConfig();
    }
    return GameConfig.instance;
  }

  /**
   * 动态适配移动端全屏视口
   */
  public updateDimensions(): void {
    this.width = platform.screenWidth();
    this.height = platform.screenHeight();
  }
}
