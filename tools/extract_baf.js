#!/usr/bin/env node
/*
 * extract_baf.js — P5 离线提取工具(Node,一次性离线;浏览器运行时不依赖)
 *
 * 子命令:
 *   match  [--only A,B,C]  块 ID ↔ .baf 像素匹配 → tools/out/anim_match_report.json
 *   extract                 按 tools/anim_map.json(人工固化)出图:
 *                           web/res/animSprites/<BafName>.png(横条,50x40/帧)+ manifest.json
 *                           (entries 透传 over 叠层标志;blinks 段写入 manifest;清理孤儿横条图)
 *   statics                 P5.1:FanBlock.baf 帧 3(完整风扇面)按方向旋出静态贴图,
 *                           覆写 web/res/blockSprites/27-2E.png(风扇 39-46 去动画)
 *   test                    decodePng 自检(257 张贴图解码 + 重编码往返)
 *
 * 匹配原理:
 *   游戏帧 128x128(内容铺满)→ 面积平均预乘缩小到 50x40(与静态贴图/CELL 40x32 同 1.25:1)
 *   → 合成到中性灰 → 10x8 均值签名粗筛 → 候选对全分辨率 SAD + alpha IoU 复核。
 *   透明贴图(00 空块、E6-FF 占位)标记 noArt,结果仅供参考。
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { readBaf, decodeDds, encodePng, decodePng } = require("./baf.js");
const {
  SPRITE_W, SPRITE_H,
  downscale, composite, signature, sadNorm, maskedSad, alphaIou,
} = require("./extract_baf_lib.js");

const GAME_DIR = "E:/SteamLibrary/steamapps/common/BattleBlock Theater/GameData/AnimFiles";
const ROOT = path.resolve(__dirname, "..");
const SPRITE_DIR = path.join(ROOT, "web/res/blockSprites");
const ANIM_DIR = path.join(ROOT, "web/res/animSprites");
const OUT_DIR = path.join(__dirname, "out");
const REPORT = path.join(OUT_DIR, "anim_match_report.json");
const ANIM_MAP = path.join(__dirname, "anim_map.json");

const MATCH_MAX_FRAMES = 48;   // 每个 .baf 最多均匀抽样多少帧参与匹配

/* ---------- 资源加载 ---------- */

function loadSprites() {
  const files = fs.readdirSync(SPRITE_DIR).filter(f => f.endsWith(".png") && f !== "NOTEXTURE.png").sort();
  const list = [];
  for (const f of files) {
    const { width, height, rgba } = decodePng(fs.readFileSync(path.join(SPRITE_DIR, f)));
    if (width !== SPRITE_W || height !== SPRITE_H) throw new Error(f + " 尺寸 " + width + "x" + height);
    let opaque = 0;
    for (let i = 3; i < rgba.length; i += 4) if (rgba[i] > 0) { opaque++; break; }
    list.push({ id: parseInt(f.slice(0, 2), 16), name: f, rgba, comp: composite(rgba), sig: null, noArt: opaque === 0 });
  }
  for (const s of list) s.sig = signature(s.comp);
  return list;
}

function bafFrameSampler(header, maxFrames) {
  // 均匀抽样帧下标(含首尾)
  const fc = header.frameCount;
  const k = Math.min(fc, maxFrames);
  const idx = [];
  for (let i = 0; i < k; i++) idx.push(fc === 1 ? 0 : Math.round(i * (fc - 1) / (k - 1)));
  return [...new Set(idx)];
}

function readSidecarClips(bafName) {
  const p = path.join(GAME_DIR, bafName.replace(/\.baf$/, ".txt"));
  if (!fs.existsSync(p)) return [];
  return fs.readFileSync(p, "utf8").split(/\r?\n/)
    .map(l => l.trim()).filter(Boolean);
}

