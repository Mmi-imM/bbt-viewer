/*
 * baf.js — BattleBlock Theater .baf 动画文件解析 + DXT5(BC3) 解码 + PNG 编码(P5)
 * Node CommonJS 模块(离线提取用;浏览器运行时不需要)。
 *
 * 格式(实测,探针见 tools/dbg_baf*.js):
 *   文件     = u32(解压后长度) + zlib 流
 *   解压后:
 *     0x00   u16  帧(DDS)数量
 *     0x02   u16  未知
 *     0x04   u16  未知
 *     0x08   u32  未知(FanBlock=0x610 …)
 *     0x0C   u32  帧表结束偏移 - 0x28(恒等关系,含义未知)
 *     0x24   f32  帧率(实测 30.0)
 *     0x50   起   帧表,步长 0x38,每表项:
 *              +0x00 u32 长度(实测 16512 = 128B DDS 头 + 128x128 DXT5,无 mipmap)
 *              +0x04 u32 偏移(解压缓冲内)
 *              +0x08..+0x2C 保留(疑似 clip/时序数据,未破解;+0x14 高 16 位候选 clip 分组)
 *              +0x30 u32 宽? +0x34 u32 高?——不可靠:帧数据可能从表项 +0x1C 起
 *                       与表项后部重叠(实测 Square.baf),此时读到的是 DDS 头的
 *                       pitch/depth。宽高以 DDS 头为准。
 *   帧数据   = 128 字节 DDS 头 + DXT5 像素
 *
 * DXT5 块(16 字节,标准布局:alpha 在前、颜色在后):
 *   +0..+7   alpha 子块:a0,a1(u8)+ 48bit 索引(3bit/像素,小端)
 *            a0>a1: idx 0/1 → a0/a1;idx 2..7 → ((8-k)a0+(k-1)a1)/7(下取整)
 *            a0<=a1: idx 0/1 → a0/a1;idx 2..5 → ((6-k)a0+(k-1)a1)/5;idx 6 → 0;idx 7 → 255
 *   +8..+15  颜色子块:c0,c1(u16 565)+ 32bit 选择子(2bit/像素)
 *            sel 0/1 → c0/c1;sel 2 → (2c0+c1)/3;sel 3 → (2c1+c0)/3(无条件,无 3 色模式)
 *   公式与 Pillow(BlpImagePlugin.decode_dxt5 / C bcn 解码器)对齐,见 tools/verify_baf.js
 *   注意:布局颠倒(颜色在前)时纯色块不受影响、仅边缘块露馅——Square.baf 曾因此误判
 */
"use strict";
const zlib = require("zlib");

const DDS_HEADER_SIZE = 128;
const BAF_TABLE_OFF = 0x50;
const BAF_TABLE_STEP = 0x38;

/* ---------- .baf 解析 ---------- */

// 解压 .baf 主体
function inflateBaf(bytes) {
  const declared = bytes.readUInt32LE(0);
  const out = zlib.inflateSync(bytes.subarray(4));
  if (out.length !== declared)
    throw new Error("baf 解压长度不符:声明 " + declared + " 实际 " + out.length);
  return out;
}

// 解析帧表 → { frameCount, field02, field04, field08, field0c, fps, frames:[{length,offset,width,height}] }
function parseBafHeader(inflated) {
  const frameCount = inflated.readUInt16LE(0x00);
  const frames = [];
  for (let i = 0; i < frameCount; i++) {
    const off = BAF_TABLE_OFF + i * BAF_TABLE_STEP;
    if (off + BAF_TABLE_STEP > inflated.length)
      throw new Error("帧表项 " + i + " 越界");
    frames.push({
      length: inflated.readUInt32LE(off),
      offset: inflated.readUInt32LE(off + 4),
      // +0x30/+0x34 名义宽高,但帧数据可能与之重叠(Square.baf 实测),仅供参考
      field30: inflated.readUInt32LE(off + 0x30),
      field34: inflated.readUInt32LE(off + 0x34),
    });
  }
  return {
    frameCount,
    field02: inflated.readUInt16LE(0x02),
    field04: inflated.readUInt16LE(0x04),
    field08: inflated.readUInt32LE(0x08),
    field0c: inflated.readUInt32LE(0x0C),
    fps: inflated.readFloatLE(0x24),
    frames,
  };
}

// 完整读取 .baf → { header, ddsBuffers:[Buffer(含 128 字节 DDS 头)] }
function readBaf(fileBytes) {
  const inflated = inflateBaf(fileBytes);
  const header = parseBafHeader(inflated);
  const ddsBuffers = header.frames.map(f =>
    Buffer.from(inflated.subarray(f.offset, f.offset + f.length)));
  return { header, ddsBuffers };
}

