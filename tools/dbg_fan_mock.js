"use strict";
// dbg_fan_mock.js — P5.2 风扇贴图候选合成对照(人工目视选型用)
//   node dbg_fan_mock.js → tools/out/sheets/fan_mock.png
// 候选:平块底座(07) 叠 FanBlock 各帧;以及透视立方块底座叠风扇面。
const fs = require("fs");
const path = require("path");
const { readBaf, decodeDds, encodePng, decodePng } = require("./baf.js");
const { downscale, SPRITE_W, SPRITE_H } = require("./extract_baf_lib.js");

const GAME = "E:/SteamLibrary/steamapps/common/BattleBlock Theater/GameData/AnimFiles/";
const SPR = path.join(__dirname, "../web/res/blockSprites");
const OUT = path.join(__dirname, "out/sheets");

const { rgba: base } = decodePng(fs.readFileSync(path.join(SPR, "07.png")));
const { ddsBuffers } = readBaf(fs.readFileSync(path.join(GAME, "FanBlock.baf")));

function frame(f) {
  const d = decodeDds(ddsBuffers[f]);
  return downscale(d.rgba, d.width, d.height, SPRITE_W, SPRITE_H);
}
// alpha-over:face 叠在 base 上
function over(baseRgba, faceRgba) {
  const out = new Uint8Array(baseRgba.length);
  for (let i = 0; i < out.length; i += 4) {
    const fa = faceRgba[i + 3] / 255;
    out[i] = faceRgba[i] * fa + baseRgba[i] * (1 - fa);
    out[i + 1] = faceRgba[i + 1] * fa + baseRgba[i + 1] * (1 - fa);
    out[i + 2] = faceRgba[i + 2] * fa + baseRgba[i + 2] * (1 - fa);
    out[i + 3] = Math.min(255, Math.round(faceRgba[i + 3] + baseRgba[i + 3] * (1 - fa)));
  }
  return out;
}

const f0 = frame(0), f2 = frame(2), f3 = frame(3), f17 = frame(17);
const candidates = [
  ["A", over(base, f3)],
  ["B", over(base, f17)],
  ["C", over(f0, f3)],
  ["D", over(base, f2)],
  ["E", base],
];

const SCALE = 4, PAD = 8, LABEL = 10;
const cw = SPRITE_W * SCALE, chh = SPRITE_H * SCALE;
const W = candidates.length * (cw + PAD) + PAD;
const H = chh + LABEL + PAD * 2;
const px = new Uint8Array(W * H * 4);
for (let i = 3; i < px.length; i += 4) px[i] = 255;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const o = (y * W + x) * 4;
  const v = ((x >> 3) + (y >> 3)) & 1 ? 70 : 50;
  px[o] = px[o + 1] = px[o + 2] = v; px[o + 3] = 255;
}
// 3x5 点阵标签
const FONT = { A: "111101111101101", B: "110101110101110", C: "111100100100111", D: "110101101101110", E: "111100110100111", f: "001001111001001", 0: "111101101101111", 2: "110001001100111", 3: "110001000001110", 7: "110001001001001", 1: "010110010010111", on: "111010111000000", ly: "010111010111000" };
function drawText(s, x0, y0) {
  let cx = x0;
  for (const ch of s) {
    const g = FONT[ch];
    if (g) for (let i = 0; i < 15; i++) {
      if (g[i] === "1") {
        const gx = cx + (i % 3) * 2, gy = y0 + Math.floor(i / 3) * 2;
        for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
          const o = ((gy + dy) * W + gx + dx) * 4;
          px[o] = px[o + 1] = px[o + 2] = 255;
        }
      }
    }
    cx += 8;
  }
}
candidates.forEach(([label, rgba], k) => {
  const x0 = PAD + k * (cw + PAD), y0 = PAD + LABEL;
  for (let y = 0; y < chh; y++) for (let x = 0; x < cw; x++) {
    const si = ((Math.floor(y / SCALE) * SPRITE_W) + Math.floor(x / SCALE)) * 4;
    const o = ((y0 + y) * W + x0 + x) * 4;
    const a = rgba[si + 3] / 255;
    px[o] = rgba[si] * a + px[o] * (1 - a);
    px[o + 1] = rgba[si + 1] * a + px[o + 1] * (1 - a);
    px[o + 2] = rgba[si + 2] * a + px[o + 2] * (1 - a);
    px[o + 3] = 255;
  }
  drawText(label, x0, PAD);
});
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "fan_mock.png"), encodePng(px, W, H));
console.log("fan_mock:" + W + "x" + H);