// 解码一个 .baf 的抽样帧 → [{ frame, rgba50 }] 或抛错
function decodeSampledFrames(fileBytes, maxFrames) {
  const { header, ddsBuffers } = readBaf(fileBytes);
  const frames = [];
  for (const fi of bafFrameSampler(header, maxFrames)) {
    try {
      const dec = decodeDds(ddsBuffers[fi]);
      frames.push({
        frame: fi,
        width: dec.width, height: dec.height,
        rgba50: downscale(dec.rgba, dec.width, dec.height, SPRITE_W, SPRITE_H),
      });
    } catch (e) { /* 单帧解码失败跳过 */ }
  }
  return { header, frames };
}

/* ---------- match ---------- */

function cmdMatch(only) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const sprites = loadSprites();
  const artSprites = sprites.filter(s => !s.noArt);
  console.log("静态贴图:" + sprites.length + " 张(有内容 " + artSprites.length + ")");

  let bafs = fs.readdirSync(GAME_DIR).filter(f => f.endsWith(".baf")).sort();
  if (only) {
    const set = new Set(only.split(",").map(s => s.trim()));
    bafs = bafs.filter(b => set.has(b) || set.has(b.replace(/\.baf$/, "")));
  }
  console.log("待匹配 .baf:" + bafs.length + " 个");

  // 阶段 1:签名粗筛(每 baf 抽样帧 × 每有内容贴图)
  const pairs = []; // { sprite, baf, frame, sigScore, comp50 }
  const bafInfo = {};
  const t0 = Date.now();
  for (const b of bafs) {
    try {
      const { header, frames } = decodeSampledFrames(fs.readFileSync(path.join(GAME_DIR, b)), MATCH_MAX_FRAMES);
      bafInfo[b] = {
        frameCount: header.frameCount, fps: header.fps,
        clips: readSidecarClips(b), sampled: frames.length,
      };
      for (const fr of frames) {
        const comp = composite(fr.rgba50);
        const sig = signature(comp);
        for (const s of artSprites) {
          pairs.push({ sprite: s, baf: b, frame: fr.frame, sigScore: sadNorm(sig, s.sig), comp, rgba50: fr.rgba50 });
        }
      }
    } catch (e) {
      bafInfo[b] = { error: String(e.message || e) };
    }
    process.stdout.write(".");
  }
  console.log(" 阶段1完成:" + pairs.length + " 对,耗时 " + ((Date.now() - t0) / 1000).toFixed(1) + "s");

  // 每贴图保留签名分前 12、每 baf 保留前 12,取并集进阶段 2
  const bySprite = new Map(), byBaf = new Map();
  for (const p of pairs) {
    (bySprite.get(p.sprite.name) || bySprite.set(p.sprite.name, []).get(p.sprite.name)).push(p);
    (byBaf.get(p.baf) || byBaf.set(p.baf, []).get(p.baf)).push(p);
  }
  const cand = new Set();
  for (const arr of bySprite.values())
    arr.sort((a, b) => a.sigScore - b.sigScore).slice(0, 12).forEach(p => cand.add(p));
  for (const arr of byBaf.values())
    arr.sort((a, b) => a.sigScore - b.sigScore).slice(0, 12).forEach(p => cand.add(p));

  // 阶段 2:全分辨率复核
  const results = [];
  for (const p of cand) {
    results.push({
      id: p.sprite.id, idHex: p.sprite.name.slice(0, 2), baf: p.baf, frame: p.frame,
      score: +maskedSad(p.comp, p.rgba50, p.sprite.comp).toFixed(4),
      full: +sadNorm(p.comp, p.sprite.comp).toFixed(4),
      iou: +alphaIou(p.rgba50, p.sprite.rgba).toFixed(3),
    });
  }
  results.sort((a, b) => a.score - b.score);

  // 汇总:每贴图 top5、每 baf top5
  const spriteReport = {}, bafReport = {};
  for (const s of sprites) spriteReport[s.name.slice(0, 2)] = {
    noArt: s.noArt || undefined,
    matches: results.filter(r => r.idHex === s.name.slice(0, 2)).slice(0, 5)
      .map(({ id, idHex, ...rest }) => rest),
  };
  for (const b of Object.keys(bafInfo)) bafReport[b] = {
    ...bafInfo[b],
    matches: results.filter(r => r.baf === b).slice(0, 5)
      .map(({ baf, ...rest }) => rest),
  };

  fs.writeFileSync(REPORT, JSON.stringify({
    generated: new Date().toISOString(), gameDir: GAME_DIR,
    note: "score=帧内容区掩码SAD(0-1,越小越像);full=全帧合成SAD;iou=alpha掩码IoU;frame=帧号;clips=sidecar原始行",
    bafs: bafReport, sprites: spriteReport,
  }, null, 1));
  console.log("\n报告 → " + REPORT);

  console.log("\n---- 全局最优 30 对 ----");
  for (const r of results.slice(0, 30))
    console.log("  " + r.idHex + " ↔ " + r.baf + " f" + r.frame + " score=" + r.score + " full=" + r.full + " iou=" + r.iou);
}

