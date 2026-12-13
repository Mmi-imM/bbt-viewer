/* BBT 自制地图查看器 — P1:文件夹访问 + 游戏内关卡名(P2 起扩展为编辑器) */
(() => {
"use strict";

const F = window.BBTFormat;
const NAMES = window.BBT_BLOCK_NAMES || {};
const ASSETS = window.BBT_ASSETS || { sky: [], bg: [], sbg: [], gameModes: [] };
const CELL_W = 40;           // 单元格基准宽(游戏内格子宽高比 1.25:1)
const CELL_H = 32;           // 单元格基准高
const MIN_SCALE = 0.05;
const MAX_SCALE = 24;

// ---------- 状态 ----------
const state = {
  entries: [],               // [{name, handle|null, size, model}]
  folderName: "",            // 显示用文件夹名
  fileIdx: -1,
  levelIdx: -1,              // 在"已使用关卡"中的序号
  cam: { x: 0, y: 0, scale: 1 },
  hover: null,
  dragging: false,
  demo: false,
};

// ---------- DOM ----------
const canvas = document.getElementById("view");
const ctx = canvas.getContext("2d");
const fileList = document.getElementById("file-list");
const statsEl = document.getElementById("stats");
const infobar = document.getElementById("infobar");
const tooltip = document.getElementById("tooltip");
const errorEl = document.getElementById("error");
const welcomeEl = document.getElementById("welcome");
const dropOverlay = document.getElementById("drop-overlay");
const folderStatus = document.getElementById("folder-status");
const modeBadge = document.getElementById("mode-badge");
const btnPick = document.getElementById("btn-pick");
const btnReauth = document.getElementById("btn-reauth");
const btnDemo = document.getElementById("btn-demo");

function showError(msg) {
  errorEl.hidden = false;
  errorEl.textContent = msg;
}

// ---------- 贴图缓存 ----------
const spriteCache = new Map();   // id -> {img, state:"loading"|"ok"|"fail"}
function getSprite(id) {
  if (!id) return null;
  let s = spriteCache.get(id);
  if (s) return s;
  s = { img: new Image(), state: "loading" };
  spriteCache.set(id, s);
  s.img.onload = () => { s.state = "ok"; scheduleRender(); };
  s.img.onerror = () => { s.state = "fail"; scheduleRender(); };
  const hex = id.toString(16).toUpperCase().padStart(2, "0");
  s.img.src = "res/blockSprites/" + (id <= 0xff ? hex : "NOTEXTURE") + ".png";
  return s;
}

const bgCache = new Map();       // path -> {img, state}
function getBg(path) {
  if (!path) return null;
  let s = bgCache.get(path);
  if (s) return s;
  s = { img: new Image(), state: "loading" };
  bgCache.set(path, s);
  s.img.onload = () => { s.state = "ok"; scheduleRender(); };
  s.img.onerror = () => { s.state = "fail"; };
  s.img.src = path;
  return s;
}

// ---------- 工具 ----------
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

function shade(hex, f) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const r = clamp(Math.round(((n >> 16) & 255) * f), 0, 255);
  const g = clamp(Math.round(((n >> 8) & 255) * f), 0, 255);
  const b = clamp(Math.round((n & 255) * f), 0, 255);
  return `rgb(${r},${g},${b})`;
}

function magicOk(model) {
  const r = model.raw;
  return r.length > 0x13 && r[0x10] === 0x8b && r[0x11] === 0xaf &&
    r[0x12] === 0xb9 && r[0x13] === 0x0d;
}

function usedLevels(model) {
  return model.levels.filter(l => l.used);
}

// 关卡的游戏内显示名:名字槽 index+1(槽 0 = 文件/组合名)
function levelName(model, lv) {
  const n = model.names[lv.index + 1];
  return n && n.trim() ? n.trim() : "";
}

function fileLabel(entry) {
  return (entry.model.fileName && entry.model.fileName.trim()) || entry.name;
}

function currentEntry() { return state.entries[state.fileIdx]; }

function currentLevel() {
  const e = currentEntry();
  if (!e) return null;
  const lvs = usedLevels(e.model);
  return lvs[state.levelIdx] || null;
}

function gameModeName(params) {
  const gm = params ? params[0] : -1;
  return (gm >= 0 && gm < (ASSETS.gameModes || []).length) ? ASSETS.gameModes[gm] : `?(${gm})`;
}

// ---------- 侧栏 ----------
function buildSidebar() {
  fileList.innerHTML = "";
  const total = state.entries.reduce((a, e) => a + usedLevels(e.model).length, 0);
  statsEl.textContent = state.entries.length
    ? `${state.entries.length} 个文件 · ${total} 个关卡${state.folderName ? ` · ${state.folderName}` : ""}`
    : "";

  state.entries.forEach((e, fi) => {
    const det = document.createElement("details");
    det.className = "file-group";
    if (fi === 0) det.open = true;

    const sum = document.createElement("summary");
    const label = document.createElement("span");
    label.textContent = fileLabel(e);
    sum.title = `文件:${e.name}`;
    const count = document.createElement("span");
    count.className = "count";
    const warn = (!magicOk(e.model) || e.model.warnings.length) ? " ⚠" : "";
    count.textContent = usedLevels(e.model).length + " 关" + warn;
    sum.append(label, count);
    det.appendChild(sum);

    usedLevels(e.model).forEach((lv, li) => {
      const item = document.createElement("div");
      item.className = "chunk-item";
      item.dataset.f = fi;
      item.dataset.l = li;
      const nm = levelName(e.model, lv);
      item.textContent = nm ? `${li + 1}. ${nm}` : `${li + 1}. (未命名) ${lv.w}×${lv.h}`;
      item.title = `关卡槽 ${lv.index + 1} · ${lv.w}×${lv.h} · 模式:${gameModeName(lv.params)}`;
      item.addEventListener("click", () => loadLevel(fi, li));
      det.appendChild(item);
    });

    // 解析警告
    if (e.model.warnings.length) {
      const w = document.createElement("div");
      w.className = "file-warn";
      w.textContent = "⚠ " + e.model.warnings.join(";");
      det.appendChild(w);
    }

    fileList.appendChild(det);
  });
}

function markActive() {
  fileList.querySelectorAll(".chunk-item").forEach(el => {
    el.classList.toggle("active",
      +el.dataset.f === state.fileIdx && +el.dataset.l === state.levelIdx);
  });
}

// ---------- 视口 ----------
function fitView() {
  const lv = currentLevel();
  if (!lv) return;
  const rect = canvas.getBoundingClientRect();
  const lw = lv.w * CELL_W, lh = lv.h * CELL_H;
  const scale = clamp(Math.min(rect.width / lw, rect.height / lh) * 0.92, MIN_SCALE, MAX_SCALE);
  state.cam.scale = scale;
  state.cam.x = (lw - rect.width / scale) / 2;
  state.cam.y = (lh - rect.height / scale) / 2;
  scheduleRender();
}

// ---------- 渲染 ----------
let renderQueued = false;
function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; render(); });
}

