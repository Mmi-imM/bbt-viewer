/*
 * levels.mjs — P3 关卡管理测试(Node,无 DOM)
 * 覆盖:加关 / 删关 / 改名 / 模式·限时修改 / 新建文件 / 数量字节同步 / 序列化往返 / 双编码
 * 用法: node tests/levels.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(new URL(import.meta.url))));
// 与 editor.mjs 相同的加载方式:UMD 落到 globalThis
new Function(fs.readFileSync(path.join(ROOT, "web", "js", "format.js"), "utf8"))();
const F = globalThis.BBTFormat;

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log("[PASS]", name); }
  else { fail++; console.log("[FAIL]", name); }
}
function readDemo(name) {
  return F.parse(fs.readFileSync(path.join(ROOT, "web", "demo", name)));
}
// 边框测试辅助
function isBorderCell(i, w, h) {
  const x = i % w, y = (i - x) / w;
  return x === 0 || y === 0 || x === w - 1 || y === h - 1;
}
function borderOk(grid, w, h, id) {
  for (let i = 0; i < grid.length; i++) {
    if (isBorderCell(i, w, h) ? grid[i] !== id : grid[i] !== 0) return false;
  }
  return true;
}

// ---------- 新建文件 ----------
{
  const bytes = F.createNewFile({ fileName: "TestMap" });
  check("createNewFile 产出 35600 字节", bytes.length === 35600);
  const m = F.parse(bytes);
  check("新文件可解析", m.ok);
  check("魔数正确", m.raw[0x10] === 0x8b && m.raw[0x11] === 0xaf && m.raw[0x12] === 0xb9 && m.raw[0x13] === 0x0d);
  check("文件名为 TestMap", m.fileName === "TestMap");
  check("恰好 1 个关卡", m.levels.filter(l => l.used).length === 1);
  const lv = m.levels.find(l => l.used);
  check("新关默认 15x10", lv.w === 15 && lv.h === 10);
  check("数量字节 = 1", m.raw[3] === 1);
  // 默认自动填充最外层一圈方块(游戏要求)
  {
    const w = lv.w, h = lv.h, g = lv.grid;
    let borderOk = true;
    for (let x = 0; x < w; x++) if (g[x] !== 7 || g[(h - 1) * w + x] !== 7) borderOk = false;
    for (let y = 0; y < h; y++) if (g[y * w] !== 7 || g[y * w + w - 1] !== 7) borderOk = false;
    check("新关最外层一圈默认为方块 7", borderOk);
    let innerEmpty = true;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (g[y * w + x] !== 0) innerEmpty = false;
    check("新关内部保持全零", innerEmpty);
  }
  // 序列化往返一致
  const out = F.toFileBytes(m);
  const m2 = F.parse(out);
  check("新建文件序列化往返一致", F.serialize(m).every((b, i) => b === F.serialize(m2)[i]));
  // 越界尺寸拒绝
  let threw = false;
  try { F.createNewFile({ w: 50 }); } catch { threw = true; }
  check("createNewFile 尺寸越界抛错", threw);
}

// ---------- 加关 ----------
{
  const m = readDemo("maze");
  const n0 = m.levels.filter(l => l.used).length;
  const slot = F.addLevel(m, { w: 20, h: 15, name: "NewLv" });
  check("addLevel 返回槽位", !!slot && slot.used === true);
  check("新关尺寸 20x15", slot.w === 20 && slot.h === 15);
  check("新关默认带边框(外圈=7,内部全零)",
    slot.grid.length === 300 && borderOk(slot.grid, slot.w, slot.h, 7));
  // border:false 关闭边框
  const slotNb = F.addLevel(m, { w: 15, h: 10, border: false });
  check("border:false 网格全零", slotNb.grid.every(b => b === 0));
  // borderId 自定义边框方块
  const slotCb = F.addLevel(m, { w: 15, h: 10, borderId: 8 });
  check("borderId 自定义边框", borderOk(slotCb.grid, 15, 10, 8) && slotCb.grid.every((b, i) =>
    isBorderCell(i, 15, 10) ? b === 8 : b === 0));
  check("timeLimit 默认 60", slot.params[11] === 60);
  check("新关名称写入名字槽", F.getLevelName(m, slot) === "NewLv");
  const n1 = m.levels.filter(l => l.used).length;
  check("关卡数 +3(含边框测试新增 2 关)", n1 === n0 + 3);
  // 序列化:数量字节与网格落盘正确
  const raw = F.serialize(m);
  check("序列化数量字节 = n1", raw[3] === n1);
  check("序列化后重解析关卡数一致", F.parse(raw).levels.filter(l => l.used).length === n1);
  const re = F.parse(raw);
  const rl = re.levels.find(l => l.index === slot.index);
  check("重解析新关尺寸正确", rl.w === 20 && rl.h === 15);
  check("重解析新关名称正确", re.names[slot.index + 1] === "NewLv");
}

// ---------- 15 关上限 ----------
{
  const m = readDemo("easy");
  // 填满
  let guard = 0;
  while (F.addLevel(m, {}) && guard++ < 30);
  const n = m.levels.filter(l => l.used).length;
  check("填满至 15 关", n === 15);
  check("第 16 关返回 null", F.addLevel(m, {}) === null);
}

// ---------- 删关 ----------
{
  const m = readDemo("maze");
  const lvs = m.levels.filter(l => l.used);
  const victim = lvs[Math.min(1, lvs.length - 1)];
  const nameBefore = F.getLevelName(m, victim);
  check("removeLevel 成功", F.removeLevel(m, victim) === true);
  check("槽位不再使用", m.levels.find(l => l.index === victim.index).used === false);
  check("名字槽已清空", F.getLevelName(m, m.levels.find(l => l.index === victim.index)) === "");
  check("重复删除返回 false", F.removeLevel(m, victim) === false);
  const raw = F.serialize(m);
  check("序列化数量字节减少 1", raw[3] === lvs.length - 1);
  const re = F.parse(raw);
  check("重解析后该槽未使用", re.levels.find(l => l.index === victim.index).used === false);
  // 未使用关卡删除返回 false
  const unused = m.levels.find(l => !l.used);
  check("未使用槽 removeLevel=false", F.removeLevel(m, unused) === false);
  void nameBefore;
}

// ---------- 改名 / 模式 / 限时 ----------
{
  const m = readDemo("maze");
  const lv = m.levels.find(l => l.used);
  F.setLevelName(m, lv, "超长名字测试超过十五个字符的部分");
  check("改名截断至 15 字符", F.getLevelName(m, lv).length === 15);
  const raw = F.serialize(m);
  check("改名落盘可重读", F.parse(raw).names[lv.index + 1] === F.getLevelName(m, lv));
  // 模式与限时
  lv.params[0] = 3; lv.params[11] = 120;
  const raw2 = F.serialize(m);
  const re = F.parse(raw2);
  check("模式参数落盘", re.levels.find(l => l.index === lv.index).params[0] === 3);
  check("限时参数落盘", re.levels.find(l => l.index === lv.index).params[11] === 120);
}

// ---------- slotRole ----------
{
  check("槽 1-9 无角色", F.slotRole(0) === "" && F.slotRole(8) === "");
  check("槽 10-11 = Boss(限时)", F.slotRole(9) === "Boss(限时)" && F.slotRole(10) === "Boss(限时)");
  check("槽 12-14 = 限时", F.slotRole(11) === "限时" && F.slotRole(12) === "限时" && F.slotRole(13) === "限时");
  check("槽 15 = 隐藏", F.slotRole(14) === "隐藏");
}

// ---------- hex-text 编码文件(normal map_) ----------
{
  const m = readDemo("normal map_");
  check("normal map_ 可解析", m.ok);
  check("编码为 hex-text", m.encoding === "hex-text");
  const n0 = m.levels.filter(l => l.used).length;
  F.addLevel(m, { name: "HexLv" });
  const bytes = F.toFileBytes(m);
  check("hex-text 输出仍为文本", typeof bytes[0] === "number" && bytes.length > 35600);
  const re = F.parse(bytes);
  check("hex-text 往返编码保持", re.encoding === "hex-text");
  check("hex-text 往返关卡数一致", re.levels.filter(l => l.used).length === n0 + 1);
  check("hex-text 往返新关名称保留", re.names.find(nm => nm === "HexLv") === "HexLv");
}

// ---------- 未改动文件最小差异 ----------
{
  const m = readDemo("maze");
  const raw = F.serialize(m);
  const re = F.parse(raw);
  check("无改动往返关卡数不变", re.levels.filter(l => l.used).length === m.levels.filter(l => l.used).length);
  let same = true;
  const orig = m.raw;
  for (let i = 4; i < orig.length; i++) {
    // 只比较 0x04 起(0x03 数量字节可能因警告重写但值相同;头部 0-3 保留)
    if (i >= 0x18 && i < 0x218) continue; // 名字槽全部重写,内容应一致但字节级等价于读回
    if (orig[i] !== raw[i]) { same = false; break; }
  }
  check("无改动时槽位区字节不变(最小差异)", same);
}

console.log(`\n=== 结果: ${pass} 通过, ${fail} 失败 ===`);
process.exit(fail ? 1 : 0);
