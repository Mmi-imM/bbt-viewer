const fs = require("fs");
const dir = "D:/Program Files (x86)/Steam/userdata/230272907/238460/remote/";
function hex(x, s, e) {
  let out = "";
  for (let i = s; i < e; i++) out += x[i].toString(16).padStart(2, "0") + " ";
  return out.trim();
}
const files = ["testmap", "new", "practice", "easy"];
for (const n of files) {
  const a = fs.readFileSync(dir + n);
  console.log("==", n, a.length);
  console.log("  0x00-0x17:", hex(a, 0, 0x18));
  console.log("  names@0x18:", hex(a, 0x18, 0x58));
  console.log("  slot0 hdr :", hex(a, 0x218, 0x22C));
  // 找第一个非零字节(0x238 起 = slot0 网格)
  let firstGrid = -1;
  for (let i = 0x238; i < 0x218 + 2004; i++) if (a[i] !== 0) { firstGrid = i; break; }
  console.log("  first nonzero in grid area:", firstGrid === -1 ? "NONE(all zero)" : hex(a, firstGrid, firstGrid + 8));
}
