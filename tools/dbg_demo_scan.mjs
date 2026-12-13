/* 扫描 demo 关卡中动画方块 ID 分布(临时调试) */
import fs from "node:fs";
import path from "node:path";
new Function(fs.readFileSync("web/js/format.js", "utf8"))();
const F = globalThis.BBTFormat;
const animIds = new Set([20, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54]);
for (const f of fs.readdirSync("web/demo")) {
  if (f === "index.json") continue;
  try {
    const m = F.parse(fs.readFileSync(path.join("web/demo", f)));
    const counts = {};
    for (const lv of m.levels.filter(l => l.used))
      for (const id of lv.grid)
        if (animIds.has(id)) counts[id] = (counts[id] || 0) + 1;
    if (Object.keys(counts).length) console.log(f, "->", JSON.stringify(counts));
  } catch (e) { console.log(f, "ERR", e.message); }
}
