/* BBT 自制地图查看器/编辑器 — P2:分类调色板 + 放置/擦除/吸管/方向/变体/撤销/校验 */
(() => {
"use strict";

// i18n:语言函数由 i18n.js 提供;Node/无 i18n 环境退回原文
const T = (s, v) => (typeof window !== "undefined" && window.t ? window.t(s, v) : s);

const F = window.BBTFormat;
const ED = window.BBTEditor;
const NAMES = window.BBT_BLOCK_NAMES || {};
const ASSETS = window.BBT_ASSETS || { sky: [], bg: [], sbg: [], gameModes: [] };
const PARTS = window.BBTBlockParts;
const ANIM = window.BBTAnim;   // P5 动画层:离线横条贴图 + 全局时钟(js/anim.js)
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
  stroke: null,              // {erase:bool} 当前画笔笔画
  dirHandle: null,           // 可写文件夹句柄(保存用)
  // ---- 选择模式(P2.2) ----
  selMode: false,
  sel: new Set(),            // 已选格子,键 "c:r"
  selDrag: null,             // {anchor:{c,r}, cur:{c,r}, additive:bool} 框选拖拽中
  clip: null,                // {w,h,cells:[{dc,dr,id}]} 复制/剪切的相对区域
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
const btnEdit = document.getElementById("btn-edit");
const btnStats = document.getElementById("btn-stats");
const btnSettings = document.getElementById("btn-settings");
const statsPanel = document.getElementById("stats-panel");
const settingsModal = document.getElementById("settings-modal");
const setLang = document.getElementById("set-lang");
const setClick = document.getElementById("set-click");
const langModal = document.getElementById("lang-modal");
const langBtns = document.getElementById("lang-btns");
const emptyStateEl = document.getElementById("empty-state");
const btnSave = document.getElementById("btn-save");
const paletteEl = document.getElementById("palette");
const hintEl = document.getElementById("hint");
const hintEditEl = document.getElementById("hint-edit");
const btnNewfile = document.getElementById("btn-newfile");
const lvPropsEl = document.getElementById("lv-props");
const lpName = document.getElementById("lp-name");
const lpMode = document.getElementById("lp-mode");
const lpTime = document.getElementById("lp-time");
const lpRole = document.getElementById("lp-role");

// ---------- P5.9:主题设置面板(方块样式/配色/天空/背景) ----------
const tpEl = document.getElementById("theme-props");
const tpStyle = document.getElementById("tp-style");
const tpSky = document.getElementById("tp-sky");
const tpCol1 = document.getElementById("tp-col1");
const tpCol2 = document.getElementById("tp-col2");
const tpBg = document.getElementById("tp-bg");
const tpSbg = document.getElementById("tp-sbg");
const chipSky = document.getElementById("tp-chip-sky");
const chipCol1 = document.getElementById("tp-chip-col1");
const chipCol2 = document.getElementById("tp-chip-col2");
const lpTheme = document.getElementById("lp-theme");
const tpClose = document.getElementById("tp-close");

let themeOpen = false;

const hex2 = (i) => i.toString(16).toUpperCase().padStart(2, "0");

// 颜色项的文字色(按亮度自动选黑/白,保证色块上的字看得清)
function textOn(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return "";
  const n = parseInt(m[1], 16);
  const l = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return l > 140 ? "#12151a" : "#f5f7fa";
}

function fillSelect(sel, n, label, colour) {
  sel.innerHTML = "";
  for (let i = 0; i < n; i++) {
    const o = document.createElement("option");
    o.value = String(i);
    o.textContent = label(i);
    if (colour) {
      const c = colour(i);
      if (c) { o.style.background = c; o.style.color = textOn(c); }
    }
    sel.appendChild(o);
  }
}

// 主题下拉:颜色类选项直接用自己的颜色作背景(收起状态也染色)
function buildThemeSelects() {
  fillSelect(tpStyle, 17, (i) => T("样式 {x}", { x: hex2(i) }));
  fillSelect(tpSky, ASSETS.sky.length,
    (i) => `${hex2(i)} · ${(ASSETS.sky[i] || "").toUpperCase()}`,
    (i) => ASSETS.sky[i]);
  fillSelect(tpCol1, 32,
    (i) => `${hex2(i)} · ${(ASSETS.colours[i] || "").toUpperCase()}`,
    (i) => ASSETS.colours[i]);
  fillSelect(tpCol2, 32,
    (i) => `${hex2(i)} · ${(ASSETS.colours[i] || "").toUpperCase()}`,
    (i) => ASSETS.colours[i]);
  fillSelect(tpBg, ASSETS.bg.length,
    (i) => `${hex2(i)} · ${(ASSETS.bg[i] || T("(无)")).replace("res/bgSprites/", "")}`);
  fillSelect(tpSbg, ASSETS.sbg.length,
    (i) => `${hex2(i)} · ${(ASSETS.sbg[i] || T("(无)")).replace("res/bgSprites/", "")}`);
  syncThemeProps();
}
buildThemeSelects();

function syncThemeProps() {
  const lv = currentLevel();
  if (!lv) return;
  const p = lv.params;
  tpStyle.value = String(clamp(p[1], 0, CUBE_STYLE_COUNT - 1));
  tpSky.value = String(clamp(p[2], 0, ASSETS.sky.length - 1));
  tpCol1.value = String(clamp(p[6], 0, 31));
  tpCol2.value = String(clamp(p[7], 0, 31));
  tpBg.value = String(clamp(p[3], 0, ASSETS.bg.length - 1));
  tpSbg.value = String(clamp(p[5], 0, ASSETS.sbg.length - 1));
  chipSky.style.background = ASSETS.sky[+tpSky.value] || "#222";
  chipCol1.style.background = ASSETS.colours[+tpCol1.value] || "#222";
  chipCol2.style.background = ASSETS.colours[+tpCol2.value] || "#222";
  tintSelect(tpSky, ASSETS.sky[+tpSky.value]);
  tintSelect(tpCol1, ASSETS.colours[+tpCol1.value]);
  tintSelect(tpCol2, ASSETS.colours[+tpCol2.value]);
}

// 让收起状态的下拉框也显示当前颜色
function tintSelect(sel, colour) {
  if (!colour) { sel.style.background = ""; sel.style.color = ""; return; }
  sel.style.background = colour;
  sel.style.color = textOn(colour);
}

function applyThemeParam(idx, value, max) {
  const e = currentEntry(), lv = currentLevel();
  if (!e || !lv) return;
  lv.params[idx] = clamp(value | 0, 0, max);
  markDirty(state.fileIdx);
  bumpGrid();
  scheduleRender();
  updateInfobar();
  syncThemeProps();
}

tpStyle.addEventListener("change", () => applyThemeParam(1, +tpStyle.value, CUBE_STYLE_COUNT - 1));
tpSky.addEventListener("change", () => applyThemeParam(2, +tpSky.value, ASSETS.sky.length - 1));
tpCol1.addEventListener("change", () => applyThemeParam(6, +tpCol1.value, 31));
tpCol2.addEventListener("change", () => applyThemeParam(7, +tpCol2.value, 31));
tpBg.addEventListener("change", () => applyThemeParam(3, +tpBg.value, ASSETS.bg.length - 1));
tpSbg.addEventListener("change", () => applyThemeParam(5, +tpSbg.value, ASSETS.sbg.length - 1));

lpTheme.addEventListener("click", () => {
  themeOpen = !themeOpen;
  tpEl.hidden = !(themeOpen && !lvPropsEl.hidden);
});
tpClose.addEventListener("click", () => { themeOpen = false; tpEl.hidden = true; });


// ---------- P5.4:说明窗 ----------
const btnHelp = document.getElementById("btn-help");
const helpModal = document.getElementById("help-modal");
const HELP_SEEN_KEY = "bbt.helpSeen";
function openHelp(anchorId) {
  helpModal.hidden = false;
  const box = helpModal.querySelector(".help-body");
  if (box) box.scrollTop = 0;
  if (anchorId) {
    const el = document.getElementById(anchorId);
    if (el && box) box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - 8;
  }
}
const hideHelp = () => { helpModal.hidden = true; };
btnHelp.addEventListener("click", () => openHelp());
document.getElementById("help-close").addEventListener("click", hideHelp);
helpModal.addEventListener("mousedown", (e) => { if (e.target === helpModal) hideHelp(); });

// 空状态里的「加载演示快照 / 点这里」用事件委托(切换语言会重绘 innerHTML)
emptyStateEl.addEventListener("click", (e) => {
  if (e.target.closest("#btn-demo")) { loadDemo(); return; }
  if (e.target.closest("#btn-folder-help")) openHelp("help-folder");
});

// ---------- P5.12:设置(语言 / 调色板点击选中) ----------
const SET_CLICK_KEY = "bbt.paletteClick";
const readClickPref = () => { try { return localStorage.getItem(SET_CLICK_KEY) === "1"; } catch { return false; } };

function openSettings() { settingsModal.hidden = false; }
const hideSettings = () => { settingsModal.hidden = true; };
btnSettings.addEventListener("click", () => { openSettings(); });
document.getElementById("set-close").addEventListener("click", hideSettings);
settingsModal.addEventListener("mousedown", (e) => { if (e.target === settingsModal) hideSettings(); });

function buildLangOptions() {
  setLang.innerHTML = "";
  window.BBTI18N.LANGS.forEach((l) => {
    const o = document.createElement("option");
    o.value = l.id;
    o.textContent = window.BBTI18N.langLabel(l);
    setLang.appendChild(o);
  });
  setLang.value = window.BBTI18N.lang;
}
setLang.addEventListener("change", () => { window.BBTI18N.setLang(setLang.value); });

setClick.addEventListener("change", () => {
  try { localStorage.setItem(SET_CLICK_KEY, setClick.checked ? "1" : "0"); } catch { /* ignore */ }
  ED.setClickSelect(setClick.checked);
});

// ---------- P5.12:首次访问语言选择 ----------
function buildLangButtons() {
  langBtns.innerHTML = "";
  window.BBTI18N.LANGS.forEach((l) => {
    const b = document.createElement("button");
    b.className = "lang-btn";
    b.textContent = window.BBTI18N.langLabel(l);
    b.addEventListener("click", () => {
      window.BBTI18N.setLang(l.id);
      langModal.hidden = true;
      maybeShowFirstHelp();
    });
    langBtns.appendChild(b);
  });
}
function maybeShowFirstHelp() {
  try {
    if (!localStorage.getItem(HELP_SEEN_KEY)) {
      openHelp();
      localStorage.setItem(HELP_SEEN_KEY, "1");
    }
  } catch { /* 隐私模式/禁用存储时忽略 */ }
}

// ---------- P5.12:统计面板(当前关卡) ----------
let statsOpen = false;
function escHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}
function updateStats() {
  if (!statsOpen) return;
  const lv = currentLevel();
  if (!lv) { statsOpen = false; statsPanel.hidden = true; return; }
  const counts = new Map();
  for (let i = 0; i < lv.grid.length; i++) {
    const id = lv.grid[i];
    if (!id) continue;
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  const rows = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const total = rows.reduce((a, r) => a + r[1], 0);
  let html = `<div class="st-head">${escHtml(T("本关 {total} 格 · {types} 种方块", { total, types: rows.length }))}</div>`;
  html += `<div class="st-grid">`;
  for (const [id, n] of rows) {
    const nm = NAMES[id] || ("0x" + id.toString(16).toUpperCase().padStart(2, "0"));
    const hex = id.toString(16).toUpperCase().padStart(2, "0");
    const src = "res/blockSprites/" + (id <= 0xff ? hex : "NOTEXTURE") + ".png";
    html += `<div class="st-item" title="${escHtml(nm)}"><img src="${src}" alt="">` +
      `<span class="st-name">${escHtml(nm)}</span><b>${n}</b></div>`;
  }
  html += `</div>`;
  statsPanel.innerHTML = html;
  const pr = (paletteEl && !paletteEl.hidden) ? paletteEl.getBoundingClientRect() : null;
  statsPanel.style.top = (pr && pr.height ? Math.round(pr.bottom + 6) : 48) + "px";
  statsPanel.hidden = false;
}
function toggleStats() {
  statsOpen = !statsOpen;
  if (statsOpen) updateStats();
  else statsPanel.hidden = true;
  btnStats.classList.toggle("active", statsOpen);
}
function closeStats() {
  statsOpen = false;
  statsPanel.hidden = true;
  btnStats.classList.remove("active");
}
// 编辑改方块时轻量刷新(150ms 合并一次)
let statsTimer = 0;
function scheduleStatsUpdate() {
  if (!statsOpen) return;
  clearTimeout(statsTimer);
  statsTimer = setTimeout(updateStats, 150);
}
btnStats.addEventListener("click", toggleStats);

// 模式下拉(0-8)
function buildModeSelect() {
  lpMode.innerHTML = "";
  (ASSETS.gameModes || []).forEach((m, i) => {
    const o = document.createElement("option");
    o.value = String(i);
    o.textContent = `${i} ${T(m)}`;
    lpMode.appendChild(o);
  });
}
buildModeSelect();

// ---------- 关卡属性栏(P3) ----------
function setLvProps() {
  const e = currentEntry();
  const lv = currentLevel();
  const show = !!(e && lv && state.writable);
  lvPropsEl.hidden = !show;
  tpEl.hidden = !(show && themeOpen);
  if (!show) return;
  lpName.value = F.getLevelName(e.model, lv);
  lpMode.value = String(lv.params[0]);
  lpTime.value = String(lv.params[11]);
  const role = F.slotRole(lv.index);
  lpRole.textContent = T("槽 {n}{role}", { n: lv.index + 1, role: role ? " · " + role : "" });
  syncThemeProps();
}

lpName.addEventListener("change", () => {
  const e = currentEntry(), lv = currentLevel();
  if (!e || !lv) return;
  F.setLevelName(e.model, lv, lpName.value);
  markDirty(state.fileIdx);
  buildSidebar(); markActive(); updateInfobar();
  ED.status(T("关卡名 → \"{name}\"", { name: lpName.value.trim() || T("(未命名)") }));
});

lpMode.addEventListener("change", () => {
  const e = currentEntry(), lv = currentLevel();
  if (!e || !lv) return;
  lv.params[0] = clamp(parseInt(lpMode.value, 10) || 0, 0, 8);
  markDirty(state.fileIdx);
  bumpGrid(); scheduleRender(); updateInfobar();
});

lpTime.addEventListener("change", () => {
  const e = currentEntry(), lv = currentLevel();
  if (!e || !lv) return;
  lv.params[11] = clamp(parseInt(lpTime.value, 10) || 0, 0, 255);
  lpTime.value = String(lv.params[11]);
  markDirty(state.fileIdx); updateInfobar();
});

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

// ---------- 主题:方块样式(Cube.baf 17 帧)/ 方块配色 / 天空渐变 ----------
const CUBE_STYLE_COUNT = 17;
const FIRST_FIXED_COLOUR_STYLE = 0x09;
const cubeCache = new Map();     // style -> {img, state}
let themeVersion = 0;            // 任一主题贴图就绪时递增(让地图缓存重建)
function getCubeStyle(style) {
  style = (style >= 0 && style < CUBE_STYLE_COUNT) ? style : 0;
  let s = cubeCache.get(style);
  if (s) return s;
  s = { img: new Image(), state: "loading" };
  cubeCache.set(style, s);
  s.img.onload = () => { s.state = "ok"; themeVersion++; scheduleRender(); };
  s.img.onerror = () => { s.state = "fail"; themeVersion++; scheduleRender(); };
  s.img.src = "res/cubeStyles/" + style.toString(16).toUpperCase().padStart(2, "0") + ".png";
  return s;
}

// 需要主题立方体贴图的方块:Block 1/2、可移动方块、假砖、带宝石/草莓的砖。
const THEME_IDS = new Set([0x07, 0x08, 0x09, 0x0A, 0x1B, 0x1C, 0x1D, 0x1E, 0x1F, 0x20]);
// 使用 "Block 2" 配色的编号;其余主题方块用 Block 1 配色。
const THEME_ID_COLOUR2 = new Set([0x08, 0x0A, 0x1C, 0x1E, 0x20]);
// 带内容物的砖:叠加游戏里的宝石/草莓贴图。
const THEME_CONTENT = { 0x1D: 0x81, 0x1E: 0x81, 0x1F: 0x83, 0x20: 0x83 };

// 每个方向有两种配色。布局坐标相对于立方体贴图,角度以原图尖端朝上为基准。
const SPIKE_FACES = {
  47: { x: 0.52, y: 0.08, turns: 0, length: 0.13 },
  49: { x: 0.94, y: 0.47, turns: 1, length: 0.13 },
  51: { x: -0.018, y: 0.57, turns: -1, length: 0.15, behindCube: true },
  53: { x: 0.46, y: 1.015, turns: 2, length: 0.10 },
};
let spikeSprite;

function spikeFace(id) {
  return SPIKE_FACES[id % 2 === 0 ? id - 1 : id];
}

function drawSpikeFace(c2, face, x, y, w, h) {
  if (!spikeSprite) {
    spikeSprite = new Image();
    spikeSprite.onload = () => { themeVersion++; scheduleRender(); };
    spikeSprite.src = "res/cubeStyles/spiketrap.png";
  }
  if (!spikeSprite.naturalWidth) return;
  const side = Math.abs(face.turns) === 1;
  const width = 0.48 * (side ? h : w);
  const height = face.length * (side ? w : h);
  c2.save();
  c2.translate(x + face.x * w, y + face.y * h);
  c2.rotate(face.turns * Math.PI / 2);
  c2.drawImage(spikeSprite, -width / 2, -height / 2, width, height);
  c2.restore();
}

// 把样式贴图按 level 配色染色后缓存(乘法混合,保留原图明暗与轮廓)。
// 游戏里方块会再受舞台灯光照射,整体比编辑器色板亮约一倍;这里把色板色提亮后再乘,
// 既保留立方体的明暗面,又接近游戏内的鲜艳观感(色板 00 暗红 → 游戏内的正红)。
const CUBE_LIGHT_BOOST = 1.9;
function boostColour(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return "#ffffff";
  const n = parseInt(m[1], 16);
  const ch = (v) => Math.min(255, Math.round(v * CUBE_LIGHT_BOOST));
  const r = ch((n >> 16) & 255), g = ch((n >> 8) & 255), b = ch(n & 255);
  return "#" + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}
const tintCache = new Map();     // "style|colour" -> canvas
function cubeTexture(style, colour) {
  const key = style + "|" + colour;
  if (tintCache.has(key)) return tintCache.get(key);
  const s = getCubeStyle(style);
  if (s.state !== "ok") return null;
  if (colour === null) return s.img;
  const w = s.img.naturalWidth || 128, h = s.img.naturalHeight || 128;
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const c = cv.getContext("2d");
  c.drawImage(s.img, 0, 0);
  c.globalCompositeOperation = "multiply";
  c.fillStyle = boostColour(colour);
  c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = "destination-in";
  c.drawImage(s.img, 0, 0);
  c.globalCompositeOperation = "source-over";
  tintCache.set(key, cv);
  return cv;
}

function partsTheme(lv) {
  const raw = lv.params[1];
  const style = raw >= 0 && raw < CUBE_STYLE_COUNT ? raw : 0;
  const colours = [themeColourFor(7, lv), themeColourFor(8, lv)];
  return {
    style,
    colours: colours.map(boostColour),
    textures: colours.map(colour => cubeTexture(style, style >= FIRST_FIXED_COLOUR_STYLE ? null : colour)),
    teamTexture: team => cubeTexture(style, team === 0 ? null : "#663e0f"),
  };
}

function themeColourFor(id, lv) {
  const colours = ASSETS.colours || [];
  const idx = THEME_ID_COLOUR2.has(id) ? lv.params[7] : lv.params[6];
  return colours[idx] || "#ffffff";
}

// 立方体贴图四周有透明留白(草地毛边/描边),直接 128→格子会露出背景形成缝隙。
// 量出每边"不透明主体"的起点(取中线采样),把主体撑满格子,毛边自然叠到相邻格子上。
const imgMarginCache = new Map();
function imageMargins(key, img) {
  if (imgMarginCache.has(key)) return imgMarginCache.get(key);
  if (!img) return null;
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  if (!w || !h) return null;
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const c = cv.getContext("2d", { willReadFrequently: true });
  c.drawImage(img, 0, 0);
  const d = c.getImageData(0, 0, w, h).data;
  const A = (x, y) => d[(y * w + x) * 4 + 3];
  // 从边缘往里找连续 6 像素不透明的起点
  const findRun = (vals) => {
    for (let i = 0; i + 6 <= vals.length; i++) {
      let ok = true;
      for (let k = 0; k < 6; k++) if (vals[i + k] < 200) { ok = false; break; }
      if (ok) return i;
    }
    return 0;
  };
  const cx = w >> 1, cy = h >> 1;
  const row = [], rowR = [], col = [], colR = [];
  for (let x = 0; x < w; x++) { row.push(A(x, cy)); rowR.push(A(w - 1 - x, cy)); }
  for (let y = 0; y < h; y++) { col.push(A(cx, y)); colR.push(A(cx, h - 1 - y)); }
  const lim = 0.16;
  const m = {
    l: Math.min(lim, findRun(row) / w),
    r: Math.min(lim, findRun(rowR) / w),
    t: Math.min(lim, findRun(col) / h),
    b: Math.min(lim, findRun(colR) / h),
  };
  imgMarginCache.set(key, m);
  return m;
}

function cubeMargins(style) {
  style = (style >= 0 && style < CUBE_STYLE_COUNT) ? style : 0;
  if (imgMarginCache.has("style" + style)) return imgMarginCache.get("style" + style);
  const s = getCubeStyle(style);
  if (!s || s.state !== "ok") return null;
  return imageMargins("style" + style, s.img);
}

// 方块在格子里的绘制矩形:主体铺满 + 纵向多 10%(底边对齐)、横向多 6%
function cubeDrawRect(mg, cw, chh) {
  let dx = 0, dy = 0, dw = cw, dh = chh;
  if (mg) {
    const kw = 1 - mg.l - mg.r, kh = 1 - mg.t - mg.b;
    if (kw > 0.6 && kh > 0.6) {
      dw = cw / kw; dh = chh / kh;
      dx = -mg.l * dw; dy = -mg.t * dh;
      const exX = 0.06, exY = 0.10;
      dw *= 1 + exX; dh *= 1 + exY;
      dy = chh - dh * (1 - mg.b);
    }
  }
  return { dx, dy, dw, dh };
}

// 方块之间的缝:垫一层"同图放大 + 压暗"的影子,缝隙里露出方块自己的暗边,而不是天空色。
const shadowCache = new Map();
function shadowOf(key, src) {
  if (shadowCache.has(key)) return shadowCache.get(key);
  if (!src) return null;
  const cv = document.createElement("canvas");
  cv.width = src.width || src.naturalWidth;
  cv.height = src.height || src.naturalHeight;
  const c = cv.getContext("2d");
  c.drawImage(src, 0, 0);
  c.globalCompositeOperation = "source-atop";
  c.fillStyle = "rgba(0,0,0,0.62)";
  c.fillRect(0, 0, cv.width, cv.height);
  shadowCache.set(key, cv);
  return cv;
}

// 游戏内 128x128 立体方块贴图(冰/岩浆/炸弹/王座/史莱姆/云;由 tools/gen_block3d.cjs 生成)
const sprite3dCache = new Map();
function getSprite3d(id) {
  const p = window.BBT_SPRITE3D && window.BBT_SPRITE3D[id];
  if (!p) return null;
  let s = sprite3dCache.get(id);
  if (s) return s;
  s = { img: new Image(), state: "loading" };
  sprite3dCache.set(id, s);
  s.img.onload = () => { s.state = "ok"; themeVersion++; scheduleRender(); };
  s.img.onerror = () => { s.state = "fail"; themeVersion++; scheduleRender(); };
  s.img.src = p;
  return s;
}

function drawCube3d(c2, id, sx, sy, cw, chh) {
  const s = getSprite3d(id);
  if (!s || s.state !== "ok") return false;
  const mg = imageMargins("3d" + id, s.img);
  const r = cubeDrawRect(mg, cw, chh);
  const sh = shadowOf("3d" + id, s.img);
  if (sh) {
    const g = 0.10;
    c2.drawImage(sh, sx + r.dx - r.dw * g / 2, sy + r.dy - r.dh * g / 2, r.dw * (1 + g), r.dh * (1 + g));
  }
  c2.drawImage(s.img, sx + r.dx, sy + r.dy, r.dw, r.dh);
  return true;
}

// 画一个主题方块(含内容物叠加)。返回 true 表示已画。
function drawThemeCube(c2, id, lv, sx, sy, cw, chh, withContent = true) {
  const face = spikeFace(id);
  if (!lv || (!THEME_IDS.has(id) && !face)) return false;
  const baseId = face ? (id % 2 === 0 ? 8 : 7) : id;
  const styleParam = lv.params[1];
  const style = (styleParam >= 0 && styleParam < CUBE_STYLE_COUNT) ? styleParam : 0;
  // 09–10 的游戏贴图自带颜色，00–08 使用关卡配色。
  const colour = style >= FIRST_FIXED_COLOUR_STYLE ? null : themeColourFor(baseId, lv);
  const texture = cubeTexture(style, colour);
  if (!texture) return false;
  const mg = cubeMargins(style);
  const r = cubeDrawRect(mg, cw, chh);
  const sh = shadowOf(style + "|" + colour, texture);
  if (sh) {
    const g = 0.10;
    c2.drawImage(sh, sx + r.dx - r.dw * g / 2, sy + r.dy - r.dh * g / 2, r.dw * (1 + g), r.dh * (1 + g));
  }
  // 左侧面被正面挡住，只在轮廓外露出尖端。
  if (face?.behindCube) {
    const leftEdge = (mg?.l || 0) * r.dw;
    drawSpikeFace(c2, face, sx + r.dx + leftEdge, sy + r.dy, r.dw, r.dh);
  }
  c2.drawImage(texture, sx + r.dx, sy + r.dy, r.dw, r.dh);
  if (face && !face.behindCube) drawSpikeFace(c2, face, sx + r.dx, sy + r.dy, r.dw, r.dh);
  const content = withContent ? THEME_CONTENT[id] : null;
  if (content) {
    // 内容物贴图和方块同为 50x40 整格精灵,按整格铺满即可复现游戏里的比例
    const s = getSprite(content);
    if (s && s.state === "ok") c2.drawImage(s.img, sx, sy, cw, chh);
  }
  return true;
}

// ---------- P5 动画:查询与单格绘制 ----------
function animEntryFor(id) {
  return ANIM && ANIM.enabled ? ANIM.entryFor(id) : null;
}
function animSheetOk(e) {
  const s = ANIM.sheetFor(e.sheet);
  return !!(s && s.state === "ok");
}

// ---------- P5.1 检查点 / 闪烁 ----------
// 检查点是双格实体:本格 = 实心块底座 + 上一格 = 旗帜(派生显示,grid 只存 106/107)。
// 底座复用 Block 1 贴图;要换 Block 2 深灰改此常量即可。
const CP_BASE_ID = 0x07;
const isCheckpointId = (id) => id === 106 || id === 107;
// 闪烁显示 id:相位 1 → 裸内容物贴图(带内容物砖块 ↔ 裸内容物,每 2 秒交替)。
// 动画关 → blinkPhase 恒 0 → 恒带内容物态。
function blinkDisplayId(id) {
  const bl = ANIM && ANIM.blinkFor ? ANIM.blinkFor(id) : null;
  return (bl && ANIM.blinkPhase() === 1) ? bl.alt : id;
}
// 画一个格子:动画帧优先,sheet 未就绪/动画关 → 静态贴图。
// P5.1:闪烁对按相位显示;检查点画底座+上一格旗帜(悬停虚影/剪贴板预览同此双格外观)。
// 返回 "anim"(已画动画帧)/ 静态缓存条目;调用方据此决定回退底色。
// P5.2 弹簧(100-105):游戏内表现为与下方方块重叠半格 → 贴图整体下移半格绘制。
const isSpringId = (id) => id >= 100 && id <= 105;

// 贴图略超出格子边缘，格子中心、地图布局和编辑坐标保持一致。
function tilePaintMetrics(cw, chh) {
  const extraX = 0.08;
  const extraY = 0.05;
  return {
    width: cw * (1 + extraX),
    height: chh * (1 + extraY),
    insetX: cw * extraX / 2,
    insetY: chh * extraY / 2,
  };
}

function isWaterId(id) { return id === 11 || id === 12; }

function drawCellSprite(c2, id, sx, sy, cw, chh, lv = currentLevel()) {
  const cellHeight = chh;
  const paint = tilePaintMetrics(cw, chh);
  sx -= paint.insetX;
  sy -= paint.insetY;
  cw = paint.width;
  chh = paint.height;
  if (isCheckpointId(id)) {
    const base = getSprite(CP_BASE_ID);
    if (!drawThemeCube(c2, CP_BASE_ID, lv, sx, sy, cw, chh) && base && base.state === "ok")
      c2.drawImage(base.img, sx, sy, cw, chh);
    if (lv && PARTS.draw(c2, id, sx, sy, cw, chh, partsTheme(lv), performance.now(), ANIM)) return base;
    const flag = getSprite(id);
    if (flag && flag.state === "ok") c2.drawImage(flag.img, sx, sy - cellHeight, cw, chh);
    return base;
  }
  id = blinkDisplayId(id);
  if (lv && PARTS.has(id) && PARTS.draw(c2, id, sx, sy, cw, chh, partsTheme(lv), performance.now(), ANIM))
    return { state: "ok" };
  const yOff = isSpringId(id) ? cellHeight / 2 : 0;
  const e = animEntryFor(id);
  if (e) {
    const fs = ANIM.frameState(e);
    if (fs) {
      c2.drawImage(fs.img, fs.fi * fs.w, 0, fs.w, fs.h, sx, sy + yOff, cw, chh);
      return "anim";
    }
  }
  if (yOff === 0 && drawThemeCube(c2, id, lv, sx, sy, cw, chh)) return { state: "ok" };
  if (yOff === 0 && drawCube3d(c2, id, sx, sy, cw, chh)) return { state: "ok" };
  const s = getSprite(id);
  if (s && s.state === "ok") c2.drawImage(s.img, sx, sy + yOff, cw, chh);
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
  return (gm >= 0 && gm < (ASSETS.gameModes || []).length) ? T(ASSETS.gameModes[gm]) : `?(${gm})`;
}

// ---------- 编辑模式(P2) ----------
function markDirty(fi) {
  const e = state.entries[fi];
  if (e) { e.model.dirty = true; buildSidebar(); markActive(); updateSaveBtn(); }
}

function updateSaveBtn() {
  const n = state.entries.filter(e => e.model.dirty && e.handle).length;
  btnSave.hidden = !(state.dirHandle && n > 0);
  btnSave.textContent = n > 1 ? T("💾 保存({n})", { n }) : T("💾 保存");
  btnSave.title = n > 0
    ? T("写回 {n} 个改动文件(原文件自动备份到 bbt-backups/)", { n })
    : T("没有未保存的改动");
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
    ? T("已保存 {ok}/{total} 个文件", { ok, total: dirty.length })
    : T("已保存 {ok} 个文件(备份在 bbt-backups/)", { ok });
  if (errs.length) showError(T("部分文件保存失败:\n") + errs.join("\n"));
}

btnSave.addEventListener("click", saveAll);

// ---------- 选择模式(P2.2):框选/复制/剪切/粘贴 ----------
// 选区键:数字编码 c*4096+r(关卡宽 ≤40,渲染热路径避免字符串 split)
const selKey = (c, r) => c * 4096 + r;
const selC = (k) => Math.floor(k / 4096);
const selR = (k) => k % 4096;

function setSelMode(on) {
  state.selMode = on && state.edit;
  state.sel.clear();
  state.selDrag = null;
  ED.setSelModeUI(state.selMode);
  canvas.classList.toggle("selmode", state.selMode);
  if (state.selMode) {
    // 选择模式下画笔/橡皮按钮失去视觉优先级
    ED.setTool("paint");
  }
  hintEditEl.textContent = state.selMode
    ? T("选择模式:点击单选 · 拖拽框选 · Ctrl+点击 加/减选 · Ctrl+C 复制 · Ctrl+X 剪切 · Ctrl+V 在鼠标处粘贴 · T 返回画笔")
    : T("左键放置 · 右键擦除 · 方向键换方向 · E/Q 换变体 · TAB 吸管 · B 橡皮 · T 选择模式 · Ctrl+C/X/V 复制剪切粘贴 · Ctrl+Z/Y 撤销重做 · 中键平移");
  scheduleRender();
}

// 拖拽阈值:位移不足 2 格视为"点击",走单选/加选逻辑而非框选
const SEL_DRAG_MIN = 2;

function commitSelRect() {
  const d = state.selDrag;
  state.selDrag = null;
  if (!d) return;
  if (!d.moved) {                       // 其实是单击:单选( Ctrl 则加/减选)
    toggleSelCell(d.cur.c, d.cur.r, d.additive);
    return;
  }
  const c0 = Math.min(d.anchor.c, d.cur.c), c1 = Math.max(d.anchor.c, d.cur.c);
  const r0 = Math.min(d.anchor.r, d.cur.r), r1 = Math.max(d.anchor.r, d.cur.r);
  if (!d.additive) state.sel.clear();
  const before = state.sel.size;
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++)
      state.sel.add(selKey(c, r));
  const added = state.sel.size - before;
  ED.status(added > 0
    ? T("框选新增 {added} 格,共选 {n} 格(Ctrl+C 复制)", { added, n: state.sel.size })
    : T("选区未变化(共 {n} 格)", { n: state.sel.size }));
  scheduleRender();
}

function toggleSelCell(c, r, additive) {
  const k = selKey(c, r);
  if (!additive) state.sel.clear();     // 普通点击:清空后只选这一格
  const had = state.sel.has(k);
  if (had) state.sel.delete(k);
  else state.sel.add(k);
  ED.status(T("{action} ({c}, {r}),当前共选 {n} 格", {
    action: had ? T("取消选择") : T("选中"), c, r, n: state.sel.size,
  }));
  scheduleRender();
}

// 复制:选区包围盒内的非空方块,记录相对坐标
function copySelection(cut) {
  const lv = currentLevel();
  if (!lv) return;
  if (!state.sel.size) { ED.status(T("先用选择模式选中方块(按 T)")); return; }
  let c0 = Infinity, r0 = Infinity, c1 = -Infinity, r1 = -Infinity;
  for (const k of state.sel) {
    const c = selC(k), r = selR(k);
    c0 = Math.min(c0, c); r0 = Math.min(r0, r);
    c1 = Math.max(c1, c); r1 = Math.max(r1, r);
  }
  const cells = [];
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      const id = lv.grid[r * lv.w + c];
      if (id) cells.push({ dc: c - c0, dr: r - r0, id });
    }
  if (!cells.length) { ED.status(T("选区内没有方块")); return; }
  state.clip = { w: c1 - c0 + 1, h: r1 - r0 + 1, cells };

  if (cut) {
    // 剪切:立即清空选区内方块(可撤销),原位置不再保留
    ED.beginStroke(state.fileIdx, state.levelIdx);
    let n = 0;
    for (const k of state.sel) {
      const c = selC(k), r = selR(k);
      if (lv.grid[r * lv.w + c]) { lv.grid[r * lv.w + c] = 0; n++; }
    }
    ED.endStroke(state.fileIdx, state.levelIdx);
    if (n) { markDirty(state.fileIdx); bumpGrid(); scheduleRender(); }
  }
  ED.status(T("{action} {n} 格,到空地 Ctrl+V 粘贴", { action: cut ? T("剪切") : T("复制"), n: cells.length }));
}

