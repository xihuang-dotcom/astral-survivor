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
