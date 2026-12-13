const fs = require("fs");
const F = require("../web/js/format.js");
const dir = "D:/Program Files (x86)/Steam/userdata/230272907/238460/remote";
for (const n of ["testmap", "new", "practice", "easy", "tiny hell2", "superminilevel", "mytest"]) {
  let m;
  try { m = F.parse(fs.readFileSync(dir + "/" + n)); } catch { continue; }
  if (!m.ok) continue;
  for (const lv of m.levels.filter(l => l.used).slice(0, 2)) {
    const { w, h, grid } = lv;
    const cnt = {};
    let nonBorder = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const border = x === 0 || y === 0 || x === w - 1 || y === h - 1;
      if (!border) continue;
      const id = grid[y * w + x];
      cnt[id] = (cnt[id] || 0) + 1;
    }
    // 内部第一圈是否也常是方块?
    console.log(n.padEnd(15), `slot${lv.index}`, `${w}x${h}`, "border:", JSON.stringify(cnt));
  }
}