// 粘贴:以悬停格为剪贴区左上角;与已有方块重叠时先弹确认
async function pasteClipboard() {
  const lv = currentLevel();
  if (!state.clip) { ED.status(T("剪贴板是空的(先框选并 Ctrl+C)")); return; }
  if (!state.hover) { ED.status(T("把鼠标移到地图上再粘贴")); return; }
  const { w, h, cells } = state.clip;
  const c0 = state.hover.c, r0 = state.hover.r;

  const inB = (c, r) => c >= 0 && r >= 0 && c < lv.w && r < lv.h;
  let overlap = 0, oob = 0;
  for (const cell of cells) {
    const c = c0 + cell.dc, r = r0 + cell.dr;
    if (!inB(c, r)) { oob++; continue; }
    // P5.1:旗帜格(grid=0 但被上方检查点旗帜占用)也计入重叠
    if (lv.grid[r * lv.w + c] || (ED.flagOwnerAt && ED.flagOwnerAt(lv, c, r))) overlap++;
  }
  if (!cells.length - oob) { ED.status(T("粘贴位置超出地图")); return; }

  const doPaste = () => {
    ED.beginStroke(state.fileIdx, state.levelIdx);
    const pasted = [];
    for (const cell of cells) {
      const c = c0 + cell.dc, r = r0 + cell.dr;
      if (!inB(c, r)) continue;
      lv.grid[r * lv.w + c] = cell.id;
      pasted.push(selKey(c, r));
    }
    ED.endStroke(state.fileIdx, state.levelIdx);
    markDirty(state.fileIdx);
    bumpGrid();
    // 粘贴结果成为新选区,方便连续移动
    state.sel = new Set(pasted);
    ED.status(T("已粘贴 {n} 格", { n: pasted.length }));
    scheduleRender();
  };

  if (overlap > 0) {
    const yes = await askConfirm(
      T("粘贴区域与地图已有方块重叠 {n} 格", { n: overlap }) +
      (oob ? T("(另有 {n} 格超出地图边界,将被忽略)", { n: oob }) : "") +
      T(",是否覆盖?"));
    if (!yes) { ED.status(T("已取消粘贴")); return; }
  }
  doPaste();
}

