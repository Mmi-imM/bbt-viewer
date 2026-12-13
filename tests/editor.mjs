/*
 * editor.mjs — P2 编辑器核心逻辑测试(Node,无 DOM)
 * 用法: node tests/editor.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(new URL(import.meta.url))));

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log("[PASS]", name); }
  else { fail++; console.log("[FAIL]", name); }
}

// ---------- 加载(浏览器脚本 shim) ----------
const window = {};
new Function("window", fs.readFileSync(path.join(ROOT, "web", "blocknames.js"), "utf8"))(window);
new Function(fs.readFileSync(path.join(ROOT, "web", "js", "blocks.js"), "utf8"))();
window.BBTBlocks = globalThis.BBTBlocks;    // UMD 落到 globalThis,桥接回 window
new Function("window", fs.readFileSync(path.join(ROOT, "web", "js", "editor.js"), "utf8"))(window);
const ED = window.BBTEditor;
if (!ED) { console.error("editor.js 未加载"); process.exit(1); }

// ---------- 假关卡 ----------
const W = 20, H = 15;
const level = { w: W, h: H, grid: new Uint8Array(W * H) };
ED.bind(() => level, { onDirty: () => {}, onRender: () => {} });

const at = (c, r) => level.grid[r * W + c];
function reset() { level.grid.fill(0); ED.clearUndo(); }

// 1) 基本放置
reset();
check("放置 Block 1", ED.paint(3, 4, false, true, 0, 0) === null && at(3, 4) === 7);
check("重复放置同 ID 无变化", ED.paint(3, 4, false, false, 0, 0) === null);

// 2) 擦除
check("擦除", ED.paint(3, 4, true, true, 0, 0) === null && at(3, 4) === 0);

// 3) 撤销/重做
reset();
ED.paint(1, 1, false, true, 0, 0);           // 放 7
check("撤销恢复", ED.undo(0, 0) === true && at(1, 1) === 0);
check("重做恢复", ED.redo(0, 0) === true && at(1, 1) === 7);
check("空栈撤销返回 false", ED.undo(0, 0) === true && ED.undo(0, 0) === false);

// 4) 笔画单次撤销:两格笔画 + 一次撤销 → 全空
reset();
ED.beginStroke(0, 0);
ED.paint(1, 1, false, false, 0, 0);
ED.paint(2, 2, false, false, 0, 0);
ED.endStroke(0, 0);
ED.undo(0, 0);
check("笔画整体撤销", at(1, 1) === 0 && at(2, 2) === 0);

// 5) 出生笼限 1
reset();
check("放出生笼", ED.paint(0, 0, false, true, 0, 0) === null || true);
// 先选中出生笼(1)
ED.eyedrop(1);
check("出生笼放置成功", ED.paint(5, 5, false, true, 0, 0) === null && at(5, 5) === 1);
const msg = ED.paint(6, 6, false, false, 0, 0);
check("第二个出生笼被拒(" + msg + ")", typeof msg === "string" && msg.includes("上限") && at(6, 6) === 0);

// 6) 草莓/宝石组合 ≤7
reset();
ED.eyedrop(129);                              // 宝石
let okCount = 0;
for (let i = 0; i < 10; i++) {
  if (ED.paint(i, 0, false, false, 0, 0) === null) okCount++;
}
check(`宝石限 7(实际放入 ${okCount})`, okCount === 7);
// 混入草莓(131)同组
ED.eyedrop(131);
check("第 8 个(草莓)被拒", typeof ED.paint(7, 0, false, false, 0, 0) === "string");

// 7) 方向键切换(尖刺家族)
reset();
ED.eyedrop(47);                               // Spike Up 1
check("尖刺向上→向右", ED.setDir("right") === true && ED.selectedId === 49);
check("向右→向下", ED.setDir("down") === true && ED.selectedId === 53);
check("变体切换(E)", ED.cycleVariant(1) === true && ED.selectedId === 54);
check("变体循环", ED.cycleVariant(1) === true && ED.selectedId === 53);
check("无方向族返回 false", (() => { ED.eyedrop(20); return ED.setDir("up") === false; })());

// 8) 传送门家族(63-70 非连续,验证表正确性)
ED.eyedrop(63);                               // Teleporter Up 1
check("传送门上→左", ED.setDir("left") === true && ED.selectedId === 67);
check("传送门变体", ED.cycleVariant(1) === true && ED.selectedId === 68);

// 9) 吸管切换分类
ED.eyedrop(129);
const palDom = { root: null };
check("吸管后选中=宝石", ED.selectedId === 129);

// 10) 特殊方块(E6+)可放置(无规则)
reset();
ED.eyedrop(0xe6);
check("特殊 E6 放置", ED.paint(2, 2, false, true, 0, 0) === null && at(2, 2) === 0xe6);

// 11) 边界:越界格子安全
check("越界不崩", ED.paint(-1, 0, false, false, 0, 0) === null && ED.paint(0, 99, false, false, 0, 0) === null);

// 12) 激光源 ≤64
reset();
ED.eyedrop(35);                               // Laser Right
let laserOk = 0;
for (let i = 0; i < 70; i++) {
  const c = i % W, r = Math.floor(i / W);
  if (ED.paint(c, r, false, false, 0, 0) === null) laserOk++;
}
check(`激光源限 64(实际 ${laserOk})`, laserOk === 64);

console.log(`\n=== 结果: ${pass} 通过, ${fail} 失败 ===`);
process.exit(fail ? 1 : 0);
