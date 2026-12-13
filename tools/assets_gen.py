"""生成 web/js/assets.js:天空色表 + 背景/特殊背景映射 + 方块配色 + 天空渐变(浏览器端渲染用)。"""
import json
from collections import Counter
from pathlib import Path
from PIL import Image

REF = Path(r"C:\Users\admin\AppData\Local\Temp\opencode\bbt-ref\BattleBlockCustom\bin\Debug")
OUT = Path(__file__).resolve().parent.parent / "web" / "js" / "assets.js"
DEFAULT_SKY = "#7d9ab5"


def average_color(png: Path, fallback: str) -> str:
    try:
        img = Image.open(png).convert("RGBA")
        px = list(img.getdata())
        opaque = [p for p in px if p[3] > 0]
        if not opaque:
            opaque = px
        if not opaque:
            return fallback
        r = sum(p[0] for p in opaque) // len(opaque)
        g = sum(p[1] for p in opaque) // len(opaque)
        b = sum(p[2] for p in opaque) // len(opaque)
        return f"#{r:02x}{g:02x}{b:02x}"
    except Exception:
        return fallback


def band_color(png: Path, y0: float, y1: float, fallback: str) -> str:
    """取样图上某一条横带(按比例)的平均色。"""
    try:
        img = Image.open(png).convert("RGBA")
        w, h = img.size
        px = img.load()
        lo, hi = int(h * y0), max(int(h * y0) + 1, int(h * y1))
        acc = [0, 0, 0, 0]
        for y in range(lo, min(hi, h)):
            for x in range(w):
                p = px[x, y]
                if p[3] > 128:
                    acc[0] += p[0]
                    acc[1] += p[1]
                    acc[2] += p[2]
                    acc[3] += 1
        if not acc[3]:
            return fallback
        return f"#{acc[0] // acc[3]:02x}{acc[1] // acc[3]:02x}{acc[2] // acc[3]:02x}"
    except Exception:
        return fallback


# 天空色(0x00-0x1D,共 30 个):平均色 + 上/中/下三段渐变
sky = []
sky_grad = []
for i in range(30):
    p = REF / "res" / "skyColours" / f"{i:02X}.png"
    if p.exists():
        sky.append(average_color(p, DEFAULT_SKY))
        sky_grad.append([
            band_color(p, 0.0, 0.25, DEFAULT_SKY),
            band_color(p, 0.4, 0.6, DEFAULT_SKY),
            band_color(p, 0.75, 1.0, DEFAULT_SKY),
        ])
    else:
        sky.append(DEFAULT_SKY)
        sky_grad.append([DEFAULT_SKY, DEFAULT_SKY, DEFAULT_SKY])

# 方块/水/植物配色(0x00-0x21,共 34 个):取出现次数最多的不透明色
colours = []
for i in range(34):
    p = REF / "res" / "colours" / f"{i:02X}.png"
    if not p.exists():
        colours.append("#ffffff")
        continue
    img = Image.open(p).convert("RGBA")
    cnt = Counter(px[:3] for px in img.getdata() if px[3] > 128)
    if cnt:
        r, g, b = cnt.most_common(1)[0][0]
        colours.append(f"#{r:02x}{g:02x}{b:02x}")
    else:
        colours.append("#ffffff")

# images.txt 映射
img_map = {}
for line in (REF / "images.txt").read_text(encoding="utf-8", errors="replace").splitlines():
    line = line.strip()
    if not line or "," not in line:
        continue
    k, _, v = line.partition(",")
    try:
        img_map[int(k.strip(), 16)] = v.strip()
    except ValueError:
        continue

bg = [img_map.get(0x110 + i, "") for i in range(24)]
sbg = [img_map.get(0x130 + i, "") for i in range(45)]

# 游戏模式名称(JoshuaBragg table.html GAME MODE 表)
GAME_MODES = [
    "普通/宝石", "涂色世界", "抢黄金", "灵魂_CAPTURE", "山头争夺",
    "Muckle", "抢马", "限时挑战", "球赛",
]
GAME_MODES[3] = "灵魂捕获"

OUT.write_text(
    "// 自动生成(assets_gen.py):天空色/渐变 + 方块配色 + 背景映射 + 游戏模式名。"
    "来源 JoshuaBragg/Battle-Block-Theater-Level-Editor (MIT)\n"
    "window.BBT_ASSETS = "
    + json.dumps(
        {"sky": sky, "skyGrad": sky_grad, "colours": colours,
         "bg": bg, "sbg": sbg, "gameModes": GAME_MODES},
        ensure_ascii=False, separators=(",", ":"),
    )
    + ";\n",
    encoding="utf-8",
)
print("sky colors:", sky)
print("sky grad[0]:", sky_grad[0], "grad[22]:", sky_grad[22])
print("colours:", colours)
print("bg entries:", sum(1 for x in bg if x), "sbg entries:", sum(1 for x in sbg if x))
print("written:", OUT)
