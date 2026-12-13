const fs = require("fs");
const F = require("E:/AI/Workstation/bbt-viewer/web/js/format.js");
const dir = "D:/Program Files (x86)/Steam/userdata/230272907/238460/remote";
for (const n of ["easy", "cat's world", "new world", "momentummonster", "testmap"]) {
  const m = F.parse(fs.readFileSync(dir + "/" + n));
  console.log("==", n, "file:", JSON.stringify(m.fileName));
  console.log("   names:", JSON.stringify(m.names));
}
