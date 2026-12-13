// 探查 table.html BLOCKS 表结构(分类线索)
import fs from "node:fs";
const h = fs.readFileSync("C:/Users/admin/AppData/Local/Temp/opencode/bbt-ref/table.html", "utf8");
const m = h.match(/<table id="blocks"[\s\S]*?<\/table>/);
const body = m ? m[0] : "";
console.log("table length:", body.length);
console.log("--- first 1500 chars ---");
console.log(body.slice(0, 1500));
// 统计行类型
const rows = body.match(/<tr>[\s\S]*?<\/tr>/g) || [];
console.log("rows:", rows.length);
const kinds = {};
for (const r of rows) {
  const k = r.startsWith("<tr><th>") ? "th-row" : r.startsWith("<tr><td>") ? "td-row" : "other";
  kinds[k] = (kinds[k] || 0) + 1;
}
console.log("row kinds:", JSON.stringify(kinds));
// 看几个 other/td 行
console.log("--- sample non-th rows ---");
rows.filter(r => !r.startsWith("<tr><th>")).slice(0, 6).forEach(r => console.log(r.slice(0, 300)));
console.log("--- anchors/h around table ---");
const around = h.slice(Math.max(0, (m ? m.index : 0) - 800), (m ? m.index : 0) + 200);
console.log(around);
