/**
 * 平台抽象层（Web + 小程序双端）
 * 类比：同一个小推车，两张门禁卡。游戏逻辑只认 Platform 接口，
 * 网页用 WebPlatform（localStorage），小程序用 MiniPlatform（wx 存储）。
 * P0-5 2026-10-16：只加不改玩法，SaveData 改走本接口，网页行为零变化。
 */

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface Platform {
  /** 平台名：web / miniprogram */
  readonly name: string;
  /** 是否小程序环境 */
  readonly isMini: boolean;
  /** 存档存储 */
  readonly storage: StorageLike;
  /** 高精度时间（小程序无 performance.now 时用 Date.now 兜底） */
  now(): number;
  /** 轻震动反馈（小程序 wx.vibrateShort，网页空实现） */
  vibrateShort(): void;
  /** 屏幕尺寸（CSS 像素）。小程序用 wx.getWindowInfo，网页用 window.innerWidth/Height */
  screenWidth(): number;
  screenHeight(): number;
  /** 屏幕尺寸变化回调（小程序无 window.resize，靠 wx.onWindowResize） */
  onScreenResize(cb: () => void): void;
  /** 设备像素比（小程序默认 1，无需 DPR 缩放） */
  pixelRatio(): number;
  /** 创建主画布挂载容器。网页用 document.body；小程序需业务层提供 canvas 节点 */
  mountCanvas(canvas: HTMLCanvasElement): void;
  /** 帧循环调度（小程序无 requestAnimationFrame，用 setInterval 16ms 兜底） */
  requestFrame(cb: (t: number) => void): void;
  /** 应用可见性变化：hidden=true 表示切后台/失去焦点。
   * 网页走 document.visibilitychange，小程序走 wx.onAppHide/onAppShow（P1-1 真暂停接线） */
  onVisibilityChange(cb: (hidden: boolean) => void): void;
  /** 创建图片对象（AssetManager 载入位图用）。
   * 网页 new Image()；小程序 wx.createImage()（小游戏环境无 document，不能 new Image 的兜底链） */
  createImage(): HTMLImageElement;
}

/** 网页实现：localStorage + performance.now */
class WebPlatform implements Platform {
  public readonly name = 'web';
  public readonly isMini = false;
  public readonly storage: StorageLike = {
    getItem: (k) => {
      try {
        return localStorage.getItem(k);
      } catch {
        return null;
      }
    },
    setItem: (k, v) => {
      try {
        localStorage.setItem(k, v);
      } catch (e) {
        console.error('保存本地存档失败', e);
      }
    },
  };
  public now(): number {
    return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  }
  public vibrateShort(): void {
    // 网页无统一震动 API，保持空实现
  }
  public screenWidth(): number {
    return window.innerWidth;
  }
  public screenHeight(): number {
    return window.innerHeight;
  }
  public onScreenResize(cb: () => void): void {
    window.addEventListener('resize', cb);
  }
  public pixelRatio(): number {
    return window.devicePixelRatio || 1;
  }
  public mountCanvas(canvas: HTMLCanvasElement): void {
    document.body.appendChild(canvas);
  }
  public requestFrame(cb: (t: number) => void): void {
    requestAnimationFrame(cb);
  }
  public onVisibilityChange(cb: (hidden: boolean) => void): void {
    document.addEventListener('visibilitychange', () => cb(document.hidden));
  }
  public createImage(): HTMLImageElement {
    return new Image();
  }
}

/** 小程序实现：wx.getStorageSync/setStorageSync + Date 兜底 */
class MiniPlatform implements Platform {
  public readonly name = 'miniprogram';
  public readonly isMini = true;
  private wxApi(): any {
    return (globalThis as any).wx;
  }
  public readonly storage: StorageLike = {
    getItem: (k) => {
      try {
        const wx = (globalThis as any).wx;
        if (wx && wx.getStorageSync) return wx.getStorageSync(k) ?? null;
        return null;
      } catch {
        return null;
      }
    },
    setItem: (k, v) => {
      try {
        const wx = (globalThis as any).wx;
        if (wx && wx.setStorageSync) wx.setStorageSync(k, v);
      } catch (e) {
        console.error('小程序存档保存失败', e);
      }
    },
  };
  public now(): number {
    return Date.now();
  }
  public vibrateShort(): void {
    try {
      this.wxApi()?.vibrateShort?.({ type: 'light' });
    } catch {
      // 忽略无震动能力的环境
    }
  }
  public screenWidth(): number {
    try {
      return this.wxApi()?.getWindowInfo?.().windowWidth ?? 375;
    } catch {
      return 375;
    }
  }
  public screenHeight(): number {
    try {
      return this.wxApi()?.getWindowInfo?.().windowHeight ?? 667;
    } catch {
      return 667;
    }
  }
  public onScreenResize(cb: () => void): void {
    try {
      this.wxApi()?.onWindowResize?.(cb);
    } catch {
      // 旧版基础库无此 API 时静默降级：小游戏横竖屏切换本就少见
    }
  }
  public pixelRatio(): number {
    return 1;
  }
  public mountCanvas(_canvas: HTMLCanvasElement): void {
    // 小程序画布由 game.json/game.js 框架托管（见 miniprogram/ 目录说明），此处 no-op
  }
  public requestFrame(cb: (t: number) => void): void {
    // 小游戏有 requestAnimationFrame（与网页同签名），优先用；没有则 setInterval 兜底
    const g = globalThis as any;
    if (typeof g.requestAnimationFrame === 'function') {
      g.requestAnimationFrame(cb);
    } else {
      setTimeout(() => cb(Date.now()), 16);
    }
  }
  public onVisibilityChange(cb: (hidden: boolean) => void): void {
    try {
      // 小游戏切前后台回调（基础库 2.x+ 提供）；缺 API 时静默降级
      this.wxApi()?.onAppHide?.(() => cb(true));
      this.wxApi()?.onAppShow?.(() => cb(false));
    } catch {
      // 旧版基础库无此 API：不接切后台暂停，仅损失省电项，不影响玩法
    }
  }
  public createImage(): HTMLImageElement {
    // 小游戏优先 wx.createImage（该环境没有 DOM Image）；缺 API 时退 new Image
    const img = this.wxApi()?.createImage?.();
    return (img ?? new Image()) as HTMLImageElement;
  }
}

/** 按环境自动选择：有 wx.getSystemInfoSync 即视为小程序 */
function detect(): Platform {
  try {
    const wx = (globalThis as any).wx;
    if (wx && (wx.getStorageSync || wx.getSystemInfoSync)) return new MiniPlatform();
  } catch {
    // 忽略检测异常，回退网页
  }
  return new WebPlatform();
}

export const platform: Platform = detect();
