// P5.1 验证:放置测试块 → 截图(相位/水波)→ 放置规则探针 → 动画关对照截图
// 用法: node tools/dbg_p51_verify.mjs [outDir]
import { spawn } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const OUT = process.argv[2] || "C:\\Users\\admin\\AppData\\Local\\Temp\\opencode\\p51";
mkdirSync(OUT, { recursive: true });
const PORT = 9833 + Math.floor(Math.random() * 100);
const UDD = `C:\\Users\\admin\\AppData\\Local\\Temp\\opencode\\edge-cdp-${PORT}`;

const child = spawn(EDGE, [
  "--headless=new", "--disable-gpu", "--hide-scrollbars",
  `--window-size=1400,900`, `--user-data-dir=${UDD}`,
  `--remote-debugging-port=${PORT}`, "about:blank",
], { stdio: "ignore" });
child.on("exit", (code, sig) => {
  console.error(`[edge] exited code=${code} sig=${sig} (port ${PORT}, udd ${UDD})`);
});

async function waitVersion() {
  let lastErr = "";
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (r.ok) return r.json();
      lastErr = "http " + r.status;
    } catch (e) { lastErr = e.message; }
    if (i === 0 || i % 25 === 24) console.error(`[wait ${i}] port=${PORT} err=${lastErr}`);
    await sleep(200);
  }
  throw new Error("devtools port never came up: " + lastErr);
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
async function evalJs(expression) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true });
  if (r.exceptionDetails) throw new Error("eval: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result ? r.result.value : undefined;
}

// 测试布局(easy 关 20x15;坐标全部在界内):
//  (2,2)=47 尖刺  (5,2)=39 风扇  (8,2)=35 激光  (11,4)=106 检查点(旗帜位 11,3 清空)
//  (14,2)=11 水  (15,2)=12 水2  (17,2)=31 藏草莓砖  (18,2)=29 藏宝石砖
//  cpOk 探针区:(2,6)=0,(2,5)=0 → 之后在 (2,6) 放检查点
const SETUP = `(() => {
  const lv = BBTAppState._currentLevel();
  const put = (c, r, id) => { lv.grid[r * lv.w + c] = id; };
  put(2, 2, 47); put(5, 2, 39); put(8, 2, 35);
  put(11, 4, 106); put(11, 3, 0);          // 检查点 + 清空旗帜位
  put(14, 2, 11); put(15, 2, 12);
  put(17, 2, 31); put(18, 2, 29);
  put(2, 6, 0); put(2, 5, 0);              // cpOk 探针区
  const st = BBTAppState._state;
  st.cam.x = 0; st.cam.y = 0; st.cam.scale = 1;
  BBTAppState._bumpGrid(); BBTAppState._scheduleRender();
  const cps = lv.grid.reduce((n, v) => n + (v === 106 || v === 107 ? 1 : 0), 0);
  return JSON.stringify({ w: lv.w, h: lv.h, animOn: BBTAnim.enabled, ready: BBTAnim.ready, cps });
})()`;

const PHASE = `JSON.stringify({ t: Math.round(performance.now()), ph: BBTAnim.blinkPhase() })`;

