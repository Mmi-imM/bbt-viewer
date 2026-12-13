/* BBT 自制地图查看器/编辑器 — P2:分类调色板 + 放置/擦除/吸管/方向/变体/撤销/校验 */
(() => {
"use strict";

const F = window.BBTFormat;
const ED = window.BBTEditor;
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
  writable: false,           // 可写(有句柄)或演示快照
  edit: false,               // 编辑模式
  stroke: null,              // {erase:bool, pushed:bool} 当前笔画
  dirHandle: null,           // 可写文件夹句柄(保存用)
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
const btnEdit = document.getElementById("btn-edit");
const btnSave = document.getElementById("btn-save");
const paletteEl = document.getElementById("palette");
const hintEl = document.getElementById("hint");
const hintEditEl = document.getElementById("hint-edit");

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

// ---------- 编辑模式(P2) ----------
function markDirty(fi) {
  const e = state.entries[fi];
  if (e) { e.model.dirty = true; buildSidebar(); markActive(); updateSaveBtn(); }
}

function updateSaveBtn() {
  const n = state.entries.filter(e => e.model.dirty && e.handle).length;
  btnSave.hidden = !(state.dirHandle && n > 0);
  btnSave.textContent = n > 1 ? `💾 保存(${n})` : "💾 保存";
  btnSave.title = n > 0
    ? `写回 ${n} 个改动文件(原文件自动备份到 bbt-backups/)`
    : "没有未保存的改动";
}

async function saveAll() {
  const dirty = state.entries.filter(e => e.model.dirty && e.handle);
  if (!dirty.length || !state.dirHandle) return;
  btnSave.disabled = true;
  let ok = 0;
  const errs = [];
  for (const e of dirty) {
    try {
      const bytes = F.toFileBytes(e.model);
      await window.BBTStore.saveFile(e.handle, state.dirHandle, bytes);
      e.model.dirty = false;
      ok++;
    } catch (err) {
      errs.push(`${e.name}:${err && err.message ? err.message : err}`);
    }
  }
  btnSave.disabled = false;
  buildSidebar();
  markActive();
  updateSaveBtn();
  folderStatus.textContent = errs.length
    ? `已保存 ${ok}/${dirty.length} 个文件`
    : `已保存 ${ok} 个文件(备份在 bbt-backups/)`;
  if (errs.length) showError("部分文件保存失败:\n" + errs.join("\n"));
}

btnSave.addEventListener("click", saveAll);

function setEditMode(on) {
  state.edit = on && state.writable;
  ED.setEnabled(state.edit);
  paletteEl.hidden = !state.edit;
  hintEl.hidden = state.edit;
  hintEditEl.hidden = !state.edit;
  btnEdit.classList.toggle("active", state.edit);
  btnEdit.textContent = state.edit ? "✏️ 编辑中" : "✏️ 编辑";
  canvas.classList.toggle("editing", state.edit);
  document.getElementById("stage").classList.toggle("editing", state.edit);
  updateUndoBtns();
  if (currentLevel()) fitView();
  scheduleRender();
}

function updateUndoBtns() {
  ED.updateUndoButtons(state.fileIdx, state.levelIdx);
}

window.BBTAppState = {
  undoCurrent() { return ED.undo(state.fileIdx, state.levelIdx); },
  redoCurrent() { return ED.redo(state.fileIdx, state.levelIdx); },
};

// 编辑器 → app 钩子
ED.bind(() => currentLevel(), {
  onDirty: (fi) => { markDirty(fi); },
  onRender: () => { updateUndoBtns(); scheduleRender(); },
});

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
    const dirty = e.model.dirty ? "● " : "";
    count.textContent = dirty + usedLevels(e.model).length + " 关" + warn;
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
function topPad() {
  return (state.edit && !paletteEl.hidden) ? paletteEl.offsetHeight : 0;
}

function fitView() {
  const lv = currentLevel();
  if (!lv) return;
  const rect = canvas.getBoundingClientRect();
  const pad = topPad();
  const lw = lv.w * CELL_W, lh = lv.h * CELL_H;
  const availH = Math.max(80, rect.height - pad);
  const scale = clamp(Math.min(rect.width / lw, availH / lh) * 0.92, MIN_SCALE, MAX_SCALE);
  state.cam.scale = scale;
  state.cam.x = (lw - rect.width / scale) / 2;
  state.cam.y = (lh - availH / scale) / 2;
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
  const pad = topPad();
  const lw = lv.w * CELL_W, lh = lv.h * CELL_H;
  const lx = -x * scale, ly = pad - y * scale;       // 地图左上角(屏幕坐标)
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
    const sy = (r * CELL_H - y) * scale + pad;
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

  // 6) 编辑模式:悬停选择框 + 选中方块虚影
  if (state.hover && state.edit) {
    const { c, r } = state.hover;
    const sx = (c * CELL_W - x) * scale, sy = (r * CELL_H - y) * scale + pad;
    if (ED.tool === "paint" && ED.selectedId) {
      const s = getSprite(ED.selectedId);
      if (s && s.state === "ok") {
        ctx.globalAlpha = 0.45;
        ctx.drawImage(s.img, sx, sy, cw, chh);
        ctx.globalAlpha = 1;
      }
    }
    ctx.strokeStyle = ED.tool === "erase" ? "#e05a8a" : "#f0c33c";
    ctx.lineWidth = 2;
    ctx.strokeRect(sx + 1, sy + 1, cw - 2, chh - 2);
  }
}

// ---------- 交互:缩放 ----------
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  const rect = canvas.getBoundingClientRect();
  const pad = topPad();
  const mx = e.clientX - rect.left, my = e.clientY - rect.top - pad;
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

// ---------- 交互:平移 + 放置笔画 ----------
let lastPos = null;

canvas.addEventListener("contextmenu", (e) => e.preventDefault());

canvas.addEventListener("mousedown", (e) => {
  if (state.edit && (e.button === 0 || e.button === 2)) {
    // 编辑模式:左键按当前工具、右键擦除,开始笔画
    const erase = e.button === 2 || ED.tool === "erase";
    state.stroke = { erase };
    ED.beginStroke(state.fileIdx, state.levelIdx);
    applyStrokeAtHover();
    return;
  }
  if (e.button !== 0 && e.button !== 1) return;
  state.dragging = true;
  lastPos = [e.clientX, e.clientY];
  canvas.classList.add("grabbing");
});

window.addEventListener("mouseup", () => {
  if (state.stroke) ED.endStroke(state.fileIdx, state.levelIdx);
  state.dragging = false;
  state.stroke = null;
  lastPos = null;
  canvas.classList.remove("grabbing");
});

function cellFromMouse(mx, my) {
  const lv = currentLevel();
  if (!lv) return null;
  const pad = topPad();
  const c = Math.floor((state.cam.x + mx / state.cam.scale) / CELL_W);
  const r = Math.floor((state.cam.y + (my - pad) / state.cam.scale) / CELL_H);
  if (c < 0 || r < 0 || c >= lv.w || r >= lv.h) return null;
  return { c, r };
}

function applyStrokeAtHover() {
  if (!state.stroke || !state.hover) return;
  const msg = ED.paint(state.hover.c, state.hover.r, state.stroke.erase,
    false, state.fileIdx, state.levelIdx);
  if (msg) ED.status(msg);
  scheduleRender();
}

canvas.addEventListener("mousemove", (e) => {
  const rect = canvas.getBoundingClientRect();
  const mx = e.clientX - rect.left, my = e.clientY - rect.top;

  // 悬停格子
  state.hover = cellFromMouse(mx, my);
  const changed = true;   // 笔画期间也需重绘

  if (state.stroke) {
    applyStrokeAtHover();
  } else if (state.dragging && lastPos) {
    state.cam.x -= (e.clientX - lastPos[0]) / state.cam.scale;
    state.cam.y -= (e.clientY - lastPos[1]) / state.cam.scale;
    lastPos = [e.clientX, e.clientY];
  }

  if (state.hover) {
    const lv = currentLevel();
    const id = lv.grid[state.hover.r * lv.w + state.hover.c];
    const name = NAMES[id] || (id === 0 ? "Air" : `未知方块 (${id})`);
    let extra = "";
    if (state.edit) {
      const fam = window.BBTBlocks.FAMILY_OF[id];
      extra = fam ? ` · 方向族 ${fam}` : "";
    }
    tooltip.style.display = "block";
    tooltip.style.left = (e.clientX + 14) + "px";
    tooltip.style.top = (e.clientY + 16) + "px";
    tooltip.textContent = `(${state.hover.c}, ${state.hover.r}) ${name} · ID ${id}${extra}`;
  } else {
    tooltip.style.display = "none";
  }

  if (state.dragging || state.stroke || changed) scheduleRender();
});

canvas.addEventListener("mouseleave", () => {
  state.hover = null;
  tooltip.style.display = "none";
  scheduleRender();
});

// ---------- 键盘 ----------
const DIR_BY_KEY = { ArrowUp: "up", ArrowRight: "right", ArrowDown: "down", ArrowLeft: "left" };

window.addEventListener("keydown", (e) => {
  if (!state.entries.length) return;

  // ---- 编辑模式按键 ----
  if (state.edit) {
    // 撤销/重做
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) { e.preventDefault(); ED.undo(state.fileIdx, state.levelIdx); return; }
      if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); ED.redo(state.fileIdx, state.levelIdx); return; }
    }
    // TAB 吸管(取悬停格方块)
    if (e.key === "Tab") {
      e.preventDefault();
      if (state.hover) {
        const lv = currentLevel();
        ED.eyedrop(lv.grid[state.hover.r * lv.w + state.hover.c]);
      }
      return;
    }
    // E/Q 变体
    if (e.key === "e" || e.key === "E") { e.preventDefault(); ED.cycleVariant(1); return; }
    if (e.key === "q" || e.key === "Q") { e.preventDefault(); ED.cycleVariant(-1); return; }
    // B 切换橡皮
    if (e.key === "b" || e.key === "B") {
      e.preventDefault();
      ED.setTool(ED.tool === "erase" ? "paint" : "erase");
      return;
    }
    // Delete/Backspace 擦除悬停格
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      if (state.hover) {
        ED.beginStroke(state.fileIdx, state.levelIdx);
        const msg = ED.paint(state.hover.c, state.hover.r, true, false, state.fileIdx, state.levelIdx);
        ED.endStroke(state.fileIdx, state.levelIdx);
        if (msg) ED.status(msg);
        scheduleRender();
      }
      return;
    }
    // 方向键:当前方块有方向家族则切换方向;否则回落到切关
    if (DIR_BY_KEY[e.key]) {
      if (ED.setDir(DIR_BY_KEY[e.key])) { e.preventDefault(); return; }
    }
  }

  // ---- 导航 ----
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
  state.stroke = null;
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
  updateUndoBtns();
}