/* ---------- DDS ---------- */

// 校验并读取 DDS 头 → { width, height, pixelOffset, fourcc }
function parseDds(buf) {
  if (buf.toString("latin1", 0, 4) !== "DDS ") throw new Error("缺少 DDS 签名");
  const height = buf.readUInt32LE(12);
  const width = buf.readUInt32LE(16);
  const fourcc = buf.toString("latin1", 84, 88);
  let pixelOffset = DDS_HEADER_SIZE;
  if (fourcc === "DX10") {
    // DX10 扩展头:DXGI 格式在扩展头偏移 0,像素数据从 148 字节起
    const dxgi = buf.readUInt32LE(DDS_HEADER_SIZE);
    // BC3_UNORM=27, BC3_TYPELESS=26
    if (dxgi !== 26 && dxgi !== 27) throw new Error("DX10 头非 BC3:dxgi=" + dxgi);
    pixelOffset = DDS_HEADER_SIZE + 20;
  }
  return { width, height, pixelOffset, fourcc };
}

/* ---------- DXT5(BC3)解码 ---------- */

// 5/6bit → 8bit 扩展方式:
//   "replicate" 位复制 (v<<3)|(v>>2)、(v<<2)|(v>>4) —— 默认;与 Pillow C bcn 解码器逐位一致
//   "scale"     v*255/31、v*255/63(满量程,与 replicate 差 ≤1)
//   "shift"     v<<3、v<<2(Pillow Blp Python 风格,31→248,偏差较大)
function makeExpander(kind) {
  if (kind === "scale")
    return { e5: v => (v * 255 / 31) | 0, e6: v => (v * 255 / 63) | 0 };
  if (kind === "replicate")
    return { e5: v => (v << 3) | (v >> 2), e6: v => (v << 2) | (v >> 4) };
  if (kind === "shift")
    return { e5: v => v << 3, e6: v => v << 2 };
  throw new Error("未知扩展方式:" + kind);
}

// 解码一帧 DXT5 像素(data 为像素数据,w/h 为像素尺寸)→ Uint8Array RGBA
function decodeDxt5(data, w, h, opts) {
  const kind = (opts && opts.expand) || "replicate";
  if (w % 4 || h % 4) throw new Error("DXT5 尺寸需为 4 的倍数:" + w + "x" + h);
  // DXT5:16 字节/4x4 块 = 1 字节/像素
  if (data.length < w * h) throw new Error("DXT5 数据长度不足:" + data.length + " < " + w * h);
  const { e5, e6 } = makeExpander(kind);
  const rgba = new Uint8Array(w * h * 4);
  const blocksX = w / 4;
  for (let by = 0; by < h / 4; by++) {
    for (let bx = 0; bx < blocksX; bx++) {
      const off = (by * blocksX + bx) * 16;
      // --- alpha 子块(+0..+7;a0,a1 + 48bit 索引跨 32bit 字,hi 只取 2 字节) ---
      const a0 = data[off], a1 = data[off + 1];
      const lo = data.readUInt32LE(off + 2); // 索引 bit 0..31
      const hi = data.readUInt16LE(off + 6); // 索引 bit 32..47
      const aIdx = bit =>
        bit <= 29 ? (lo >>> bit) & 7 :
        bit === 30 ? ((lo >>> 30) | (hi << 2)) & 7 :
        bit === 31 ? ((lo >>> 31) | (hi << 1)) & 7 :
        (hi >>> (bit - 32)) & 7;
      const alpha = new Uint8Array(8);
      alpha[0] = a0; alpha[1] = a1;
      if (a0 > a1) {
        for (let k = 2; k < 8; k++) alpha[k] = ((8 - k) * a0 + (k - 1) * a1) / 7 | 0;
      } else {
        for (let k = 2; k < 6; k++) alpha[k] = ((6 - k) * a0 + (k - 1) * a1) / 5 | 0;
        alpha[6] = 0; alpha[7] = 255;
      }
      // --- 颜色子块(+8..+15;c0,c1 + 32bit 选择子) ---
      const c0 = data.readUInt16LE(off + 8);
      const c1 = data.readUInt16LE(off + 10);
      const codes = data.readUInt32LE(off + 12);
      const R0 = e5((c0 >> 11) & 31), G0 = e6((c0 >> 5) & 63), B0 = e5(c0 & 31);
      const R1 = e5((c1 >> 11) & 31), G1 = e6((c1 >> 5) & 63), B1 = e5(c1 & 31);
      for (let i = 0; i < 16; i++) {
        const sel = (codes >>> (i * 2)) & 3;
        let r, g, b;
        if (sel === 0) { r = R0; g = G0; b = B0; }
        else if (sel === 1) { r = R1; g = G1; b = B1; }
        else if (sel === 2) { r = (2 * R0 + R1) / 3 | 0; g = (2 * G0 + G1) / 3 | 0; b = (2 * B0 + B1) / 3 | 0; }
        else { r = (2 * R1 + R0) / 3 | 0; g = (2 * G1 + G0) / 3 | 0; b = (2 * B1 + B0) / 3 | 0; }
        const idx = aIdx(i * 3);
        const px = ((by * 4 + (i >> 2)) * w + bx * 4 + (i & 3)) * 4;
        rgba[px] = r; rgba[px + 1] = g; rgba[px + 2] = b; rgba[px + 3] = alpha[idx];
      }
    }
  }
  return rgba;
}

