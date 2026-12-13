# -*- coding: utf-8 -*-
"""verify_baf.py — Pillow ground truth 对比(P5,配合 tools/verify_baf.js)

Pillow 打开转储的 .DDS(C bcn 解码器解 DXT5),与 JS 解码器三种
颜色扩展方式(scale/replicate/shift)的 RGBA 输出逐像素对比。
"""
import os
import sys

from PIL import Image

OUT = r"C:\Users\admin\AppData\Local\Temp\opencode\bbt_baf_verify"
NAMES = ["FanBlock", "Cube", "CloudBlock", "spiketrap", "Square"]
KINDS = ["scale", "replicate", "shift"]


def compare(gt: bytes, js: bytes):
    """返回 (maxdiff[4], meandiff[4], diff像素数, 像素总数, 差值直方图前几项)"""
    n = len(gt) // 4
    maxd = [0, 0, 0, 0]
    sumd = [0, 0, 0, 0]
    diffpix = 0
    hist = {}
    for i in range(n):
        g = gt[i * 4:i * 4 + 4]
        j = js[i * 4:i * 4 + 4]
        pd = 0
        for c in range(4):
            d = g[c] - j[c]
            ad = d if d >= 0 else -d
            if ad > maxd[c]:
                maxd[c] = ad
            sumd[c] += ad
            if ad:
                pd = 1
            hist[ad] = hist.get(ad, 0) + 1
        if pd:
            diffpix += 1
    hist_top = sorted(hist.items(), key=lambda kv: -kv[1])[:5]
    return maxd, sumd, diffpix, n, hist_top


def main():
    if not os.path.isdir(OUT):
        print("缺少目录:", OUT)
        return 1
    worst = {}
    for name in NAMES:
        dds_path = os.path.join(OUT, name + ".f0.dds")
        if not os.path.exists(dds_path):
            print(f"[{name}] 缺少 {dds_path}(先运行 verify_baf.js)")
            return 1
        im = Image.open(dds_path)
        im.load()
        rgba = im.convert("RGBA")
        print(f"== {name}: Pillow {im.format} {im.mode} {im.size}")
        rgba.save(os.path.join(OUT, name + ".f0.gt.png"))
        gt = rgba.tobytes()
        for kind in KINDS:
            js_path = os.path.join(OUT, f"{name}.f0.{kind}.rgba")
            with open(js_path, "rb") as f:
                js = f.read()
            if len(js) != len(gt):
                print(f"  [{kind}] 长度不符 js={len(js)} gt={len(gt)}")
                continue
            maxd, sumd, diffpix, n, hist_top = compare(gt, js)
            mean = [round(sumd[c] / n, 3) for c in range(4)]
            print(f"  [{kind:9s}] diffpix={diffpix}/{n} ({100.0 * diffpix / n:.3f}%) "
                  f"max={maxd} mean={mean} hist={hist_top}")
            key = (name, kind)
            worst[key] = diffpix
    # 汇总:每个文件选最优扩展方式
    print("\n---- 汇总(每文件最优) ----")
    for name in NAMES:
        best = min(((worst.get((name, k), 1 << 60), k) for k in KINDS))
        print(f"  {name}: 最优={best[1]} diffpix={best[0]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())