/* ---------- extract ---------- */

// 顺时针旋转 90° 的 times 次(仅 90° 整数倍);方向块(尖刺/激光源)用同一源帧旋出各向
function rotate90(rgba, w, h, times) {
  let r = rgba, W = w, H = h;
  for (let t = 0; t < ((times % 4) + 4) % 4; t++) {
    const out = new Uint8Array(r.length);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const si = (y * W + x) * 4, di = (x * H + (H - 1 - y)) * 4;
      out[di] = r[si]; out[di + 1] = r[si + 1]; out[di + 2] = r[si + 2]; out[di + 3] = r[si + 3];
    }
    const tmp = W; W = H; H = tmp; r = out;
  }
  return r;
}

function cmdExtract() {
  if (!fs.existsSync(ANIM_MAP)) {
    console.error("缺少 " + ANIM_MAP + "(先完成 match + 人工固化映射)");
    process.exit(1);
  }
  const map = JSON.parse(fs.readFileSync(ANIM_MAP, "utf8"));
  const entries = map.entries || [];
  fs.mkdirSync(ANIM_DIR, { recursive: true });

  // 同一 baf 的不同旋转版本各出一张横条(sheet 名带 _r<deg> 后缀)
  const byBafRot = new Map();
  for (const e of entries) {
    if (!e.baf) throw new Error("条目缺 baf:" + JSON.stringify(e));
    if (!(e.id >= 0 && e.id <= 255)) throw new Error("id 越界:" + e.id);
    if (e.rot && e.rot % 90 !== 0) throw new Error("rot 仅支持 90° 整数倍:" + e.rot);
    const key = e.baf + "@" + (e.rot || 0);
    (byBafRot.get(key) || byBafRot.set(key, []).get(key)).push(e);
  }

  const manifestEntries = [];
  for (const [key, list] of byBafRot) {
    const at = key.lastIndexOf("@");
    const baf = key.slice(0, at), rot = +key.slice(at + 1);
    const { header, ddsBuffers } = readBaf(fs.readFileSync(path.join(GAME_DIR, baf)));
    const fc = header.frameCount;
    // 整段 128x128→(旋转)→50x40 出横条(所有帧,渲染端按 start/frameCount 取段)
    // 行主序:整图宽 SPRITE_W*fc,帧 fi 占第 fi*SPRITE_W..fi*SPRITE_W+SPRITE_W-1 列;
    // 逐行写入,使 encodePng(50*fc, 40) 后渲染端 drawImage(img, fi*50, 0, …) 取帧正确。
    // (此前按帧主序整帧堆叠,与行主序读取错位 → 横竖黑线)
    const sheet = new Uint8Array(SPRITE_W * fc * SPRITE_H * 4);
    const smalls = [];
    for (let fi = 0; fi < fc; fi++) {
      const dec = decodeDds(ddsBuffers[fi]);
      const src = rot ? rotate90(dec.rgba, dec.width, dec.height, rot / 90) : dec.rgba;
      const small = downscale(src, dec.width, dec.height, SPRITE_W, SPRITE_H);
      smalls.push(small);
      for (let y = 0; y < SPRITE_H; y++)
        sheet.set(small.subarray(y * SPRITE_W * 4, (y + 1) * SPRITE_W * 4),
          (y * SPRITE_W * fc + fi * SPRITE_W) * 4);
    }
    const sheetName = baf.replace(/\.baf$/, "") + (rot ? "_r" + rot : "") + ".png";
    const sheetPng = encodePng(sheet, SPRITE_W * fc, SPRITE_H);
    fs.writeFileSync(path.join(ANIM_DIR, sheetName), sheetPng);
    // 自检:编码→解码往返后,第 fi 帧的列区应与独立缩小的第 fi 帧逐像素一致
    // (抓帧主序/行主序错位这类布局 bug;原尺寸自检抓不到)
    const rt = decodePng(sheetPng);
    for (let fi = 0; fi < fc; fi++) {
      const small = smalls[fi];
      for (let y = 0; y < SPRITE_H; y++) for (let x = 0; x < SPRITE_W; x++) {
        const d = (y * rt.width + fi * SPRITE_W + x) * 4, s = (y * SPRITE_W + x) * 4;
        if (rt.rgba[d] !== small[s] || rt.rgba[d + 1] !== small[s + 1] ||
            rt.rgba[d + 2] !== small[s + 2] || rt.rgba[d + 3] !== small[s + 3])
          throw new Error(sheetName + " 布局错位:帧" + fi + " 行" + y + " 列" + x);
      }
    }
    for (const e of list) {
      const start = e.start || 0, count = e.count || fc;
      if (start + count > fc) throw new Error(key + " 条目越界:start=" + start + " count=" + count + " fc=" + fc);
      manifestEntries.push({
        id: e.id, sheet: sheetName, start, frameCount: count,
        fps: e.fps || header.fps || 30, loop: e.loop !== false,
        over: e.over === true,          // P5.1 叠层模式:静态贴图先入缓存,动画帧叠其上
        clip: e.clip || undefined, note: e.note || undefined,
      });
    }
    console.log("  " + key + ": " + fc + " 帧 → " + sheetName + "(" + list.length + " 条目)");
  }

  // P5.1 blinks 段:闪烁对(id 带内容物砖块 ↔ alt 裸内容物),渲染端按全局时钟 2s 交替
  const blinks = (map.blinks || []).map(b => {
    if (!(b.id >= 0 && b.id <= 255) || !(b.alt >= 0 && b.alt <= 255) || b.id === b.alt)
      throw new Error("blinks 条目越界/同态:" + JSON.stringify(b));
    return { id: b.id, alt: b.alt, note: b.note || undefined };
  });

  const manifest = {
    version: 2, cell: { w: SPRITE_W, h: SPRITE_H },
    note: "sheet=横条图(50x40/帧);start/frameCount=帧段;fps=播放帧率;loop=是否循环;over=叠层(静态贴图先画,动画帧叠上);blinks=id↔alt 2秒闪烁对",
    entries: manifestEntries,
    blinks,
  };
  fs.writeFileSync(path.join(ANIM_DIR, "manifest.json"), JSON.stringify(manifest, null, 1));
  console.log("manifest:" + manifestEntries.length + " 条目 + " + blinks.length + " 闪烁对 → " + path.join(ANIM_DIR, "manifest.json"));

  // 自检:sheet 存在、尺寸吻合、id 唯一
  const seen = new Set();
  for (const e of manifestEntries) {
    if (seen.has(e.id)) throw new Error("id 重复:" + e.id);
    seen.add(e.id);
    const p = path.join(ANIM_DIR, e.sheet);
    const png = decodePng(fs.readFileSync(p));
    if (png.width % SPRITE_W !== 0 || png.height !== SPRITE_H)
      throw new Error(e.sheet + " 尺寸不符:" + png.width + "x" + png.height);
  }
  console.log("自检通过(id 唯一、sheet 尺寸一致)");

  // 清理孤儿横条图(映射收缩后不再被 manifest 引用的旧 sheet)
  const keep = new Set(manifestEntries.map(e => e.sheet));
  for (const f of fs.readdirSync(ANIM_DIR)) {
    if (!f.endsWith(".png") || keep.has(f)) continue;
    fs.unlinkSync(path.join(ANIM_DIR, f));
    console.log("  清理孤儿横条图:" + f);
  }
}

