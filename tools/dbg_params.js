const fs = require("fs");
const path = require("path");
const F = require("E:/AI/Workstation/bbt-viewer/web/js/format.js");
const dir = "D:/Program Files (x86)/Steam/userdata/230272907/238460/remote";
for (const n of fs.readdirSync(dir)) {
  const p = path.join(dir, n);
  if (!fs.statSync(p).isFile()) continue;
  let m;
  try { m = F.parse(fs.readFileSync(p)); } catch { continue; }
  if (!m.ok) continue;
  for (const lv of m.levels.filter(l => l.used)) {
    console.log(
      n.padEnd(18), "slot" + String(lv.index).padStart(2),
      String(lv.w) + "x" + String(lv.h).padEnd(3),
      "params=[" + lv.params.join(",") + "]"
    );
  }
}
