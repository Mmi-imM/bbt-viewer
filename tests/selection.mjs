/*
 * selection.mjs — P2.2 选择模式无头测试(DOM stub,Node)
 * 覆盖:点击单选 / Ctrl 加选·反选 / 框选(含 2 格拖拽阈值)/
 *       复制 / 剪切 / 粘贴 / 渲染缓存路径不崩溃
 * 用法: node tests/selection.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(new URL(import.meta.url))));

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log("[PASS]", name); }
  else { fail++; console.log("[FAIL]", name); }
}

// ---------- DOM stub ----------
const listeners = { canvas: {}, window: {}, el: {} };

function makeEl(id) {
  const el = {
    id, hidden: false, textContent: "", title: "", innerHTML: "",
    offsetHeight: 64, style: {}, dataset: {}, children: [],
    classList: {
      _s: new Set(),
      add(c) { this._s.add(c); },
      remove(c) { this._s.delete(c); },
      toggle(c, f) { f === undefined ? (this._s.has(c) ? this._s.delete(c) : this._s.add(c)) : (f ? this._s.add(c) : this._s.delete(c)); },
      contains(c) { return this._s.has(c); },
    },
    addEventListener(t, fn) {
      (listeners.canvas[t] ||= []).push(fn);
      ((listeners.el[id] ||= {})[t] ||= []).push(fn);   // P5.4:按元素区分(新按钮不再抢占 index 0)
    },
    removeEventListener() {},
    setAttribute(k, v) { (this.attrs ||= {})[k] = String(v); },
    getAttribute(k) { return this.attrs?.[k] ?? null; },
    removeAttribute(k) { if (this.attrs) delete this.attrs[k]; },
    appendChild(c) { this.children.push(c); },
    append(...cs) { this.children.push(...cs); },
    focus() {},
    querySelectorAll() { return []; },
    getContext() { return ctxStub; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 1200, height: 800 }; },
  };
  return el;
}

const ctxStub = new Proxy({}, {
  get(t, p) {
    if (p === "createLinearGradient") return () => ({ addColorStop() {} });
    if (!(p in t)) t[p] = typeof p === "string" ? (() => {}) : undefined;
    return t[p];
  },
  set(t, p, v) { t[p] = v; return true; },
});

const elements = {};
const document = {
  getElementById(id) { return (elements[id] ||= makeEl(id)); },
  createElement(tag) { return makeEl("<" + tag + ">"); },
};

class ImageStub {
  constructor() { this.state = "loading"; }
  set src(v) { this._src = v; queueMicrotask(() => this.onerror && this.onerror()); }
  get src() { return this._src; }
}

const rafQ = [];
const window = {
  devicePixelRatio: 1,
  addEventListener(t, fn) { (listeners.window[t] ||= []).push(fn); },
  requestAnimationFrame(fn) { rafQ.push(fn); return rafQ.length; },
  BBTStore: {
    hasFSAccess: () => false,
    pickFolder: async () => { throw new Error("stub"); },
    restoreSavedFolder: async () => ({ dir: null, permission: "none" }),
  },
  Image: ImageStub,
};

// fetch:演示快照从磁盘读
async function fetchStub(url) {
  const p = path.join(ROOT, "web", decodeURIComponent(url));
  const buf = fs.readFileSync(p);
  return {
    json: async () => JSON.parse(buf.toString("utf8")),
    arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
  };
}

const sandbox = {
  window, document, Image: ImageStub,
  requestAnimationFrame: window.requestAnimationFrame,
  fetch: fetchStub,
  location: { search: "?demo=1&edit=1" },
  URLSearchParams,
  console,
  queueMicrotask,
  setTimeout, clearTimeout,
};

function load(file, ...args) {
  const code = fs.readFileSync(path.join(ROOT, "web", file), "utf8");
  new Function(...Object.keys(sandbox), code)(...Object.values(sandbox), ...args);
}

// 依赖顺序:format → blocknames → blocks → assets → editor → store → app
load("js/format.js");                       // UMD → globalThis?检查
window.BBTFormat = globalThis.BBTFormat || window.BBTFormat;
new Function("window", fs.readFileSync(path.join(ROOT, "web", "blocknames.js"), "utf8"))(window);
new Function(fs.readFileSync(path.join(ROOT, "web", "js", "blocks.js"), "utf8"))();
window.BBTBlocks = globalThis.BBTBlocks;
new Function("window", fs.readFileSync(path.join(ROOT, "web", "js", "assets.js"), "utf8"))(window);
new Function("window", "document", fs.readFileSync(path.join(ROOT, "web", "js", "editor.js"), "utf8"))(window, document);
// store.js 可能引用 window/canvas
try { new Function("window", "document", fs.readFileSync(path.join(ROOT, "web", "js", "store.js"), "utf8"))(window, document); } catch {}
// app.js:用 sandbox 作用域执行
{
  const code = fs.readFileSync(path.join(ROOT, "web", "app.js"), "utf8");
  new Function(...Object.keys(sandbox), code)(...Object.values(sandbox));
}
window.BBTAppState = window.BBTAppState || globalThis.BBTAppState;
const APP = window.BBTAppState;
if (!APP) { console.error("app.js 未加载(缺少 BBTAppState)"); process.exit(1); }

// 等启动完成(loadDemo 是异步 fetch)
await new Promise(r => setTimeout(r, 80));
// 跑掉排队的 rAF(渲染)
function flushRaf() { while (rafQ.length) rafQ.shift()(); }
flushRaf();

const state = APP._state;
check("演示快照已加载", state.entries.length > 0);
check("自动进入编辑模式", state.edit === true);

const lv = (() => {
  const lvs = state.entries[state.fileIdx].model.levels.filter(l => l.used);
  return lvs[state.levelIdx];
})();
check("当前关卡存在", !!lv);

// ---------- 选择模式 ----------
APP._setSelMode(true);
check("进入选择模式", state.selMode === true);

// 1) 点击单选:mousedown+mouseup 同一格
state.hover = { c: 2, r: 2 };
(listeners.el.view.mousedown[0])({ button: 0, ctrlKey: false, clientX: 0, clientY: 0 });
check("mousedown 建立 selDrag", !!state.selDrag && !state.selDrag.moved);
(listeners.window.mouseup[0])({});
check("点击单选 1 格", state.sel.size === 1 && state.sel.has(2 * 4096 + 2));

// 2) 普通点击另一格 → 替换(不累加)
state.hover = { c: 5, r: 3 };
(listeners.el.view.mousedown[0])({ button: 0, ctrlKey: false });
(listeners.window.mouseup[0])({});
check("普通点击替换选区", state.sel.size === 1 && state.sel.has(5 * 4096 + 3));

// 3) Ctrl+点击加选
state.hover = { c: 5, r: 3 };
(listeners.el.view.mousedown[0])({ button: 0, ctrlKey: true });
(listeners.window.mouseup[0])({});
check("Ctrl+点击同一格 → 反选(取消)", state.sel.size === 0);

state.hover = { c: 6, r: 4 };
(listeners.el.view.mousedown[0])({ button: 0, ctrlKey: true });
(listeners.window.mouseup[0])({});
check("Ctrl+点击新格 → 加选", state.sel.size === 1 && state.sel.has(6 * 4096 + 4));

// 4) 框选:位移 <2 格仍算点击(阈值 SEL_DRAG_MIN=2)
state.hover = { c: 6, r: 4 };
(listeners.el.view.mousedown[0])({ button: 0, ctrlKey: false });
state.hover = { c: 7, r: 4 };                     // 差 1 格 → 未达阈值
state.selDrag.cur = { c: 7, r: 4 };
(listeners.window.mouseup[0])({});
check("拖拽 1 格未达阈值 → 视为点击替换", state.sel.size === 1 && state.sel.has(7 * 4096 + 4));

// 5) 框选:位移 ≥2 格(mousemove 会同时更新 cur 与 moved 标志)
state.hover = { c: 3, r: 3 };
(listeners.el.view.mousedown[0])({ button: 0, ctrlKey: false });
state.selDrag.cur = { c: 6, r: 5 };               // 4×3 矩形,越过阈值
state.selDrag.moved = true;
(listeners.window.mouseup[0])({});
check("框选 4×3=12 格", state.sel.size === 12);
let rectOk = true;
for (let r = 3; r <= 5; r++) for (let c = 3; c <= 6; c++)
  if (!state.sel.has(c * 4096 + r)) rectOk = false;
check("框选内容正确", rectOk);

// 6) Ctrl+框选 = 加选不清空
state.selDrag = { anchor: { c: 10, r: 2 }, cur: { c: 11, r: 3 }, additive: true, moved: true };
APP._commitSelRect();
check("Ctrl+框选为加选(12+4=16)", state.sel.size === 16);

// 7) 复制(先给选区填上方块)
for (const k of state.sel) {
  const c = Math.floor(k / 4096), r = k % 4096;
  if (c < lv.w && r < lv.h) lv.grid[r * lv.w + c] = 7;
}
APP._copySelection(false);
check("复制生成剪贴板", !!state.clip && state.clip.cells.length > 0);
const clipCells = state.clip.cells.length;

// 8) 剪切:选区内方块清零(只给选区填块,保持剪贴板=选区内容)
for (const k of state.sel) {
  const c = Math.floor(k / 4096), r = k % 4096;
  if (c < lv.w && r < lv.h) lv.grid[r * lv.w + c] = 7;
}
APP._copySelection(true);
const clipCells2 = state.clip.cells.length;
check("剪切前剪贴板=选区内容", clipCells2 === clipCells);
let cutOk = true;
for (const k of []) { /* noop */ }
// 剪切后选区保留,但格子应为 0
for (let r = 0; r < lv.h; r++) for (let c = 0; c < lv.w; c++) {
  if (state.sel.has(c * 4096 + r) && lv.grid[r * lv.w + c] !== 0) cutOk = false;
}
check("剪切清空选区内方块", cutOk);

