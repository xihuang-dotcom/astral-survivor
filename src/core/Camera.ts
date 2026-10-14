export class Camera {
  public x = 0;
  public y = 0;
  public viewportWidth: number;
  public viewportHeight: number;

  // 震屏强度 (Trauma) 与衰减
  private shakeTrauma = 0;
  private shakeOffsetX = 0;
  private shakeOffsetY = 0;

  constructor(viewportWidth: number, viewportHeight: number) {
    this.viewportWidth = viewportWidth;
    this.viewportHeight = viewportHeight;
  }

  /**
   * 触发震屏
   * @param amount 强度 (0.1 ~ 1.0)
   */
  public shake(amount: number): void {
    this.shakeTrauma = Math.min(1.0, this.shakeTrauma + amount);
  }

  public update(dt: number): void {
    if (this.shakeTrauma > 0) {
      // 震动幅度 = trauma 的平方（非线性，衰减更自然）
      const shakePower = Math.pow(this.shakeTrauma, 2) * 16;
      this.shakeOffsetX = (Math.random() * 2 - 1) * shakePower;
      this.shakeOffsetY = (Math.random() * 2 - 1) * shakePower;

      // 快速衰减
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.5);
    } else {
      this.shakeOffsetX = 0;
      this.shakeOffsetY = 0;
    }
  }

  public follow(targetX: number, targetY: number): void {
    // 摄像机中心对齐目标对象并加上震动偏移
    this.x = targetX - this.viewportWidth / 2 + this.shakeOffsetX;
    this.y = targetY - this.viewportHeight / 2 + this.shakeOffsetY;
  }

  public resize(width: number, height: number): void {
    this.viewportWidth = width;
    this.viewportHeight = height;
  }
}