// 自定义确认框(覆盖提示用),返回 Promise<boolean>
function askConfirm(msg) {
  return new Promise((resolve) => {
    const modal = document.getElementById("confirm-modal");
    const msgEl = document.getElementById("cm-msg");
    const yesBtn = document.getElementById("cm-yes");
    const noBtn = document.getElementById("cm-no");
    msgEl.textContent = msg;
    modal.hidden = false;
    const done = (v) => {
      modal.hidden = true;
      yesBtn.removeEventListener("click", onYes);
      noBtn.removeEventListener("click", onNo);
      resolve(v);
    };
    const onYes = () => done(true);
    const onNo = () => done(false);
    yesBtn.addEventListener("click", onYes);
    noBtn.addEventListener("click", onNo);
    yesBtn.focus();
  });
}

function setEditMode(on) {
  state.edit = on && state.writable;
  ED.setEnabled(state.edit);
  paletteEl.hidden = !state.edit;
  hintEl.hidden = state.edit;
  hintEditEl.hidden = !state.edit;
  btnEdit.classList.toggle("active", state.edit);
  btnEdit.textContent = state.edit ? T("✏️ 编辑中") : T("✏️ 编辑");
  canvas.classList.toggle("editing", state.edit);
  document.getElementById("stage").classList.toggle("editing", state.edit);
  if (!state.edit && state.selMode) setSelMode(false);
  updateUndoBtns();
  if (currentLevel()) fitView();
  updateStats();
  scheduleRender();
}

