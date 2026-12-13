// P5.2 验证:水回静态 / 假砖 27/28 闪烁(↔Air) / 弹簧 100-105 下移半格 / Z-C-A-D 键位
// 用法: node tools/dbg_p52_verify.mjs [outDir]   (需先起 http.server 8765)
import { spawn } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const OUT = process.argv[2] || "C:\\Users\\admin\\AppData\\Local\\Temp\\opencode\\p52";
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
async function evalJs(expression, awaitPromise = false) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise });
  if (r.exceptionDetails) throw new Error("eval: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result ? r.result.value : undefined;
}

// 布局(easy 20x15): (5,5)=100 弹簧  (17,2)=27 假砖1  (18,2)=28 假砖2
const SETUP = `(() => {
  const lv = BBTAppState._currentLevel();
  const put = (c, r, id) => { lv.grid[r * lv.w + c] = id; };
  put(5, 5, 100); put(17, 2, 27); put(18, 2, 28);
  const st = BBTAppState._state;
  st.cam.x = 0; st.cam.y = 0; st.cam.scale = 1;
  BBTAppState._bumpGrid(); BBTAppState._scheduleRender();
  return JSON.stringify({ w: lv.w, h: lv.h, animOn: BBTAnim.enabled, ready: BBTAnim.ready });
})()`;

// 水回静态 + 假砖 blinks 注册
const WATERBLINK = `(() => {
  const o = {};
  o.entry11 = BBTAnim.entryFor(11) || null;
  o.entry12 = BBTAnim.entryFor(12) || null;
  o.waterSheet = BBTAnim.sheetFor("watercube.png") ? "loaded" : "none";
  o.blink27 = BBTAnim.blinkFor(27) || null;
  o.blink28 = BBTAnim.blinkFor(28) || null;
  o.entry39 = BBTAnim.entryFor(39) || null;   // 风扇无动画条目(P5.2 回退)
  return JSON.stringify(o);
})()`;

// 画布像素取样(与 buildMapCache 同公式;headless dpr=1)
const PIX = `(() => {
  const cv = document.getElementById("view");
  const pad = document.getElementById("palette").offsetHeight;
  const g = cv.getContext("2d");
  const px = (c, r, dx, dy) => {
    const d = g.getImageData(c * 40 + dx, r * 32 + pad + dy, 1, 1).data;
    return [d[0], d[1], d[2], d[3]];
  };
  const o = { ph: BBTAnim.blinkPhase() };
  // 假砖 27@(17,2):块体浅色(约 176)在相位 0 出现,相位 1 → Air(背景暗色)
  o.b27 = px(17, 2, 8, 8); o.b27c = px(17, 2, 20, 8);
  o.empty16 = px(16, 2, 8, 8); o.empty19 = px(19, 2, 8, 8);
  // 弹簧 100@(5,5):上半应空(对比同行空格 (3,5)),下半应有贴图
  o.springTop = px(5, 5, 20, 6); o.emptyRef = px(3, 5, 20, 6);
  o.springMid = px(5, 5, 20, 20); o.springBot = px(5, 5, 20, 28);
  return JSON.stringify(o);
})()`;

// 弹簧期望像素:贴图 64.png(50x40)缩放到 40x32;下移半格后
// 屏幕 (5,5) 下半中心 ↔ 贴图 (25, 5) 附近 → 载入贴图取色对比
const SPRITE_CMP = `new Promise(res => {
  const img = new Image();
  img.onload = () => {
    const t = document.createElement("canvas");
    t.width = 50; t.height = 40;
    const g = t.getContext("2d");
    g.drawImage(img, 0, 0);
    const d = g.getImageData(25, 5, 1, 1).data;
    res(JSON.stringify({ spriteMidExpect: [d[0], d[1], d[2], d[3]] }));
  };
  img.onerror = () => res(JSON.stringify({ err: "img load fail" }));
  img.src = "res/blockSprites/64.png";
})`;

// Z/C/A/D 键位:派发 keydown,读页签/选中变化;Ctrl+Z 不得触发循环
const KEYS = `(() => {
  const tab = () => document.querySelector(".pal-tab.active")?.dataset.cat || null;
  const key = (o) => window.dispatchEvent(new KeyboardEvent("keydown", Object.assign({ bubbles: true }, o)));
  const o = {};
  o.tab0 = tab(); o.sel0 = BBTEditor.selectedId;
  key({ key: "z" }); o.tabZ = tab();
  key({ key: "c" }); o.tabC = tab();
  key({ key: "d" }); o.selD = BBTEditor.selectedId;
  key({ key: "a" }); o.selA = BBTEditor.selectedId;
  key({ key: "z", ctrlKey: true }); o.tabCtrlZ = tab();
  o.selAfterCtrlZ = BBTEditor.selectedId;
  return JSON.stringify(o);
})()`;

// 调色板 27 芯片闪烁:1B ↔ 00
const CHIP = `(() => {
  const img = document.querySelector('.chip[data-id="27"] img');
  return JSON.stringify({ ph: BBTAnim.blinkPhase(), src: img ? img.src.split("/").pop() : null });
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
  console.log("WATERBLINK:", await evalJs(WATERBLINK));

  const pA = JSON.parse(await evalJs(PIX));
  const spr = JSON.parse(await evalJs(SPRITE_CMP, true));
  console.log("PIX-A:", JSON.stringify(pA), "SPRITE:", JSON.stringify(spr));
  await shot("A");

  // 等相位翻转
  let pB = pA, waited = 0;
  while (pB.ph === pA.ph && waited < 3000) {
    await sleep(100); waited += 100;
    pB = JSON.parse(await evalJs(PIX));
  }
  console.log("PIX-B:", JSON.stringify(pB), "flipAfterMs:", waited);
  await shot("B");

  console.log("KEYS:", await evalJs(KEYS));

  // 27 芯片(基础地形页默认打开)
  await evalJs("BBTEditor.refreshPalette()");
  await sleep(200);
  const cA = JSON.parse(await evalJs(CHIP));
  console.log("CHIP-A:", cA);
  let cB = cA, w2 = 0;
  while (cB.ph === cA.ph && w2 < 3000) {
    await sleep(100); w2 += 100;
    cB = JSON.parse(await evalJs(CHIP));
  }
  await sleep(150);
  cB = JSON.parse(await evalJs(CHIP));
  console.log("CHIP-B:", cB, "afterMs:", w2);

  // 动画关:相位恒 0
  await evalJs("BBTAnim.setEnabled(false)");
  await sleep(400);
  console.log("PIX-C(anim off):", await evalJs(PIX));
  await shot("C");

  console.log("---- console / exceptions ----");
  for (const l of logs) console.log(l);
  if (!logs.length) console.log("(none)");
  child.kill();
  process.exit(0);
}

main().catch(e => { console.error("FATAL", e); child.kill(); process.exit(1); });
