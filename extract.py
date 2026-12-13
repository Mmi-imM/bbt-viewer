"""
BBT 自制地图提取器
==================
扫描 Steam 存档目录,解析 BattleBlock Theater 自制地图文件,
输出 web/levels.js 并复制所需美术贴图到 web/res/。

用法: python extract.py
"""
import json
import re
import shutil
import struct
import sys
from pathlib import Path

# ---------- 配置 ----------
REMOTE = Path(r"D:\Program Files (x86)\Steam\userdata\230272907\238460\remote")
REF = Path(r"C:\Users\admin\AppData\Local\Temp\opencode\bbt-ref\BattleBlockCustom\bin\Debug")
OUT = Path(r"C:\Users\admin\bbt-viewer\web")

MAGIC = bytes([0x8B, 0xAF, 0xB9, 0x0D])
HEADER_LEN = 0x218          # chunk 区起始偏移
SLOT = 0x7D4                # 每个 chunk 槽位宽度(2004 字节)
NAME_OFF = 0x18             # 地图名偏移(UTF-16LE)
DEFAULT_SKY = "#7d9ab5"

# 元数据字段含义(推测,见 docs/plans/2026-12-13-bbt-viewer-design.md)
META_FIELDS = [
    "blockStyle", "skyColour", "bgStyle", "specialFG", "specialBG",
    "block1Colour", "block2Colour", "waterColour", "plantColour",
    "reserved9", "timeLimit", "reserved11",
]


def read_u16_name(d: bytes, off: int) -> str:
    """从 off 读 UTF-16LE 字符串,遇到双零结束。"""
    i = off
    while i + 3 < len(d) and not (d[i] == 0 and d[i + 1] == 0):
        i += 2
    raw = d[off:i]
    if not raw:
        return ""
    try:
        return raw.decode("utf-16-le").strip("\x00").strip()
    except UnicodeDecodeError:
        return raw.decode("utf-16-le", errors="replace").strip("\x00").strip()


def try_hex_text(d: bytes):
    """normal map_ 这类文件是空格/换行分隔的十六进制文本,尝试解码为二进制。"""
    try:
        text = d.decode("ascii")
    except UnicodeDecodeError:
        return None
    clean = "".join(text.split())
    if len(clean) < 100 or not re.fullmatch(r"[0-9a-fA-F]+", clean):
        return None
    if len(clean) % 2:
        return None
    try:
        return bytes.fromhex(clean)
    except ValueError:
        return None


def parse_images_txt(path: Path) -> dict:
    """images.txt: '0x110,res/bgSprites/bg0.png' -> {272: 'res/bgSprites/bg0.png'}"""
    mapping = {}
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        line = line.strip()
        if not line or "," not in line:
            continue
        key, _, val = line.partition(",")
        try:
            mapping[int(key.strip(), 16)] = val.strip()
        except ValueError:
            continue
    return mapping


def parse_table_html(path: Path) -> dict:
    """从 table.html 提取 方块ID -> 名称 (解析 JoshuaBragg 的对照表)。"""
    names = {}
    if not path.exists():
        return names
    html = path.read_text(encoding="utf-8", errors="replace")
    # 只取 id="blocks" 的表格;行形如 <tr><th>07</th><th>7</th><th>Block 1</th><th><img...
    m = re.search(r'<table id="blocks".*?</table>', html, re.S)
    if not m:
        return names
    for row in re.finditer(
        r"<tr><th>\s*([0-9A-Fa-f]{2})\s*</th><th>\s*(\d+)\s*</th><th>(.*?)</th>",
        m.group(0), re.S,
    ):
        hex_id, dec_id, name = row.group(1), int(row.group(2)), row.group(3)
        name = re.sub(r"<[^>]+>", "", name).strip()
        if int(hex_id, 16) == dec_id and dec_id not in names:
            names[dec_id] = name
    return names


def average_color(png: Path, fallback: str) -> str:
    """取贴图平均色(忽略全透明像素)。"""
    try:
        from PIL import Image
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


