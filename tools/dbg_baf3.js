// 验证帧表(0x50 起、步长 0x30)的 offset/length 与 DDS 签名扫描是否一致
const fs = require("fs"), zlib = require("zlib");
const g = "E:/SteamLibrary/steamapps/common/BattleBlock Theater/GameData/AnimFiles/";
for (const f of ["FanBlock.baf", "Cube.baf", "CloudBlock.baf", "spiketrap.baf", "Square.baf"]) {
  const b = fs.readFileSync(g + f);
  const o = zlib.inflateSync(b.subarray(4));
  const fc = o.readUInt16LE(0);
  // 签名扫描
  const scan = [];
  for (let i = 0; i + 3 < o.length; i++)
    if (o[i] === 0x44 && o[i+1] === 0x44 && o[i+2] === 0x53 && o[i+3] === 0x20) scan.push(i);
  // 帧表
  const tbl = [];
  for (let i = 0; i < fc; i++) {
    const off = 0x50 + i * 0x30;
    tbl.push({ len: o.readUInt32LE(off), off: o.readUInt32LE(off + 4) });
  }
  const tblSet = tbl.map(t => t.off).join(",");
  const scanSet = scan.join(",");
  console.log("==", f, "fieldCount=", fc, "scanCount=", scan.length,
    "field04=", o.readUInt16LE(4), "field08=", o.readUInt32LE(8).toString(16), "field0c=", o.readUInt32LE(12).toString(16));
  console.log("   table offsets == scan offsets:", tblSet === scanSet);
  if (tblSet !== scanSet) { console.log("   table:", tblSet); console.log("   scan :", scanSet); }
  // 表项其余字段(+0x08..+0x2F)看看有什么
  if (fc > 0) {
    const e = 0x50;
    console.log("   entry0 bytes:", [...o.subarray(e, e + 0x30)].map(x => x.toString(16).padStart(2, "0")).join(" "));
    if (fc > 1) console.log("   entry1 bytes:", [...o.subarray(e + 0x30, e + 0x60)].map(x => x.toString(16).padStart(2, "0")).join(" "));
  }
  // 首帧 DDS 头校验
  if (tbl[0]) {
    const d = o.subarray(tbl[0].off, tbl[0].off + 128);
    console.log("   frame0 dds sig:", d.toString("latin1", 0, 4), "w/h:", d.readUInt32LE(16), d.readUInt32LE(12),
      "fourcc:", d.toString("latin1", 84, 88), "len:", tbl[0].len,
      "expectLen(128+128*128/2):", 128 + 8192);
  }
}
