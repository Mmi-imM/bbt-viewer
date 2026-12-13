const fs = require("fs"), zlib = require("zlib");
const g = "E:/SteamLibrary/steamapps/common/BattleBlock Theater/GameData/AnimFiles/";
const b = fs.readFileSync(g + "Square.baf");
const o = zlib.inflateSync(b.subarray(4));
console.log("total", o.length);
for (let off = 0; off < 256; off += 16)
  console.log(off.toString(16).padStart(4, "0"), [...o.subarray(off, off + 16)].map(x => x.toString(16).padStart(2, "0")).join(" "));
for (const sig of ["PNG", "DDS", "\x89PNG"]) {
  const buf = Buffer.from(sig, sig === "\x89PNG" ? "latin1" : "utf8");
  console.log(sig.replace(/\x89/, "\\x89"), "at", o.indexOf(buf));
}
// 尝试各种尺寸假设
const tail = o.length - 108;
console.log("tail after 0x6c:", tail, "factors:", [tail/tail, ].length);
for (const [w,h,bpp] of [[1,1,4],[100,100,4],[100,100,1],[128,128,4],[64,64,4],[102,102,4],[103,103,4]])
  if (w*h*bpp === tail) console.log("MATCH", w, h, bpp);
