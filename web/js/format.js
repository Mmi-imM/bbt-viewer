/*
 * bbt-format.js — BattleBlock Theater 自制地图文件格式库(唯一真相源)
 * UMD:Node(require)与浏览器(window.BBTFormat)通用。
 *
 * 文件结构(详见 docs/plans/2026-12-13-bbt-editor-design.md):
 *   0x03             关卡数量(1-15)
 *   0x08-0x0B        未知校验(非 CRC32;原样保留,不重算)
 *   0x10-0x13        魔数 8B AF B9 0D(个别文件已损坏;原样保留)
 *   0x14-0x17        未知(常见 01 00 10 01;原样保留)
 *   0x18-0x217        16 个名字槽 × 32 字节 UTF-16LE(≤15 字符 + 终止符)
 *                     槽 0 = 文件/组合名,槽 1-15 = 关卡名(游戏内显示名)
 *   0x218 + n*0x7D4  15 个关卡槽位 × 2004 字节:
 *                     +0 size(=16+w*h) +4 00 +5 w +6 h
 *                     +7..19 参数 13 字节(见 PARAM_FIELDS,对照 JoshuaBragg 编辑器)
 *                     +20.. grid(w*h) 行主序
 *                     网格后至槽尾:附加数据/填充(相对网格末尾保留)
 *   0x7784-0x8B10    全零尾部
 *
 * 特殊编码:normal map_ 等文件以十六进制文本存储
 *   (小写 hex,2 字节一组 4 字符,每行 8 组空格分隔,"\n" 行尾)。
 *   解析自动解码;回写按原编码输出。
 *
 * 回写策略:最小差异 —— 只重写名字槽/关卡槽/数量字节,其余原样。
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.BBTFormat = factory();
})(typeof self !== "undefined" ? self : globalThis, function () {
  "use strict";

  const T = (s, v) => (typeof window !== "undefined" && window.t ? window.t(s, v) : s);

  // ---------- 常量 ----------
  const HEADER_LEN = 0x218;          // 槽区起始
  const SLOT = 0x7d4;                // 每槽 2004 字节
  const SLOT_COUNT = 15;
  const NAME_SLOT_SIZE = 32;         // 每名字槽字节数
  const NAME_MAX_CHARS = 15;         // 名字最大字符数
  const NAME_AREA_SLOTS = 16;        // 16 个名字槽(1 文件名 + 15 关卡名)
  const CONTENT_SIZE = HEADER_LEN + SLOT_COUNT * SLOT; // 0x7784
  const FILE_SIZE = 0x8b10;          // 35600(含全零尾部)
  const MIN_W = 15, MAX_W = 40, MIN_H = 10, MAX_H = 30;
  const MAGIC = [0x8b, 0xaf, 0xb9, 0x0d];

  // 槽内 +7..+19 的 13 字节参数(对照 JoshuaBragg BattleBlockCustom Window.cs,MIT):
  //   其每关头部 [1]w [2]h [3]gameMode [4]blockStyle [5]sky [6]bgStyle [7]specFG
  //   [8]specBG [9]blk1 [10]blk2 [11]water [12]plant [13]? [14]timeLimit [15]?
  //   取值范围来自其 textboxValidate 调用。
  //   注意:+7(gameMode)语义待 P0 游戏内确认(存档中仅个别文件为 7);
  //   +18=限时已被数据证实(60 为常见默认值,+19 恒 0)。
  const PARAM_FIELDS = [
    { name: "gameMode", max: 8 },        // +7  游戏模式 0-8(语义待确认)
    { name: "blockStyle", max: 16 },     // +8  方块样式
    { name: "skyColour", max: 29 },      // +9  天空颜色
    { name: "bgStyle", max: 22 },        // +10 背景样式
    { name: "specialFG", max: 44 },      // +11 特殊前景
    { name: "specialBG", max: 43 },      // +12 特殊背景
    { name: "block1Colour", max: 33 },   // +13 方块颜色 1
    { name: "block2Colour", max: 33 },   // +14 方块颜色 2
    { name: "waterColour", max: 33 },    // +15 水颜色
    { name: "plantColour", max: 33 },    // +16 植物颜色
    { name: "reserved17", max: 255 },    // +17 未知(存档中恒 0)
    { name: "timeLimit", max: 255 },     // +18 限时(秒;60=常见默认,254/255 疑为无限制)
    { name: "reserved19", max: 255 },    // +19 未知(存档中恒 0)
  ];

  // ---------- 编码转换 ----------
  function looksHexText(bytes) {
    if (bytes.length < 2 * HEADER_LEN) return false;
    for (let i = 0; i < bytes.length; i++) {
      const c = bytes[i];
      const ok = (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x46) ||
        (c >= 0x61 && c <= 0x66) || c === 0x20 || c === 0x0a || c === 0x0d;
      if (!ok) return false;
    }
    return true;
  }

  function hexToBytes(text) {
    const clean = text.replace(/[\s]+/g, "");
    if (clean.length % 2 !== 0 || clean.length === 0) return null;
    const out = new Uint8Array(clean.length / 2);
    for (let i = 0; i < out.length; i++) {
      const v = parseInt(clean.substr(i * 2, 2), 16);
      if (Number.isNaN(v)) return null;
      out[i] = v;
    }
    return out;
  }

  // 小写 hex,2 字节一组(4 字符),每行 8 组,空格分隔,"\n" 行尾
  function encodeHexText(bytes) {
    const groups = [];
    for (let i = 0; i < bytes.length; i += 2) {
      groups.push(((bytes[i] << 8) | (i + 1 < bytes.length ? bytes[i + 1] : 0))
        .toString(16).padStart(4, "0"));
    }
    const lines = [];
    for (let i = 0; i < groups.length; i += 8) lines.push(groups.slice(i, i + 8).join(" "));
    return new TextEncoder().encode(lines.join("\n") + "\n");
  }

  // ---------- 名字槽 ----------
  function readNameAt(d, off) {
    const units = [];
    for (let i = 0; i < NAME_SLOT_SIZE - 2; i += 2) {
      const u = d[off + i] | (d[off + i + 1] << 8);
      if (u === 0) break;
      units.push(u);
    }
    let s = "";
    for (const u of units) s += String.fromCharCode(u); // BMP only
    return s;
  }

  function writeNameAt(d, off, s) {
    for (let i = 0; i < NAME_SLOT_SIZE; i++) d[off + i] = 0;
    if (!s) return;
    // 截断到 15 个 UTF-16 码元(BBT 仅 BMP 字符)
    let out = "";
    for (const ch of String(s)) {
      if (out.length >= NAME_MAX_CHARS) break;
      out += ch;
    }
    for (let i = 0; i < out.length; i++) {
      const u = out.charCodeAt(i);
      d[off + i * 2] = u & 0xff;
      d[off + i * 2 + 1] = (u >> 8) & 0xff;
    }
  }

  // ---------- 解析 ----------
  function parse(input) {
    let bytes;
    if (input instanceof Uint8Array) bytes = input;
    else if (ArrayBuffer.isView(input)) bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    else bytes = new Uint8Array(input);

    const warnings = [];
    let raw = bytes;
    let encoding = "binary";

    if (looksHexText(bytes)) {
      const txt = new TextDecoder("latin1").decode(bytes);
      const dec = hexToBytes(txt);
      if (dec && dec.length >= CONTENT_SIZE) {
        raw = dec;
        encoding = "hex-text";
        warnings.push(T("文件以十六进制文本存储,回写将保持该编码"));
      }
    }

    if (raw.length < HEADER_LEN + SLOT) {
      return { ok: false, error: T("文件过小({n} 字节),不是地图文件", { n: raw.length }), encoding, warnings };
    }

    const levelCountByte = raw[3];
    const fileName = readNameAt(raw, 0x18);
    const names = [];
    for (let i = 0; i < NAME_AREA_SLOTS; i++) names.push(readNameAt(raw, 0x18 + i * NAME_SLOT_SIZE));

    const levels = [];
    for (let n = 0; n < SLOT_COUNT; n++) {
      const off = HEADER_LEN + n * SLOT;
      const size = raw[off] | (raw[off + 1] << 8) | (raw[off + 2] << 16) | (raw[off + 3] << 24);
      const w = raw[off + 5], h = raw[off + 6];
      const valid = w >= 1 && h >= 1 && w * h + 16 === size && 20 + w * h <= SLOT;
      if (!valid) {
        levels.push({ used: false, index: n, offset: off });
        continue;
      }
      // 关卡数量字节有效时,超出数量的槽视为未使用
      const withinCount = (levelCountByte >= 1 && levelCountByte <= SLOT_COUNT)
        ? n < levelCountByte : true;
      const params = Array.from(raw.subarray(off + 7, off + 20));
      const grid = new Uint8Array(raw.subarray(off + 20, off + 20 + w * h));
      const tailEnd = Math.min(off + SLOT, raw.length);
      const tail = new Uint8Array(raw.subarray(off + 20 + w * h, tailEnd));
      levels.push({
        used: withinCount, wasUsed: withinCount,
        index: n, offset: off, w, h, params, grid, tail,
      });
    }

    const usedCount = levels.filter(l => l.used).length;
    if ((levelCountByte < 1 || levelCountByte > SLOT_COUNT) && usedCount > 0) {
      warnings.push(T("关卡数量字节异常({byte}),按槽位结构推断为 {n}", { byte: levelCountByte, n: usedCount }));
    } else if (levelCountByte !== usedCount && usedCount > 0) {
      warnings.push(T("关卡数量字节({byte})与有效槽位({n})不一致", { byte: levelCountByte, n: usedCount }));
    }

    return {
      ok: true, encoding, raw, fileName, names, levels, warnings,
      get levelCount() { return this.levels.filter(l => l.used).length; },
    };
  }

  // ---------- 序列化(最小差异) ----------
  function serialize(model) {
    const raw = new Uint8Array(model.raw); // 拷贝,不改原模型

    // 关卡数量字节
    const usedCount = model.levels.filter(l => l.used).length;
    raw[3] = usedCount;

    // 名字槽(16 个全部重写;读/写无损保证往返一致)
    // 槽 0 = 文件/组合名:若模型带 fileName 则以其为准
    const names = model.names.slice();
    if (model.fileName != null) names[0] = model.fileName;
    for (let i = 0; i < NAME_AREA_SLOTS; i++) {
      writeNameAt(raw, 0x18 + i * NAME_SLOT_SIZE, names[i] || "");
    }

    // 关卡槽
    for (const lv of model.levels) {
      const off = lv.offset;
      if (lv.used) {
        const size = 16 + lv.w * lv.h;
        raw[off] = size & 0xff;
        raw[off + 1] = (size >> 8) & 0xff;
        raw[off + 2] = (size >> 16) & 0xff;
        raw[off + 3] = (size >>> 24) & 0xff;
        raw[off + 4] = 0;
        raw[off + 5] = lv.w;
        raw[off + 6] = lv.h;
        for (let i = 0; i < 13; i++) raw[off + 7 + i] = lv.params[i] & 0xff;
        raw.set(lv.grid, off + 20);
        raw.set(lv.tail && lv.tail.length ? lv.tail : new Uint8Array(0), off + 20 + lv.w * lv.h);
      } else if (lv.wasUsed) {
        // 被删除的关卡:槽位清零(size=0 → 解析时视为无效)
        for (let i = 0; i < SLOT; i++) raw[off + i] = 0;
      }
      // 原本就未使用的槽:原样保留
    }
    return raw;
  }

  // 输出文件内容字节(按原编码)
  function toFileBytes(model) {
    const raw = serialize(model);
    return model.encoding === "hex-text" ? encodeHexText(raw) : raw;
  }

  // ---------- 新建文件 ----------
  /*
   * 在网格最外层放一圈方块(游戏要求:无方块封边的空地图不会出现在关卡列表)。
   * borderId:方块 ID,默认 7(Block 1,基础方块);border=false 可关闭。
   */
  function fillBorder(grid, w, h, borderId) {
    const B = borderId == null ? 7 : (borderId & 0xff);
    for (let x = 0; x < w; x++) { grid[x] = B; grid[(h - 1) * w + x] = B; }
    for (let y = 0; y < h; y++) { grid[y * w] = B; grid[y * w + w - 1] = B; }
  }

  // templateBytes: 模板文件(取其头部未知字段);缺省用内置模板
  function createNewFile(opts) {
    const o = opts || {};
    const fileName = o.fileName || "New Level";
    const w = o.w || MIN_W, h = o.h || MIN_H;
    if (w < MIN_W || w > MAX_W || h < MIN_H || h > MAX_H) {
      throw new Error(T("尺寸越界:{w}x{h}(范围 {minW}x{minH}-{maxW}x{maxH})", {
        w, h, minW: MIN_W, minH: MIN_H, maxW: MAX_W, maxH: MAX_H,
      }));
    }
    const raw = new Uint8Array(FILE_SIZE);
    raw[0] = 1;
    raw[3] = 1;
    raw.set(MAGIC, 0x10);
    raw[0x14] = 0x01; raw[0x15] = 0x00; raw[0x16] = 0x10; raw[0x17] = 0x01;
    writeNameAt(raw, 0x18, fileName);
    writeNameAt(raw, 0x18 + NAME_SLOT_SIZE, "1");
    // 第一个关卡槽:空地图
    const off = HEADER_LEN;
    const size = 16 + w * h;
    raw[off] = size & 0xff; raw[off + 1] = (size >> 8) & 0xff;
    raw[off + 2] = (size >> 16) & 0xff; raw[off + 3] = (size >>> 24) & 0xff;
    raw[off + 5] = w; raw[off + 6] = h;
    // params/grid/tail 由 parse 填充(全零);设置合理默认参数
    const model = parse(raw);
    if (!model.ok) throw new Error(T("新建文件模板解析失败"));
    model.names[0] = fileName;
    model.names[1] = "1";
    model.levels[0].w = w; model.levels[0].h = h;
    model.levels[0].params[PARAM_FIELDS.findIndex(f => f.name === "timeLimit")] = 60;
    if (o.border !== false) fillBorder(model.levels[0].grid, w, h, o.borderId);
    return toFileBytes(model);
  }

  // ---------- 关卡管理(P3) ----------
  /*
   * 新增一个关卡:取第一个未使用槽位,默认 30x20、timeLimit=60。
   * 返回新关卡对象;已满 15 关或无空槽返回 null。
   */
  function addLevel(model, opts) {
    const o = opts || {};
    if (model.levels.filter(l => l.used).length >= SLOT_COUNT) return null;
    const slot = model.levels.find(l => !l.used);
    if (!slot) return null;
    const w = Math.max(MIN_W, Math.min(MAX_W, o.w || 30));
    const h = Math.max(MIN_H, Math.min(MAX_H, o.h || 20));
    slot.used = true;
    slot.w = w; slot.h = h;
    slot.grid = new Uint8Array(w * h);
    slot.tail = new Uint8Array(0);
    slot.params = new Array(13).fill(0);
    slot.params[11] = 60;                       // timeLimit 默认 60(存档最常见)
    if (o.border !== false) fillBorder(slot.grid, w, h, o.borderId);
    if (o.name != null) model.names[slot.index + 1] = String(o.name).slice(0, NAME_MAX_CHARS);
    return slot;
  }

  /*
   * 删除一个关卡:置 used=false(serialize 会把整槽清零),名字槽清空。
   * 原本未使用的槽返回 false。
   */
  function removeLevel(model, slot) {
    if (!slot || !slot.used) return false;
    slot.used = false;
    model.names[slot.index + 1] = "";
    return true;
  }

  // 关卡名(名字槽 index+1)读写
  function getLevelName(model, slot) { return model.names[slot.index + 1] || ""; }
  function setLevelName(model, slot, name) {
    model.names[slot.index + 1] = String(name || "").slice(0, NAME_MAX_CHARS);
  }

  // 槽位角色提示(游戏结构:10-11 Boss 限时、12-14 限时、15 隐藏;index 从 0 起)
  function slotRole(index) {
    if (index === 9 || index === 10) return T("Boss(限时)");
    if (index >= 11 && index <= 13) return T("限时");
    if (index === 14) return T("隐藏");
    return "";
  }

  // ---------- 基础校验(P2 扩展完整规则表) ----------
  function validateLevel(lv) {
    const errs = [];
    if (lv.w < MIN_W || lv.w > MAX_W) errs.push(T("宽度 {w} 越界({minW}-{maxW})", { w: lv.w, minW: MIN_W, maxW: MAX_W }));
    if (lv.h < MIN_H || lv.h > MAX_H) errs.push(T("高度 {h} 越界({minH}-{maxH})", { h: lv.h, minH: MIN_H, maxH: MAX_H }));
    if (!lv.grid || lv.grid.length !== lv.w * lv.h) errs.push(T("网格长度不匹配"));
    if (lv.params) {
      for (let i = 0; i < PARAM_FIELDS.length; i++) {
        const f = PARAM_FIELDS[i], v = lv.params[i];
        if (v > f.max) errs.push(T("{field}={value} 越界(0-{max})", { field: f.name, value: v, max: f.max }));
      }
    }
    return errs;
  }

  return {
    parse, serialize, toFileBytes, createNewFile, validateLevel,
    addLevel, removeLevel, getLevelName, setLevelName, slotRole, fillBorder,
    encodeHexText, hexToBytes, looksHexText, readNameAt, writeNameAt,
    HEADER_LEN, SLOT, SLOT_COUNT, NAME_SLOT_SIZE, NAME_MAX_CHARS,
    CONTENT_SIZE, FILE_SIZE, MIN_W, MAX_W, MIN_H, MAX_H, MAGIC, PARAM_FIELDS,
  };
});