// 9) 粘贴:放到 (12, 6),无重叠
state.hover = { c: 12, r: 6 };
lv.grid.fill(0);
await APP._pasteClipboard();
let pasteOk = 0;
for (const cell of state.clip.cells) {
  const c = 12 + cell.dc, r = 6 + cell.dr;
  if (c >= 0 && r >= 0 && c < lv.w && r < lv.h && lv.grid[r * lv.w + c] === cell.id) pasteOk++;
}
check("粘贴写入正确", pasteOk === clipCells2);
check("粘贴结果成为新选区", state.sel.size === clipCells2);

// 10) 渲染路径:静态缓存 + 覆盖层不抛异常
let renderOk = true;
try {
  APP._render();
  state.selDrag = { anchor: { c: 1, r: 1 }, cur: { c: 4, r: 4 }, additive: false, moved: true };
  APP._render();                                   // 带虚框
  state.selDrag = null;
  APP._render();                                   // 缓存命中路径
} catch (err) { renderOk = false; console.error(err); }
check("渲染(含缓存/虚框路径)不抛异常", renderOk);

// 11) 退出选择模式清空选区
APP._setSelMode(false);
check("退出选择模式清空选区", state.sel.size === 0 && state.selMode === false);

console.log(`\n=== 结果: ${pass} 通过, ${fail} 失败 ===`);
process.exit(fail ? 1 : 0);