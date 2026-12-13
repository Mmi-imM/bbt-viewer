"use strict";
// dbg_blackline.js — 诊断横条图"黑线":源帧 vs 缩小帧,逐行/列 alpha 与颜色统计
// 用法: node dbg_blackline.js CloudBlock spiketrap
const fs = require("fs");
const path = require("path");
const { readBaf, decodeDds, encodePng } = require("./baf.js");
const { downscale, SPRITE_W, SPRITE_H } = require("./extract_baf_lib.js");

const GAME = "E:/SteamLibrary/steamapps/common/BattleBlock Theater/GameData/AnimFiles/";
const OUT = path.join(__dirname, "out");
const BG = [255, 0, 255]; // 品红背景,透明处显品红,一眼看出 alpha 洞

function comp(rgba, w, h) { // RGBA → 合成到品红 → RGBA buffer(不透明)
  const out = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const a = rgba[i * 4 + 3] / 255;
    out[i * 4] = Math.round(rgba[i * 4] * a + BG[0] * (1 - a));
    out[i * 4 + 1] = Math.round(rgba[i * 4 + 1] * a + BG[1] * (1 - a));
    out[i * 4 + 2] = Math.round(rgba[i * 4 + 2] * a + BG[2] * (1 - a));
    out[i * 4 + 3] = 255;
  }
  return out;
}

function stats(rgba, w, h, tag) {
  let amin = 255, amax = 0, transparent = 0;
  const rowA = new Array(h).fill(0), colA = new Array(w).fill(0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = rgba[(y * w + x) * 4 + 3];
    if (a < amin) amin = a; if (a > amax) amax = a;
    if (a === 0) transparent++;
    rowA[y] += a; colA[x] += a;
  }
  // 找全透明/接近透明的整行整列(黑线候选)
  const zeroRows = rowA.map((s, y) => s === 0 ? y : -1).filter(y => y >= 0);
  const zeroCols = colA.map((s, x) => s === 0 ? x : -1).filter(x => x >= 0);
  console.log(`  [${tag}] alpha ${amin}..${amax} 全透明像素 ${transparent}/${w * h} ` +
    `零透明行[${zeroRows.slice(0, 12).join(",")}] 零透明列[${zeroCols.slice(0, 12).join(",")}]`);
}

function analyze(name) {
  const { header, ddsBuffers } = readBaf(fs.readFileSync(GAME + name + ".baf"));
  console.log(`\n==== ${name}: ${header.frameCount} 帧 ====`);
  const fi = 0;
  const dec = decodeDds(ddsBuffers[fi]);
  console.log(`  帧${fi} 源尺寸 ${dec.width}x${dec.height} fourcc=${dec.fourcc}`);
  stats(dec.rgba, dec.width, dec.height, "源128");
  const small = downscale(dec.rgba, dec.width, dec.height, SPRITE_W, SPRITE_H);
  stats(small, SPRITE_W, SPRITE_H, "缩50x40");

  // 拼对照图:上行源帧(品红底),下行缩小帧2x(品红底)
  const srcC = comp(dec.rgba, dec.width, dec.height);
  const smC = comp(small, SPRITE_W, SPRITE_H);
  const up = Buffer.alloc(SPRITE_W * 2 * SPRITE_H * 2 * 4);
  for (let y = 0; y < SPRITE_H * 2; y++) for (let x = 0; x < SPRITE_W * 2; x++) {
    const s = ((y >> 1) * SPRITE_W + (x >> 1)) * 4, d = (y * SPRITE_W * 2 + x) * 4;
    up[d] = smC[s]; up[d + 1] = smC[s + 1]; up[d + 2] = smC[s + 2]; up[d + 3] = 255;
  }
  const W = Math.max(dec.width, SPRITE_W * 2), H = dec.height + SPRITE_H * 2;
  const grid = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) { grid[i * 4] = 20; grid[i * 4 + 1] = 20; grid[i * 4 + 2] = 20; grid[i * 4 + 3] = 255; }
  for (let y = 0; y < dec.height; y++) for (let x = 0; x < dec.width; x++) {
    const s = (y * dec.width + x) * 4, d = (y * W + x) * 4;
    grid[d] = srcC[s]; grid[d + 1] = srcC[s + 1]; grid[d + 2] = srcC[s + 2]; grid[d + 3] = 255;
  }
  for (let y = 0; y < SPRITE_H * 2; y++) for (let x = 0; x < SPRITE_W * 2; x++) {
    const s = (y * SPRITE_W * 2 + x) * 4, d = ((dec.height + y) * W + x) * 4;
    grid[d] = up[s]; grid[d + 1] = up[s + 1]; grid[d + 2] = up[s + 2]; grid[d + 3] = 255;
  }
  const outPath = path.join(OUT, "blackline_" + name + ".png");
  fs.writeFileSync(outPath, encodePng(grid, W, H));
  console.log("  → " + outPath);
}

for (const n of process.argv.slice(2)) analyze(n);