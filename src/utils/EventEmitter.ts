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

/** 全局事件总线单例 */
export const bus = new EventEmitter();
