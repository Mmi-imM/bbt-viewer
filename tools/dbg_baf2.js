const fs = require("fs"), zlib = require("zlib");
const g = "E:/SteamLibrary/steamapps/common/BattleBlock Theater/GameData/AnimFiles/";
for (const f of ["FanBlock.baf", "spiketrap.baf", "Cube.baf", "CloudBlock.baf"]) {
  const b = fs.readFileSync(g + f);
  const o = zlib.inflateSync(b.subarray(4));
  // 找所有 DDS 签名
  const offs = [];
  for (let i = 0; i + 3 < o.length; i++)
    if (o[i] === 0x44 && o[i+1] === 0x44 && o[i+2] === 0x53 && o[i+3] === 0x20) offs.push(i);
  console.log(f, "inflated", o.length, "DDS count", offs.length, offs.slice(0, 15).join(","));
  for (const off of offs.slice(0, 3)) {
    const w = o.readUInt32LE(off + 12), h = o.readUInt32LE(off + 16);
    const fourcc = o.subarray(off + 84, off + 88).toString("ascii");
    console.log("   dds@", off, w + "x" + h, fourcc);
  }
  console.log("   head:", [...o.subarray(0, 24)].map(x => x.toString(16).padStart(2, "0")).join(" "));
}
