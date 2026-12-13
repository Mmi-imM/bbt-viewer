const fs = require("fs");
const b = fs.readFileSync("D:/Program Files (x86)/Steam/userdata/230272907/238460/remote/save/user1.dat");
const targets = ["maze", "easy", "practice", "NEW", "sucai", "testmap", "shuang", "new world"];

// 1) 单字节 XOR 扫描
for (let k = 0; k < 256; k++) {
  const s = Buffer.from(b.map(x => x ^ k));
  for (const t of targets) {
    if (s.includes(t)) console.log(`XOR ${k.toString(16)}: found "${t}"`);
    if (s.includes(t.toUpperCase())) console.log(`XOR ${k.toString(16)}: found "${t.toUpperCase()}"`);
  }
}
// 2) 重复字节 XOR(密钥流循环)
for (let len = 2; len <= 16; len++) {
  // 用高频字节猜 key:假设明文大片为 0 → 密钥流=密文本身?直接试常见:每字节 XOR 其位置相关
}
// 3) 打印整体结构:每 16 字节一行
for (let i = 0; i < Math.min(b.length, 320); i += 16) {
  let h = "", a = "";
  for (let j = 0; j < 16 && i + j < b.length; j++) {
    const x = b[i + j];
    h += x.toString(16).padStart(2, "0") + " ";
    a += x >= 32 && x < 127 ? String.fromCharCode(x) : ".";
  }
  console.log(i.toString(16).padStart(4, "0"), h, a);
}