const PROBE = `(() => {
  const lv = BBTAppState._currentLevel();
  const o = {};
  o.entry11 = BBTAnim.entryFor(11);
  o.blink31 = BBTAnim.blinkFor(31);
  BBTEditor.eyedrop(7);
  o.flagCellMsg = BBTEditor.paint(11, 3, false, 0, 0, 0);  // 旗帜格放普通块 → 拒绝
  o.flagCellGrid = lv.grid[3 * lv.w + 11];
  BBTEditor.eyedrop(106);
  o.cpOverMsg = BBTEditor.paint(5, 3, false, 0, 0, 0);     // 上一格有风扇 → 拒绝
  o.cpOverGrid = lv.grid[3 * lv.w + 5];
  o.cpOkMsg = BBTEditor.paint(2, 6, false, 0, 0, 0);       // 空地放检查点 → 允许
  o.cpOkGrid = lv.grid[6 * lv.w + 2];
  o.owner25 = BBTEditor.flagOwnerAt(lv, 2, 5);             // (2,5) 应为 (2,6) 检查点的旗帜格
  BBTEditor.eyedrop(7);
  o.eraseFlagMsg = BBTEditor.paint(11, 3, true, 0, 0, 0);  // 擦旗帜格 → no-op
  o.eraseFlagGrid = lv.grid[3 * lv.w + 11];
  BBTAppState._bumpGrid(); BBTAppState._scheduleRender();
  return JSON.stringify(o);
})()`;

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
  await send("Page.navigate", { url: "http://localhost:8765/index.html?demo=1&edit=1&fn=easy" });
  await sleep(3500);
  const shot = async (name) => {
    const r = await send("Page.captureScreenshot", { format: "png" });
    writeFileSync(`${OUT}\\${name}.png`, Buffer.from(r.data, "base64"));
  };

  console.log("SETUP:", await evalJs(SETUP));
  await sleep(400);
  const pA = JSON.parse(await evalJs(PHASE));
  console.log("phaseA:", pA);
  await shot("A");

  // 轮询等待相位翻转(证明 2s 交替;固定间隔可能跨两个边界故不可靠)
  let pB = pA, waited = 0;
  while (pB.ph === pA.ph && waited < 3000) {
    await sleep(100); waited += 100;
    pB = JSON.parse(await evalJs(PHASE));
  }
  console.log("phaseB:", pB, "flipAfterMs:", waited);
  await shot("B");

  console.log("PROBE:", await evalJs(PROBE));

  // 测试格精确像素盒(与 buildMapCache 同公式:sx=(c*40-cam.x)*scale, sy=(r*32-cam.y)*scale+topPad)
  console.log("GEOM:", await evalJs(`(() => {
    const cv = document.getElementById("view");
    const r = cv.getBoundingClientRect();
    const pad = document.getElementById("palette").offsetHeight;
    const cells = [[2,2,"spike47"],[5,2,"fan39"],[8,2,"laser35"],[11,3,"flag11"],[11,4,"cp106"],
      [14,2,"water11"],[15,2,"water12"],[17,2,"blink31"],[18,2,"blink29"],[2,5,"flag2"],[2,6,"cp2"]];
    const o = { rect: [r.left, r.top, r.width, r.height], pad };
    o.cells = cells.map(([c,r2,n]) => ({ n, x: r.left + c*40, y: r.top + r2*32 + pad, w: 40, h: 32 }));
    return JSON.stringify(o);
  })()`));

  // 调色板闪烁芯片:切到含 31 的分类后,芯片 src 应随相位在 1F↔83 间切换
  // (eyedrop 会重建芯片,故只调一次;之后只读不重建)
  const PAL_SETUP = `(() => { BBTEditor.eyedrop(31); return "ok"; })()`;
  const BLINKPAL = `(() => {
    const img = document.querySelector('.chip[data-id="31"] img');
    return JSON.stringify({ ph: BBTAnim.blinkPhase(), src: img ? img.src.split("/").pop() : null,
      phase: img ? img.dataset.phase : null });
  })()`;
  console.log("palSetup:", await evalJs(PAL_SETUP));
  await sleep(150);   // 等一帧:新芯片相位与当前相位对齐
  const palA = JSON.parse(await evalJs(BLINKPAL));
  console.log("palA:", palA);
  let palB = palA, w2 = 0;
  while (palB.ph === palA.ph && w2 < 3000) {
    await sleep(100); w2 += 100;
    palB = JSON.parse(await evalJs(BLINKPAL));
  }
  await sleep(150);
  palB = JSON.parse(await evalJs(BLINKPAL));
  console.log("palB:", palB, "afterMs:", w2, "hidden:", await evalJs("document.hidden"));

  // 动画关:相位恒 0(B 态),水/云回静态
  await evalJs("BBTAnim.setEnabled(false)");
  await sleep(400);
  console.log("phaseC:", await evalJs(PHASE));
  await shot("C");

  console.log("---- console / exceptions ----");
  for (const l of logs) console.log(l);
  if (!logs.length) console.log("(none)");
  child.kill();
  process.exit(0);
}

main().catch(e => { console.error("FATAL", e); child.kill(); process.exit(1); });