function updateUndoBtns() {
  ED.updateUndoButtons(state.fileIdx, state.levelIdx);
}

window.BBTAppState = {
  undoCurrent() { return ED.undo(state.fileIdx, state.levelIdx); },
  redoCurrent() { return ED.redo(state.fileIdx, state.levelIdx); },
  // 无头测试钩子(tests/selection.mjs、tools/dbg_p51_verify.mjs)
  _state: state,
  _setSelMode: setSelMode, _commitSelRect: commitSelRect, _toggleSelCell: toggleSelCell,
  _copySelection: copySelection, _pasteClipboard: pasteClipboard,
  _loadLevel: loadLevel, _render: render,
  _currentLevel: currentLevel, _bumpGrid: bumpGrid, _scheduleRender: scheduleRender,
};

// 编辑器 → app 钩子
ED.bind(() => currentLevel(), {
  onDirty: (fi) => { markDirty(fi); },
  onRender: () => { bumpGrid(); updateUndoBtns(); scheduleRender(); },
  onToggleSel: () => setSelMode(!state.selMode),
});

// ---------- 侧栏 ----------
function buildSidebar() {
  fileList.innerHTML = "";
  const total = state.entries.reduce((a, e) => a + usedLevels(e.model).length, 0);
  const folderName = state.demo ? T("演示快照") : state.folderName;
  statsEl.textContent = state.entries.length
    ? T("{files} 个文件 · {levels} 个关卡{folder}", {
        files: state.entries.length,
        levels: total,
        folder: folderName ? ` · ${folderName}` : "",
      })
    : "";

  state.entries.forEach((e, fi) => {
    const det = document.createElement("details");
    det.className = "file-group";
    if (fi === 0) det.open = true;

    const sum = document.createElement("summary");
    const label = document.createElement("span");
    label.textContent = fileLabel(e);
    sum.title = T("文件:{name}", { name: e.name });
    const count = document.createElement("span");
    count.className = "count";
    const warn = (!magicOk(e.model) || e.model.warnings.length) ? " ⚠" : "";
    const dirty = e.model.dirty ? "● " : "";
    count.textContent = dirty + usedLevels(e.model).length + T(" 关") + warn;
    sum.append(label, count);
    det.appendChild(sum);

    usedLevels(e.model).forEach((lv, li) => {
      const item = document.createElement("div");
      item.className = "chunk-item";
      item.dataset.f = fi;
      item.dataset.l = li;
      const nm = levelName(e.model, lv);
      const txt = document.createElement("span");
      txt.className = "item-txt";
      txt.textContent = nm
        ? `${li + 1}. ${nm}`
        : T("{n}. (未命名) {w}×{h}", { n: li + 1, w: lv.w, h: lv.h });
      item.appendChild(txt);
      item.title = T("关卡槽 {slot} · {w}×{h} · 模式:{mode}", {
        slot: lv.index + 1, w: lv.w, h: lv.h, mode: gameModeName(lv.params),
      }) + (F.slotRole(lv.index) ? ` · ${F.slotRole(lv.index)}` : "");
      item.addEventListener("click", () => loadLevel(fi, li));
      // 关卡操作:重命名 / 删除(P3)
      if (state.writable) {
        const acts = document.createElement("span");
        acts.className = "item-acts";
        const ren = document.createElement("button");
        ren.textContent = "✏"; ren.title = T("重命名关卡");
        ren.addEventListener("click", (ev) => { ev.stopPropagation(); renameLevel(e, fi, lv); });
        const del = document.createElement("button");
        del.textContent = "🗑"; del.title = T("删除关卡");
        del.addEventListener("click", (ev) => { ev.stopPropagation(); deleteLevel(e, fi, lv, li); });
        acts.append(ren, del);
        item.appendChild(acts);
      }
      det.appendChild(item);
    });

    // 加关(P3:≤15 关)
    if (state.writable) {
      const addRow = document.createElement("div");
      addRow.className = "file-actions";
      const addBtn = document.createElement("button");
      addBtn.textContent = T("＋ 加关");
      addBtn.disabled = usedLevels(e.model).length >= 15;
      addBtn.title = addBtn.disabled ? T("已达 15 关上限") : T("新增一个空白关卡");
      addBtn.addEventListener("click", () => addLevelTo(e, fi));
      addRow.appendChild(addBtn);
      det.appendChild(addRow);
    }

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

// ---------- 关卡管理(P3):重命名 / 删除 / 加关 / 新建文件 ----------
function renameLevel(e, fi, lv) {
  const cur = F.getLevelName(e.model, lv);
  const v = window.prompt(T("关卡名(≤15 字符):"), cur);
  if (v === null) return;
  F.setLevelName(e.model, lv, v);
  markDirty(fi);
  buildSidebar(); markActive(); updateInfobar(); setLvProps();
}

async function deleteLevel(e, fi, lv, li) {
  const nm = levelName(e.model, lv) || `(${li + 1})`;
  const yes = await askConfirm(T("删除关卡「{name}」?(槽 {slot},可保存前用文件级备份恢复)", {
    name: nm, slot: lv.index + 1,
  }));
  if (!yes) return;
  F.removeLevel(e.model, lv);
  markDirty(fi);
  buildSidebar();
  // 当前选中关卡被删 → 落到同文件剩余关卡
  if (state.fileIdx === fi && state.levelIdx === li) {
    const n = usedLevels(e.model).length;
    loadLevel(fi, n ? Math.min(li, n - 1) : 0);
  } else {
    markActive();
    if (currentEntry() === e) setLvProps();
  }
}

// ---------- 新建关卡设置弹窗(P3.1):名称 + 滑块/填写尺寸 ----------
const nlModal = document.getElementById("nl-modal");
const nlTitle = document.getElementById("nl-title");
const nlFileRow = document.getElementById("nl-file-row");
const nlFile = document.getElementById("nl-file");
const nlName = document.getElementById("nl-name");
const nlWR = document.getElementById("nl-w-range");
const nlWN = document.getElementById("nl-w-num");
const nlHR = document.getElementById("nl-h-range");
const nlHN = document.getElementById("nl-h-num");
const nlOk = document.getElementById("nl-ok");
const nlCancel = document.getElementById("nl-cancel");

// 滑块 ↔ 数字框双向同步(互相钳制)
function bindSize(rangeEl, numEl) {
  rangeEl.addEventListener("input", () => { numEl.value = rangeEl.value; });
  numEl.addEventListener("input", () => {
    const v = parseInt(numEl.value, 10);
    if (!isNaN(v)) rangeEl.value = String(clamp(v, +rangeEl.min, +rangeEl.max));
  });
  numEl.addEventListener("change", () => {
    numEl.value = String(clamp(parseInt(numEl.value, 10) || +rangeEl.min, +rangeEl.min, +rangeEl.max));
    rangeEl.value = numEl.value;
  });
}
bindSize(nlWR, nlWN);
bindSize(nlHR, nlHN);

/*
 * 弹出新建关卡设置。opts: { title, withFileName, defFile, defName, w, h }
 * 返回 Promise<{ fileName?, name, w, h } | null>(取消 = null)。
 */
function askNewLevel(opts) {
  const o = opts || {};
  return new Promise((resolve) => {
    nlTitle.textContent = o.title || T("新建关卡");
    nlFileRow.hidden = !o.withFileName;
    nlFile.value = o.defFile || "";
    nlName.value = o.defName || "";
    nlWR.value = nlWN.value = String(clamp(o.w || 30, 15, 40));
    nlHR.value = nlHN.value = String(clamp(o.h || 20, 10, 30));
    nlModal.hidden = false;
    (o.withFileName ? nlFile : nlName).focus();
    const done = (v) => {
      nlModal.hidden = true;
      nlOk.removeEventListener("click", onOk);
      nlCancel.removeEventListener("click", onCancel);
      resolve(v);
    };
    const onOk = () => done({
      fileName: o.withFileName ? nlFile.value.trim() : undefined,
      name: nlName.value.trim(),
      w: clamp(parseInt(nlWN.value, 10) || 30, 15, 40),
      h: clamp(parseInt(nlHN.value, 10) || 20, 10, 30),
    });
    const onCancel = () => done(null);
    nlOk.addEventListener("click", onOk);
    nlCancel.addEventListener("click", onCancel);
  });
}

function addLevelTo(e, fi) {
  askNewLevel({ title: T("新建关卡(加入当前文件)"), defName: "", w: 30, h: 20 }).then((r) => {
    if (!r) return;
    const slot = F.addLevel(e.model, { w: r.w, h: r.h, name: r.name || undefined });
    if (!slot) { ED.status(T("该文件已达 15 关上限")); return; }
    markDirty(fi);
    buildSidebar(); markActive();
    const n = usedLevels(e.model).length;
    loadLevel(fi, n - 1);
    ED.status(T("已加关「{name}」(槽 {slot},{w}×{h})", {
      name: r.name || T("(未命名)"), slot: slot.index + 1, w: r.w, h: r.h,
    }));
  });
}

async function newFile() {
  if (!state.dirHandle) return;
  const r = await askNewLevel({ title: T("新建地图文件"), withFileName: true, defFile: "New Map", defName: "", w: 30, h: 20 });
  if (!r) return;
  const fname = (r.fileName || "").trim();
  if (!fname) { ED.status(T("文件名不能为空")); return; }
  try {
    const bytes = F.createNewFile({ fileName: fname, w: r.w, h: r.h });
    const fh = await state.dirHandle.getFileHandle(fname, { create: true });
    const w = await fh.createWritable();
    await w.write(bytes);
    await w.close();
    // 有未保存改动时先确认,再重扫目录
    const dirtyN = state.entries.filter(en => en.model.dirty).length;
    if (dirtyN && !(await askConfirm(T("有 {n} 个文件未保存,重扫目录会丢弃这些改动。继续?", { n: dirtyN })))) {
      ED.status(T("已创建「{name}」(未重扫,改动保留)", { name: fname }));
      return;
    }
    await connectDir(state.dirHandle, state.folderName);
    ED.status(T("已新建「{name}」({w}×{h}{level})", {
      name: fname, w: r.w, h: r.h, level: r.name ? T(",关卡名 {name}", { name: r.name }) : "",
    }));
  } catch (err) {
    showError(T("新建文件失败:") + (err && err.message ? err.message : err));
  }
}

btnNewfile.addEventListener("click", newFile);

// ---------- 视口 ----------
function topPad() {
  return (state.edit && !paletteEl.hidden) ? paletteEl.offsetHeight : 0;
}

function fitView() {
  const lv = currentLevel();
  if (!lv) return;
  const rect = canvasRect();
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

// ---------- P5 动画:tick 订阅(仅视口内有动画格时重绘) ----------
function visibleAnimatedCells(lv, rect) {
  if (!ANIM || !ANIM.enabled || !lv) return false;
  const { x, y, scale } = state.cam;
  const c0 = clamp(Math.floor(x / CELL_W), 0, lv.w - 1);
  const r0 = clamp(Math.floor(y / CELL_H), 0, lv.h - 1);
  const c1 = clamp(Math.ceil((x + rect.width / scale) / CELL_W), 0, lv.w - 1);
  const r1 = clamp(Math.ceil((y + rect.height / scale) / CELL_H), 0, lv.h - 1);
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      const id = lv.grid[r * lv.w + c];
      if (ANIM.entryFor(id)) return true;
      // P5.1 闪烁格:相位每 2s 翻转,可见时须持续重绘以触发静态缓存重建
      if (ANIM.blinkFor && ANIM.blinkFor(id)) return true;
    }
  return false;
}
if (ANIM) ANIM.subscribe((t) => {
  const lv = currentLevel();
  if (lv && (partFrameKey(lv, t) !== mapCache.partsKey || visibleAnimatedCells(lv, canvasRect())))
    scheduleRender();
});

let cachedRect = null;             // 每帧缓存 canvas 位置(避免 mousemove 强制回流)
function canvasRect() {
  if (!cachedRect) cachedRect = canvas.getBoundingClientRect();
  return cachedRect;
}
window.addEventListener("scroll", () => { cachedRect = null; }, true);
window.addEventListener("resize", () => { cachedRect = null; });

// ---------- 静态地图缓存(天空/背景/方块整体画到离屏画布) ----------
// 相机平移/缩放或网格改动时才失效;悬停框、选择高亮等每帧叠在最上层。
const mapCache = {
  canvas: document.createElement("canvas"),
  ctx: null,
  key: "",                // 内容指纹:相机+关卡+网格版本+资源就绪度
  partsKey: "",           // 分层贴图动画帧
  lvRef: null,            // 缓存对应的关卡对象
  gridVer: -1,            // 网格版本(loadLevel/mutate 时递增)
  ready: 0,               // 贴图就绪计数(资源异步加载完后需重绘)
};
mapCache.ctx = mapCache.canvas.getContext("2d");

PARTS.onLoad(() => { themeVersion++; scheduleRender(); });

let partsGroups = { level: null, version: -1, values: new Set() };
let gridVersion = 0;      // 全局:任何影响像素的改动都递增
function bumpGrid() { gridVersion++; scheduleStatsUpdate(); }

function invalidateMapCache() { bumpGrid(); }

function partFrameKey(lv, time) {
  if (partsGroups.level !== lv || partsGroups.version !== gridVersion) {
    const groups = new Set();
    for (const id of lv.grid) {
      const group = PARTS.animationGroup(id);
      if (group) groups.add(group);
    }
    partsGroups = { level: lv, version: gridVersion, values: groups };
  }
  return PARTS.frameKey(partsGroups.values, time, ANIM);
}

// 把天空/背景/方块画进离屏画布(只在缓存失效时执行一次)
function buildMapCache(lv, rect, time, partsKey) {
  const { x, y, scale } = state.cam;
  const pad = topPad();
  const dpr = window.devicePixelRatio || 1;
  const cw = CELL_W * scale, chh = CELL_H * scale;
  const lw = lv.w * CELL_W, lh = lv.h * CELL_H;
  // 多格素材的边缘可能从相邻的格子伸入视口。
  const c0 = clamp(Math.floor(x / CELL_W) - 1, 0, lv.w - 1);
  const r0 = clamp(Math.floor(y / CELL_H) - 1, 0, lv.h - 1);
  const c1 = clamp(Math.ceil((x + rect.width / scale) / CELL_W) + 1, 0, lv.w - 1);
  const r1 = clamp(Math.ceil((y + rect.height / scale) / CELL_H) + 1, 0, lv.h - 1);

  const mc = mapCache.canvas, mctx = mapCache.ctx;
  const W = Math.max(1, Math.round(rect.width * dpr));
  const H = Math.max(1, Math.round(rect.height * dpr));
  if (mc.width !== W || mc.height !== H) { mc.width = W; mc.height = H; }
  mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  mctx.clearRect(0, 0, rect.width, rect.height);

  const lx = -x * scale, ly = pad - y * scale;
  const lws = lw * scale, lhs = lh * scale;

  // 1) 天空渐变(优先用游戏 skyColours 取样的上/中/下三段色)
  const skyIdx = lv.params[2];
  const sky = (skyIdx >= 0 && skyIdx < ASSETS.sky.length) ? ASSETS.sky[skyIdx] : "#7d9ab5";
  const skyGrad = (ASSETS.skyGrad && ASSETS.skyGrad[skyIdx]) || null;
  const grad = mctx.createLinearGradient(0, ly, 0, ly + lhs);
  if (skyGrad) {
    // 游戏内天空比编辑器色板缩略图更亮,统一提亮(色板是 UI 未打光版本)
    grad.addColorStop(0, shade(skyGrad[0], 1.45));
    grad.addColorStop(0.55, shade(skyGrad[1], 1.45));
    grad.addColorStop(1, shade(skyGrad[2], 1.45));
  } else {
    grad.addColorStop(0, shade(sky, 0.8));
    grad.addColorStop(1, shade(sky, 1.2));
  }
  mctx.fillStyle = grad;
  mctx.fillRect(lx, ly, lws, lhs);

  // 2) 背景图(游戏里是灰度背景叠在天空上,用 overlay 让天空色透出来)
  const bgIdx = lv.params[3];
  const bgPath = (bgIdx >= 0 && bgIdx < ASSETS.bg.length) ? ASSETS.bg[bgIdx] : "";
  const bg = getBg(bgPath || null);
  if (bg && bg.state === "ok") {
    mctx.save();
    mctx.globalCompositeOperation = "soft-light";
    mctx.globalAlpha = 0.55;
    mctx.drawImage(bg.img, lx, ly, lws, lhs);
    mctx.restore();
  }

  // 3) 特殊背景
  const sbgIdx = lv.params[5];
  const sbgPath = (sbgIdx >= 0 && sbgIdx < ASSETS.sbg.length) ? ASSETS.sbg[sbgIdx] : "";
  if (sbgPath && sbgPath !== "res/bgSprites/bg.png") {
    const sbg = getBg(sbgPath);
    if (sbg && sbg.state === "ok") mctx.drawImage(sbg.img, lx, ly, lws, lhs);
  }

  const theme = partsTheme(lv);
  const drawnParts = new Set();
  const { width, height, insetX, insetY } = tilePaintMetrics(cw, chh);
  // 4) 方块
  // 4a) 主题立方体:叠压规则 = 上方的压住下方、右边的压住左边
  //     → 从下往上、从左往右画(后画的在上面)
  for (let r = r1; r >= r0; r--) {
    const rowOff = r * lv.w;
    const sy = (r * CELL_H - y) * scale + pad - insetY;
    for (let c = c0; c <= c1; c++) {
      const id = lv.grid[rowOff + c];
      if (!id) continue;
      const sx = (c * CELL_W - x) * scale - insetX;
      if (isCheckpointId(id)) {
        if (!drawThemeCube(mctx, CP_BASE_ID, lv, sx, sy, width, height, false)) {
          const base = getSprite(CP_BASE_ID);
          if (base.state === "ok") mctx.drawImage(base.img, sx, sy, width, height);
        }
        continue;
      }
      const did = blinkDisplayId(id);
      if (!did) continue;   // P5.2 假砖 27/28 闪烁目标态 = Air(getSprite(0)=null)
      let waterJoin;
      if (isWaterId(did)) {
        waterJoin = {
          left: c > 0 && isWaterId(lv.grid[rowOff + c - 1]),
          right: c + 1 < lv.w && isWaterId(lv.grid[rowOff + c + 1]),
          pitch: cw,
        };
      }
      if (PARTS.draw(mctx, did, sx, sy, width, height, theme, time, ANIM, waterJoin)) {
        drawnParts.add(rowOff + c);
        continue;
      }
      if (drawThemeCube(mctx, did, lv, sx, sy, width, height, false)) continue;
      if (spikeFace(did)) {
        const fallback = getSprite(did);
        if (fallback.state === "ok") mctx.drawImage(fallback.img, sx, sy, width, height);
        continue;
      }
      // 有立体贴图的方块:动画层没接管时按立方体铺格子
      const ae = animEntryFor(did);
      const animOn = ae && animSheetOk(ae) && !ae.over;
      if (!animOn) drawCube3d(mctx, did, sx, sy, width, height);
    }
  }

  // 4b) 其他方块 + 主题方块的内容物(内容物要盖在所有立方体之上)
  for (let r = r0; r <= r1; r++) {
    const rowOff = r * lv.w;
    const sy = (r * CELL_H - y) * scale + pad - insetY;
    for (let c = c0; c <= c1; c++) {
      const id = lv.grid[rowOff + c];
      if (!id) continue;
      const sx = (c * CELL_W - x) * scale - insetX;
      if (isCheckpointId(id) || drawnParts.has(rowOff + c)) continue;
      const did = blinkDisplayId(id);
      if (!did) continue;
      if (spikeFace(did)) continue;
      if (THEME_IDS.has(did) || (window.BBT_SPRITE3D && window.BBT_SPRITE3D[did])) {
        const content = THEME_CONTENT[did];
        if (content) {
          const s = getSprite(content);
          if (s && s.state === "ok") mctx.drawImage(s.img, sx, sy, width, height);
        }
        continue;
      }
      // 动画层接管:开且 sheet 就绪 → 留空,由 render() 每帧叠当前帧
      // (over:true 叠层模式例外:静态水体先入缓存,波浪帧由 render() 叠上)
      const ae = animEntryFor(did);
      if (ae && animSheetOk(ae) && !ae.over) continue;
      const s = getSprite(did);
      if (s.state === "ok") {
        // P5.2 弹簧下移半格(与游戏内重叠表现一致)
        mctx.drawImage(s.img, sx, sy + (isSpringId(did) ? chh / 2 : 0), width, height);
      } else if (s.state === "fail") {
        mctx.fillStyle = "#e05a8a";
        mctx.fillRect(sx, sy, width, height);
      }
    }
  }

  // 4.5) P5.1 检查点旗帜循环:旗帜在检查点格上一格(派生显示,grid 中该格为 0)。
  // 须独立遍历:检查点格可能恰在视口底缘之下(r1+1),而它的旗帜格(r1)仍可见。
  for (let r = Math.max(r0, 1); r <= Math.min(r1 + 1, lv.h - 1); r++) {
    const rowOff = r * lv.w;
    const sy = ((r - 1) * CELL_H - y) * scale + pad - insetY;
    for (let c = c0; c <= c1; c++) {
      const id = lv.grid[rowOff + c];
      if (!isCheckpointId(id)) continue;
      if (r - 1 < r0) continue;
      const sx = (c * CELL_W - x) * scale - insetX;
      if (PARTS.draw(mctx, id, sx, sy + chh, width, height, theme, time, ANIM)) continue;
      const s = getSprite(id);
      if (s.state === "ok") mctx.drawImage(s.img, sx, sy, width, height);
    }
  }

  // 4.7) 舞台灯光暗角(游戏内四周略暗,中心亮)
  {
    const cx = lx + lws / 2, cy = ly + lhs / 2;
    const rr = Math.max(lws, lhs) * 0.62;
    const vg = mctx.createRadialGradient(cx, cy, rr * 0.35, cx, cy, rr);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(0,0,0,0.18)");
    mctx.fillStyle = vg;
    mctx.fillRect(lx, ly, lws, lhs);
  }

  // 5) 地图边框
  mctx.strokeStyle = "rgba(255,255,255,0.28)";
  mctx.lineWidth = 1;
  mctx.strokeRect(lx + 0.5, ly + 0.5, lws - 1, lhs - 1);

  mapCache.key = cacheKey(lv, rect);
  mapCache.partsKey = partsKey;
  mapCache.lvRef = lv;
  mapCache.gridVer = gridVersion;
}

// 缓存指纹:关卡尺寸 + 相机 + 视口 + 网格版本 + 贴图加载状态
// + P5.1 闪烁相位(每 2s 翻转 → 静态缓存随之重建,实现隐藏砖块交替显示)
function cacheKey(lv, rect) {
  const { x, y, scale } = state.cam;
  let spriteState = 1;
  for (const s of spriteCache.values())
    spriteState = (spriteState * 31 + (s.state === "ok" ? 1 : s.state === "fail" ? 2 : 0)) | 0;
  let bgState = 1;
  for (const s of bgCache.values())
    bgState = (bgState * 31 + (s.state === "ok" ? 1 : 0)) | 0;
  return [lv.w, lv.h, x.toFixed(2), y.toFixed(2), scale.toFixed(4),
    Math.round(rect.width), Math.round(rect.height),
    gridVersion, spriteState, bgState, topPad(), themeVersion,
    ANIM ? ANIM.fingerprint() : 0,
    ANIM && ANIM.blinkPhase ? ANIM.blinkPhase() : 0].join("|");
}

function render() {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvasRect();
  const W = Math.max(1, Math.round(rect.width * dpr));
  const H = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, rect.width, rect.height);

  const lv = currentLevel();
  if (!lv) return;

  // 静态层(天空/背景/方块):命中缓存则整张贴图,否则重建一次
  const time = performance.now();
  const partsKey = partFrameKey(lv, time);
  if (mapCache.key !== cacheKey(lv, rect) || mapCache.lvRef !== lv || mapCache.partsKey !== partsKey)
    buildMapCache(lv, rect, time, partsKey);
  ctx.drawImage(mapCache.canvas, 0, 0, mapCache.canvas.width, mapCache.canvas.height,
    0, 0, rect.width, rect.height);

  const { x, y, scale } = state.cam;
  const pad = topPad();
  const cw = CELL_W * scale, chh = CELL_H * scale;
  const c0 = clamp(Math.floor(x / CELL_W), 0, lv.w - 1);
  const r0 = clamp(Math.floor(y / CELL_H), 0, lv.h - 1);
  const c1 = clamp(Math.ceil((x + rect.width / scale) / CELL_W), 0, lv.w - 1);
  const r1 = clamp(Math.ceil((y + rect.height / scale) / CELL_H), 0, lv.h - 1);

  // 5.5) P5 动画层:静态缓存里动画格留空,此处逐帧叠当前帧(视口裁剪)
  if (ANIM && ANIM.enabled) {
    const t = performance.now();
    const { width, height, insetX, insetY } = tilePaintMetrics(cw, chh);
    for (let r = r0; r <= r1; r++) {
      const rowOff = r * lv.w;
      const sy = (r * CELL_H - y) * scale + pad;
      for (let c = c0; c <= c1; c++) {
        const id = lv.grid[rowOff + c];
        if (!id) continue;
        const e = ANIM.entryFor(id);
        if (!e) continue;
        const fs = ANIM.frameState(e, t);
        if (!fs) continue;
        const sx = (c * CELL_W - x) * scale;
        ctx.drawImage(fs.img, fs.fi * fs.w, 0, fs.w, fs.h, sx - insetX, sy - insetY, width, height);
      }
    }
  }

  // 6) 编辑模式:悬停选择框 + 选中方块虚影
  if (state.hover && state.edit) {
    const { c, r } = state.hover;
    const sx = (c * CELL_W - x) * scale, sy = (r * CELL_H - y) * scale + pad;
    if (ED.tool === "paint" && ED.selectedId) {
      ctx.globalAlpha = 0.45;
      drawCellSprite(ctx, ED.selectedId, sx, sy, cw, chh);
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = ED.tool === "erase" ? "#e05a8a" : "#f0c33c";
    ctx.lineWidth = 2;
    ctx.strokeRect(sx + 1, sy + 1, cw - 2, chh - 2);
  }

  // 7) 选择模式:已选格子高亮 + 框选拖拽虚框
  if (state.edit && state.selMode) {
    const cellXY = (c, r) => ({
      sx: (c * CELL_W - x) * scale,
      sy: (r * CELL_H - y) * scale + pad,
    });
    ctx.fillStyle = "rgba(240, 195, 60, 0.28)";
    ctx.strokeStyle = "#f0c33c";
    ctx.lineWidth = 1;
    for (const k of state.sel) {
      const c = selC(k), r = selR(k);
      if (c < c0 || c > c1 || r < r0 || r > r1) continue;
      const { sx, sy } = cellXY(c, r);
      ctx.fillRect(sx, sy, cw, chh);
      ctx.strokeRect(sx + 0.5, sy + 0.5, cw - 1, chh - 1);
    }
    if (state.selDrag) {
      const a = state.selDrag.anchor, b = state.selDrag.cur;
      const c0d = Math.min(a.c, b.c), r0d = Math.min(a.r, b.r);
      const c1d = Math.max(a.c, b.c), r1d = Math.max(a.r, b.r);
      const p0 = cellXY(c0d, r0d);
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(p0.sx + 0.5, p0.sy + 0.5,
        (c1d - c0d + 1) * cw - 1, (r1d - r0d + 1) * chh - 1);
      ctx.setLineDash([]);
    }
    // 剪贴板预览:悬停处半透明显示将要粘贴的内容
    if (state.clip && state.hover && !state.selDrag) {
      ctx.globalAlpha = 0.4;
      for (const cell of state.clip.cells) {
        const c = state.hover.c + cell.dc, r = state.hover.r + cell.dr;
        if (c < 0 || r < 0 || c >= lv.w || r >= lv.h) continue;
        const { sx, sy } = cellXY(c, r);
        const res = drawCellSprite(ctx, cell.id, sx, sy, cw, chh);
        if (res !== "anim" && (!res || res.state !== "ok")) {
          ctx.fillStyle = "#f0c33c"; ctx.fillRect(sx, sy, cw, chh);
        }
      }
      ctx.globalAlpha = 1;
    }
  }
}

// ---------- 交互:缩放 ----------
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  const rect = canvasRect();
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
    // 选择模式:左键=单选/Ctrl 加选起点 + 拖拽框选;右键仍为擦除
    if (state.selMode && e.button === 0 && state.hover) {
      state.selDrag = {
        anchor: { ...state.hover },
        cur: { ...state.hover },
        additive: !!(e.ctrlKey || e.metaKey),
        moved: false,
      };
      return;
    }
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
  if (state.selDrag) commitSelRect();
  if (state.stroke) ED.endStroke(state.fileIdx, state.levelIdx);
  state.dragging = false;
  state.stroke = null;
  lastPos = null;
  canvas.classList.remove("grabbing");
});

// 查看模式双击 → 直接进入编辑模式
canvas.addEventListener("dblclick", () => {
  if (!state.edit && state.writable) setEditMode(true);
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
  const rect = canvasRect();
  const mx = e.clientX - rect.left, my = e.clientY - rect.top;

  // 悬停格子
  state.hover = cellFromMouse(mx, my);

  if (state.selDrag && state.hover) {
    const d = state.selDrag;
    d.cur = { ...state.hover };
    if (!d.moved && (d.cur.c !== d.anchor.c || d.cur.r !== d.anchor.r)) {
      if (Math.abs(d.cur.c - d.anchor.c) >= SEL_DRAG_MIN ||
          Math.abs(d.cur.r - d.anchor.r) >= SEL_DRAG_MIN) {
        d.moved = true;                 // 位移超过阈值才算框选
      }
    }
  }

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
    const name = NAMES[id] || (id === 0 ? "Air" : T("未知方块 ({id})", { id }));
    let extra = "";
    if (state.edit) {
      const fam = window.BBTBlocks.FAMILY_OF[id];
      extra = fam ? T(" · 方向族 {fam}", { fam }) : "";
    }
    tooltip.style.display = "block";
    tooltip.style.left = (e.clientX + 14) + "px";
    tooltip.style.top = (e.clientY + 16) + "px";
    tooltip.textContent = `(${state.hover.c}, ${state.hover.r}) ${name} · ID ${id}${extra}`;
  } else {
    tooltip.style.display = "none";
  }

  scheduleRender();
});