function render() {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const W = Math.max(1, Math.round(rect.width * dpr));
  const H = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, rect.width, rect.height);

  const lv = currentLevel();
  if (!lv) return;

  const { x, y, scale } = state.cam;
  const lw = lv.w * CELL_W, lh = lv.h * CELL_H;
  const lx = -x * scale, ly = -y * scale;       // 地图左上角(屏幕坐标)
  const lws = lw * scale, lhs = lh * scale;

  // 1) 天空渐变(skyColour 索引 → 平均色表)
  const skyIdx = lv.params[2];
  const sky = (skyIdx >= 0 && skyIdx < ASSETS.sky.length) ? ASSETS.sky[skyIdx] : "#7d9ab5";
  const grad = ctx.createLinearGradient(0, ly, 0, ly + lhs);
  grad.addColorStop(0, shade(sky, 0.8));
  grad.addColorStop(1, shade(sky, 1.2));
  ctx.fillStyle = grad;
  ctx.fillRect(lx, ly, lws, lhs);

  // 2) 背景图(bgStyle 索引 → images.txt 0x110+ 映射)
  const bgIdx = lv.params[3];
  const bgPath = (bgIdx >= 0 && bgIdx < ASSETS.bg.length) ? ASSETS.bg[bgIdx] : "";
  const bg = getBg(bgPath || null);
  if (bg && bg.state === "ok") ctx.drawImage(bg.img, lx, ly, lws, lhs);

  // 3) 特殊背景(specialBG 索引 → images.txt 0x130+ 映射)
  const sbgIdx = lv.params[5];
  const sbgPath = (sbgIdx >= 0 && sbgIdx < ASSETS.sbg.length) ? ASSETS.sbg[sbgIdx] : "";
  if (sbgPath && sbgPath !== "res/bgSprites/bg.png") {
    const sbg = getBg(sbgPath);
    if (sbg && sbg.state === "ok") ctx.drawImage(sbg.img, lx, ly, lws, lhs);
  }

  // 4) 方块(视口裁剪)
  const cw = CELL_W * scale, chh = CELL_H * scale;
  const c0 = clamp(Math.floor(x / CELL_W), 0, lv.w - 1);
  const r0 = clamp(Math.floor(y / CELL_H), 0, lv.h - 1);
  const c1 = clamp(Math.ceil((x + rect.width / scale) / CELL_W), 0, lv.w - 1);
  const r1 = clamp(Math.ceil((y + rect.height / scale) / CELL_H), 0, lv.h - 1);

  for (let r = r0; r <= r1; r++) {
    const rowOff = r * lv.w;
    const sy = (r * CELL_H - y) * scale;
    for (let c = c0; c <= c1; c++) {
      const id = lv.grid[rowOff + c];
      if (!id) continue;
      const sx = (c * CELL_W - x) * scale;
      const s = getSprite(id);
      if (s.state === "ok") {
        ctx.drawImage(s.img, sx, sy, cw, chh);
      } else if (s.state === "fail") {
        ctx.fillStyle = "#e05a8a";
        ctx.fillRect(sx, sy, cw, chh);
      }
    }
  }

  // 5) 地图边框
  ctx.strokeStyle = "rgba(255,255,255,0.28)";
  ctx.lineWidth = 1;
  ctx.strokeRect(lx + 0.5, ly + 0.5, lws - 1, lhs - 1);

  // 6) 悬停高亮
  if (state.hover) {
    const { c, r } = state.hover;
    ctx.strokeStyle = "#f0c33c";
    ctx.lineWidth = 2;
    ctx.strokeRect((c * CELL_W - x) * scale + 1, (r * CELL_H - y) * scale + 1, cw - 2, chh - 2);
  }
}

