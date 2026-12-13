"use strict";
// 检查 FanBlock f3 帧解码后的 alpha 分布与 downscale 结果
const fs = require("fs");
const path = require("path");
const { readBaf, decodeDds, decodePng } = require("./baf.js");
const { downscale, SPRITE_W, SPRITE_H } = require("./extract_baf_lib.js");
const GAME = "E:/SteamLibrary/steamapps/common/BattleBlock Theater/GameData/AnimFiles/";
const { ddsBuffers } = readBaf(fs.readFileSync(path.join(GAME, "FanBlock.baf")));
console.log("frames:", ddsBuffers.length);
for (const f of [3, 17]) {
  const d = decodeDds(ddsBuffers[f]);
  let nAlpha = 0, sum = 0;
  for (let i = 3; i < d.rgba.length; i += 4) if (d.rgba[i] > 8) { nAlpha++; sum += d.rgba[i]; }
  console.log(`f${f}: ${d.width}x${d.height} opaquePix=${nAlpha}/${d.width * d.height} avgA=${nAlpha ? (sum / nAlpha).toFixed(1) : 0}`);
  const s = downscale(d.rgba, d.width, d.height, SPRITE_W, SPRITE_H);
  let sn = 0;
  for (let i = 3; i < s.length; i += 4) if (s[i] > 8) sn++;
  console.log(`  scaled ${SPRITE_W}x${SPRITE_H} nonTransparent=${sn}`);
}
// 现有静态风扇贴图 27.png(当前 P5.1 产物)
const p = path.join(__dirname, "../web/res/blockSprites/27.png");
const { width, height, rgba } = decodePng(fs.readFileSync(p));
let n = 0;
for (let i = 3; i < rgba.length; i += 4) if (rgba[i] > 8) n++;
console.log(`27.png ${width}x${height} nonTransparent=${n}`);
