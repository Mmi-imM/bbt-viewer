"use strict";
// dbg_sheet.js — 视觉对照表生成(人工固化映射用)
//   node dbg_sheet.js baf FanBlock            → sheets/FanBlock.png(全帧网格)
//   node dbg_sheet.js sprites 27,28,2D        → sheets/sprites.png(贴图网格)
//   node dbg_sheet.js cmp FanBlock 27,28      → 上行帧 + 下行贴图,同图对比
"use strict";
const fs = require("fs");
const path = require("path");
const { readBaf, decodeDds, encodePng, decodePng } = require("./baf.js");
const { downscale, SPRITE_W, SPRITE_H } = require("./extract_baf_lib.js");

const GAME = "E:/SteamLibrary/steamapps/common/BattleBlock Theater/GameData/AnimFiles/";
const SPR = path.join(__dirname, "../web/res/blockSprites");
const OUT = path.join(__dirname, "out/sheets");
const CW = SPRITE_W * 2, CH = SPRITE_H * 2; // 2x 放大单元

function checker(w, h) {
  const px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = ((x >> 3) + (y >> 3)) & 1 ? 90 : 60;
    const o = (y * w + x) * 4;
    px[o] = px[o + 1] = px[o + 2] = v; px[o + 3] = 255;
  }
  return px;
}

// 3x5 点阵数字(2x 单元上每字素 4px)
const FONT = [
  ["111", "101", "101", "101", "111"], // 0
  ["010", "110", "010", "010", "111"], // 1
  ["111", "001", "111", "100", "111"], // 2
  ["111", "001", "111", "001", "111"], // 3
  ["101", "101", "111", "001", "001"], // 4
  ["111", "100", "111", "001", "111"], // 5
  ["111", "100", "111", "101", "111"], // 6
  ["111", "001", "010", "010", "010"], // 7
  ["111", "101", "111", "101", "111"], // 8
  ["111", "101", "111", "001", "111"], // 9
];
function drawNum(px, W, x0, y0, n) {
  const s = String(n);
  for (let c = 0; c < s.length; c++) {
    const g = FONT[+s[c]];
    for (let dy = 0; dy < 5; dy++) for (let dx = 0; dx < 3; dx++) {
      if (g[dy][dx] !== "1") continue;
      for (let py = 0; py < 4; py++) for (let pxx = 0; pxx < 4; pxx++) {
        const X = x0 + (c * 4 + dx) * 4 + pxx, Y = y0 + dy * 4 + py;
        const o = (Y * W + X) * 4;
        if (X < W && Y < px.length / (4 * W)) { px[o] = 20; px[o + 1] = 20; px[o + 2] = 20; px[o + 3] = 255; }
      }
    }
  }
}

function upscale2(rgba) {
  const out = new Uint8Array(CW * CH * 4);
  for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
    const s = ((y >> 1) * SPRITE_W + (x >> 1)) * 4, d = (y * CW + x) * 4;
    out[d] = rgba[s]; out[d + 1] = rgba[s + 1]; out[d + 2] = rgba[s + 2]; out[d + 3] = rgba[s + 3];
  }
  return out;
}

// cells: [{rgba50}] → 网格图(cols 列)
function grid(cells, cols) {
  const rows = Math.ceil(cells.length / cols);
  const W = cols * CW, H = rows * CH;
  const px = checker(W, H);
  cells.forEach((c, i) => {
    const up = upscale2(c.rgba50);
    const ox = (i % cols) * CW, oy = Math.floor(i / cols) * CH;
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
      const s = (y * CW + x) * 4, d = ((oy + y) * W + ox + x) * 4;
      const a = up[s + 3] / 255;
      px[d] = up[s] * a + px[d] * (1 - a);
      px[d + 1] = up[s + 1] * a + px[d + 1] * (1 - a);
      px[d + 2] = up[s + 2] * a + px[d + 2] * (1 - a);
      px[d + 3] = 255;
    }
    if (c.label !== undefined) drawNum(px, W, ox + 2, oy + 2, c.label);
  });
  return { px, W, H };
}

function bafCells(baf, maxFrames) {
  if (!baf.endsWith(".baf")) baf += ".baf";
  const { header, ddsBuffers } = readBaf(fs.readFileSync(GAME + baf));
  const fc = header.frameCount;
  const k = Math.min(fc, maxFrames || 64);
  const idx = [];
  for (let i = 0; i < k; i++) idx.push(fc === 1 ? 0 : Math.round(i * (fc - 1) / (k - 1)));
  return [...new Set(idx)].map(fi => {
    const dec = decodeDds(ddsBuffers[fi]);
    return { fi, label: fi, rgba50: downscale(dec.rgba, dec.width, dec.height, SPRITE_W, SPRITE_H) };
  });
}

function spriteCells(ids) {
  return ids.map(h => {
    const f = path.join(SPR, h.toUpperCase().padStart(2, "0") + ".png");
    const { rgba } = decodePng(fs.readFileSync(f));
    return { fi: h, label: parseInt(h, 16), rgba50: rgba };
  });
}

fs.mkdirSync(OUT, { recursive: true });
const [cmd, a, b] = process.argv.slice(2);
if (cmd === "baf") {
  const cells = bafCells(a);
  const { px, W, H } = grid(cells, Math.min(8, cells.length));
  fs.writeFileSync(path.join(OUT, a + ".png"), encodePng(px, W, H));
  console.log(a + ": " + cells.length + " 帧 → " + path.join(OUT, a + ".png") + " " + W + "x" + H);
} else if (cmd === "sprites") {
  const cells = spriteCells(a.split(","));
  const { px, W, H } = grid(cells, Math.min(8, cells.length));
  fs.writeFileSync(path.join(OUT, "sprites.png"), encodePng(px, W, H));
  console.log("sprites " + b + " → " + W + "x" + H);
} else if (cmd === "cmp") {
  const fc = bafCells(a), sc = spriteCells(b.split(","));
  const cells = [...fc, ...sc];
  const cols = Math.max(fc.length, sc.length);
  const { px, W, H } = grid(cells, Math.min(10, cols));
  fs.writeFileSync(path.join(OUT, "cmp_" + a + ".png"), encodePng(px, W, H));
  console.log("cmp " + a + " vs " + b + ": " + fc.length + "+" + sc.length + " → " + W + "x" + H);
} else console.error("用法: baf <Name> | sprites <hex,..> | cmp <Name> <hex,..>");