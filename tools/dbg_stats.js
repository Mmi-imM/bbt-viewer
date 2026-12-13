"use strict";
// dbg_stats.js — 图像内容统计探针(颜色/形状剖面),辅助人工识别
const fs = require("fs");
const path = require("path");
const { decodePng, readBaf, decodeDds } = require("./baf.js");
const { downscale, composite } = require("./extract_baf_lib.js");

const GAME = "E:/SteamLibrary/steamapps/common/BattleBlock Theater/GameData/AnimFiles/";
const SPR = path.join(__dirname, "../web/res/blockSprites");

function stats(rgba, w, h, label) {
  let r = 0, g = 0, b = 0, n = 0;
  const col = {};
  for (let i = 0; i < w * h; i++) {
    const a = rgba[i * 4 + 3];
    if (a < 128) continue;
    const R = rgba[i * 4], G = rgba[i * 4 + 1], B = rgba[i * 4 + 2];
    r += R; g += G; b += B; n++;
    const k = ((R >> 5) << 6) | ((G >> 5) << 3) | (B >> 5);
    col[k] = (col[k] || 0) + 1;
  }
  const top = Object.entries(col).sort((x, y) => y[1] - x[1]).slice(0, 4)
    .map(([k, c]) => {
      const kk = +k;
      return "#" + [kk >> 6, (kk >> 3) & 7, kk & 7].map(v => (v * 36).toString(16).padStart(2, "0")).join("") + ":" + (100 * c / n).toFixed(0) + "%";
    });
  // 不透明度行剖面(每 1/8 行)与列剖面
  const rowP = [], colP = [];
  for (let by = 0; by < 8; by++) {
    let c = 0;
    for (let y = by * h / 8; y < (by + 1) * h / 8; y++)
      for (let x = 0; x < w; x++) if (rgba[(y * w + x) * 4 + 3] > 128) c++;
    rowP.push((100 * c / (w * h / 8)).toFixed(0));
  }
  for (let bx = 0; bx < 8; bx++) {
    let c = 0;
    for (let x = bx * w / 8; x < (bx + 1) * w / 8; x++)
      for (let y = 0; y < h; y++) if (rgba[(y * w + x) * 4 + 3] > 128) c++;
    colP.push((100 * c / (w * h / 8)).toFixed(0));
  }
  console.log(label.padEnd(22), "mean=#" +
    [r / n, g / n, b / n].map(v => Math.round(v).toString(16).padStart(2, "0")).join("") +
    " rows=" + rowP.join(",") + " cols=" + colP.join(",") + " top=" + top.join(" "));
}

function spriteStats(name) {
  const { width, height, rgba } = decodePng(fs.readFileSync(path.join(SPR, name)));
  stats(rgba, width, height, name);
}

function frameStats(baf, fi) {
  const { ddsBuffers } = readBaf(fs.readFileSync(GAME + baf));
  const dec = decodeDds(ddsBuffers[fi]);
  const small = downscale(dec.rgba, dec.width, dec.height, 50, 40);
  stats(small, 50, 40, baf + " f" + fi + "(50x40)");
}

const which = process.argv[2] || "all";
if (which === "all" || which === "frames") {
  for (const [b, fi] of [["FanBlock.baf", 0], ["FanBlock.baf", 8], ["FanBlock.baf", 16], ["Cube.baf", 0], ["Cube.baf", 8], ["CloudBlock.baf", 0], ["spiketrap.baf", 0], ["Square.baf", 0]])
    frameStats(b, fi);
}
if (which === "all" || which === "sprites") {
  for (const s of ["07.png", "08.png", "20.png", "23.png", "35.png", "39.png", "40.png", "43.png", "47.png", "53.png", "59.png", "3B.png", "D0.png", "D4.png", "A0.png"])
    try { spriteStats(s); } catch (e) { console.log(s, "ERR", e.message); }
}