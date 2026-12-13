/*
 * verify_baf.js — tools/baf.js 解析器 + DXT5 解码器验证(P5)
 * 步骤 1/2:
 *   1) 解析 5 个样本 .baf,断言帧数、表项偏移与 "DDS " 签名扫描一致
 *   2) 帧 0 转储:原始 DDS + JS 解码 RGBA(scale/replicate/shift 三种扩展)+ PNG
 *   随后运行 tools/verify_baf.py(Pillow ground truth)对比像素差异
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { readBaf, inflateBaf, decodeDds, encodePng } = require("./baf.js");

const GAME = "E:/SteamLibrary/steamapps/common/BattleBlock Theater/GameData/AnimFiles/";
const OUT = "C:/Users/admin/AppData/Local/Temp/opencode/bbt_baf_verify";
const SAMPLES = [
  ["FanBlock.baf", 27],
  ["Cube.baf", 17],
  ["CloudBlock.baf", 6],
  ["spiketrap.baf", 3],
  ["Square.baf", 1],
];

fs.mkdirSync(OUT, { recursive: true });
let fail = 0;
const check = (cond, msg) => {
  if (!cond) { fail++; console.log("  FAIL: " + msg); }
};

for (const [name, expectCount] of SAMPLES) {
  console.log("== " + name);
  const bytes = fs.readFileSync(GAME + name);
  const inflated = inflateBaf(bytes);
  const { header, ddsBuffers } = readBaf(bytes);
  console.log("  frames=" + header.frameCount + " fps=" + header.fps +
    " f02=" + header.field02 + " f04=" + header.field04 + " len=" + inflated.length);
  check(header.frameCount === expectCount, "帧数 " + header.frameCount + " != " + expectCount);

  // "DDS " 签名扫描,与帧表偏移比对
  const scan = [];
  for (let i = 0; i + 3 < inflated.length; i++)
    if (inflated[i] === 0x44 && inflated[i + 1] === 0x44 && inflated[i + 2] === 0x53 && inflated[i + 3] === 0x20)
      scan.push(i);
  check(scan.length === header.frameCount, "DDS 签名数 " + scan.length + " != 帧数 " + header.frameCount);
  for (let i = 0; i < header.frames.length && i < scan.length; i++)
    check(header.frames[i].offset === scan[i], "表项 " + i + " 偏移 " + header.frames[i].offset + " != 扫描 " + scan[i]);

  // 帧 0:转储 + JS 解码
  const dds0 = ddsBuffers[0];
  fs.writeFileSync(path.join(OUT, name.replace(/\.baf$/, "") + ".f0.dds"), dds0);
  const dec = decodeDds(dds0);
  console.log("  frame0: " + dec.width + "x" + dec.height + " fourcc=" + dec.fourcc +
    " tableF30/F34=" + header.frames[0].field30 + "/" + header.frames[0].field34);
  check(dec.fourcc === "DXT5", "fourcc 非 DXT5:" + dec.fourcc);
  // DDS 自洽:缓冲长度 = 像素偏移 + DXT5 像素字节数(1 字节/像素)
  check(dds0.length === dec.pixelOffset + dec.width * dec.height,
    "DDS 缓冲长度 " + dds0.length + " != " + dec.pixelOffset + " + " + dec.width * dec.height);
  check(dds0.length === header.frames[0].length, "帧缓冲长度与表项长度不一致");
  fs.writeFileSync(path.join(OUT, name.replace(/\.baf$/, "") + ".f0.png"), encodePng(dec.rgba, dec.width, dec.height));
  for (const kind of ["scale", "replicate", "shift"]) {
    const rgba = decodeDds(dds0, { expand: kind }).rgba;
    fs.writeFileSync(path.join(OUT, name.replace(/\.baf$/, "") + ".f0." + kind + ".rgba"),
      Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength));
  }
  // 非空检查:alpha 通道应有 255 极值(否则解码可能错位);minA 仅参考(纯色块可全opaque)
  let minA = 255, maxA = 0;
  for (let i = 3; i < dec.rgba.length; i += 4) {
    if (dec.rgba[i] < minA) minA = dec.rgba[i];
    if (dec.rgba[i] > maxA) maxA = dec.rgba[i];
  }
  console.log("  alpha range: " + minA + ".." + maxA);
  check(maxA === 255, "alpha 未见 255 极值(疑似解码错位)");
}
console.log(fail === 0 ? "\nALL STRUCTURAL CHECKS PASSED" : "\n" + fail + " CHECK(S) FAILED");
process.exit(fail === 0 ? 0 : 1);