/*
 * gen_blocks.mjs — 生成 web/js/blocks.js
 *
 * 数据来源:
 *   - 方块名:web/blocknames.js(JoshuaBragg table.html,MIT)
 *   - 限制表:battleblocktheater.fandom.com/wiki/Level_Editor "Limits" 节
 *   - 分类:参考 Steam 指南 "Hex Edit your Levels!" 的功能分组,
 *     归并为 7 大类 + 特殊(E6-FF);非游戏内 RT 菜单的逐字复刻。
 *
 * 用法: node tools/gen_blocks.mjs
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(new URL(import.meta.url))));

// ---------- 读方块名(浏览器全局脚本,Node 下 shim window) ----------
const src = fs.readFileSync(path.join(ROOT, "web", "blocknames.js"), "utf8");
const window = {};
new Function("window", src)(window);
const NAMES = window.BBT_BLOCK_NAMES || {};

// ---------- 分类(7 + 特殊) ----------
const CATEGORIES = [
  {
    key: "basics", zh: "基础地形",
    ids: [0, 7, 8, 13, 20, 21, 22, 27, 28, 29, 30, 31, 32,
      71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87,
      116, 223, 224],
  },
  {
    key: "movement", zh: "运动机关",
    ids: [9, 10, 14, 15, 16, 17, 18, 19, 33, 34, 39, 40, 41, 42, 43, 44, 45, 46,
      55, 56, 57, 58, 59, 60, 61, 62, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99,
      100, 101, 102, 103, 104, 105, 142, 144, 225],
  },
  {
    key: "hazards", zh: "危险陷阱",
    ids: [11, 12, 35, 36, 37, 38, 47, 48, 49, 50, 51, 52, 53, 54,
      143, 148, 149, 150,
      207, 208, 209, 210, 211, 212, 213, 214, 215, 216, 217, 218, 219, 220, 221, 222],
  },
  {
    key: "objectives", zh: "出入口目标",
    ids: [1, 2, 3, 4, 5, 6, 26, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115,
      117, 118, 119, 120, 136, 137, 187, 188, 189, 190, 191, 192, 193, 194, 195, 202, 203],
  },
  {
    key: "npcs", zh: "生物NPC",
    ids: [134, 135, 141, 145, 146, 147, 151, 152, 153, 154,
      157, 158, 159, 160, 161, 162, 163, 164, 165, 166, 167, 168, 169, 170, 204],
  },
  {
    key: "pickups", zh: "物品拾取",
    ids: [129, 130, 131, 132, 133, 138, 139, 140],
  },
  {
    key: "triggers", zh: "传送触发",
    ids: [63, 64, 65, 66, 67, 68, 69, 70, 196, 197, 198, 199, 200, 201, 226, 227, 228, 229],
  },
  {
    key: "deco", zh: "装饰标识",
    ids: [23, 24, 25, 121, 122, 123, 124, 125, 126, 127, 128, 155, 156,
      171, 172, 173, 174, 175, 176, 177, 178, 179, 180, 181, 182, 183, 184, 185, 186,
      205, 206],
  },
];

// 特殊:E6-FF(隐藏方块,游戏内不可选)+ 任何未归类 ID
// ---------- 方向/变体家族(方向键 / E-Q 切换) ----------
// dirBase: 方向 → 变体0 的 ID;variantCount: 变体数(变体n = 各方向ID按表内序 +偏移)
const FAMILIES = {
  spike:      { dirOrder: ["up", "right", "down", "left"], dirBase: { up: 47, right: 49, down: 53, left: 51 }, variantCount: 2 },
  fan:        { dirOrder: ["up", "right", "down", "left"], dirBase: { up: 43, right: 39, down: 45, left: 41 }, variantCount: 2 },
  rail:       { dirOrder: ["up", "right", "down", "left"], dirBase: { up: 55, right: 57, down: 61, left: 59 }, variantCount: 2 },
  teleporter: { dirOrder: ["up", "right", "down", "left"], dirBase: { up: 63, right: 69, down: 65, left: 67 }, variantCount: 2 },
  laserSrc:   { dirOrder: ["up", "right", "down", "left"], dirBase: { up: 38, right: 35, down: 36, left: 37 }, variantCount: 1 },
  laserSeg:   { dirOrder: ["up", "right", "down", "left"], dirBase: { up: 215, right: 211, down: 219, left: 207 }, variantCount: 4 },
  woodTrans:  { dirOrder: ["up", "right", "down", "left"], dirBase: { up: 96, right: 92, down: 98, left: 94 }, variantCount: 2 },
  sign:       { dirOrder: ["up", "right", "down", "left"], dirBase: { up: 173, right: 172, down: 174, left: 171 }, variantCount: 1 },
  conveyor:   { dirOrder: ["right", "left"], dirBase: { right: 17, left: 16 }, variantCount: 1 },
  lightPlat:  { dirOrder: ["right", "left"], dirBase: { right: 33, left: 34 }, variantCount: 1 },
  saw:        { dirOrder: ["up", "down"], dirBase: { up: 149, down: 150 }, variantCount: 1 },
  spring:     { dirOrder: ["left", "right"], dirBase: { left: 100, right: 103 }, variantCount: 3 },
};

// 变体族 ID 展开(用于 E/Q 与校验):family → [[dir0v0, dir0v1...], ...] 按 dirOrder
function expandFamily(fam) {
  const out = [];
  for (const d of fam.dirOrder) {
    const chain = [];
    for (let v = 0; v < fam.variantCount; v++) chain.push(fam.dirBase[d] + v);
    out.push(chain);
  }
  return out;
}

// 反查:id → family key
const FAMILY_OF = {};
for (const [k, fam] of Object.entries(FAMILIES)) {
  for (const chain of expandFamily(fam)) for (const id of chain) FAMILY_OF[id] = k;
}

// ---------- 限制表(Wiki Limits) ----------
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const LIMITS = [
  { ids: [136, 137], max: 128, zh: "章节钥匙/珀勒姆之帽" },
  { ids: [152], max: 16, zh: "Wonderwuzzle" },
  { ids: [143], max: 48, zh: "炮台" },
  { ids: [147], max: 4, zh: "UFO" },
  { ids: [18, 19], max: 16, zh: "Ferdinand" },
  { ids: [146], max: 16, zh: "Raccalope" },
  { ids: [142], max: 32, zh: "巨石" },
  { ids: [145, 148, 149, 150, 151, 153, 154, ...range(157, 169)], max: 32, zh: "猫卫/机器人/面包机/蛋/锯 组合" },
  { ids: [188, 190], max: 8, zh: "球网 队2" },
  { ids: [189, 191], max: 8, zh: "球网 队1" },
  { ids: [194, 195], max: 8, zh: "马厩/猪圈" },
  { ids: [187], max: 2, zh: "球发射器" },
  { ids: [106, 107], max: 15, zh: "检查点" },
  { ids: [35, 36, 37, 38], max: 64, zh: "激光源" },
  { ids: [225], max: 32, zh: "光桥源" },
  { ids: [14, 15, 200, 201], max: 32, zh: "火箭板 组合" },
  { ids: [138, 139, 140], max: 16, zh: "翅膀/喷气包/直升机 组合" },
  { ids: range(39, 46), max: 32, zh: "风扇" },
  { ids: range(47, 54), max: 64, zh: "尖刺" },
  { ids: [20], max: 128, zh: "云" },
  { ids: [132], max: 16, zh: "金帽出生点" },
  { ids: [3, 4, 5, 6, 26], max: 4, zh: "出口/秘密入口 组合" },
  { ids: [130, 133], max: 1, zh: "毛线/南瓜派(二选一)" },
  { ids: [129, 131], max: 7, zh: "宝石/草莓 组合" },
  { ids: [1, 2], max: 1, zh: "出生笼(编辑器限1)" },
];

// ---------- 校验:0-229 全部恰好归入一类 ----------
const seen = new Map();
for (const cat of CATEGORIES) for (const id of cat.ids) {
  if (seen.has(id)) throw new Error(`ID ${id} 重复归类:${seen.get(id)} / ${cat.key}`);
  seen.set(id, cat.key);
}
const missing = [];
for (let id = 0; id < 230; id++) if (!seen.has(id)) missing.push(id);
if (missing.length) throw new Error("未归类 ID: " + missing.join(","));
for (const cat of CATEGORIES) {
  for (const id of cat.ids) {
    if (!NAMES[String(id)]) console.warn(`[warn] ${cat.key} ${id} 无名称`);
  }
}

const SPECIAL = [];
for (let id = 230; id < 256; id++) SPECIAL.push(id);

// ---------- 同贴图去重(A/D 循环跳过表) ----------
// 71-75 / 76-87 等组贴图逐字节相同(仅游戏内时序参数不同)。
// A/D 循环每组成员只保留首个,其余进 CYCLE_SKIP;调色板芯片仍可点选。
const CYCLE_SKIP = [];
{
  const seenHash = new Map();          // md5 -> 代表 id
  for (const cat of CATEGORIES) {
    for (const id of cat.ids) {
      const hex = id.toString(16).toUpperCase().padStart(2, "0");
      const f = path.join(ROOT, "web", "res", "blockSprites", hex + ".png");
      if (!fs.existsSync(f)) continue;
      const h = crypto.createHash("md5").update(fs.readFileSync(f)).digest("hex");
      if (seenHash.has(h)) CYCLE_SKIP.push(id);
      else seenHash.set(h, id);
    }
  }
}

const CATEGORY_OF = {};
for (const cat of CATEGORIES) for (const id of cat.ids) CATEGORY_OF[id] = cat.key;
for (const id of SPECIAL) CATEGORY_OF[id] = "special";

const out = `// 自动生成(tools/gen_blocks.mjs):分类/方向变体家族/限制表。
// 来源: JoshuaBragg table.html(MIT) + fandom wiki Level Editor "Limits" + Steam hex 指南功能分组。
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.BBTBlocks = factory();
})(typeof self !== "undefined" ? self : globalThis, function () {
  "use strict";
  const CATEGORIES = ${JSON.stringify(CATEGORIES)};
  const SPECIAL = ${JSON.stringify(SPECIAL)};
  const CATEGORY_OF = ${JSON.stringify(CATEGORY_OF)};
  const FAMILIES = ${JSON.stringify(FAMILIES)};
  const FAMILY_OF = ${JSON.stringify(FAMILY_OF)};
  const LIMITS = ${JSON.stringify(LIMITS)};
  const DIR_ZH = { up: "上", right: "右", down: "下", left: "左" };
  // 同贴图组内非首个 ID(A/D 循环跳过;点选不受影响)
  const CYCLE_SKIP = ${JSON.stringify(CYCLE_SKIP)};
  return { CATEGORIES, SPECIAL, CATEGORY_OF, FAMILIES, FAMILY_OF, LIMITS, DIR_ZH, CYCLE_SKIP };
});
`;

fs.writeFileSync(path.join(ROOT, "web", "js", "blocks.js"), out, "utf8");
console.log("blocks.js written:",
  CATEGORIES.length, "categories,",
  Object.keys(FAMILY_OF).length, "family ids,",
  LIMITS.length, "limit rules");
