#!/usr/bin/env node
/*
 * gen_block3d.cjs — 从游戏 AnimFiles/*.baf 提取"立体方块"静态帧,给网页渲染和调色板用。
 *
 * 只收 BAF 里"整块就是一个立方体"的贴图(冰雪/岩浆/炸弹/王座/史莱姆/云),
 * 分层的方块(风扇箭头、水波、传送门零件、移动块面板等)帧不完整,继续用贴图包里的图标。
 *
 * 用法: node tools/gen_block3d.cjs   (需要游戏安装目录存在)
 * 输出: web/res/block3d/<十六进制 id>.png + web/js/block3d.js
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { readBaf, decodeDds, encodePng } = require("./baf.js");

const GAME_DIR = "E:/SteamLibrary/steamapps/common/BattleBlock Theater/GameData/AnimFiles";
const OUT_DIR = path.resolve(__dirname, "..", "web", "res", "block3d");
const OUT_JS = path.resolve(__dirname, "..", "web", "js", "block3d.js");

// [方块 id, BAF 文件, 帧号, 是否把半透明压成不透明(冰这类玻璃质感,网页上会透出暗影)]
const MAP = [
  [13, "TarCube.baf", 0, true],          // Slime(史莱姆)
  [20, "CloudBlock.baf", 0, false],      // Cloud(云;柔和边缘保留)
  [21, "icecube.baf", 0, true],          // Ice(冰)
  [22, "lavablock.baf", 0, true],        // Lava(岩浆)
  [71, "explodingblock.baf", 0, true],   // Bomb Block(炸弹块,5 个变体共用)
  [72, "explodingblock.baf", 0, true],
  [73, "explodingblock.baf", 0, true],
  [74, "explodingblock.baf", 0, true],
  [75, "explodingblock.baf", 0, true],
  [202, "KingCube.baf", 0, true],        // King of the Hill Block
  [203, "KingCube.baf", 0, true],        // King of the Hill Block Sparkly
  // 木质方块(移动块/摇晃木箱/过渡块):游戏里就是木箱贴图 ShuffleBlock 第 0 帧(完整木箱)
  [88, "ShuffleBlock.baf", 0, true],
  [89, "ShuffleBlock.baf", 0, true],
  [90, "ShuffleBlock.baf", 0, true],
  [91, "ShuffleBlock.baf", 0, true],
  [92, "ShuffleBlock.baf", 0, true],
  [93, "ShuffleBlock.baf", 0, true],
  [94, "ShuffleBlock.baf", 0, true],
  [95, "ShuffleBlock.baf", 0, true],
  [96, "ShuffleBlock.baf", 0, true],
  [97, "ShuffleBlock.baf", 0, true],
  [98, "ShuffleBlock.baf", 0, true],
  [99, "ShuffleBlock.baf", 0, true],
  // 激光源:发射器立方体(初始态)
  [35, "laserblock.baf", 0, true],
  [36, "laserblock.baf", 0, true],
  [37, "laserblock.baf", 0, true],
  [38, "laserblock.baf", 0, true],
  // 4 段点击块:取初始状态(第一段红条)
  [76, "RiddleBlock.baf", 2, true],
  [77, "RiddleBlock.baf", 2, true],
  [78, "RiddleBlock.baf", 2, true],
  [79, "RiddleBlock.baf", 2, true],
  [80, "RiddleBlock.baf", 2, true],
  [81, "RiddleBlock.baf", 2, true],
  [82, "RiddleBlock.baf", 2, true],
  [83, "RiddleBlock.baf", 2, true],
  [84, "RiddleBlock.baf", 2, true],
  [85, "RiddleBlock.baf", 2, true],
  [86, "RiddleBlock.baf", 2, true],
  [87, "RiddleBlock.baf", 2, true],
];

// 需要合成的方块:按"初始状态"合成各图层。[[id, [[baf, frame], ...], 不透明]]
const COMPOSITES = [
  // 风扇:方块体 + 风扇白面 + 风罩(初始帧合成)
  ...Array.from({ length: 8 }, (_, i) => [39 + i, [["FanBlock.baf", 13], ["FanBlock.baf", 2], ["FanBlock.baf", 3]], true]),
  // 可移动方块 1/2:白方块体 + 白面板 + 蓝窗(初始帧)
  [9, [["Cube.baf", 0], ["MoveableCube.baf", 2], ["MoveableCube.baf", 3]], true],
  [10, [["Cube.baf", 0], ["MoveableCube.baf", 2], ["MoveableCube.baf", 3]], true],
  // 传送门 8 个方向件:底座 + 初始光圈(青色)
  ...[63, 64, 65, 66, 67, 68, 69, 70].map((id) => [id, [["TeleportBlock.baf", 0], ["TeleportBlock.baf", 1]], true]),
];

const bafCache = new Map();
function frameBuf(baf, idx) {
  if (!bafCache.has(baf)) {
    const p = path.join(GAME_DIR, baf);
    bafCache.set(baf, readBaf(fs.readFileSync(p)).ddsBuffers);
  }
  const bufs = bafCache.get(baf);
  if (idx >= bufs.length) throw new Error(`${baf} 只有 ${bufs.length} 帧,取不到第 ${idx} 帧`);
  return decodeDds(bufs[idx]);
}

function toOpaque(d) {
  for (let i = 3; i < d.rgba.length; i += 4) d.rgba[i] = d.rgba[i] > 20 ? 255 : 0;
  return d;
}

// 把多帧按 alpha 顺序叠起来(后画的在上)
function compositeBuf(parts) {
  const base = frameBuf(parts[0][0], parts[0][1]);
  const out = new Uint8Array(base.rgba.length);
  out.set(base.rgba);
  for (let p = 1; p < parts.length; p++) {
    const src = frameBuf(parts[p][0], parts[p][1]);
    for (let i = 0; i < out.length; i += 4) {
      const sa = src.rgba[i + 3];
      if (!sa) continue;
      const da = out[i + 3];
      const oa = sa + da * (255 - sa) / 255;
      for (let k = 0; k < 3; k++) {
        out[i + k] = (src.rgba[i + k] * sa + out[i + k] * da * (255 - sa) / 255) / (oa || 1);
      }
      out[i + 3] = oa;
    }
  }
  return { rgba: out, width: base.width, height: base.height };
}

function framePng(baf, idx, opaque) {
  let d = frameBuf(baf, idx);
  if (opaque) d = toOpaque(d);
  return encodePng(d.rgba, d.width, d.height);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const lines = [];
for (const [id, baf, idx, opaque] of MAP) {
  const hex = id.toString(16).toUpperCase().padStart(2, "0");
  fs.writeFileSync(path.join(OUT_DIR, hex + ".png"), framePng(baf, idx, opaque));
  lines.push(`  "${id}": "res/block3d/${hex}.png",`);
}
for (const [id, parts, opaque] of COMPOSITES) {
  const hex = id.toString(16).toUpperCase().padStart(2, "0");
  let d = compositeBuf(parts);
  if (opaque) d = toOpaque(d);
  fs.writeFileSync(path.join(OUT_DIR, hex + ".png"), encodePng(d.rgba, d.width, d.height));
  lines.push(`  "${id}": "res/block3d/${hex}.png",`);
}
fs.writeFileSync(OUT_JS, `// 由 tools/gen_block3d.cjs 生成:游戏内立体方块贴图(id -> PNG)\nwindow.BBT_SPRITE3D = {\n${lines.join("\n")}\n};\n`, "utf8");
console.log(`block3d: ${MAP.length} ids -> ${OUT_DIR}`);