// ---------- 数据装载 ----------
let autoEditRequested = false;

function setEntries(entries, folderName, demo, dirHandle) {
  state.entries = entries;
  state.folderName = folderName || "";
  state.demo = !!demo;
  state.dirHandle = dirHandle || null;
  state.writable = entries.length > 0 && (demo || entries.every(e => e.handle));
  welcomeEl.hidden = entries.length > 0;
  infobar.hidden = true;
  ED.clearUndo();
  setEditMode(false);

  if (!entries.length) {
    statsEl.textContent = "";
    state.fileIdx = state.levelIdx = -1;
    folderStatus.textContent = "未找到地图文件";
    btnEdit.hidden = true;
    updateSaveBtn();
    return;
  }

  buildSidebar();
  modeBadge.hidden = false;
  modeBadge.textContent = state.writable ? "✏️ 可编辑" : "🔒 只读";
  btnEdit.hidden = !state.writable;
  updateSaveBtn();
  loadLevel(0, 0);
  if (autoEditRequested && state.writable) setEditMode(true);
}

async function connectDir(dir, folderName) {
  folderStatus.textContent = "扫描中…";
  try {
    const entries = await window.BBTStore.scanDirectory(dir);
    setEntries(entries, folderName, false, dir);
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

btnEdit.addEventListener("click", () => setEditMode(!state.edit));

// 未保存改动提示
window.addEventListener("beforeunload", (e) => {
  if (state.entries.some(en => en.model.dirty)) {
    e.preventDefault();
    e.returnValue = "";
  }
});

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
      setEntries(res.files, "拖放的文件", false);   // 无句柄 → 只读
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
  // 调色板(常驻 DOM,编辑模式才显示)
  ED.buildPalette(paletteEl);

  // URL 参数 ?demo=1 → 自动加载演示快照(无头测试/离线预览);&edit=1 → 自动进编辑模式
  const params = new URLSearchParams(location.search);
  autoEditRequested = params.get("edit") === "1";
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
