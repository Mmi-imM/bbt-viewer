/*
 * dbg_exp.js — testmap 不显示问题的对照实验文件生成
 * 往真实存档文件夹写三个实验文件:
 *   mytest    = tiny hell2 完整副本(仅改文件名字)→ 验证"游戏是否扫目录"
 *   testmap   = 原 testmap 几何(15x10/参数全零),但画上一行地面+出生笼 → 验证"空内容是否被跳过"
 *   testmap2  = 15x10 空网格,但参数抄自正常文件 "new" → 验证"全零参数是否被拒"
 * 用法: node tools/dbg_exp.js
 */
const fs = require("fs");
const F = require("../web/js/format.js");

const DIR = "D:/Program Files (x86)/Steam/userdata/230272907/238460/remote";
const NAME_OFF = 0x18, SLOT = 0x7D4, HDR = 0x218;

function setName(raw, slot0Name) {
  // 名字槽 0:UTF-16LE,清槽后写入
  for (let i = 0; i < 32; i++) raw[NAME_OFF + i] = 0;
  for (let i = 0; i < slot0Name.length; i++) {
    raw[NAME_OFF + i * 2] = slot0Name.charCodeAt(i) & 0xff;
    raw[NAME_OFF + i * 2 + 1] = 0;
  }
}

// 1) mytest = tiny hell2 副本
{
  const raw = new Uint8Array(fs.readFileSync(DIR + "/tiny hell2"));
  setName(raw, "mytest");
  fs.writeFileSync(DIR + "/mytest", raw);
  console.log("mytest 写入(tiny hell2 副本)");
}

// 2) testmap = 原几何 + 地面 + 出生笼
{
  const m = F.parse(fs.readFileSync(DIR + "/testmap"));
  const lv = m.levels[0]; // 槽 0,15x10
  const w = lv.w, h = lv.h;
  for (let x = 0; x < w; x++) lv.grid[(h - 1) * w + x] = 7;      // 底行地面
  lv.grid[(h - 2) * w + 2] = 1;                                    // 出生笼(地面上一格)
  const raw = F.serialize(m);
  fs.writeFileSync(DIR + "/testmap", raw);
  console.log("testmap 写入(15x10 + 地面 + 出生笼,参数保持全零)");
}

// 3) testmap2 = 空网格 + new 的参数
{
  const mNew = F.parse(fs.readFileSync(DIR + "/new"));
  const paramsNew = mNew.levels.find(l => l.used).params.slice();
  const raw = F.createNewFile({ fileName: "testmap2" });
  // createNewFile 已给 15x10 + timeLimit60;直接改参数区
  const off = HDR; // 槽 0
  for (let i = 0; i < 13; i++) raw[off + 7 + i] = paramsNew[i];
  fs.writeFileSync(DIR + "/testmap2", raw);
  console.log("testmap2 写入(15x10 空网格,参数抄自 new:", JSON.stringify(paramsNew) + ")");
}

// 校验
for (const n of ["mytest", "testmap", "testmap2"]) {
  const m = F.parse(fs.readFileSync(DIR + "/" + n));
  const lv = m.levels.find(l => l.used);
  console.log(n, "ok=" + m.ok, "name=" + m.fileName, lv ? `${lv.w}x${lv.h} params=${JSON.stringify(lv.params)}` : "NOLEVEL");
}
