/*
 * tests/roundtrip.mjs — P0 字节级往返测试
 * 运行: node tests/roundtrip.mjs
 *
 * 1) 全部存档文件:parse → serialize → 与原文件逐字节一致
 * 2) 结构断言:关卡数量字节 == 有效槽位;已知关卡名
 * 3) 编辑操作:改格/改名/加关/删关 → 重新解析验证
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const F = require("../web/js/format.js");

const REMOTE = "D:\\Program Files (x86)\\Steam\\userdata\\230272907\\238460\\remote";

function cmp(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
function firstDiff(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) return { i, got: a[i], want: b[i] };
  }
  return null;
}

let pass = 0, fail = 0, skip = 0;
const failures = [];

console.log("=== 1) 往返测试(全部文件) ===");
for (const name of readdirSync(REMOTE).sort()) {
  const full = join(REMOTE, name);
  let st;
  try { st = statSync(full); } catch { continue; }
  if (!st.isFile()) continue;
  const orig = new Uint8Array(readFileSync(full));
  const model = F.parse(orig);
  if (!model.ok) {
    console.log(`[skip] ${name}: ${model.error}`);
    skip++;
    continue;
  }
  const out = F.toFileBytes(model);
  if (cmp(out, orig)) {
    const dims = model.levels.filter(l => l.used).map(l => `${l.w}x${l.h}`).join(",");
    console.log(`[PASS] ${name}  (${model.encoding}, ${model.levelCount} 关: ${dims})`);
    pass++;
  } else {
    const d = firstDiff(out, orig);
    console.log(`[FAIL] ${name}  first diff @0x${d.i.toString(16)}: got 0x${(d.got ?? -1).toString(16)} want 0x${d.want.toString(16)}`);
    fail++;
    failures.push(name);
  }
  // 结构断言
  const usedCount = model.levels.filter(l => l.used).length;
  const byteCount = model.raw[3];
  if (usedCount !== byteCount && !(byteCount < 1 || byteCount > 15)) {
    console.log(`  [warn] ${name}: 数量字节 ${byteCount} != 有效槽 ${usedCount}`);
  }
}

console.log("\n=== 2) 已知数据断言 ===");
{
  const nw = F.parse(new Uint8Array(readFileSync(join(REMOTE, "new world"))));
  const checks = [
    ["new world 文件名", nw.fileName === "New World"],
    ["new world 关卡1名", nw.names[1] === "dawn of sun"],
    ["new world 关卡15名", nw.names[15] === "HELL"],
    ["new world 15 关", nw.levelCount === 15],
  ];
  const mm = F.parse(new Uint8Array(readFileSync(join(REMOTE, "momentummonster"))));
  checks.push(["momentummonster 魔数损坏仍可解析", mm.ok === true]);
  checks.push(["momentummonster 关卡1名", mm.names[1] === "FlingFlangFlume"]);
  // +7 字节(gameMode?)保留 + timeLimit(+18)读取
  const easy = F.parse(new Uint8Array(readFileSync(join(REMOTE, "easy"))));
  checks.push(["easy 槽9 params[0]=7(保留)", easy.levels[9].params[0] === 7]);
  checks.push(["easy 槽0 timeLimit=15", easy.levels[0].params[11] === 15]);
  const nw2 = F.parse(new Uint8Array(readFileSync(join(REMOTE, "new world"))));
  checks.push(["new world 槽8 尾部数据保留", nw2.levels[8].tail.some(b => b !== 0)]);
  for (const [label, ok] of checks) {
    console.log(`[${ok ? "PASS" : "FAIL"}] ${label}`);
    ok ? pass++ : fail++;
  }
}

console.log("\n=== 3) 编辑操作测试 ===");
{
  // 3a) 改格 + 改名
  const m = F.parse(new Uint8Array(readFileSync(join(REMOTE, "maze"))));
  const origCells = Array.from(m.levels[0].grid);
  m.levels[0].grid[100] = 0x07;
  m.names[1] = "RENAMED";
  const out = F.toFileBytes(m);
  const m2 = F.parse(out);
  const cellOk = m2.levels[0].grid[100] === 0x07;
  const othersOk = m2.levels[0].grid.every((v, i) => i === 100 ? v === 0x07 : v === origCells[i]);
  const nameOk = m2.names[1] === "RENAMED";
  const restOk = cmp(out, m.raw) === false; // 确实有改动
  console.log(`[${cellOk && othersOk && nameOk && restOk ? "PASS" : "FAIL"}] 改格+改名(格=${cellOk} 其余不变=${othersOk} 名=${nameOk})`);
  cellOk && othersOk && nameOk && restOk ? pass++ : fail++;
}
{
  // 3b) 加关(practice 1 关 → 2 关)
  const m = F.parse(new Uint8Array(readFileSync(join(REMOTE, "practice"))));
  const lv = m.levels[1];
  lv.used = true; lv.w = 15; lv.h = 10;
  lv.params = Array(13).fill(0);
  lv.params[F.PARAM_FIELDS.findIndex(f => f.name === "timeLimit")] = 60;
  lv.grid = new Uint8Array(150);
  lv.tail = new Uint8Array(F.SLOT - 20 - 150);
  m.names[2] = "NEWLEVEL";
  const out = F.toFileBytes(m);
  const m2 = F.parse(out);
  const ok = m2.ok && m2.levelCount === 2 && m2.names[2] === "NEWLEVEL" && m2.raw[3] === 2;
  console.log(`[${ok ? "PASS" : "FAIL"}] 加关(数量=${m2.levelCount} 名=${m2.names[2]})`);
  ok ? pass++ : fail++;
}
{
  // 3c) 删关(maze 4 关 → 3 关)
  const m = F.parse(new Uint8Array(readFileSync(join(REMOTE, "maze"))));
  m.levels[3].used = false;
  const out = F.toFileBytes(m);
  const m2 = F.parse(out);
  const ok = m2.ok && m2.levelCount === 3 && m2.raw[3] === 3 && m2.levels[3].used === false;
  console.log(`[${ok ? "PASS" : "FAIL"}] 删关(数量=${m2.levelCount})`);
  ok ? pass++ : fail++;
}
{
  // 3d) 新建文件
  try {
    const bytes = F.createNewFile({ fileName: "测试新建", w: 20, h: 15 });
    const m = F.parse(bytes);
    const ok = m.ok && m.levelCount === 1 && m.fileName === "测试新建" && m.names[1] === "1" && m.levels[0].w === 20;
    console.log(`[${ok ? "PASS" : "FAIL"}] 新建文件(${bytes.length} 字节, ${m.fileName}, ${m.levels[0]?.w}x${m.levels[0]?.h})`);
    ok ? pass++ : fail++;
  } catch (e) {
    console.log(`[FAIL] 新建文件: ${e.message}`);
    fail++;
  }
}

console.log(`\n=== 结果: ${pass} 通过, ${fail} 失败, ${skip} 跳过 ===`);
if (failures.length) console.log("失败文件:", failures.join(", "));
process.exit(fail ? 1 : 0);