/* ---------- statics ---------- */

// P5.1:风扇去动画。FanBlock.baf 帧 3 是完整风扇面(安装座+格栅+叶 hub,朝右 3/4 视角),
// 其余 26 帧为多元素混剪(立方体/面板/风点…),顺序播放必乱 → 取帧 3 按方向旋出静态面。
// 旋转约定与尖刺一致(源帧朝右):right=0°、down=90°、left=180°、up=270°;
// 激活变体(40/42/44/46)与同向基础变体共用贴图(游戏内激活差异不在贴图)。
const FAN_FRAME = 3;
const FAN_IDS = [
  [39, 0], [40, 0],       // Fan Right / Right Activated
  [45, 90], [46, 90],     // Fan Down / Down Activated
  [41, 180], [42, 180],   // Fan Left / Left Activated
  [43, 270], [44, 270],   // Fan Up / Up Activated
];

function cmdStatics() {
  const { ddsBuffers } = readBaf(fs.readFileSync(path.join(GAME_DIR, "FanBlock.baf")));
  if (ddsBuffers.length <= FAN_FRAME)
    throw new Error("FanBlock 帧数不足:" + ddsBuffers.length);
  const dec = decodeDds(ddsBuffers[FAN_FRAME]);
  for (const [id, rot] of FAN_IDS) {
    const src = rot ? rotate90(dec.rgba, dec.width, dec.height, rot / 90) : dec.rgba;
    const small = downscale(src, dec.width, dec.height, SPRITE_W, SPRITE_H);
    const png = encodePng(small, SPRITE_W, SPRITE_H);
    const name = id.toString(16).toUpperCase().padStart(2, "0") + ".png";
    fs.writeFileSync(path.join(SPRITE_DIR, name), png);
    // 自检:编码→解码往返逐像素一致
    const rt = decodePng(png);
    let diff = 0;
    for (let i = 0; i < small.length; i++) if (rt.rgba[i] !== small[i]) diff++;
    if (diff) throw new Error(name + " 往返不一致:" + diff + " 字节");
    console.log("  " + name + " ← FanBlock f" + FAN_FRAME + " rot" + rot + "°");
  }
  console.log("statics:" + FAN_IDS.length + " 张风扇面 → " + SPRITE_DIR);
}

/* ---------- test ---------- */

function cmdTest() {
  const sprites = loadSprites();
  console.log("decodePng:" + sprites.length + " 张贴图解码成功");
  const s = sprites.find(x => !x.noArt);
  const re = decodePng(encodePng(s.rgba, SPRITE_W, SPRITE_H));
  let diff = 0;
  for (let i = 0; i < s.rgba.length; i++) if (s.rgba[i] !== re.rgba[i]) diff++;
  console.log("重编码往返:" + (diff === 0 ? "完全一致" : diff + " 字节差异"));
  process.exit(diff === 0 ? 0 : 1);
}

/* ---------- main ---------- */

const args = process.argv.slice(2);
const cmd = args[0] || "match";
if (cmd === "match") {
  const only = (args.find(a => a.startsWith("--only=")) || "").slice(7) || undefined;
  cmdMatch(only);
} else if (cmd === "extract") cmdExtract();
else if (cmd === "statics") cmdStatics();
else if (cmd === "test") cmdTest();
else { console.error("未知子命令:" + cmd); process.exit(1); }