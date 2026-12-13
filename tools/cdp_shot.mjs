// CDP 实时截图 + 控制台日志采集(真实时间轴,rAF 正常跑,用于动画验证)
// 用法: node tools/cdp_shot.mjs <url> <outA.png> <outB.png> [gapMs=1500] [logFile]
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const [url, outA, outB, gapArg, logFile] = process.argv.slice(2);
if (!url || !outA || !outB) {
  console.error("usage: node tools/cdp_shot.mjs <url> <outA.png> <outB.png> [gapMs] [logFile]");
  process.exit(1);
}
const gap = Number(gapArg || 1500);
const PORT = 9333 + Math.floor(Math.random() * 400);
const UDD = `C:\\Users\\admin\\AppData\\Local\\Temp\\opencode\\edge-cdp-${PORT}`;

const child = spawn(EDGE, [
  "--headless=new", "--disable-gpu", "--hide-scrollbars",
  "--window-size=1400,900", `--user-data-dir=${UDD}`,
  `--remote-debugging-port=${PORT}`, "about:blank",
], { stdio: "ignore" });

async function waitVersion() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (r.ok) return r.json();
    } catch { /* 未就绪 */ }
    await sleep(200);
  }
  throw new Error("devtools port never came up");
}

let msgId = 0;
const pending = new Map();
const logs = [];
let ws;

function send(method, params = {}) {
  return new Promise((res, rej) => {
    const id = ++msgId;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function main() {
  await waitVersion();
  const nr = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" });
  const target = await nr.json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) rej(new Error(m.error.message)); else res(m.result);
    } else if (m.method === "Runtime.consoleAPICalled") {
      logs.push(`console.${m.params.type}: ` +
        m.params.args.map(a => a.value ?? a.description ?? a.type ?? "").join(" "));
    } else if (m.method === "Runtime.exceptionThrown") {
      logs.push("EXCEPTION: " + (m.params.exceptionDetails?.exception?.description ||
        m.params.exceptionDetails?.text || "?"));
    } else if (m.method === "Log.entryAdded") {
      logs.push(`log.${m.params.entry.level}: ${m.params.entry.text}`);
    }
  };
  await new Promise(r => { ws.onopen = r; });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Log.enable");
  await send("Page.navigate", { url });
  await sleep(3000);                       // 等 demo 关卡与贴图加载
  const shot = async (path) => {
    const r = await send("Page.captureScreenshot", { format: "png" });
    writeFileSync(path, Buffer.from(r.data, "base64"));
  };
  await shot(outA);
  await sleep(gap);
  await shot(outB);
  const t = await send("Runtime.evaluate", { expression: "document.title" });
  console.log("title:", t.result && t.result.value);
  console.log("---- console / exceptions ----");
  for (const l of logs) console.log(l);
  if (!logs.length) console.log("(none)");
  if (logFile) writeFileSync(logFile, logs.join("\n"));
  child.kill();
  process.exit(0);
}

main().catch(e => { console.error("FATAL", e); child.kill(); process.exit(1); });