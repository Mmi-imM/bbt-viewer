#!/usr/bin/env node
/*
 * gen_stage.cjs — 从游戏 AnimFiles 提取剧场舞台边框素材为 PNG。
 * 输出: web/res/stage/{valance,side,pillar,lamp,crowd}.png
 * 用法: node tools/gen_stage.cjs  (需要游戏安装目录存在)
 *
 * 素材来源:
 *   foreground_topcurtain.baf f00  顶部垂花幕布(3 个花边)
 *   curtains.baf f05               侧幕红布(带金色流苏)
 *   foreground_pillar.baf f12      石柱上的猫雕像列
 *   foreground_bottomstage.baf f01 脚灯(黑罩 + 黄色灯光)
 *   foreground_crowd.baf f00       台下黑猫观众(带发光眼睛)
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { readBaf, decodeDds, encodePng } = require("./baf.js");

const GAME_DIR = "E:/SteamLibrary/steamapps/common/BattleBlock Theater/GameData/AnimFiles";
const OUT = path.resolve(__dirname, "..", "web", "res", "stage");

const PICKS = [
  ["valance", "foreground_topcurtain.baf", 0],
  ["side", "curtains.baf", 5],
  ["pillar", "foreground_pillar.baf", 12],
  ["lamp", "foreground_bottomstage.baf", 1],
  ["crowd", "foreground_crowd.baf", 0],
];

fs.mkdirSync(OUT, { recursive: true });
for (const [name, baf, frame] of PICKS) {
  const { ddsBuffers } = readBaf(fs.readFileSync(path.join(GAME_DIR, baf)));
  if (!ddsBuffers[frame]) throw new Error(`${baf} 没有第 ${frame} 帧`);
  const dec = decodeDds(ddsBuffers[frame]);
  fs.writeFileSync(path.join(OUT, name + ".png"), encodePng(dec.rgba, dec.width, dec.height));
  console.log(`${name}.png  <- ${baf} f${frame}  ${dec.width}x${dec.height}`);
}
console.log("stage assets ->", OUT);
