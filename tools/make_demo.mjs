/*
 * make_demo.mjs — 把 Steam 存档目录快照到 web/demo/,供离线查看与无头测试。
 * 用法: node tools/make_demo.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(new URL(".", import.meta.url)));
const REMOTE = "D:\\Program Files (x86)\\Steam\\userdata\\230272907\\238460\\remote";
const OUT = path.join(ROOT, "web", "demo");

fs.mkdirSync(OUT, { recursive: true });

const manifest = [];
for (const name of fs.readdirSync(REMOTE).sort()) {
  const p = path.join(REMOTE, name);
  if (!fs.statSync(p).isFile()) continue;
  if (/^BattleBlockTheater(Config|Save)$/.test(name)) continue;
  if (name.endsWith(".bak")) continue;
  fs.copyFileSync(p, path.join(OUT, name));
  manifest.push({ name });
}

fs.writeFileSync(
  path.join(OUT, "index.json"),
  JSON.stringify({ generated: new Date().toISOString(), files: manifest }, null, 2),
  "utf8",
);
console.log(`demo 快照: ${manifest.length} 个文件 -> ${OUT}`);
