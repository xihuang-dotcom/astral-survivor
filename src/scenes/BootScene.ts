import { Scene } from '../core/Scene.js';
import { platform } from '../platform/Platform.js';
import { ASSET_MANIFEST } from '../config/assetManifest.js';
import { AssetManager } from '../core/AssetManager.js';

/** 8s 总闸：资产未齐也强制进 notice（白屏零容忍，规格 §7.1） */
const BOOT_GATE_MS = 8000;

export class BootScene extends Scene {
  public readonly sceneName = 'boot';
  /** 8s 总闸句柄 */
  private gateTimer: ReturnType<typeof setTimeout> | null = null;
  private loadedCount = 0;
  private totalCount = 0;
  private navigated = false;

  public init(): void {
    console.log('[BootScene] 初始化游戏资源与基础设定...');
    this.game.assets.register(ASSET_MANIFEST);

    // 8s 总闸：无论加载是否完成，到点强制进 notice（不白屏不卡死）
    this.gateTimer = setTimeout(() => this.finishBoot(), BOOT_GATE_MS);

    this.game.assets.loadGroup('boot', (loaded, total) => {
      this.loadedCount = loaded;
      this.totalCount = total;
    }).then(() => this.finishBoot());
  }

  /** 跳转 notice（幂等：总闸与加载完成竞态只走一次） */
  private finishBoot(): void {
    if (this.navigated) return;
    this.navigated = true;
    this.game.scene.start('notice');
  }

  public update(_dt: number): void {}

  public render(ctx: CanvasRenderingContext2D): void {
    const W = platform.screenWidth();
    const H = platform.screenHeight();
    ctx.fillStyle = '#282a36';
    ctx.fillRect(0, 0, W, H);

    // 副视觉：portrait_battle 装裱在加载页中央偏上（可选资产，失败不空白）
    const art = this.game.assets.get('portrait_battle');
    const artH = Math.min(220, H * 0.34);
    const artW = artH * (2 / 3);
    const artX = (W - artW) / 2;
    const artY = H * 0.18;
    if (art) {
      ctx.save();
      AssetManager.roundRectPath(ctx, artX, artY, artW, artH, 8);
      ctx.clip();
      AssetManager.drawImageCover(ctx, art, artX, artY, artW, artH);
      ctx.restore();
      // 金边画框（规格 §3.2：#FFC94D 描边，禁深色描边）
      ctx.strokeStyle = '#FFC94D';
      ctx.lineWidth = 2.5;
      AssetManager.roundRectPath(ctx, artX, artY, artW, artH, 8);
      ctx.stroke();
    }

    // 标题 + 进度条
    ctx.fillStyle = '#f8f8f2';
    ctx.font = '24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('游戏加载中...', W / 2, H * 0.58);

    const barW = Math.min(280, W * 0.7);
    const barH = 10;
    const barX = (W - barW) / 2;
    const barY = H * 0.58 + 24;
    const ratio = this.totalCount > 0 ? this.loadedCount / this.totalCount : 1;
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    AssetManager.roundRectPath(ctx, barX, barY, barW, barH, 5);
    ctx.fill();
    if (ratio > 0) {
      ctx.fillStyle = '#bd93f9';
      AssetManager.roundRectPath(ctx, barX, barY, barW * ratio, barH, 5);
      ctx.fill();
    }
    ctx.fillStyle = '#9ca3af';
    ctx.font = '12px sans-serif';
    ctx.fillText(`${this.loadedCount} / ${this.totalCount || '…'}`, W / 2, barY + 28);
  }

  public destroy(): void {
    // 场景销毁时取消未触发的总闸（快速切场景防闪跳）
    if (this.gateTimer !== null) {
      clearTimeout(this.gateTimer);
      this.gateTimer = null;
    }
    console.log('[BootScene] 卸载完成');
  }
}
