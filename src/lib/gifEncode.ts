// Кодировщик GIF под вес: рамка изменений вместо целого кадра и LZW «с допуском».
//
// gifenc даёт палитру, но пишет каждый кадр целиком и без потерь — фото-подложка
// 300×600 весит больше 150 КБ ещё до анимации. Здесь:
//   • кадр после первого — только прямоугольник, где что-то изменилось;
//   • пиксель, который и так почти такого цвета, не перерисовываем (прозрачный);
//   • lossy: LZW продолжает совпадение, если цвет отличается меньше допуска
//     (как gifsicle --lossy) — вес фото падает в полтора-два раза, шум почти не виден.
// Чистые функции над RGBA — проверяется в node.
import { applyPalette, type Palette } from "gifenc";

export type EncodeOpts = {
  palette: Palette;
  /** Длительность кадров, мс. */
  delays: number[];
  /** 0 — бесконечно, n — показать n раз. */
  plays: number;
  /** Допуск по цвету, 0 — без потерь (разумно 20–160). */
  lossy?: number;
};

class Bytes {
  buf = new Uint8Array(1 << 16);
  len = 0;
  push(v: number) {
    if (this.len === this.buf.length) {
      const b = new Uint8Array(this.buf.length * 2);
      b.set(this.buf);
      this.buf = b;
    }
    this.buf[this.len++] = v;
  }
  u16(v: number) {
    this.push(v & 255);
    this.push((v >> 8) & 255);
  }
  all(xs: ArrayLike<number>) {
    for (let i = 0; i < xs.length; i++) this.push(xs[i]);
  }
}

const MAX = 4096;

/**
 * LZW по n пикселям. exact(i) — индекс палитры пикселя; near(i, k) — отличие индекса k от
 * настоящего цвета (квадрат расстояния), допуск — limit. out получает выбранные индексы.
 */
function lzw(
  o: Bytes,
  bits: number,
  n: number,
  exact: Uint8Array,
  near: ((i: number, k: number) => number) | null,
  limit: number,
  out: Uint8Array,
) {
  o.push(bits);
  const block = new Uint8Array(255);
  let bl = 0;
  let acc = 0;
  let have = 0;
  const byte = (v: number) => {
    block[bl++] = v;
    if (bl === 255) {
      o.push(255);
      o.all(block);
      bl = 0;
    }
  };
  const clear = 1 << bits;
  let size = bits + 1;
  let next = clear + 2;
  const emit = (code: number) => {
    acc |= code << have;
    have += size;
    while (have >= 8) {
      byte(acc & 255);
      acc >>>= 8;
      have -= 8;
    }
  };
  // Дерево: дети узла — связный список (индекс пикселя в sym).
  const first = new Int16Array(MAX).fill(-1);
  const sibling = new Int16Array(MAX);
  const sym = new Uint8Array(MAX);
  const reset = () => {
    emit(clear);
    first.fill(-1);
    size = bits + 1;
    next = clear + 2;
  };
  reset();
  let i = 0;
  while (i < n) {
    let node = exact[i];
    out[i] = node;
    let j = i + 1;
    while (j < n) {
      const want = exact[j];
      let hit = -1;
      let best = Infinity;
      for (let c = first[node]; c >= 0; c = sibling[c]) {
        if (sym[c] === want) {
          hit = c;
          break;
        }
        if (near) {
          const d = near(j, sym[c]);
          if (d <= limit && d < best) {
            best = d;
            hit = c;
          }
        }
      }
      if (hit < 0) break;
      node = hit;
      out[j] = sym[hit];
      j++;
    }
    emit(node);
    if (j < n) {
      if (next < MAX) {
        sym[next] = exact[j];
        sibling[next] = first[node];
        first[node] = next;
        // Код длиннее, когда следующий новый код уже не помещается в текущую длину.
        if (next === 1 << size && size < 12) size++;
        next++;
      } else reset();
    }
    i = j;
  }
  emit(clear + 1);
  if (have > 0) byte(acc & 255);
  if (bl) {
    o.push(bl);
    o.all(block.subarray(0, bl));
  }
  o.push(0);
}