// ---------- 交互:缩放 ----------
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  const rect = canvas.getBoundingClientRect();
  const mx = e.clientX - rect.left, my = e.clientY - rect.top;
  const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
  const newScale = clamp(state.cam.scale * factor, MIN_SCALE, MAX_SCALE);
  if (newScale === state.cam.scale) return;
  // 保持鼠标下的世界坐标不动
  const wx = state.cam.x + mx / state.cam.scale;
  const wy = state.cam.y + my / state.cam.scale;
  state.cam.scale = newScale;
  state.cam.x = wx - mx / newScale;
  state.cam.y = wy - my / newScale;
  scheduleRender();
}, { passive: false });

// ---------- 交互:平移 + 悬停 ----------
let lastPos = null;

canvas.addEventListener("mousedown", (e) => {
  if (e.button !== 0) return;
  state.dragging = true;
  lastPos = [e.clientX, e.clientY];
  canvas.classList.add("grabbing");
});

window.addEventListener("mouseup", () => {
  state.dragging = false;
  lastPos = null;
  canvas.classList.remove("grabbing");
});

canvas.addEventListener("mousemove", (e) => {
  const rect = canvas.getBoundingClientRect();
  const mx = e.clientX - rect.left, my = e.clientY - rect.top;

  if (state.dragging && lastPos) {
    state.cam.x -= (e.clientX - lastPos[0]) / state.cam.scale;
    state.cam.y -= (e.clientY - lastPos[1]) / state.cam.scale;
    lastPos = [e.clientX, e.clientY];
  }

  // 悬停格子
  const lv = currentLevel();
  let hover = null;
  if (lv) {
    const c = Math.floor((state.cam.x + mx / state.cam.scale) / CELL_W);
    const r = Math.floor((state.cam.y + my / state.cam.scale) / CELL_H);
    if (c >= 0 && r >= 0 && c < lv.w && r < lv.h) hover = { c, r };
  }
  const changed = JSON.stringify(hover) !== JSON.stringify(state.hover);
  state.hover = hover;

  if (hover) {
    const id = lv.grid[hover.r * lv.w + hover.c];
    const name = NAMES[id] || (id === 0 ? "Air" : `未知方块 (${id})`);
    tooltip.style.display = "block";
    tooltip.style.left = (e.clientX + 14) + "px";
    tooltip.style.top = (e.clientY + 16) + "px";
    tooltip.textContent = `(${hover.c}, ${hover.r}) ${name} · ID ${id}`;
  } else {
    tooltip.style.display = "none";
  }

  if (state.dragging || changed) scheduleRender();
});

