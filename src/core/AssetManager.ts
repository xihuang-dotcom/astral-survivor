/**
 * 资产加载管理器（美术资产接入 P0）
 *
 * 职责：按 group 异步载入位图资产，失败容错（白屏零容忍）。
 * 语义：loadGroup 走 allSettled 永不 reject；失败 key 进 failed 集，
 * get() 对失败/未载返回 null，渲染层必须对 null 走程序化矢量回退。
 * 端差异：图片创建走 Platform.createImage（Web new Image / 小程序 wx.createImage）。
 */
import { platform } from '../platform/Platform.js';

export interface AssetSpec {
  /** 逻辑键，渲染层用 get(key) 取图 */
  key: string;
  /** 资源 URL（Vite import 产物或运行时路径） */
  url: string;
  /** 加载分组：'boot' 启动必载 / 后续可扩 'stage2' 等懒加载组 */
  group: string;
  /** 可选资产：失败只记日志不告警 */
  optional?: boolean;
}

/** 单张超时视为失败（毫秒） */
const LOAD_TIMEOUT_MS = 8000;

export class AssetManager {
  private images = new Map<string, HTMLImageElement>();
  private failed = new Set<string>();
  private specs: AssetSpec[] = [];
  private keys = new Set<string>();

  /** 注册资产清单（幂等：重复 key 跳过） */
  public register(list: AssetSpec[]): void {
    for (const s of list) {
      if (this.keys.has(s.key)) continue;
      this.keys.add(s.key);
      this.specs.push(s);
    }
  }

  /**
   * 加载一组资产。Promise 永不 reject（allSettled 语义）。
   * onProgress(loaded, total) 每张落定回调一次（成功或失败都计数）。
   */
  public async loadGroup(
    group: string,
    onProgress?: (loaded: number, total: number) => void,
  ): Promise<void> {
    const targets = this.specs.filter(
      (s) => s.group === group && !this.images.has(s.key) && !this.failed.has(s.key),
    );
    const total = targets.length;
    if (total === 0) {
      onProgress?.(0, 0);
      return;
    }
    let done = 0;
    const tasks = targets.map((spec) =>
      this.loadOne(spec).then(() => {
        done++;
        onProgress?.(done, total);
      }),
    );
    await Promise.allSettled(tasks);
  }

  /** 取已就绪位图；未载/失败返回 null（渲染层必须回退矢量） */
  public get(key: string): HTMLImageElement | null {
    return this.images.get(key) ?? null;
  }

  public isReady(key: string): boolean {
    return this.images.has(key);
  }

  /* ---------- 内部 ---------- */

  private loadOne(spec: AssetSpec): Promise<void> {
    return new Promise<void>((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (ok) {
          this.images.set(spec.key, img);
        } else {
          this.failed.add(spec.key);
          if (!spec.optional) {
            console.warn(`[AssetManager] 资产加载失败(已降级): ${spec.key} → ${spec.url}`);
          }
        }
        resolve();
      };
      const timer = setTimeout(() => finish(false), LOAD_TIMEOUT_MS);
      const img = platform.createImage();
      img.onload = () => finish(true);
      img.onerror = () => finish(false);
      img.src = spec.url;
    });
  }

  /**
   * cover 裁切绘制：等比缩放铺满目标矩形，居中裁掉溢出边。
   * 立绘/背景不变形的唯一安全绘制路径（P0 规格：drawImage cover 裁切不变形）。
   */
  public static drawImageCover(
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void {
    const iw = img.width || img.naturalWidth;
    const ih = img.height || img.naturalHeight;
    if (!iw || !ih) return;
    const scale = Math.max(dw / iw, dh / ih);
    const sw = dw / scale;
    const sh = dh / scale;
    const sx = (iw - sw) / 2;
    const sy = (ih - sh) / 2;
    ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
  }

  /** 圆角矩形路径（兼容无 ctx.roundRect 的小游戏环境） */
  public static roundRectPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.arcTo(x + w, y, x + w, y + rr, rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
    ctx.lineTo(x + rr, y + h);
    ctx.arcTo(x, y + h, x, y + h - rr, rr);
    ctx.lineTo(x, y + rr);
    ctx.arcTo(x, y, x + rr, y, rr);
    ctx.closePath();
  }
}