def parse_level_file(path: Path, images: dict):
    """解析单个地图文件,返回 {name, chunks:[...]} 或 None。

    魔数(0x10)大多数文件为 8B AF B9 0D,但个别(如 momentummonster)不同,
    疑似校验和;因此以 chunk 结构校验为准,魔数不符只记录警告。
    """
    raw = path.read_bytes()
    decoded_from = "binary"
    d = raw
    magic_ok = len(d) >= 0x240 and d[0x10:0x14] == MAGIC
    if not magic_ok:
        alt = try_hex_text(raw)
        if alt is not None and len(alt) >= 0x240:
            d = alt
            decoded_from = "hex-text"
            magic_ok = d[0x10:0x14] == MAGIC

    name = read_u16_name(d, NAME_OFF)

    chunks = []
    off = HEADER_LEN
    while off + 20 <= len(d):
        size = struct.unpack_from("<I", d, off)[0]
        w, h = d[off + 5], d[off + 6]
        if 1 <= w <= 255 and 1 <= h <= 255 and w * h + 16 == size:
            meta = list(d[off + 8: off + 20])
            grid = list(d[off + 20: off + 20 + w * h])
            if len(grid) == w * h:
                chunks.append({
                    "w": w, "h": h,
                    "meta": meta,
                    "grid": grid,
                    "flags": [d[off + 4], d[off + 7]],
                })
        off += SLOT

    if not chunks:
        return None

    # 渲染辅助信息(按 chunk)
    sky_cache = {}
    for ch in chunks:
        sky_idx = ch["meta"][1] if ch["meta"][1] <= 0x1D else 0
        if sky_idx not in sky_cache:
            sky_png = REF / "res" / "skyColours" / f"{sky_idx:02X}.png"
            sky_cache[sky_idx] = average_color(sky_png, DEFAULT_SKY) if sky_png.exists() else DEFAULT_SKY
        ch["skyColor"] = sky_cache[sky_idx]
        ch["bgImg"] = images.get(ch["meta"][2] + 0x110, "")
        ch["sbgImg"] = images.get(ch["meta"][4] + 0x130, "")

    return {
        "file": path.name,
        "name": name or path.name,
        "source": decoded_from,
        "magicOk": magic_ok,
        "chunks": chunks,
    }


def copy_assets():
    """复制贴图到 web/res/。"""
    pairs = [
        (REF / "res" / "blockSprites", OUT / "res" / "blockSprites"),
        (REF / "res" / "bgSprites", OUT / "res" / "bgSprites"),
    ]
    total = 0
    for src, dst in pairs:
        if not src.exists():
            print(f"[warn] 素材目录不存在: {src}")
            continue
        dst.mkdir(parents=True, exist_ok=True)
        for f in src.iterdir():
            if f.is_file() and f.suffix.lower() == ".png":
                shutil.copy2(f, dst / f.name)
                total += 1
    return total


def main():
    if not REMOTE.exists():
        print(f"[error] 找不到存档目录: {REMOTE}")
        sys.exit(1)

    images = parse_images_txt(REF / "images.txt")
    print(f"images.txt 映射: {len(images)} 条")

    # 1) 复制素材
    n = copy_assets()
    print(f"已复制贴图 {n} 张 -> {OUT / 'res'}")

    # 2) 解析地图文件
    files = []
    skipped = []
    for p in sorted(REMOTE.iterdir()):
        if not p.is_file():
            continue
        if p.suffix:  # 有扩展名的不是地图(save/*.xml 等在子目录,config 文件有扩展名)
            skipped.append((p.name, "有扩展名"))
            continue
        result = parse_level_file(p, images)
        if result is None:
            skipped.append((p.name, "无法解析(魔数不符或无有效chunk)"))
            continue
        files.append(result)
        n_chunks = len(result["chunks"])
        dims = ", ".join(f"{c['w']}x{c['h']}" for c in result["chunks"])
        warn = ""
        if not result["magicOk"]:
            warn += " [魔数不符!]"
        if result["source"] != "binary":
            warn += f" [{result['source']}]"
        print(f"[ok] {p.name}: {result['name']!r} -> {n_chunks} 张地图 ({dims}){warn}")

    for name, why in skipped:
        print(f"[skip] {name}: {why}")

    # 3) 方块名称表(来自 table.html)
    names = parse_table_html(REF / "table.html")
    print(f"方块名称表: {len(names)} 条")

    # 4) 输出
    OUT.mkdir(parents=True, exist_ok=True)
    data = {"files": files, "skipped": [{"file": n, "reason": r} for n, r in skipped]}
    (OUT / "levels.js").write_text(
        "// 由 extract.py 自动生成,勿手改\nwindow.BBT_DATA = "
        + json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        + ";\n",
        encoding="utf-8",
    )
    (OUT / "blocknames.js").write_text(
        "// 由 extract.py 自动生成(来源: JoshuaBragg/Battle-Block-Theater-Level-Editor, MIT)\n"
        "window.BBT_BLOCK_NAMES = "
        + json.dumps(names, ensure_ascii=False, separators=(",", ":"))
        + ";\n",
        encoding="utf-8",
    )
    size_kb = (OUT / "levels.js").stat().st_size / 1024
    print(f"\n完成: {len(files)} 个文件, {sum(len(f['chunks']) for f in files)} 张地图")
    print(f"levels.js: {size_kb:.0f} KB")


if __name__ == "__main__":
    main()