export function encodeFrames(frames: Uint8ClampedArray[], w: number, h: number, opts: EncodeOpts): Uint8Array {
  const pal = opts.palette;
  // Последний индекс — «прозрачно» (пиксель не изменился).
  const T = pal.length;
  let depth = 1;
  while (1 << depth < T + 1) depth++;
  const bits = Math.max(2, depth);
  const lossy = opts.lossy ?? 0;
  // Допуск в единицах gifsicle: 10 — еле заметно, 100 — заметный шум.
  const limit = lossy * 10;
  const skip = lossy * 2.5;
  const pr = new Uint8Array(256), pg = new Uint8Array(256), pb = new Uint8Array(256);
  pal.forEach((c, k) => {
    pr[k] = c[0];
    pg[k] = c[1];
    pb[k] = c[2];
  });
  // Глаз чувствительнее к зелёному — обычные веса яркости, сумма 3.
  const dist = (r: number, g: number, b: number, k: number) => {
    const dr = r - pr[k], dg = g - pg[k], db = b - pb[k];
    return dr * dr * 0.9 + dg * dg * 1.6 + db * db * 0.5;
  };

  const o = new Bytes();
  o.all([..."GIF89a"].map((c) => c.charCodeAt(0)));
  o.u16(w);
  o.u16(h);
  o.push(0x80 | ((depth - 1) << 4) | (depth - 1));
  o.push(0);
  o.push(0);
  for (let k = 0; k < 1 << depth; k++) o.all(k < T ? [pr[k], pg[k], pb[k]] : [0, 0, 0]);
  if (opts.plays !== 1) {
    o.all([0x21, 0xff, 11]);
    o.all([..."NETSCAPE2.0"].map((c) => c.charCodeAt(0)));
    o.all([3, 1]);
    o.u16(opts.plays <= 0 ? 0 : opts.plays - 1);
    o.push(0);
  }

  /** Что сейчас на экране (индексы). */
  const shown = new Uint8Array(w * h);
  /** Прошлый кадр до сжатия: не изменился сам пиксель — допуск на нём не «доправляем». */
  let last = new Uint8Array(0);
  frames.forEach((f, fi) => {
    const idx = applyPalette(f, pal);
    const own = idx.slice();
    let x0 = 0, y0 = 0, x1 = w - 1, y1 = h - 1;
    if (fi) {
      x0 = w;
      y0 = h;
      x1 = y1 = -1;
      for (let y = 0, p = 0; y < h; y++)
        for (let x = 0; x < w; x++, p++) {
          const was = shown[p];
          if (idx[p] === was || own[p] === last[p]) idx[p] = T;
          else if (skip && dist(f[p * 4], f[p * 4 + 1], f[p * 4 + 2], was) <= skip) idx[p] = T;
          else {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
      if (x1 < 0) x0 = y0 = x1 = y1 = 0;
    }
    const fw = x1 - x0 + 1, fh = y1 - y0 + 1;
    const n = fw * fh;
    const cut = new Uint8Array(n);
    const at = new Uint32Array(n);
    for (let y = 0, k = 0; y < fh; y++)
      for (let x = 0; x < fw; x++, k++) {
        at[k] = (y0 + y) * w + x0 + x;
        cut[k] = idx[at[k]];
      }
    o.all([0x21, 0xf9, 4, (1 << 2) | 1]);
    o.u16(Math.max(2, Math.round(opts.delays[fi] / 10)));
    o.push(T);
    o.push(0);
    o.push(0x2c);
    o.u16(x0);
    o.u16(y0);
    o.u16(fw);
    o.u16(fh);
    o.push(0);
    const out = new Uint8Array(n);
    const near = lossy
      ? (k: number, c: number) => {
          const p = at[k];
          const real = c === T ? (fi ? shown[p] : -1) : c;
          return real < 0 ? Infinity : dist(f[p * 4], f[p * 4 + 1], f[p * 4 + 2], real);
        }
      : null;
    lzw(o, bits, n, cut, near, limit, out);
    for (let k = 0; k < n; k++) if (out[k] !== T) shown[at[k]] = out[k];
    last = own;
  });
  o.push(0x3b);
  return o.buf.slice(0, o.len);
}
