// 跨文件扫描:帧表项 +0x14 字段(高16位 vs 低16位)与 clip 的关系
// 目的:破解"帧→clip 分组"规则
const fs = require("fs"), zlib = require("zlib");
const g = "E:/SteamLibrary/steamapps/common/BattleBlock Theater/GameData/AnimFiles/";

const files = fs.readdirSync(g).filter(f => f.endsWith(".baf"));
console.log("total .baf files:", files.length);

for (const f of files) {
  let o;
  try { o = zlib.inflateSync(fs.readFileSync(g + f).subarray(4)); }
  catch (e) { console.log(f, "INFLATE FAIL"); continue; }
  const fc = o.readUInt16LE(0);
  const f02 = o.readUInt16LE(2), f04 = o.readUInt16LE(4);
  // 收集每帧 +0x14
  const hi = new Set(), loList = [];
  let ok = true;
  for (let i = 0; i < fc; i++) {
    const a = 0x50 + i * 0x38;
    if (a + 0x38 > o.length) { ok = false; break; }
    const len = o.readUInt32LE(a);
    if (len !== 16512) { ok = false; break; }
    const v = o.readUInt32LE(a + 0x14);
    hi.add(v >>> 16);
    loList.push(v & 0xffff);
  }
  if (!ok) { console.log(f.padEnd(28), "fc=" + fc, "(len!=16512 or truncated)"); continue; }
  const hiArr = [...hi].sort((a, b) => a - b);
  // 读 .txt
  let clips = "";
  try {
    const t = fs.readFileSync(g + f.replace(/\.baf$/, ".txt"), "utf8");
    clips = t.split(/\r?\n/).filter(l => l.trim()).map(l => l.trim().split(/\s+/)[0]);
  } catch (e) { clips = null; }
  console.log(
    f.padEnd(28),
    "fc=" + String(fc).padStart(3),
    "f02=" + String(f02).padStart(3),
    "f04=" + String(f04).padStart(3),
    "hi16={" + hiArr.join(",") + "}",
    "lo16=[" + loList.slice(0, 8).join(",") + (loList.length > 8 ? ",..." : "") + "]",
    clips ? "clips=" + clips.length + "[" + clips.slice(0, 3).join("|") + (clips.length > 3 ? "|" : "") + "]" : "clips=-"
  );
}
