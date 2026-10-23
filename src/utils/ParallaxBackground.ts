/**
 * 双层视差背景（方案F：背景滚动 + 远慢近快，制造"在世界里穿行"纵深感）
 *
 * 远层：位图（bg_star）mirror-tile 无限平铺，滚动系数 FAR_PARALLAX（≈0.35）。
 *       镜像平铺让相邻瓦片共享边缘像素，消除硬接缝；非可平铺美术也能无缝循环。
 * 近层：程序化光点/暗色几何（不新增位图包体，兼容小程序 4MB 约束），系数 NEAR_PARALLAX（≈0.9）。
 *
 * 世界坐标→屏幕映射：层偏移 = 相机位置 × 视差系数；相机右移时层向左移（反向偏移）。
 * 瓦片索引用 floor 覆盖负坐标（玩家可往任意方向走）。
 *
 * 性能：只用 drawImage / 路径填充，无 getImageData / 无逐像素读写；
 *       远层每帧 ≤9 次 drawImage，近层按格哈希稀疏绘制，手机端 60fps 预算内。
 */

/** 远层滚动系数（相机速度 × 0.35，规格区间 0.3~0.4） */
export const FAR_PARALLAX = 0.35;

/** 近层滚动系数（相机速度 × 0.9，规格区间 0.8~1.0） */
export const NEAR_PARALLAX = 0.9;

/** 近层图案格边长（屏幕像素，越大绘制调用越少） */
const NEAR_CELL = 280;

/**
 * 计算覆盖 [0, span] 可见区所需的瓦片索引区间（含 ±1 裕量，镜像翻转不露边）。
 * offset 为层偏移（相机 × 视差），size 为瓦片边长。
 */
export function tileIndexRange(
  offset: number,
  size: number,
  span: number,
): { start: number; end: number } {
  return {
    start: Math.floor(offset / size) - 1,
    end: Math.floor((offset + span) / size) + 1,
  };
}

/**
 * 瓦片镜像奇偶（支持负索引）：奇数列/行翻转，保证相邻瓦片边缘像素相同、无缝。
 * 用位与取最低位：JS 中 -1 & 1 === 1，负索引同样正确。
 */
export function mirrorParity(index: number): boolean {
  return (index & 1) === 1;
}

/** 确定性双整数哈希 → [0,1)。同格子永远同图案（可复现、可平铺） */
function hash2(x: number, y: number): number {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export class ParallaxBackground {
  /**
   * 远层：位图 mirror-tile 平铺绘制。
   * 瓦片高度取 ≈ 屏高（单瓦近似一屏景），宽度按原图纵横比，避免拉伸变形。
   */
  public static drawFar(
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement,
    camX: number,
    camY: number,
    W: number,
    H: number,
  ): void {
    const iw = img.width || img.naturalWidth;
    const ih = img.height || img.naturalHeight;
    if (!iw || !ih) return;

    const tileH = Math.max(H, 640);
    const tileW = tileH * (iw / ih);

    // 层偏移：相机 × 视差。相机右移 → 层左移（世界坐标→屏幕的反向映射）
    const ox = camX * FAR_PARALLAX;
    const oy = camY * FAR_PARALLAX;

    const cols = tileIndexRange(ox, tileW, W);
    const rows = tileIndexRange(oy, tileH, H);

    for (let j = rows.start; j <= rows.end; j++) {
      for (let i = cols.start; i <= cols.end; i++) {
        const x = i * tileW - ox;
        const y = j * tileH - oy;
        const flipX = mirrorParity(i);
        const flipY = mirrorParity(j);
        if (flipX || flipY) {
          ctx.save();
          ctx.translate(x + (flipX ? tileW : 0), y + (flipY ? tileH : 0));
          ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
          ctx.drawImage(img, 0, 0, tileW, tileH);
          ctx.restore();
        } else {
          ctx.drawImage(img, x, y, tileW, tileH);
        }
      }
    }
  }

  /**
   * 近层：程序化光点 + 暗色小几何（每格 0~2 笔），随相机 0.9× 快速滚动。
   * 格内坐标由确定性哈希生成——无限平面、零接缝、零资产。
   * 透明度压得很低（≤0.24），不抢怪物剪影可读性。
   */
  public static drawNear(
    ctx: CanvasRenderingContext2D,
    camX: number,
    camY: number,
    W: number,
    H: number,
  ): void {
    const ox = camX * NEAR_PARALLAX;
    const oy = camY * NEAR_PARALLAX;
    const cols = tileIndexRange(ox, NEAR_CELL, W);
    const rows = tileIndexRange(oy, NEAR_CELL, H);

    ctx.save();
    for (let gy = rows.start; gy <= rows.end; gy++) {
      for (let gx = cols.start; gx <= cols.end; gx++) {
        const h1 = hash2(gx, gy);
        const h2 = hash2(gx + 91, gy - 17);
        const h3 = hash2(gx - 33, gy + 55);

        // 格内锚点（留 15% 边距，形状不跨格，平铺天然无缝）
        const px = (gx + 0.15 + h1 * 0.7) * NEAR_CELL - ox;
        const py = (gy + 0.15 + h2 * 0.7) * NEAR_CELL - oy;

        // ~55% 格子画光点（白 / 淡青）
        if (h3 < 0.55) {
          const r = 1.2 + h1 * 2.2;
          const a = 0.08 + h2 * 0.16;
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fillStyle =
            h2 < 0.5 ? `rgba(255,255,255,${a.toFixed(3)})` : `rgba(180,220,255,${a.toFixed(3)})`;
          ctx.fill();
        }

        // ~28% 格子画暗色小菱形（地面几何，补"近处在快速掠过"的体量感）
        if (h1 > 0.72) {
          const s = 4 + h2 * 7;
          ctx.beginPath();
          ctx.moveTo(px, py - s);
          ctx.lineTo(px + s * 0.7, py);
          ctx.lineTo(px, py + s);
          ctx.lineTo(px - s * 0.7, py);
          ctx.closePath();
          ctx.fillStyle = `rgba(0,0,0,${(0.1 + h3 * 0.12).toFixed(3)})`;
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }
}
