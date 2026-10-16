type Listener = (...args: any[]) => void;

/**
 * 轻量事件总线（发布订阅模式）
 * 场景间解耦、输入派发、敌人死亡通知等都走这里
 */
export class EventEmitter {
  private events: Map<string, Listener[]> = new Map();

  public on(event: string, listener: Listener): void {
    if (!this.events.has(event)) {
      this.events.set(event, []);
    }
    this.events.get(event)!.push(listener);
  }

  public off(event: string, listener: Listener): void {
    const list = this.events.get(event);
    if (!list) return;
    const idx = list.indexOf(listener);
    if (idx >= 0) list.splice(idx, 1);
  }

  public emit(event: string, ...args: any[]): void {
    const list = this.events.get(event);
    if (!list) return;
    for (const fn of list) fn(...args);
  }

  /**
   * 场景销毁时一键清空该场景下的所有订阅
   * @param eventPrefix 指定事件前缀（如 'scene_play_xxx'），
   *        不传则清空总线上所有事件（谨慎）
   */
  public clear(eventPrefix?: string): void {
    if (!eventPrefix) {
      this.events.clear();
      return;
    }
    for (const key of this.events.keys()) {
      if (key.startsWith(eventPrefix)) {
        this.events.delete(key);
      }
    }
  }
}

/* 全仓事件总线已统一为 Game.bus（Game.ts:27 new 出来的实例），
 * 各场景经 this.game.bus.on/emit/clear 走 scene_ 前缀隔离。
 * 此处不再导出全局 bus 单例，防止双总线回潮。如需跨模块事件，一律走 game.bus。
 * P0-1 (A1) 2026-10-16：确认全仓无 `import { bus }` 残留，旧全局单例已彻底删除。 */