canvas.addEventListener("mouseleave", () => {
  state.hover = null;
  tooltip.style.display = "none";
  scheduleRender();
});

// ---------- 键盘 ----------
const DIR_BY_KEY = { ArrowUp: "up", ArrowRight: "right", ArrowDown: "down", ArrowLeft: "left" };

window.addEventListener("keydown", (e) => {
  // 语言选择 / 设置 / 说明:打开时 ESC 关闭,其余按键不透传给编辑器
  if (!langModal.hidden) return;
  if (!settingsModal.hidden) {
    if (e.key === "Escape") { e.preventDefault(); hideSettings(); }
    return;
  }
  if (!helpModal.hidden) {
    if (e.key === "Escape") { e.preventDefault(); hideHelp(); }
    return;
  }
  if (e.key === "Escape" && statsOpen) { e.preventDefault(); closeStats(); return; }
  if (!state.entries.length) return;

  // ---- 编辑模式按键 ----
  if (state.edit) {
    // 撤销/重做/复制/剪切/粘贴
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) { e.preventDefault(); ED.undo(state.fileIdx, state.levelIdx); return; }
      if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); ED.redo(state.fileIdx, state.levelIdx); return; }
      if (k === "c") { e.preventDefault(); copySelection(false); return; }
      if (k === "x") { e.preventDefault(); copySelection(true); return; }
      if (k === "v") { e.preventDefault(); pasteClipboard(); return; }
    }
    // T 切换选择模式
    if (e.key === "t" || e.key === "T") {
      e.preventDefault();
      setSelMode(!state.selMode);
      return;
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
    // P5.4 Z/C 换变体,Q/E 切换分类页,A/D 在当前分类内循环(仅无修饰键)
    if (!e.ctrlKey && !e.metaKey && !e.altKey &&
        "zcadZCADqeQE".includes(e.key) && e.key.length === 1) {
      const lk = e.key.toLowerCase();
      if (lk === "z") { e.preventDefault(); ED.cycleVariant(-1); return; }
      if (lk === "c") { e.preventDefault(); ED.cycleVariant(1); return; }
      if (lk === "q") { e.preventDefault(); ED.cycleCategory(-1); return; }
      if (lk === "e") { e.preventDefault(); ED.cycleCategory(1); return; }
      if (lk === "a") { e.preventDefault(); ED.cycleSelection(-1); return; }
      if (lk === "d") { e.preventDefault(); ED.cycleSelection(1); return; }
    }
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
function updateInfobar() {
  const e = currentEntry();
  if (!e) { infobar.hidden = true; return; }
  const lvs = usedLevels(e.model);
  const lv = lvs[state.levelIdx];
  if (!lv) { infobar.hidden = true; return; }
  const nm = levelName(e.model, lv);

  let info = T("{file} — {name}({index}/{total}) — {w}×{h} — 模式:{mode}", {
    file: fileLabel(e),
    name: nm || T("(未命名)"),
    index: state.levelIdx + 1,
    total: lvs.length,
    w: lv.w,
    h: lv.h,
    mode: gameModeName(lv.params),
  });
  const tl = lv.params[11];
  if (tl > 0 && tl < 254) info += T(" — 限时 {n}s", { n: tl });
  if (!magicOk(e.model)) info += T("  ⚠ 魔数损坏");
  infobar.hidden = false;
  infobar.textContent = info;
}

function loadLevel(fi, li) {
  state.fileIdx = fi;
  state.levelIdx = li;
  state.hover = null;
  state.stroke = null;
  state.sel.clear();
  state.selDrag = null;
  tooltip.style.display = "none";
  markActive();
  updateInfobar();
  setLvProps();

  // 预热贴图
  const e = state.entries[fi];
  const lvs = usedLevels(e.model);
  const lv = lvs[li];
  getCubeStyle(lv.params[1]);
  for (const id of new Set(lv.grid)) getSprite(id);
  for (const id of Object.values(THEME_CONTENT)) getSprite(id);
  const bgIdx = lv.params[3];
  if (bgIdx >= 0 && bgIdx < ASSETS.bg.length) getBg(ASSETS.bg[bgIdx] || null);
  const sbgIdx = lv.params[5];
  if (sbgIdx >= 0 && sbgIdx < ASSETS.sbg.length) {
    const p = ASSETS.sbg[sbgIdx];
    if (p && p !== "res/bgSprites/bg.png") getBg(p);
  }

  fitView();
  updateUndoBtns();
  updateStats();
}

// ---------- 数据装载 ----------
let autoEditRequested = false;

function setEntries(entries, folderName, demo, dirHandle) {
  state.entries = entries;
  state.folderName = folderName || "";
  state.demo = !!demo;
  state.dirHandle = dirHandle || null;
  state.writable = entries.length > 0 && (demo || entries.every(e => e.handle));
  btnNewfile.hidden = !state.dirHandle;      // 有文件夹句柄才能新建文件
  welcomeEl.hidden = entries.length > 0;
  infobar.hidden = true;
  ED.clearUndo();
  setEditMode(false);

  if (!entries.length) {
    statsEl.textContent = "";
    state.fileIdx = state.levelIdx = -1;
    folderStatus.textContent = T("未找到地图文件");
    btnEdit.hidden = true;
    btnStats.hidden = true;
    closeStats();
    updateSaveBtn();
    return;
  }

  buildSidebar();
  modeBadge.hidden = false;
  modeBadge.textContent = state.writable ? T("✏️ 可编辑") : T("🔒 只读");
  btnEdit.hidden = !state.writable;
  btnStats.hidden = false;
  updateSaveBtn();
  loadLevel(0, 0);
  if (autoEditRequested && state.writable) setEditMode(true);
}

async function connectDir(dir, folderName) {
  folderStatus.textContent = T("扫描中…");
  try {
    const entries = await window.BBTStore.scanDirectory(dir);
    setEntries(entries, folderName, false, dir);
    folderStatus.textContent = T("📁 {name}({n} 个文件)", { name: folderName, n: entries.length });
    btnReauth.hidden = true;
  } catch (err) {
    folderStatus.textContent = T("扫描失败");
    showError(T("扫描文件夹失败:") + (err && err.message ? err.message : err));
  }
}

async function loadDemo() {
  folderStatus.textContent = T("加载演示快照…");
  try {
    const idx = await (await fetch("demo/index.json?v=" + (window.BBT_VER || ""))).json();
    const entries = [];
    for (const f of idx.files) {
      const buf = await (await fetch("demo/" + encodeURIComponent(f.name))).arrayBuffer();
      const model = F.parse(new Uint8Array(buf));
      if (model.ok) entries.push({ name: f.name, handle: null, size: buf.byteLength, model });
    }
    entries.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
    setEntries(entries, "", true);
    // &fn=<文件名>&l=<关卡序> → 直接定位某关(无头截图用)
    const q = new URLSearchParams(location.search);
    const fn = q.get("fn");
    if (fn) {
      const fi = entries.findIndex(e => e.name === fn);
      if (fi >= 0) {
        const n = entries[fi].model.levels.filter(l => l.used).length;
        const li = clamp(parseInt(q.get("l") || "0", 10) || 0, 0, Math.max(0, n - 1));
        loadLevel(fi, li);
      }
    }
    folderStatus.textContent = T("演示快照({n} 个文件)", { n: entries.length });
  } catch (err) {
    folderStatus.textContent = T("演示快照加载失败");
    showError(T("演示快照加载失败(需通过本地服务器打开,或改选文件夹):\n") +
      (err && err.message ? err.message : err));
  }
}

// ---------- 文件夹控件事件 ----------
btnPick.addEventListener("click", async () => {
  if (!window.BBTStore.hasFSAccess()) {
    showError(T("此浏览器不支持 File System Access API。\n请使用 Edge/Chrome 打开,或加载演示快照。"));
    return;
  }
  try {
    const dir = await window.BBTStore.pickFolder();
    await connectDir(dir, dir.name);
  } catch (err) {
    if (err && err.name === "AbortError") return;   // 用户取消
    const msg = err && err.message ? err.message : String(err);
    // Chrome/Edge 对 C:\、C:\Windows、Program Files、AppData 等位置直接拒绝
    if ((err && err.name === "SecurityError") || /system files|contains system|系统/i.test(msg)) {
      showError(
        T("浏览器不允许访问这个位置(它被视为系统文件夹)。请这样做:\n") +
        T("1) 别选 remote 的上一级,直接选中 remote 文件夹本身;\n") +
        T("2) 或把 remote 文件夹拖进本页面(拖放不受此限制);\n") +
        T("3) 或把 remote 复制到「文档」等普通位置,改完再复制回去。\n") +
        T("详见右上角「❓ 说明」→ 找不到存档文件夹。")
      );
      return;
    }
    showError(T("打开文件夹失败:") + msg);
  }
});

btnReauth.addEventListener("click", async () => {
  const dir = await window.BBTStore.requestSavedFolderPermission();
  if (dir) await connectDir(dir, dir.name);
  else folderStatus.textContent = T("授权被拒绝");
});

btnEdit.addEventListener("click", () => setEditMode(!state.edit));

// P5.5 动画开关按钮已移除(用户要求);anim.js 仍按 localStorage 设置运行(默认开)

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
      setEntries(res.files, T("拖放的文件"), false);   // 无句柄 → 只读
      folderStatus.textContent = T("拖放的文件({n} 个,只读)", { n: res.files.length });
    } else if (res.error) {
      showError(
        T("这个文件夹被浏览器拦下了(它位于系统目录,如 Program Files / AppData)。\n") +
        T("请把 remote 复制到「文档」等普通位置再拖入,或先复制出来改完再复制回去。\n") +
        T("详见右上角「❓ 说明」→ 找不到存档文件夹。")
      );
    }
  } catch (err) {
    showError(T("拖放处理失败:") + (err && err.message ? err.message : err));
  }
});

