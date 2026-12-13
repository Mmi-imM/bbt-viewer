#!/usr/bin/env node
/*
 * gen_cube_styles.mjs — 从游戏 Cube.baf 提取 17 种方块样式(每帧 128x128)为 PNG。
 * 输出: web/res/cubeStyles/00..10.png
 * 用法: node tools/gen_cube_styles.mjs  (需要游戏安装目录存在)
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { readBaf, decodeDds, encodePng } = require("./baf.js");

const GAME_DIR = "E:/SteamLibrary/steamapps/common/BattleBlock Theater/GameData/AnimFiles";
const OUT = path.resolve(__dirname, "..", "web", "res", "cubeStyles");

const { header, ddsBuffers } = readBaf(fs.readFileSync(path.join(GAME_DIR, "Cube.baf")));
fs.mkdirSync(OUT, { recursive: true });
let n = 0;
for (let i = 0; i < ddsBuffers.length; i++) {
  const dec = decodeDds(ddsBuffers[i]);
  const hex = i.toString(16).toUpperCase().padStart(2, "0");
  fs.writeFileSync(path.join(OUT, hex + ".png"), encodePng(dec.rgba, dec.width, dec.height));
  n++;
}
console.log(`cube styles: ${n} frames (${header.frameCount} in header) -> ${OUT}`);
