"use strict";
/* extract_baf_lib.js — 提取/匹配共享函数(被 extract_baf.js、dbg_*.js 复用) */

const SPRITE_W = 50, SPRITE_H = 40;
const BG = 128; // 合成背景灰

/* 面积平均缩小(预乘,tent 权重)→ Uint8Array RGBA */
function downscale(rgba, sw, sh, dw, dh) {
  const pm = new Float32Array(sw * sh * 4);
  for (let i = 0; i < sw * sh; i++) {
    const a = rgba[i * 4 + 3] / 255;
    pm[i * 4] = rgba[i * 4] * a;
    pm[i * 4 + 1] = rgba[i * 4 + 1] * a;
    pm[i * 4 + 2] = rgba[i * 4 + 2] * a;
    pm[i * 4 + 3] = a;
  }
  const out = new Uint8Array(dw * dh * 4);
  const sx = sw / dw, sy = sh / dh;
  for (let ty = 0; ty < dh; ty++) {
    const fy0 = ty * sy, fy1 = (ty + 1) * sy;
    const y0 = Math.floor(fy0), y1 = Math.min(sh, Math.ceil(fy1));
    for (let tx = 0; tx < dw; tx++) {
      const fx0 = tx * sx, fx1 = (tx + 1) * sx;
      const x0 = Math.floor(fx0), x1 = Math.min(sw, Math.ceil(fx1));
      let R = 0, G = 0, B = 0, A = 0, W = 0;
      for (let yy = y0; yy < y1; yy++) {
        const wy = Math.min(yy + 1, fy1) - Math.max(yy, fy0);
        for (let xx = x0; xx < x1; xx++) {
          const wx = Math.min(xx + 1, fx1) - Math.max(xx, fx0);
          const w = wx * wy;
          const i = (yy * sw + xx) * 4;
          R += pm[i] * w; G += pm[i + 1] * w; B += pm[i + 2] * w; A += pm[i + 3] * w; W += w;
        }
      }
      const o = (ty * dw + tx) * 4;
      const a = A / W;
      out[o + 3] = Math.round(a * 255);
      if (a > 1e-4) {
        out[o] = Math.min(255, Math.round(R / W / a));
        out[o + 1] = Math.min(255, Math.round(G / W / a));
        out[o + 2] = Math.min(255, Math.round(B / W / a));
      }
    }
  }
  return out;
}

/* RGBA → 合成到 BG 灰 → RGB */
function composite(rgba) {
  const n = rgba.length / 4;
  const out = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = rgba[i * 4 + 3] / 255;
    out[i * 3] = Math.round(rgba[i * 4] * a + BG * (1 - a));
    out[i * 3 + 1] = Math.round(rgba[i * 4 + 1] * a + BG * (1 - a));
    out[i * 3 + 2] = Math.round(rgba[i * 4 + 2] * a + BG * (1 - a));
  }
  return out;
}

/* 合成图 → 10x8 格均值签名(240B) */
function signature(comp) {
  const sig = new Uint8Array(240);
  for (let by = 0; by < 8; by++)
    for (let bx = 0; bx < 10; bx++) {
      let r = 0, g = 0, b = 0;
      for (let y = by * 5; y < by * 5 + 5; y++)
        for (let x = bx * 5; x < bx * 5 + 5; x++) {
          const i = (y * SPRITE_W + x) * 3;
          r += comp[i]; g += comp[i + 1]; b += comp[i + 2];
        }
      const o = (by * 10 + bx) * 3;
      sig[o] = r / 25 | 0; sig[o + 1] = g / 25 | 0; sig[o + 2] = b / 25 | 0;
    }
  return sig;
}

function sadNorm(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / (a.length * 255);
}

/* 掩码 SAD:仅帧 alpha>128 像素 */
function maskedSad(frameComp, frameRgba, spriteComp) {
  let s = 0, n = 0;
  const np = frameRgba.length / 4;
  for (let i = 0; i < np; i++) {
    if (frameRgba[i * 4 + 3] > 128) {
      s += Math.abs(frameComp[i * 3] - spriteComp[i * 3]) +
        Math.abs(frameComp[i * 3 + 1] - spriteComp[i * 3 + 1]) +
        Math.abs(frameComp[i * 3 + 2] - spriteComp[i * 3 + 2]);
      n++;
    }
  }
  return n === 0 ? 1 : s / (n * 3 * 255);
}

function alphaIou(a, b) {
  let inter = 0, uni = 0;
  for (let i = 3; i < a.length; i += 4) {
    const ma = a[i] > 128, mb = b[i] > 128;
    if (ma && mb) inter++;
    if (ma || mb) uni++;
  }
  return uni === 0 ? 0 : inter / uni;
}

module.exports = { SPRITE_W, SPRITE_H, BG, downscale, composite, signature, sadNorm, maskedSad, alphaIou };