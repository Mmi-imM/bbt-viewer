/*
 * bbt-editor.js — P2 编辑器核心
 *
 * 职责:
 *   1. 分类方块调色板(8 大类 + 特殊 E6-FF,数据来自 js/blocks.js)
 *   2. 当前选中方块 / 画笔·橡皮工具 / 方向·变体切换
 *   3. TAB 吸管
 *   4. 撤销/重做(按 文件:关卡 键控的快照栈)
 *   5. 放置校验(数量上限规则,含出生笼限 1)
 *
 * 与 app.js 的约定:app.js 负责 DOM 事件(canvas 鼠标/键盘)与相机,
 * 本模块只管"选什么、怎么改、能不能改"。getLevel() 由 app 注入,
 * 返回当前关卡对象(含 grid:Uint8Array 视图)。
 */
window.BBTEditor = (() => {
  "use strict";

  const T = (s, v) => (typeof window !== "undefined" && window.t ? window.t(s, v) : s);

  const B = window.BBTBlocks;
  const NAMES = window.BBT_BLOCK_NAMES || {};
  const ANIM = window.BBTAnim;   // P5 动画层(可能未加载)

  // ---------- 状态 ----------
  let enabled = false;
  let selectedId = 7;              // 默认 Block 1
  let tool = "paint";              // "paint" | "erase"
  let curCat = B.CATEGORIES[0].key; // 当前分类页
  const undoMap = new Map();       // "fi:li" -> { stack:Uint8Array[], idx:int }
  let getLevel = () => null;       // app 注入
  let onDirty = () => {};          // app 注入(fi 参数)
  let onStatus = () => {};         // app 注入(msg)

  let dom = null;                  // { root, selLabel, undoBtn, redoBtn, gridEl }
  let statusTimer = 0;
  let onToggleSel = () => {};      // app 注入:切换选择模式
  let clickSelect = false;         // 设置:调色板「点击才选中」(默认悬停选中)

  // ---------- 校验 ----------
  function ruleFor(id) {
    return B.LIMITS.find(r => r.ids.includes(id)) || null;
  }

  // P5.1 检查点双格实体:本格=底座,上一格(行号 -1)=旗帜(派生显示,grid 恒 0)。
  // 若 (c,r) 是"旗帜格"(grid 为 0 且下一格 r+1 为检查点),返回该检查点 id,否则 0。
  function flagOwnerAt(lv, c, r) {
    if (!lv || r + 1 >= lv.h) return 0;
    if (lv.grid[r * lv.w + c] !== 0) return 0;
    const below = lv.grid[(r + 1) * lv.w + c];
    return (below === 106 || below === 107) ? below : 0;
  }

  function countIds(grid, ids) {
    const set = new Set(ids);
    let n = 0;
    for (let i = 0; i < grid.length; i++) if (set.has(grid[i])) n++;
    return n;
  }

  // ---------- 撤销/重做 ----------
  // 状态栈:stack[0] = 该关初始状态,idx 指向当前状态。
  // 笔画/单次操作提交时 push 改动后的状态并前移 idx。
  function key(fi, li) { return fi + ":" + li; }

  function stackFor(fi, li) {
    const k = key(fi, li);
    let s = undoMap.get(k);
    if (!s) { s = { stack: [], idx: -1, active: false, changed: false }; undoMap.set(k, s); }
    return s;
  }

  function ensureInit(fi, li) {
    const s = stackFor(fi, li);
    const lv = getLevel();
    if (s.idx < 0 && lv) { s.stack = [lv.grid.slice()]; s.idx = 0; }
    return s;
  }

  // 笔画开始(mousedown / Delete 单次操作前)
  function beginStroke(fi, li) {
    const s = ensureInit(fi, li);
    s.active = true;
    s.changed = false;
  }

  // 笔画提交(mouseup):有实际改动才入栈
  function endStroke(fi, li) {
    const s = stackFor(fi, li);
    if (!s.active) return;
    s.active = false;
    const lv = getLevel();
    if (!s.changed || !lv) return;
    s.changed = false;
    s.stack = s.stack.slice(0, s.idx + 1);       // 丢弃 redo 尾巴
    s.stack.push(lv.grid.slice());
    if (s.stack.length > 101) s.stack.shift();
    s.idx = s.stack.length - 1;
  }

  function undo(fi, li) {
    const lv = getLevel();
    if (!lv) return false;
    const s = ensureInit(fi, li);
    if (s.idx <= 0) return false;
    s.idx--;
    lv.grid.set(s.stack[s.idx]);
    afterMutate(fi);
    return true;
  }

  function redo(fi, li) {
    const lv = getLevel();
    if (!lv) return false;
    const s = ensureInit(fi, li);
    if (s.idx >= s.stack.length - 1) return false;
    s.idx++;
    lv.grid.set(s.stack[s.idx]);
    afterMutate(fi);
    return true;
  }

  function canUndo(fi, li) { const s = ensureInit(fi, li); return s.idx > 0; }
  function canRedo(fi, li) { const s = ensureInit(fi, li); return s.idx < s.stack.length - 1; }

  function afterMutate(fi) {
    onDirty(fi);
    refreshSelLabel();
    scheduleRenderHook();
  }

  let renderHook = () => {};
  function scheduleRenderHook() { renderHook(); }

  // ---------- 方向 / 变体 ----------
  function familyKeyOf(id) { return B.FAMILY_OF[id] || null; }

  function dirOf(id) {
    const fk = familyKeyOf(id);
    if (!fk) return null;
    const fam = B.FAMILIES[fk];
    for (const d of fam.dirOrder)
      for (let v = 0; v < fam.variantCount; v++)
        if (fam.dirBase[d] + v === id) return d;
    return null;
  }

  function variantOf(id) {
    const fk = familyKeyOf(id);
    if (!fk) return 0;
    const fam = B.FAMILIES[fk];
    for (const d of fam.dirOrder)
      for (let v = 0; v < fam.variantCount; v++)
        if (fam.dirBase[d] + v === id) return v;
    return 0;
  }

  function setDir(dir) {
    const fk = familyKeyOf(selectedId);
    if (!fk) return false;
    const fam = B.FAMILIES[fk];
    if (!(dir in fam.dirBase)) return false;
    const v = Math.min(variantOf(selectedId), fam.variantCount - 1);
    selectedId = fam.dirBase[dir] + v;
    syncCatToSelection();
    refreshPalette();
    renderHook();
    return true;
  }

  function cycleVariant(delta) {
    const fk = familyKeyOf(selectedId);
    if (!fk) return false;
    const fam = B.FAMILIES[fk];
    if (fam.variantCount < 2) return false;
    const dir = dirOf(selectedId);
    if (!dir) return false;
    const v = (variantOf(selectedId) + delta + fam.variantCount) % fam.variantCount;
    selectedId = fam.dirBase[dir] + v;
    refreshPalette();
    renderHook();
    return true;
  }

  // ---------- 放置 / 擦除 ----------
  /*
   * 在 (c,r) 放置或擦除。erase=true 擦除。
   * 笔画/单次操作须先 beginStroke(fi,li),完成后 endStroke(fi,li);
   * 未激活笔画时调用也会生效(视为单格操作并立即提交)。
   * 返回错误消息字符串;成功或无变化返回 null。
   */
  function paint(c, r, erase, _unused, fi, li) {
    const lv = getLevel();
    if (!lv) return null;
    if (c < 0 || r < 0 || c >= lv.w || r >= lv.h) return null;
    const idx = r * lv.w + c;
    const cur = lv.grid[idx];
    const s = stackFor(fi, li);

    const doChange = (newVal) => {
      const before = lv.grid.slice();           // 改动前快照(初始化用)
      lv.grid[idx] = newVal;
      if (s.active) {
        s.changed = true;
      } else {
        // 单格操作:立即提交
        if (s.idx < 0) { s.stack = [before]; s.idx = 0; }
        s.stack = s.stack.slice(0, s.idx + 1);
        s.stack.push(lv.grid.slice());
        if (s.stack.length > 101) s.stack.shift();
        s.idx = s.stack.length - 1;
      }
      afterMutate(fi);
    };

    if (erase) {
      if (cur === 0) return null;
      doChange(0);
      return null;
    }

    if (cur === selectedId) return null;

    // P5.1 检查点旗帜格规则:检查点(106/107)上一格是旗帜位(grid 恒 0),
    // 不接受任何放置;放检查点时其旗帜位(上一格)也必须为空。
    if (flagOwnerAt(lv, c, r)) return T("此格是上方检查点的旗帜位,不能放置");
    if ((selectedId === 106 || selectedId === 107) && r > 0 && lv.grid[idx - lv.w] !== 0)
      return T("检查点上一格(旗帜位)被占用");

    // 数量上限校验
    const rule = ruleFor(selectedId);
    if (rule) {
      const n = countIds(lv.grid, rule.ids);
      if (n >= rule.max) {
        return T("{rule} 已达上限 {max}(当前 {n})", { rule: T(rule.zh), max: rule.max, n });
      }
    }

    doChange(selectedId);
    return null;
  }

  // ---------- 吸管 ----------
  function eyedrop(id) {
    if (id == null || id < 0 || id > 0xff) return;
    selectedId = id;
    syncCatToSelection();
    setTool("paint");
    refreshPalette();
    renderHook();
    const nm = NAMES[id] || `ID ${id}`;
    status(T("已吸取:{name}(0x{hex})", { name: nm, hex: id.toString(16).toUpperCase().padStart(2, "0") }));
  }

  // ---------- P5.2 分类/方块循环(Z/C 切分类,A/D 切当前分类内方块) ----------
  function cycleCategory(delta) {
    const keys = B.CATEGORIES.map(c => c.key);
    const i = keys.indexOf(curCat);
    curCat = keys[(((i < 0 ? 0 : i) + delta) % keys.length + keys.length) % keys.length];
    refreshPalette();
    renderHook();
    return true;
  }

  function cycleSelection(delta) {
    const ids = catIds(curCat);
    if (!ids || !ids.length) return false;
    // P5.3 同贴图组(71-75 等)只保留首个:循环时跳过 CYCLE_SKIP 中的 ID
    const skip = new Set(B.CYCLE_SKIP || []);
    const n = ids.length;
    let i = ids.indexOf(selectedId);
    if (i < 0) i = 0;
    for (let step = 1; step <= n; step++) {
      const j = ((i + delta * step) % n + n) % n;
      if (!skip.has(ids[j])) { selectedId = ids[j]; break; }
    }
    refreshPalette();
    renderHook();
    return true;
  }

  function syncCatToSelection() {
    if (selectedId >= 230) return;            // 特殊 E6-FF 无页签,保持当前页
    const cat = B.CATEGORY_OF[selectedId];
    if (cat) curCat = cat;
  }

  // ---------- 工具切换 ----------
  function setTool(t) {
    tool = (t === "erase") ? "erase" : "paint";
    if (dom) {
      dom.paintBtn.classList.toggle("active", tool === "paint");
      dom.eraseBtn.classList.toggle("active", tool === "erase");
      dom.root.classList.toggle("erasing", tool === "erase");
    }
  }

  // ---------- 调色板 DOM ----------
  function spriteSrc(id) {
    // 有游戏内立体贴图的方块(冰/岩浆/炸弹/王座/史莱姆/云)优先用立体图
    const p3 = window.BBT_SPRITE3D && window.BBT_SPRITE3D[id];
    if (p3) return p3;
    return "res/blockSprites/" + id.toString(16).toUpperCase().padStart(2, "0") + ".png";
  }

  // ---------- P5 动画图标 ----------
  // 动态方块的芯片用横条图取帧(CSS 背景定位),随全局时钟逐帧更新;
  // sheet 未就绪/加载失败 → 回退静态贴图。开关或加载状态变化时整网格重建。
  let animChipEls = [];            // [{el, e, dead}]
  let animPalKey = "";

  function animChipBox(id) {
    const e = ANIM.entryFor(id);
    if (!e) return null;
    ANIM.getSheet(e.sheet);        // 确保横条图在加载
    const box = document.createElement("div");
    box.className = "animbox";
    const fr = document.createElement("div");
    fr.className = "animframe";
    box.appendChild(fr);
    const rec = { el: fr, e, dead: false };
    animChipEls.push(rec);
    updateAnimChip(rec);
    return box;
  }

  function updateAnimChip(rec) {
    if (rec.dead) return;
    const s = ANIM.sheetFor(rec.e.sheet);
    if (!s || s.state === "fail") {
      const img = document.createElement("img");   // 回退静态
      img.src = spriteSrc(rec.e.id);
      img.alt = "";
      rec.el.replaceWith(img);
      rec.dead = true;
      return;
    }
    rec.el.style.backgroundImage = 'url("res/animSprites/' + rec.e.sheet + '")';
    if (s.state !== "ok") return;
    const fs = ANIM.frameState(rec.e);
    if (!fs) return;
    // 横条 50x40 按 0.8 缩到 40x32,横定位 -帧序*40px,垂直居中
    rec.el.style.backgroundSize = (rec.e.frameCount * 40) + "px 32px";
    rec.el.style.backgroundPosition = (-fs.fi * 40) + "px center";
  }

  // ---------- P5.1 闪烁芯片 ----------
  // 隐藏砖块(29-32)芯片与地图同步:每 2 秒在"带内容物砖块 ↔ 裸内容物"间交替;
  // 动画关 → blinkPhase 恒 0 → 恒带内容物态。
  let blinkChipEls = [];          // [{el, id, alt}]
  function updateBlinkChips() {
    if (!ANIM || !ANIM.blinkPhase || !blinkChipEls.length) return;
    const ph = ANIM.blinkPhase();
    for (const rec of blinkChipEls) {
      if (rec.el.dataset.phase === String(ph)) continue;   // 相位去抖
      rec.el.dataset.phase = String(ph);
      rec.el.src = spriteSrc(ph === 1 ? rec.alt : rec.id);
    }
  }

  if (ANIM) ANIM.subscribe(() => {
    const key = String(ANIM.fingerprint());
    if (key !== animPalKey) {          // 开关/manifest/sheet 就绪状态变化 → 重建网格
      animPalKey = key;
      if (dom && !dom.root.hidden) refreshPalette();
    }
    for (const rec of animChipEls) updateAnimChip(rec);
    updateBlinkChips();
  });

  function catLabel(key) {
    if (key === "special") return { zh: T("特殊 E6–FF") };
    const c = B.CATEGORIES.find(x => x.key === key);
    return c ? { ...c, zh: T(c.zh) } : { zh: key };
  }

  function catIds(key) {
    return key === "special" ? B.SPECIAL : (B.CATEGORIES.find(c => c.key === key) || { ids: [] }).ids;
  }

  function buildPalette(root) {
    root.innerHTML = "";
    dom = { root };

    // 工具行
    const tools = document.createElement("div");
    tools.className = "pal-tools";

    dom.paintBtn = document.createElement("button");
    dom.paintBtn.textContent = T("🖌 画笔");
    dom.paintBtn.title = T("左键放置选中方块(快捷键 B 切换橡皮)");
    dom.paintBtn.addEventListener("click", () => setTool("paint"));

    dom.eraseBtn = document.createElement("button");
    dom.eraseBtn.textContent = T("🧽 橡皮");
    dom.eraseBtn.title = T("左键擦除(快捷键 B 切换;右键随时擦除)");
    dom.eraseBtn.addEventListener("click", () => setTool("erase"));

    dom.selBtn = document.createElement("button");
    dom.selBtn.textContent = T("⬚ 选择");
    dom.selBtn.title = T("选择模式(快捷键 T):点击单选 / 拖拽框选,Ctrl+C 复制,Ctrl+X 剪切,Ctrl+V 粘贴");
    dom.selBtn.addEventListener("click", () => { if (onToggleSel) onToggleSel(); });

    tools.append(dom.paintBtn, dom.eraseBtn, dom.selBtn);

    const sep = document.createElement("span");
    sep.className = "pal-sep";
    tools.appendChild(sep);

    dom.undoBtn = document.createElement("button");
    dom.undoBtn.textContent = T("↩ 撤销");
    dom.undoBtn.title = "Ctrl+Z";
    dom.undoBtn.addEventListener("click", () => {
      if (window.BBTAppState && window.BBTAppState.undoCurrent()) refreshPalette();
    });
    dom.redoBtn = document.createElement("button");
    dom.redoBtn.textContent = T("↪ 重做");
    dom.redoBtn.title = "Ctrl+Y";
    dom.redoBtn.addEventListener("click", () => {
      if (window.BBTAppState && window.BBTAppState.redoCurrent()) refreshPalette();
    });
    tools.append(dom.undoBtn, dom.redoBtn);

    dom.selLabel = document.createElement("span");
    dom.selLabel.className = "pal-sel";
    tools.appendChild(dom.selLabel);

    dom.status = document.createElement("span");
    dom.status.className = "pal-status";
    tools.appendChild(dom.status);

    root.appendChild(tools);

    // 分类页签(悬停即切换页)
    const tabs = document.createElement("div");
    tabs.className = "pal-tabs";
    const allCats = B.CATEGORIES.map(c => c.key);
    for (const ck of allCats) {
      const t = document.createElement("button");
      t.className = "pal-tab";
      t.dataset.cat = ck;
      t.textContent = catLabel(ck).zh;
      if (!clickSelect) {
        t.addEventListener("mouseenter", () => {
          if (curCat !== ck) { curCat = ck; refreshPalette(); }
        });
      }
      t.addEventListener("click", () => { curCat = ck; refreshPalette(); });
      tabs.appendChild(t);
    }
    root.appendChild(tabs);

    // 方块格子
    dom.gridEl = document.createElement("div");
    dom.gridEl.className = "pal-grid";
    root.appendChild(dom.gridEl);

    setTool(tool);
    refreshPalette();
  }

  function refreshPalette() {
    if (!dom) return;
    // 页签高亮
    dom.root.querySelectorAll(".pal-tab").forEach(t =>
      t.classList.toggle("active", t.dataset.cat === curCat));
    // 方块
    dom.gridEl.innerHTML = "";
    animChipEls = [];
    blinkChipEls = [];
    const useAnim = !!(ANIM && ANIM.enabled && ANIM.ready);
    for (const id of catIds(curCat)) {
      const chip = document.createElement("button");
      chip.className = "chip" + (id === selectedId ? " selected" : "");
      chip.dataset.id = id;
      chip.title = `${NAMES[id] || "?"} — 0x${id.toString(16).toUpperCase().padStart(2, "0")}`;
      const animBox = useAnim ? animChipBox(id) : null;
      if (animBox) {
        chip.appendChild(animBox);
      } else {
        const img = document.createElement("img");
        img.src = spriteSrc(id);
        img.alt = "";
        // P5.1 闪烁芯片:与地图同步,2 秒交替显示裸内容物
        const bl = ANIM && ANIM.blinkFor ? ANIM.blinkFor(id) : null;
        if (bl) {
          img.dataset.phase = "0";
          blinkChipEls.push({ el: img, id, alt: bl.alt });
          chip.title += T(" (与{name}每 2 秒交替显示)", { name: NAMES[bl.alt] || bl.alt });
        }
        chip.appendChild(img);
      }
      if (id >= 230) {
        const tag = document.createElement("span");
        tag.className = "chip-tag";
        tag.textContent = id.toString(16).toUpperCase();
        chip.appendChild(tag);
      }
      // 悬停即选中(不重建网格,只换高亮;同步刷新地图虚影);
      // 设置里勾选「点击才选中」后,悬停不改变选中,只有点击生效
      if (!clickSelect) {
        chip.addEventListener("mouseenter", () => {
          if (selectedId === id) return;
          selectedId = id;
          dom.gridEl.querySelectorAll(".chip").forEach(ch =>
            ch.classList.toggle("selected", +ch.dataset.id === selectedId));
          refreshSelLabel();
          renderHook();
        });
      }
      chip.addEventListener("click", () => {
        selectedId = id;
        setTool("paint");
        refreshPalette();
      });
      dom.gridEl.appendChild(chip);
    }
    refreshSelLabel();
  }

  function refreshSelLabel() {
    if (!dom) return;
    const nm = NAMES[selectedId] || "?";
    const fam = familyKeyOf(selectedId);
    let extra = "";
    if (fam) {
      const famZh = { spike: T("尖刺"), fan: T("风扇"), rail: T("轨道"), teleporter: T("传送门"),
        laserSrc: T("激光源"), laserSeg: T("激光段"), woodTrans: T("木质过渡块"), sign: T("指示牌"),
        conveyor: T("传送带"), lightPlat: T("蓝光板"), saw: T("锯"), spring: T("弹射板") }[fam] || fam;
      const d = dirOf(selectedId);
      extra = " · " + famZh +
        (d ? "(" + T(B.DIR_ZH[d] || d) + ")" : "") +
        (B.FAMILIES[fam].variantCount > 1 ? T(" · E/Q 换变体") : "");
    }
    dom.selLabel.textContent = T("选中:{name}{extra}", { name: nm, extra });
    if (dom.undoBtn) dom.undoBtn.disabled = true;   // app 注入的 canUndo 状态由 updateUndoButtons 处理
  }

  function setSelModeUI(on) {
    if (dom && dom.selBtn) dom.selBtn.classList.toggle("active", !!on);
  }

  function updateUndoButtons(fi, li) {
    if (!dom) return;
    dom.undoBtn.disabled = !canUndo(fi, li);
    dom.redoBtn.disabled = !canRedo(fi, li);
  }

  function status(msg) {
    if (!dom) { onStatus(msg); return; }
    dom.status.textContent = msg;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { if (dom) dom.status.textContent = ""; }, 3500);
  }

  // ---------- 对外 ----------
  function setEnabled(on) {
    enabled = !!on;
    if (!enabled) setTool("paint");
    else if (dom) {
      // P5:进编辑模式时重建一次调色板——manifest/sheet 可能在调色板隐藏期间
      // 就绪(那几次 notify 被 hidden 挡掉),此处补刷并同步动画指纹基线。
      animPalKey = ANIM ? String(ANIM.fingerprint()) : "";
      refreshPalette();
    }
    return enabled;
  }

  function clearUndo() { undoMap.clear(); }

  // 设置:调色板点击选中(默认悬停选中);切换后立即重建调色板
  function setClickSelect(on) {
    clickSelect = !!on;
    if (dom && dom.root) { buildPalette(dom.root); }
  }

  // 语言切换后重建调色板(分类名/按钮文字)
  function refreshLang() {
    if (dom && dom.root) buildPalette(dom.root);
  }

  return {
    buildPalette, setEnabled, clearUndo, setClickSelect, refreshLang,
    get enabled() { return enabled; },
    get selectedId() { return selectedId; },
    get tool() { return tool; },
    setTool, setDir, cycleVariant, cycleCategory, cycleSelection, eyedrop, paint, flagOwnerAt,
    beginStroke, endStroke, setSelModeUI,
    undo, redo, canUndo, canRedo,
    status, updateUndoButtons, refreshPalette,
    bind(getLevelFn, hooks) {
      getLevel = getLevelFn;
      if (hooks) {
        if (hooks.onDirty) onDirty = hooks.onDirty;
        if (hooks.onStatus) onStatus = hooks.onStatus;
        if (hooks.onRender) renderHook = hooks.onRender;
        if (hooks.onToggleSel) onToggleSel = hooks.onToggleSel;
      }
    },
  };
})();
