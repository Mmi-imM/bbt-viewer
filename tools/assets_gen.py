"""生成 web/js/assets.js:天空色表 + 背景/特殊背景映射(浏览器端渲染用)。"""
import json
from pathlib import Path
from PIL import Image

REF = Path(r"C:\Users\admin\AppData\Local\Temp\opencode\bbt-ref\BattleBlockCustom\bin\Debug")
OUT = Path(r"E:\AI\Workstation\bbt-viewer\web\js\assets.js")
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


# 天空色(0x00-0x1D,共 30 个)
sky = []
for i in range(30):
    p = REF / "res" / "skyColours" / f"{i:02X}.png"
    sky.append(average_color(p, DEFAULT_SKY) if p.exists() else DEFAULT_SKY)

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
    "// 自动生成(assets_gen.py):天空色表 + 背景映射 + 游戏模式名。来源 JoshuaBragg/Battle-Block-Theater-Level-Editor (MIT)\n"
    "window.BBT_ASSETS = "
    + json.dumps(
        {"sky": sky, "bg": bg, "sbg": sbg, "gameModes": GAME_MODES},
        ensure_ascii=False, separators=(",", ":"),
    )
    + ";\n",
    encoding="utf-8",
)
print("sky colors:", sky)
print("bg entries:", sum(1 for x in bg if x), "sbg entries:", sum(1 for x in sbg if x))
print("written:", OUT)