// ---------- 窗口 ----------
window.addEventListener("resize", () => {
  if (statsOpen) updateStats();
  scheduleRender();
});

// ---------- 启动 ----------
(async () => {
  // 设置:语言下拉 + 调色板点击选中(先应用再建调色板)
  buildLangOptions();
  buildLangButtons();
  setClick.checked = readClickPref();
  ED.setClickSelect(setClick.checked);

  // 调色板(常驻 DOM,编辑模式才显示)
  ED.buildPalette(paletteEl);

  // 切换语言:重绘所有动态文案(不动未保存的改动)
  window.BBTI18N.onChange(() => {
    buildThemeSelects();
    buildModeSelect();
    buildLangOptions();
    buildLangButtons();
    setLang.value = window.BBTI18N.lang;
    if (!state.entries.length) {
      // 空状态/欢迎语由 applyStatic 负责,这里只要侧栏统计
      statsEl.textContent = "";
    } else {
      buildSidebar();
      markActive();
      updateInfobar();
      setLvProps();
      modeBadge.textContent = state.writable ? T("✏️ 可编辑") : T("🔒 只读");
      if (state.demo) folderStatus.textContent = T("演示快照({n} 个文件)", { n: state.entries.length });
    }
    ED.refreshLang();
    updateSaveBtn();
    btnEdit.textContent = state.edit ? T("✏️ 编辑中") : T("✏️ 编辑");
    updateStats();
    scheduleRender();
  });

  // URL 参数 ?demo=1 → 自动加载演示快照(无头测试/离线预览);&edit=1 → 自动进编辑模式
  const params = new URLSearchParams(location.search);
  autoEditRequested = params.get("edit") === "1";
  if (params.get("demo") === "1") {
    loadDemo();
    // &nl=1 → 自动弹出新建关卡设置(无头截图用)
    if (params.get("nl") === "1") {
      setTimeout(() => askNewLevel({ title: T("新建地图文件"), withFileName: true, defFile: "New Map", w: 30, h: 20 }), 300);
    }
    return;
  }

  // 首次访问:先选语言,选完再弹说明(两者不叠加)
  if (!window.BBTI18N.hasStoredLang()) {
    langModal.hidden = false;
  } else {
    maybeShowFirstHelp();
  }

  // 恢复上次记住的文件夹
  if (window.BBTStore.hasFSAccess()) {
    const { dir, permission } = await window.BBTStore.restoreSavedFolder();
    if (dir && permission === "granted") {
      await connectDir(dir, dir.name);
      return;
    }
    if (dir && permission === "prompt") {
      folderStatus.textContent = T("上次使用的文件夹需要重新授权");
      btnReauth.hidden = false;
    }
  }
})();

})();
