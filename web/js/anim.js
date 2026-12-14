/* BBT 动画层(P5)— 离线提取的横条贴图 + 全局时钟循环播放。
 * 职责:manifest/sheet 加载、id→帧段查询、帧下标计算、enabled(localStorage 持久化)、
 *       rAF ticker(仅 enabled 且标签页可见时运行)、订阅通知。
 * 渲染端(app.js)订阅后自行做视口裁剪决定重绘;编辑器调色板订阅后刷新图标帧位。
 * 运行时不解码 .baf:贴图由 tools/extract_baf.js 离线生成 web/res/animSprites/。
 */
(() => {
  "use strict";

  const T = (s, v) => (typeof window !== "undefined" && window.t ? window.t(s, v) : s);

  const LS_KEY = "bbt.anim";
  const SHEET_DIR = "res/animSprites/";
  const FRAME_W = 50, FRAME_H = 40;   // 与 extract 出图一致

  const anim = {
    enabled: (() => {
      try {
        // &anim=0 → 无头截图强制关(不改 localStorage)
        const q = new URLSearchParams(location.search);
        if (q.get("anim") === "0") return false;
        return localStorage.getItem(LS_KEY) !== "0";
      } catch { return true; }
    })(),
    byId: new Map(),      // id -> {id,sheet,start,frameCount,fps,loop}
    blinksById: new Map(), // P5.1 id -> {id,alt} 闪烁对(带内容物砖块 ↔ 裸内容物)
    sheets: new Map(),    // name -> {img,state}
    subs: new Set(),
    t0: performance.now(),
    ready: false,
  };

  function now() { return performance.now(); }

  /* ---------- sheet 加载 ---------- */
  function getSheet(name) {
    let s = anim.sheets.get(name);
    if (s) return s;
    s = { img: new Image(), state: "loading" };
    anim.sheets.set(name, s);
    s.img.onload = () => { s.state = "ok"; notify(); };
    s.img.onerror = () => { s.state = "fail"; notify(); };
    s.img.src = SHEET_DIR + name;
    return s;
  }
  function sheetFor(name) { return anim.sheets.get(name) || null; }

  /* ---------- manifest ---------- */
  function loadManifest() {
    fetch(SHEET_DIR + "manifest.json")
      .then(r => { if (!r.ok) throw new Error("http " + r.status); return r.json(); })
      .then(m => {
        for (const e of (m.entries || [])) {
          if (!(e.id >= 0 && e.id <= 255) || !e.sheet) continue;
          anim.byId.set(e.id, e);
          getSheet(e.sheet);
        }
        // P5.1 闪烁对(隐藏砖块:带内容物 ↔ 裸内容物,2 秒交替)
        for (const b of (m.blinks || [])) {
          if (!(b.id >= 0 && b.id <= 255) || !(b.alt >= 0 && b.alt <= 255)) continue;
          anim.blinksById.set(b.id, b);
        }
        anim.ready = true;
        notify();
        start();
      })
      .catch(err => {
        console.warn(T("[anim] manifest 加载失败(回退静态贴图):"), err);
        anim.ready = true;
        notify();
        start();
      });
  }

  /* ---------- 查询 ---------- */
  function entryFor(id) { return anim.byId.get(id) || null; }

  // P5.1 闪烁对查询(隐藏砖块:带内容物砖块 ↔ 裸内容物)
  function blinkFor(id) { return anim.blinksById.get(id) || null; }
  // 闪烁相位:0=带内容物(B 态),1=裸内容物(A 态);动画关恒 0。
  // 由全局时钟推导(无额外定时器),每 2 秒交替;渲染缓存指纹须含此相位。
  function blinkPhase(t) {
    if (!anim.enabled) return 0;
    return Math.floor(((t === undefined ? now() : t) - anim.t0) / 2000) % 2;
  }

  // 全局时钟帧下标:loop → start + (t*fps mod count);noloop → 夹在末帧
  function frameIndex(e, t) {
    const fps = e.fps > 0 ? e.fps : 30;
    const f = Math.floor(((t === undefined ? now() : t) - anim.t0) / 1000 * fps);
    const n = e.frameCount || 1, st = e.start || 0;
    if (e.loop === false) return st + Math.min(f, n - 1);
    return st + ((f % n) + n) % n;
  }

  // 当前帧的可绘制信息;sheet 未就绪返回 null(渲染端回退静态)
  function frameState(e, t) {
    const s = anim.sheets.get(e.sheet);
    if (!s || s.state !== "ok") return null;
    return { img: s.img, fi: frameIndex(e, t), w: FRAME_W, h: FRAME_H };
  }

  // 渲染缓存指纹用:enabled + manifest 条目数 + 各 sheet 就绪状态
  function fingerprint() {
    let h = anim.enabled ? 1 : 0;
    h = (h * 31 + anim.byId.size) | 0;
    for (const s of anim.sheets.values())
      h = (h * 31 + (s.state === "ok" ? 1 : s.state === "fail" ? 2 : 0)) | 0;
    return h;
  }

  /* ---------- 订阅 ---------- */
  function notify() {
    const t = now();
    for (const cb of [...anim.subs]) { try { cb(t); } catch (e) { console.error(e); } }
  }
  function subscribe(cb) {
    anim.subs.add(cb);
    return () => anim.subs.delete(cb);
  }

  /* ---------- ticker ---------- */
  let running = false;
  function tick() {
    if (!anim.enabled || document.hidden) { running = false; return; }
    notify(now());
    requestAnimationFrame(tick);
  }
  function start() {
    if (running || !anim.enabled || document.hidden) return;
    running = true;
    requestAnimationFrame(tick);
  }
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) start();
  });

  function setEnabled(on) {
    anim.enabled = !!on;
    try { localStorage.setItem(LS_KEY, anim.enabled ? "1" : "0"); } catch { /* 隐私模式等 */ }
    if (anim.enabled) start();
    notify();
  }

  window.BBTAnim = {
    get enabled() { return anim.enabled; },
    get ready() { return anim.ready; },
    entryFor, blinkFor, blinkPhase, frameIndex, frameState, sheetFor, getSheet, subscribe, setEnabled,
    fingerprint,
    FRAME_W, FRAME_H,
  };

  loadManifest();
})();