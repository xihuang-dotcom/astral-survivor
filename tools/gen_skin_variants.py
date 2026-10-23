"""皮肤变体预生成：Q版位图 → 暗夜幽蝶/苍蓝极光配色（色相旋转+明度调整）

产物（运行时零开销，直接当新位图加载）：
  src/assets/img/player_stand_dark.png / player_walk_dark.png
  src/assets/img/player_stand_azure.png / player_walk_azure.png

方案说明：
- 默认樱粉皮 = 原图不动（3套×2帧中只有 2套需要生成，共 4 张新图）
- 只重着色「品牌色」像素（色相 270°~360°/0°~15° 的粉/紫/品红发色与裙装），
  肤色（15°~60°）、绿瞳等其它色相、灰白高光一律保留，避免整图旋转把肤色也转掉。
- dark_witch 暗夜幽蝶：色相偏到 ~225° 蓝紫 + 明度×0.72（暗黑风）
- azure_valkyrie 苍蓝极光：色相偏到 ~192° 蓝青 + 明度×1.05（极光风）
用法：C:/Users/00012646/.workbuddy/binaries/python/envs/default/Scripts/python.exe tools/gen_skin_variants.py
"""
from __future__ import annotations

import colorsys
import os

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG_DIR = os.path.join(ROOT, "src", "assets", "img")

# (输出后缀, 目标色相°, 色相散布系数, 饱和度系数, 明度系数, 中性像素明度系数)
VARIANTS = [
    ("_dark", 225.0, 0.35, 0.85, 0.72, 0.85),   # 暗夜幽蝶：蓝紫+压暗
    ("_azure", 192.0, 0.35, 0.95, 1.05, 1.02),  # 苍蓝极光：蓝青+提亮
]

# 原图品牌色相中心（粉/品红发色与裙装），用于保留相对明暗层次的散布
SRC_HUE_CENTER = 335.0


def is_brand_hue(hd: float, s: float) -> bool:
    """粉/紫/品红品牌色（发色+裙装）：需要重着色"""
    return s >= 0.12 and (hd >= 270.0 or hd <= 15.0)


def is_skin_hue(hd: float, s: float) -> bool:
    """肤色带：禁止旋转（15°~60°）"""
    return s >= 0.10 and 15.0 < hd <= 60.0


def recolor(src_path: str, dst_path: str, target_h: float, spread: float,
            sat_mul: float, val_mul: float, neutral_val_mul: float) -> None:
    im = Image.open(src_path).convert("RGBA")
    w, h = im.size
    px = im.load()
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            hh, ss, vv = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
            hd = hh * 360.0
            if is_skin_hue(hd, ss):
                continue  # 肤色原样
            if is_brand_hue(hd, ss):
                # 色相：目标中心 + 保留少量相对变化；明度/饱和按变体系数
                new_h = (target_h + (hd - SRC_HUE_CENTER) * spread) % 360.0
                new_s = min(1.0, ss * sat_mul)
                new_v = min(1.0, vv * val_mul)
                nr, ng, nb = colorsys.hsv_to_rgb(new_h / 360.0, new_s, new_v)
                px[x, y] = (int(nr * 255), int(ng * 255), int(nb * 255), a)
            elif ss < 0.12:
                # 灰白/描边：只调明度（暗黑风整体压一档），可选极轻目标色偏
                nv = min(1.0, vv * neutral_val_mul)
                if target_h > 200 and nv > 0.5 and ss < 0.06:
                    # 苍蓝：高光轻微偏冷
                    nv2 = nv
                    nr, ng, nb = colorsys.hsv_to_rgb(target_h / 360.0, 0.06, nv2)
                    px[x, y] = (int(nr * 255), int(ng * 255), int(nb * 255), a)
                else:
                    iv = int(nv * 255)
                    px[x, y] = (iv, iv, iv, a)
            # 其它色相（绿瞳等）原样保留
    im.save(dst_path, "PNG", optimize=True)
    print(f"  {os.path.basename(dst_path):28s} {w}x{h}  <- {os.path.basename(src_path)}")


def contact_sheet() -> None:
    """三套皮肤并排目检图：tools/skin-variants-preview.png"""
    frames = []
    for name in ("player_stand", "player_walk"):
        for suffix, label in (("", "default"), ("_dark", "dark_witch"), ("_azure", "azure")):
            p = os.path.join(IMG_DIR, f"{name}{suffix}.png")
            frames.append((label, Image.open(p).convert("RGBA")))
    pad, scale = 12, 2
    cw = max(im.width for _, im in frames) * scale
    ch = max(im.height for _, im in frames) * scale
    sheet = Image.new("RGB", (len(frames) * (cw + pad) + pad, ch + pad * 2 + 18), (20, 21, 27))
    d = ImageDraw.Draw(sheet)
    for i, (label, im) in enumerate(frames):
        x = pad + i * (cw + pad)
        big = im.resize((im.width * scale, im.height * scale), Image.NEAREST)
        sheet.paste(big, (x, pad + 14), big)
        d.text((x + 4, 2), label, fill=(248, 248, 242))
    out = os.path.join(ROOT, "tools", "skin-variants-preview.png")
    sheet.save(out, "PNG")
    print(f"preview -> {out}")


def main() -> None:
    print("gen skin variants:")
    for src_name in ("player_stand.png", "player_walk.png"):
        src = os.path.join(IMG_DIR, src_name)
        base = src_name[: -len(".png")]
        for suffix, th, spread, sm, vm, nvm in VARIANTS:
            recolor(src, os.path.join(IMG_DIR, f"{base}{suffix}.png"),
                    th, spread, sm, vm, nvm)
    contact_sheet()


if __name__ == "__main__":
    main()
