/*
 * tests/make-p0-test.mjs — 生成 P0 游戏内验证文件
 * 取 "practice" 文件,做两处小改动(集合名 + 第 1 关关卡名),
 * 以新文件名 "p0 test" 写入 Steam remote 目录。
 * 用户开游戏验证:新文件被识别 + 改名生效 + 地图正常。
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const F = require("../web/js/format.js");

const REMOTE = "D:\\Program Files (x86)\\Steam\\userdata\\230272907\\238460\\remote";

const model = F.parse(new Uint8Array(readFileSync(join(REMOTE, "practice"))));
if (!model.ok) throw new Error(model.error);

model.fileName = "p0 test";
model.names[1] = "P0TEST";

const out = F.toFileBytes(model);
const dest = join(REMOTE, "p0 test");
writeFileSync(dest, out);

// 自检:重新解析
const check = F.parse(new Uint8Array(readFileSync(dest)));
const ok = check.ok && check.fileName === "p0 test" && check.names[1] === "P0TEST" && check.levelCount === model.levelCount;
console.log(ok ? `[OK] 已生成 ${dest}(${out.length} 字节, ${check.levelCount} 关)` : "[FAIL] 自检失败");
process.exit(ok ? 0 : 1);