canvas.addEventListener("mouseleave", () => {
  state.hover = null;
  tooltip.style.display = "none";
  scheduleRender();
});

// ---------- 键盘 ----------
window.addEventListener("keydown", (e) => {
  if (!state.entries.length) return;
  if (e.key === "]" || e.key === "ArrowRight") {
    const n = usedLevels(currentEntry()).length;
    if (state.levelIdx < n - 1) loadLevel(state.fileIdx, state.levelIdx + 1);
  } else if (e.key === "[" || e.key === "ArrowLeft") {
    if (state.levelIdx > 0) loadLevel(state.fileIdx, state.levelIdx - 1);
  } else if (e.key === "PageDown") {
    if (state.fileIdx < state.entries.length - 1) loadLevel(state.fileIdx + 1, 0);
  } else if (e.key === "PageUp") {
    if (state.fileIdx > 0) loadLevel(state.fileIdx - 1, 0);
  }
});

// ---------- 加载关卡 ----------
function loadLevel(fi, li) {
  state.fileIdx = fi;
  state.levelIdx = li;
  state.hover = null;
  tooltip.style.display = "none";
  markActive();

  const e = state.entries[fi];
  const lvs = usedLevels(e.model);
  const lv = lvs[li];
  const nm = levelName(e.model, lv);

  let info = `${fileLabel(e)} — ${nm ? nm : "(未命名)"}(${li + 1}/${lvs.length}) — ${lv.w}×${lv.h} — 模式:${gameModeName(lv.params)}`;
  const tl = lv.params[11];
  if (tl > 0 && tl < 254) info += ` — 限时 ${tl}s`;
  if (!magicOk(e.model)) info += "  ⚠ 魔数损坏";
  infobar.hidden = false;
  infobar.textContent = info;

  // 预热贴图
  for (const id of new Set(lv.grid)) getSprite(id);
  const bgIdx = lv.params[3];
  if (bgIdx >= 0 && bgIdx < ASSETS.bg.length) getBg(ASSETS.bg[bgIdx] || null);
  const sbgIdx = lv.params[5];
  if (sbgIdx >= 0 && sbgIdx < ASSETS.sbg.length) {
    const p = ASSETS.sbg[sbgIdx];
    if (p && p !== "res/bgSprites/bg.png") getBg(p);
  }

  fitView();
}

// ---------- 数据装载 ----------
function setEntries(entries, folderName, demo) {
  state.entries = entries;
  state.folderName = folderName || "";
  state.demo = !!demo;
  welcomeEl.hidden = entries.length > 0;
  infobar.hidden = true;

  if (!entries.length) {
    statsEl.textContent = "";
    state.fileIdx = state.levelIdx = -1;
    folderStatus.textContent = "未找到地图文件";
    return;
  }

  buildSidebar();
  modeBadge.hidden = false;   // P1 全只读;P2 起按文件夹权限区分
  loadLevel(0, 0);
}

