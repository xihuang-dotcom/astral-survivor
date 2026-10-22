"""美术资产转码入库：generated-images/*_clean.png → src/assets/img/*.jpg（JPEG q80）

规格依据：《星界幸存者-美术资产接入规格-2026-10-22》§3.5/§3.6/§7
- 背景 P0 保原尺寸 1536×1024；立绘 640×960 展示级
- 双端统一 JPEG（WebP 小程序白名单不收）；原始 PNG 永不进包
- 短英文名入库，禁中文/空格文件名
用法：python tools/prepare_assets.py [quality]   # 默认 80，糊则 88 复压
"""
from PIL import Image
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "generated-images")
OUT = os.path.join(ROOT, "src", "assets", "img")

# (输出文件名, 源文件名片段, 目标尺寸 or None=保原尺寸)
JOBS = [
    ("bg_star.jpg", "星空魔法阵", None),          # S1 关1背景，P0 保 1536×1024
    ("portrait_hero.jpg", "全身像", (640, 960)),  # C1 菜单主视觉
    ("portrait_battle.jpg", "战斗姿态", (640, 960)),  # C2 副视觉/加载页
]


def find_source(fragment: str) -> str:
    """按片段匹配 *_clean.png；无 _clean 时退原图（规格：接入一律以 _clean 为准）"""
    cleans = [f for f in os.listdir(SRC)
              if f.endswith("_clean.png") and fragment in f]
    if cleans:
        return os.path.join(SRC, cleans[0])
    raws = [f for f in os.listdir(SRC)
            if f.endswith(".png") and not f.endswith("_clean.png") and fragment in f]
    if raws:
        return os.path.join(SRC, raws[0])
    raise FileNotFoundError(f"找不到源图（片段: {fragment}）")


def main() -> None:
    quality = int(sys.argv[1]) if len(sys.argv) > 1 else 80
    os.makedirs(OUT, exist_ok=True)
    total = 0
    for out_name, fragment, size in JOBS:
        src = find_source(fragment)
        im = Image.open(src).convert("RGB")  # 全部 RGB 无 alpha，JPEG 直转
        if size and im.size != size:
            # LANCZOS 缩放：细节保真最好（星点/细线友好）
            im = im.resize(size, Image.LANCZOS)
        dst = os.path.join(OUT, out_name)
        im.save(dst, "JPEG", quality=quality, optimize=True, progressive=True)
        kb = os.path.getsize(dst) / 1024
        total += kb
        print(f"{out_name:22s} {im.size[0]}x{im.size[1]}  q{quality}  {kb:7.1f} KB  <- {os.path.basename(src)}")
    print(f"--- 合计 {total:.1f} KB（P0 预算 ≤1024KB）---")


if __name__ == "__main__":
    main()
