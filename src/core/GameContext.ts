/**
 * 游戏运行上下文容器
 * 取代之前的 window._playerX / window._selectedStageId 等乱挂全局变量
 * 所有需要跨模块读取的动态状态都集中到这里，类型安全、可被 IDE 提示追踪
 */
export class GameContext {
  /** 当前帧玩家世界坐标 */
  playerX = 0;
  playerY = 0;

  /** 当前选择的关卡 ID */
  selectedStageId = 1;

  /** 游戏是否处于暂停状态（预留） */
  paused = false;

  // 简单 refresh reset 方法，方便场景间切换时清零
  public reset(): void {
    this.playerX = 0;
    this.playerY = 0;
    this.selectedStageId = 1;
    this.paused = false;
  }
}

/** 全局上下文单例 */
export const context = new GameContext();
