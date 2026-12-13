// CDP 求值探针:导航后在两个时刻各求值一次表达式,对比打印
// 用法: node tools/cdp_probe.mjs <url> <waitMs> <gapMs> <expr>
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const [url, waitMs, gapArg, expr] = process.argv.slice(2);
const wait = Number(waitMs || 3000);
const gap = Number(gapArg || 800);
const PORT = 9733 + Math.floor(Math.random() * 200);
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
    }
  };
  await new Promise(r => { ws.onopen = r; });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Page.navigate", { url });
  await sleep(wait);
  const ev1 = await send("Runtime.evaluate", { expression: expr });
  console.log("T0:", ev1.result && ev1.result.value);
  await sleep(gap);
  const ev2 = await send("Runtime.evaluate", { expression: expr });
  console.log("T1:", ev2.result && ev2.result.value);
  child.kill();
  process.exit(0);
}

main().catch(e => { console.error("FATAL", e); child.kill(); process.exit(1); });