// 解码完整 DDS 缓冲(含头)→ { width, height, fourcc, pixelOffset, rgba }
function decodeDds(ddsBuf, opts) {
  const dds = parseDds(ddsBuf);
  const rgba = decodeDxt5(ddsBuf.subarray(dds.pixelOffset), dds.width, dds.height, opts);
  return { width: dds.width, height: dds.height, fourcc: dds.fourcc, pixelOffset: dds.pixelOffset, rgba };
}

/* ---------- 最小 PNG 编码(RGBA8,filter 0) ---------- */

function crc32(buf) {
  let table = crc32.table;
  if (!table) {
    table = crc32.table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
  }
  let crc = -1;
  for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ table[(crc ^ buf[i]) & 0xff];
  return (crc ^ -1) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

// rgba:Uint8Array(w*h*4) → PNG Buffer
function encodePng(rgba, w, h) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0; // filter none
    Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8bit RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/* ---------- 最小 PNG 解码(8bit RGBA/RGB/灰度,非隔行;匹配静态贴图用) ---------- */

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

// PNG Buffer → { width, height, rgba:Uint8Array }
// 支持:8bit、colorType 6(RGBA)/2(RGB)/0(灰度)、非隔行(JoshuaBragg 贴图全部 50x40 RGBA8)
function decodePng(buf) {
  const SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < 8; i++) if (buf[i] !== SIG[i]) throw new Error("PNG 签名不符");
  let off = 8, width = 0, height = 0, bd = 0, ct = 0, inter = 0;
  const idat = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("latin1", off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      bd = data[8]; ct = data[9]; inter = data[12];
    } else if (type === "IDAT") idat.push(Buffer.from(data));
    else if (type === "IEND") break;
    off += 12 + len;
  }
  if (bd !== 8 || inter !== 0 || (ct !== 6 && ct !== 2 && ct !== 0))
    throw new Error("不支持的 PNG:bd=" + bd + " ct=" + ct + " interlace=" + inter);
  const ch = ct === 6 ? 4 : ct === 2 ? 3 : 1;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * ch;
  if (raw.length < (stride + 1) * height) throw new Error("PNG 数据长度不足");
  const rgba = new Uint8Array(width * height * 4);
  let prev = Buffer.alloc(stride); // filter 重建用上一行
  const cur = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const left = x >= ch ? cur[x - ch] : 0;
      const up = prev[x];
      const ul = x >= ch ? prev[x - ch] : 0;
      let v = line[x];
      if (filter === 1) v = (v + left) & 0xff;
      else if (filter === 2) v = (v + up) & 0xff;
      else if (filter === 3) v = (v + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) v = (v + paeth(left, up, ul)) & 0xff;
      else if (filter !== 0) throw new Error("未知 PNG filter:" + filter);
      cur[x] = v;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (ch === 4) {
        rgba[o] = cur[x * 4]; rgba[o + 1] = cur[x * 4 + 1];
        rgba[o + 2] = cur[x * 4 + 2]; rgba[o + 3] = cur[x * 4 + 3];
      } else if (ch === 3) {
        rgba[o] = cur[x * 3]; rgba[o + 1] = cur[x * 3 + 1];
        rgba[o + 2] = cur[x * 3 + 2]; rgba[o + 3] = 255;
      } else {
        rgba[o] = rgba[o + 1] = rgba[o + 2] = cur[x]; rgba[o + 3] = 255;
      }
    }
    prev = Buffer.from(cur); // 快照当前行,供下一行 up/ul 使用
  }
  return { width, height, rgba };
}

module.exports = {
  inflateBaf, parseBafHeader, readBaf, parseDds,
  decodeDxt5, decodeDds, encodePng, decodePng,
  DDS_HEADER_SIZE, BAF_TABLE_OFF, BAF_TABLE_STEP,
};