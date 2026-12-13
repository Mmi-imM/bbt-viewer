// 精确探测 .baf 表结构:步长假设 0x38/0x30、表项字段、field0c 指向、.txt clip 名单
const fs = require("fs"), zlib = require("zlib");
const g = "E:/SteamLibrary/steamapps/common/BattleBlock Theater/GameData/AnimFiles/";

function hex(o, from, to) {
  for (let i = from; i < to; i += 16) {
    const row = [...o.subarray(i, Math.min(i + 16, to))];
    const u32 = row.length >= 4 ? o.readUInt32LE(i) : null;
    console.log("  ", i.toString(16).padStart(4, "0"),
      row.map(x => x.toString(16).padStart(2, "0")).join(" "),
      "| u32:", u32 === null ? "" : u32, "(0x" + (u32 >>> 0).toString(16) + ")");
  }
}

for (const f of ["FanBlock.baf", "Cube.baf", "CloudBlock.baf", "spiketrap.baf", "Square.baf"]) {
  const o = zlib.inflateSync(fs.readFileSync(g + f).subarray(4));
  const fc = o.readUInt16LE(0), f04 = o.readUInt16LE(4), f08 = o.readUInt32LE(8), f0c = o.readUInt32LE(12);
  console.log(`\n===== ${f} inflated=${o.length} frames=${fc} f04=${f04} f08=0x${f08.toString(16)} f0c=0x${f0c.toString(16)}`);
  const scan = [];
  for (let i = 0; i + 3 < o.length; i++)
    if (o[i] === 0x44 && o[i + 1] === 0x44 && o[i + 2] === 0x53 && o[i + 3] === 0x20) scan.push(i);
  // 步长 0x38 验证
  let ok38 = true;
  for (let i = 0; i < fc; i++) {
    const a = 0x50 + i * 0x38;
    if (o.readUInt32LE(a + 4) !== scan[i] || o.readUInt32LE(a) !== 16512) { ok38 = false; break; }
  }
  console.log("  stride0x38 all entries match scan:", ok38, "(scanCount=" + scan.length + ")");
  // 表项字段全览
  for (let i = 0; i < Math.min(fc, 30); i++) {
    const a = 0x50 + i * 0x38;
    const f = k => o.readInt32LE(a + k);
    console.log(`   e${String(i).padStart(2)} len=${o.readUInt32LE(a)} off=${o.readUInt32LE(a + 4)}` +
      ` +08=${f(8)} +0c=${f(12)} +10=${f(16)} +14=${f(20)} +18=${f(24)}` +
      ` +1c=${f(28)} +20=${f(32)} +24=${f(36)} +28=${f(40)} +2c=${f(44)} +30=${o.readUInt32LE(a + 48)} +34=${o.readUInt32LE(a + 52)}`);
  }
  console.log("  header 0x00-0x50:"); hex(o, 0, 0x50);
  console.log(`  field0c region 0x${f0c.toString(16)}:`); hex(o, f0c, f0c + 64);
  // 表结束位置 vs field0c
  console.log("  tableEnd(0x38)=" + (0x50 + fc * 0x38).toString(16) + "  firstFrameOff=" + scan[0].toString(16));
}
// .txt sidecars
for (const f of ["FanBlock", "Cube", "CloudBlock", "spiketrap"]) {
  try {
    const t = fs.readFileSync(g + f + ".txt", "utf8");
    console.log(`\n----- ${f}.txt -----\n` + t);
  } catch (e) { console.log(`\n----- ${f}.txt ----- (missing)`); }
}
