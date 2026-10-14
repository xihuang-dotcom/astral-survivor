/**
 * 通用对象池
 * 高频率创建/销毁的对象（怪物、弹丸、飘字）复用实例，避免 GC 尖峰
 * 使用方式：const enemy = pool.acquire(EnemyClass, arg1, arg2);
 */
export class ObjectPool<T> {
  private freeList: T[] = [];
  private ctor: new (...args: any[]) => T;
  private resetFn?: (obj: T) => void;

  /**
   * @param ctor   对象构造器
   * @param resetFn 可选：对象归还时调用一次彻底重置状态
   */
  constructor(ctor: new (...args: any[]) => T, resetFn?: (obj: T) => void) {
    this.ctor = ctor;
    this.resetFn = resetFn;
  }

  /** 获取实例（优先复用，复用光则 new） */
  public acquire(...args: any[]): T {
    let obj: T | undefined = this.freeList.pop();
    if (!obj) {
      obj = new this.ctor(...args);
    }
    return obj;
  }

  /** 回收实例 */
  public release(obj: T): void {
    if (this.resetFn) this.resetFn(obj);
    this.freeList.push(obj);
  }

  /** 池内空闲对象数量（监控用） */
  public get size(): number {
    return this.freeList.length;
  }
}
