const fs = require("fs");
const b = fs.readFileSync("D:/Program Files (x86)/Steam/userdata/230272907/238460/remote/save/user1.dat");

// 假设 0x24 处 3 次重复的 8 字节块 = 相同明文 + 周期 8 的密钥流
// 若明文为 8 个零 → key = 该块本身
const key = [0xe1, 0x64, 0x0c, 0x64, 0x2e, 0xc0, 0xdf, 0x31];

function decXor(buf, k, phase) {
  const out = Buffer.alloc(buf.length);
  for (let i = 0; i < buf.length; i++) out[i] = buf[i] ^ k[(i + phase) % k.length];
  return out;
}
function strings(buf, minLen) {
  const res = [];
  let cur = "";
  for (let i = 0; i < buf.length; i++) {
    const c = buf[i];
    if (c >= 32 && c < 127) cur += String.fromCharCode(c);
    else { if (cur.length >= minLen) res.push([i - cur.length, cur]); cur = ""; }
  }
  if (cur.length >= minLen) res.push([buf.length - cur.length, cur]);
  return res;
}
function utf16strings(buf, minLen) {
  const res = [];
  let cur = "";
  for (let i = 0; i + 1 < buf.length; i += 2) {
    const lo = buf[i], hi = buf[i + 1];
    if (hi === 0 && lo >= 32 && lo < 127) cur += String.fromCharCode(lo);
    else { if (cur.length >= minLen) res.push([i - cur.length * 2, cur]); cur = ""; }
  }
  if (cur.length >= minLen) res.push([buf.length - cur.length * 2, cur]);
  return res;
}

for (let phase = 0; phase < 8; phase++) {
  const d = decXor(b, key, phase);
  const s1 = strings(d, 5);
  const s2 = utf16strings(d, 4);
  if (s1.length || s2.length) {
    console.log("== phase", phase);
    for (const [off, s] of s1) console.log("  ascii", off.toString(16), JSON.stringify(s));
    for (const [off, s] of s2) console.log("  u16  ", off.toString(16), JSON.stringify(s));
  }
}
// 也试试减法密钥流
function decSub(buf, k) {
  const out = Buffer.alloc(buf.length);
  for (let i = 0; i < buf.length; i++) out[i] = (buf[i] - k[i % k.length]) & 0xff;
  return out;
}
for (let phase = 0; phase < 8; phase++) {
  const d = decSub(b, key.map((x, i) => key[(i + phase) % 8]));
  const s1 = strings(d, 5);
  if (s1.length) { console.log("== sub phase", phase); for (const [off, s] of s1) console.log("  ascii", off.toString(16), JSON.stringify(s)); }
}
console.log("(done)");