async function connectDir(dir, folderName) {
  folderStatus.textContent = "扫描中…";
  try {
    const entries = await window.BBTStore.scanDirectory(dir);
    setEntries(entries, folderName, false);
    folderStatus.textContent = `📁 ${folderName}(${entries.length} 个文件)`;
    btnReauth.hidden = true;
  } catch (err) {
    folderStatus.textContent = "扫描失败";
    showError("扫描文件夹失败:" + (err && err.message ? err.message : err));
  }
}

async function loadDemo() {
  folderStatus.textContent = "加载演示快照…";
  try {
    const idx = await (await fetch("demo/index.json")).json();
    const entries = [];
    for (const f of idx.files) {
      const buf = await (await fetch("demo/" + encodeURIComponent(f.name))).arrayBuffer();
      const model = F.parse(new Uint8Array(buf));
      if (model.ok) entries.push({ name: f.name, handle: null, size: buf.byteLength, model });
    }
    entries.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
    setEntries(entries, "演示快照", true);
    folderStatus.textContent = `演示快照(${entries.length} 个文件)`;
  } catch (err) {
    folderStatus.textContent = "演示快照加载失败";
    showError("演示快照加载失败(需通过本地服务器打开,或改选文件夹):\n" +
      (err && err.message ? err.message : err));
  }
}

// ---------- 文件夹控件事件 ----------
btnPick.addEventListener("click", async () => {
  if (!window.BBTStore.hasFSAccess()) {
    showError("此浏览器不支持 File System Access API。\n请使用 Edge/Chrome 打开,或加载演示快照。");
    return;
  }
  try {
    const dir = await window.BBTStore.pickFolder();
    await connectDir(dir, dir.name);
  } catch (err) {
    if (err && err.name === "AbortError") return;   // 用户取消
    showError("打开文件夹失败:" + (err && err.message ? err.message : err));
  }
});

btnReauth.addEventListener("click", async () => {
  const dir = await window.BBTStore.requestSavedFolderPermission();
  if (dir) await connectDir(dir, dir.name);
  else folderStatus.textContent = "授权被拒绝";
});

btnDemo.addEventListener("click", loadDemo);

// ---------- 拖放 ----------
let dragDepth = 0;
window.addEventListener("dragenter", (e) => {
  e.preventDefault();
  dragDepth++;
  dropOverlay.hidden = false;
});
window.addEventListener("dragleave", (e) => {
  e.preventDefault();
  if (--dragDepth <= 0) { dragDepth = 0; dropOverlay.hidden = true; }
});
window.addEventListener("dragover", (e) => {
  e.preventDefault();
  e.dataTransfer.dropEffect = "copy";
});
window.addEventListener("drop", async (e) => {
  e.preventDefault();
  dragDepth = 0;
  dropOverlay.hidden = true;
  try {
    const res = await window.BBTStore.handleDrop(e.dataTransfer);
    if (res.dir) {
      await connectDir(res.dir, res.dir.name);
    } else if (res.files && res.files.length) {
      setEntries(res.files, "拖放的文件", true);
      folderStatus.textContent = `拖放的文件(${res.files.length} 个,只读)`;
    }
  } catch (err) {
    showError("拖放处理失败:" + (err && err.message ? err.message : err));
  }
});

// ---------- 窗口 ----------
window.addEventListener("resize", scheduleRender);

// ---------- 启动 ----------
(async () => {
  // URL 参数 ?demo=1 → 自动加载演示快照(无头测试/离线预览)
  const params = new URLSearchParams(location.search);
  if (params.get("demo") === "1") { loadDemo(); return; }

  // 恢复上次记住的文件夹
  if (window.BBTStore.hasFSAccess()) {
    const { dir, permission } = await window.BBTStore.restoreSavedFolder();
    if (dir && permission === "granted") {
      await connectDir(dir, dir.name);
      return;
    }
    if (dir && permission === "prompt") {
      folderStatus.textContent = "上次使用的文件夹需要重新授权";
      btnReauth.hidden = false;
    }
  }
})();

})();
