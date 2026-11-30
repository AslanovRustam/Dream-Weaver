/**
 * Пересборка мастера из него самого. Надписи, лого и кнопка не перерисовываются моделью
 * и не перенабираются шрифтом — они вырезаются из пикселей мастера: там, где мастер
 * расходится с чистой копией (модель стёрла текст), — слой-надпись с прозрачностью по
 * величине разницы. Подложка — сам мастер, а под надписями — чистая копия.
 *
 * Отсюда три свойства, которых не было у перенабора:
 *  - лого и шрифты — те самые, что у мастера (не «похожие»);
 *  - каждая надпись стоит ровно там, где стояла, и только один раз;
 *  - композиция подложки — мастера: если чистая копия «переставила» сцену (бейдж,
 *    фишки, персонаж), это место берётся из мастера, а не из копии.
 *
 * Только браузер (canvas).
 */
import type { Box01, TextSlots } from "./bannerLayers";
import { apiFetch } from "./api-client";

export type CutHint = { role: string; text?: string; box: Box01 };
export type CutPiece = { role: string; text: string; box: Box01; src: string };

/** Подсказки «где надписи» из разметки мастера (рамки грубые — ими только отличаем надпись от сцены). */
export function hintsFromSlots(s: TextSlots | null | undefined): CutHint[] {
  if (!s) return [];
  const out: CutHint[] = [];
  for (const r of s.headRows ?? []) out.push({ role: "headline", text: r.text, box: r.box });
  if (s.head && !s.headRows?.length) out.push({ role: "headline", box: s.head });
  if (s.offer) out.push({ role: "offer", box: s.offer });
  if (s.btn) out.push({ role: "button", box: s.btn });
  if (s.brand) out.push({ role: "brand", box: s.brand });
  if (s.row) out.push({ role: "feature", box: s.row });
  for (const b of s.blocks) out.push({ role: "other", box: b });
  return out;
}

async function load(src: string) {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = src;
  await img.decode();
  return img;
}

function pixels(img: HTMLImageElement, w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingQuality = "high";
  // Мастер бывает PNG с полупрозрачными краями (виньетка): сводим на чёрный, как он и виден в
  // баннере, — иначе подложка (JPEG) покажет «изнанку» прозрачных пикселей.
  g.fillStyle = "#000";
  g.fillRect(0, 0, w, h);
  g.drawImage(img, 0, 0, w, h);
  return g.getImageData(0, 0, w, h).data;
}

/** Медиана и MAD целочисленного ряда (гистограммой). */
function medMad(vals: Float32Array, max: number) {
  const hist = new Uint32Array(max + 1);
  for (const v of vals) hist[Math.min(max, Math.max(0, Math.round(v)))]++;
  const q = (target: number, hh: Uint32Array) => {
    let acc = 0;
    for (let i = 0; i < hh.length; i++) if ((acc += hh[i]) >= target) return i;
    return hh.length - 1;
  };
  const med = q(vals.length / 2, hist);
  const dev = new Uint32Array(max + 1);
  for (let i = 0; i <= max; i++) dev[Math.abs(i - med)] += hist[i];
  return { med, mad: q(vals.length / 2, dev) };
}

/** Квадратное расширение маски на r клеток (два прохода). */
function dilate(m: Uint8Array, w: number, h: number, r: number) {
  if (r <= 0) return m;
  const a = new Uint8Array(m.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r) && !v; k++) v = m[y * w + k];
      a[y * w + x] = v;
    }
  const b = new Uint8Array(m.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r) && !v; k++) v = a[k * w + x];
      b[y * w + x] = v;
    }
  return b;
}

/** Мягкая маска полного размера из маски сетки: масштаб с размытием. */
function softMask(grid: Uint8Array, gw: number, gh: number, W: number, H: number, blur: number) {
  const s = document.createElement("canvas");
  s.width = gw;
  s.height = gh;
  const sg = s.getContext("2d")!;
  const id = sg.createImageData(gw, gh);
  for (let i = 0; i < grid.length; i++) id.data[i * 4 + 3] = grid[i] ? 255 : 0;
  sg.putImageData(id, 0, 0);
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingEnabled = true;
  g.filter = `blur(${blur}px)`;
  g.drawImage(s, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data;
  const out = new Uint8Array(W * H);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3];
  return out;
}

const inBox = (x: number, y: number, b: Box01, grow = 0) => {
  const gx = b.w * grow + 0.02,
    gy = b.h * grow + 0.02;
  return x >= b.x - gx && x <= b.x + b.w + gx && y >= b.y - gy && y <= b.y + b.h + gy;
};

/**
 * Режет мастер на подложку и надписи. master и plate — картинки одного соотношения сторон
 * (plate — чистая копия мастера); W×H — размер пересборки. Нет надписей — null;
 * Копия перекрашена целиком (свечение, туман, другой фон) — { plate: мастер, pieces: [] }.
 */
export async function cutMaster(
  masterSrc: string,
  plateSrc: string,
  W: number,
  H: number,
  hints: CutHint[],
  faces: Box01[] = [],
  classify: CutClassifier | null = classifyByModel,
): Promise<{ plate: string; pieces: CutPiece[] } | null> {
  const [mi, pi] = await Promise.all([load(masterSrc), load(plateSrc)]);

  // 1. Сетка: где мастер расходится с чистой копией.
  const G = 384;
  const k = G / Math.max(W, H);
  const gw = Math.max(8, Math.round(W * k)),
    gh = Math.max(8, Math.round(H * k));
  const N = gw * gh;
  const gm = pixels(mi, gw, gh),
    gp = pixels(pi, gw, gh);
  // Чистая копия бывает чуть темнее/теплее целиком — общий сдвиг цвета вычитаем.
  const shift = [0, 1, 2].map((ch) => {
    const v = new Float32Array(N);
    for (let i = 0; i < N; i++) v[i] = gm[i * 4 + ch] - gp[i * 4 + ch] + 255;
    return medMad(v, 510).med - 255;
  });
  const dist = (a: Uint8ClampedArray, b: Uint8ClampedArray, i: number) => {
    const r = a[i] - b[i] - shift[0],
      gg = a[i + 1] - b[i + 1] - shift[1],
      bb = a[i + 2] - b[i + 2] - shift[2];
    return Math.sqrt(r * r + gg * gg + bb * bb);
  };
  const d = new Float32Array(N);
  for (let i = 0; i < N; i++) d[i] = dist(gm, gp, i * 4);
  const { med, mad } = medMad(d, 442);
  const t = Math.max(30, med + 4.5 * 1.4826 * Math.max(1, mad));
  const raw = new Uint8Array(N);
  // Типичная разница копии с мастером вне надписей — единицы. Десятки — модель перекрасила
  // сцену (свечение, туман, другой фон): по такой копии надписи не вырезать, а подложка из неё
  // испортит кадр. Тогда пересборка — сам мастер без отдельных слоёв (pieces: []), а не перенабор.
  if (med > 30) {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const cg = c.getContext("2d")!;
    cg.fillStyle = "#000";
    cg.fillRect(0, 0, W, H);
    cg.drawImage(mi, 0, 0, W, H);
    return { plate: c.toDataURL("image/jpeg", 0.92), pieces: [] };
  }
  for (let i = 0; i < N; i++) raw[i] = d[i] > t ? 1 : 0;
  // Отличия, сплошь идущие от края кадра, — виньетка/свет, которые копия перерисовала, а не
  // надпись (надпись стоит с отступом от края). Такие пятна вычищаем до разбора на «слова».
  {
    const seen = new Uint8Array(N);
    for (let s0 = 0; s0 < N; s0++) {
      const x0 = s0 % gw,
        y0 = (s0 / gw) | 0;
      if (!raw[s0] || seen[s0] || (x0 > 0 && y0 > 0 && x0 < gw - 1 && y0 < gh - 1)) continue;
      const g: number[] = [];
      const st = [s0];
      seen[s0] = 1;
      while (st.length) {
        const i = st.pop()!;
        g.push(i);
        const x = i % gw,
          y = (i / gw) | 0;
        for (const j of [x > 0 ? i - 1 : -1, x < gw - 1 ? i + 1 : -1, y > 0 ? i - gw : -1, y < gh - 1 ? i + gw : -1])
          if (j >= 0 && raw[j] && !seen[j]) {
            seen[j] = 1;
            st.push(j);
          }
      }
      if (g.length >= N * 0.002) for (const i of g) raw[i] = 0;
    }
  }

  // 2. Единицы — «слова»: сырые отличия, слитые небольшим расширением (буквы слова, иконка,
  //    плашка кнопки). Мельче — уже не слово, крупнее — модель стёрла/переставила сцену.
  const r1 = Math.max(1, Math.round(G * 0.006));
  const fineMask = dilate(raw, gw, gh, r1);
  const fine = new Int32Array(N).fill(-1);
  type Comp = { px: number[]; x0: number; y0: number; x1: number; y1: number };
  const box = (px: number[]): Comp => {
    const c: Comp = { px, x0: gw, y0: gh, x1: -1, y1: -1 };
    for (const i of px) {
      const x = i % gw,
        y = (i / gw) | 0;
      if (x < c.x0) c.x0 = x;
      if (x > c.x1) c.x1 = x;
      if (y < c.y0) c.y0 = y;
      if (y > c.y1) c.y1 = y;
    }
    return c;
  };
  const blobs: Comp[] = [];
  for (let s0 = 0; s0 < N; s0++) {
    if (!fineMask[s0] || fine[s0] >= 0) continue;
    const px: number[] = [];
    const st = [s0];
    fine[s0] = blobs.length;
    while (st.length) {
      const i = st.pop()!;
      px.push(i);
      const x = i % gw,
        y = (i / gw) | 0;
      for (const j of [x > 0 ? i - 1 : -1, x < gw - 1 ? i + 1 : -1, y > 0 ? i - gw : -1, y < gh - 1 ? i + gw : -1])
        if (j >= 0 && fineMask[j] && fine[j] < 0) {
          fine[j] = blobs.length;
          st.push(j);
        }
    }
    blobs.push(box(px));
  }

  // 2б. Крупное пятно — часто несколько элементов, слитых свечением и тенью (заголовок, ряд
  //     преимуществ и кнопка одним куском). Поднимаем порог внутри пятна, пока ядра букв не
  //     распадутся на отдельные «слова», и раздаём остальные клетки пятна ближайшему ядру.
  const splitBlob = (c: Comp, depth = 0): Comp[] => {
    if (depth > 2 || c.px.length < N * 0.006) return [c];
    const inC = new Uint8Array(N);
    for (const i of c.px) inC[i] = 1;
    for (const m of [1.6, 2.4, 3.5, 5]) {
      const core = new Uint8Array(N);
      for (const i of c.px) if (d[i] > t * m) core[i] = 1;
      const cm = dilate(core, gw, gh, r1);
      const lab = new Int32Array(N).fill(-1);
      const seeds: number[][] = [];
      for (const s0 of c.px) {
        if (!cm[s0] || !inC[s0] || lab[s0] >= 0) continue;
        const g: number[] = [];
        const st = [s0];
        lab[s0] = seeds.length;
        while (st.length) {
          const i = st.pop()!;
          g.push(i);
          const x = i % gw,
            y = (i / gw) | 0;
          for (const j of [x > 0 ? i - 1 : -1, x < gw - 1 ? i + 1 : -1, y > 0 ? i - gw : -1, y < gh - 1 ? i + gw : -1])
            if (j >= 0 && cm[j] && inC[j] && lab[j] < 0) {
              lab[j] = seeds.length;
              st.push(j);
            }
        }
        seeds.push(g);
      }
      const big = seeds.map((g, k) => (g.length >= N * 0.0003 ? k : -1)).filter((k) => k >= 0);
      if (big.length < 2) continue;
      // Остальные клетки пятна — ближайшему крупному ядру (обход в ширину внутри пятна).
      const own = new Int32Array(N).fill(-1);
      let q: number[] = [];
      for (const k of big)
        for (const i of seeds[k]) {
          own[i] = k;
          q.push(i);
        }
      while (q.length) {
        const nq: number[] = [];
        for (const i of q) {
          const x = i % gw,
            y = (i / gw) | 0;
          for (const j of [x > 0 ? i - 1 : -1, x < gw - 1 ? i + 1 : -1, y > 0 ? i - gw : -1, y < gh - 1 ? i + gw : -1])
            if (j >= 0 && inC[j] && own[j] < 0) {
              own[j] = own[i];
              nq.push(j);
            }
        }
        q = nq;
      }
      const parts = new Map<number, number[]>();
      for (const i of c.px) if (own[i] >= 0) (parts.get(own[i]) ?? parts.set(own[i], []).get(own[i])!).push(i);
      return [...parts.values()].map(box).flatMap((p) => splitBlob(p, depth + 1));
    }
    return [c];
  };
  // 2в. Строки, слитые свечением (заголовок, под ним сумма, под ней кнопка — один кусок, порог их
  //     не делит: копия стёрла и само свечение). Делим по провалу: между строками разница
  //     заметно слабее, чем в буквах. Режем в самом глубоком провале и повторяем для частей.
  const valleyCut = (c: Comp, depth = 0): Comp[] => {
    if (depth > 5 || c.px.length < N * 0.006) return [c];
    let best: { axis: "x" | "y"; at: number; depth: number } | null = null;
    for (const axis of ["y", "x"] as const) {
      const a0 = axis === "y" ? c.y0 : c.x0,
        a1 = axis === "y" ? c.y1 : c.x1;
      const L = a1 - a0 + 1;
      const minSeg = Math.max(3, Math.round((axis === "y" ? gh * 0.03 : gw * 0.06)));
      if (L < minSeg * 2 + 1) continue;
      const sum = new Float32Array(L),
        cnt = new Float32Array(L);
      for (const i of c.px) {
        const v = (axis === "y" ? (i / gw) | 0 : i % gw) - a0;
        sum[v] += Math.max(0, d[i] - t);
        cnt[v]++;
      }
      const span = axis === "y" ? c.x1 - c.x0 + 1 : c.y1 - c.y0 + 1;
      const p0 = Array.from(sum, (s) => s / span);
      const p = p0.map((_, v) => (p0[Math.max(0, v - 1)] + p0[v] + p0[Math.min(L - 1, v + 1)]) / 3);
      const pre = p.slice(),
        suf = p.slice();
      for (let v = 1; v < L; v++) pre[v] = Math.max(pre[v - 1], p[v]);
      for (let v = L - 2; v >= 0; v--) suf[v] = Math.max(suf[v + 1], p[v]);
      for (let v = minSeg; v < L - minSeg; v++) {
        const peak = Math.min(pre[v], suf[v]);
        if (peak <= 0) continue;
        const r = p[v] / peak;
        if (r < 0.4 && (!best || r < best.depth)) best = { axis, at: a0 + v, depth: r };
      }
    }
    if (!best) return [c];
    const { axis, at } = best;
    const lo: number[] = [],
      hi: number[] = [];
    for (const i of c.px) ((axis === "y" ? (i / gw) | 0 : i % gw) < at ? lo : hi).push(i);
    return [lo, hi].filter((g) => g.length).flatMap((g) => valleyCut(box(g), depth + 1));
  };
  const units0 = blobs.flatMap((c) => splitBlob(c)).flatMap((c) => valleyCut(c));


  // 3. Надпись или сцена — первичный отсев. Надпись модель стёрла: у мастера в пятне резких
  //    краёв заметно больше, чем у копии; либо пятно в рамке надписи по разметке.
  //    Пятно на лице, у края кадра (виньетка/свет копии) или огромное — сцена.
  const gray = (a: Uint8ClampedArray) => {
    const o = new Float32Array(N);
    for (let i = 0; i < N; i++) o[i] = 0.299 * a[i * 4] + 0.587 * a[i * 4 + 1] + 0.114 * a[i * 4 + 2];
    return o;
  };
  const am = gray(gm),
    ap = gray(gp);
  const edge = (a: Float32Array, i: number) => {
    const x = i % gw,
      y = (i / gw) | 0;
    if (x < 1 || y < 1 || x >= gw - 1 || y >= gh - 1) return 0;
    return Math.abs(a[i + 1] - a[i - 1]) + Math.abs(a[i + gw] - a[i - gw]);
  };
  // Края пятна, где сырых отличий мало (язычок огня у бейджа, край перчатки, контур
  // персонажа, прилипший к слову), срезаем: надпись — плотная, прилипшее — редкое.
  const trim = (c: Comp): Comp | null => {
    let cur = c;
    for (const axis of ["y", "x"] as const) {
      const a0 = axis === "y" ? cur.y0 : cur.x0,
        a1 = axis === "y" ? cur.y1 : cur.x1;
      const proj = new Uint32Array(a1 - a0 + 1);
      for (const i of cur.px) if (raw[i]) proj[(axis === "y" ? (i / gw) | 0 : i % gw) - a0]++;
      const thr = Math.max(...proj) * 0.12;
      let lo2 = 0,
        hi2 = proj.length - 1;
      while (lo2 < hi2 && proj[lo2] < thr) lo2++;
      while (hi2 > lo2 && proj[hi2] < thr) hi2--;
      const px = cur.px.filter((i) => {
        const v = (axis === "y" ? (i / gw) | 0 : i % gw) - a0;
        return v >= lo2 - 1 && v <= hi2 + 1;
      });
      if (!px.length) return null;
      cur = box(px);
    }
    return cur;
  };
  const frac = (c: Comp): Box01 => ({
    x: c.x0 / gw,
    y: c.y0 / gh,
    w: (c.x1 - c.x0 + 1) / gw,
    h: (c.y1 - c.y0 + 1) / gh,
  });
  const hintOf = (c: Comp) => {
    const hit = new Map<number, number>();
    for (const i of c.px) {
      const fx = (i % gw) / gw,
        fy = ((i / gw) | 0) / gh;
      hints.forEach((hb, hi) => {
        if (inBox(fx, fy, hb.box, 0.25)) hit.set(hi, (hit.get(hi) ?? 0) + 1);
      });
    }
    const best = [...hit.entries()].sort((a, b) => b[1] - a[1])[0];
    return best && best[1] / c.px.length >= 0.3 ? hints[best[0]] : null;
  };

  const minArea = N * 0.0012; // слой мельче — не слой (блик, край персонажа)
  const minUnit = N * 0.0003; // «слово» мельче — пришивается к соседнему слову
  type Unit = { c: Comp; ratio: number; hint: CutHint | null };
  const units: Unit[] = [];
  const small: Comp[] = [];
  for (const c0 of units0) {
    if (c0.px.length > N * 0.3) continue;
    const c = c0.px.length >= minUnit ? trim(c0) : c0;
    if (!c) continue;
    let em = 0,
      ep = 0,
      onFace = 0;
    for (const i of c.px) {
      em += edge(am, i);
      ep += edge(ap, i);
      const fx = (i % gw) / gw,
        fy = ((i / gw) | 0) / gh;
      if (faces.some((b) => fx >= b.x && fx <= b.x + b.w && fy >= b.y && fy <= b.y + b.h)) onFace++;
    }
    const n = c.px.length;
    const ratio = (em + n) / (ep + n);
    const hint = hintOf(c);
    if (onFace / n > 0.5 && !hint) continue;
    if (n < minUnit) {
      small.push(c);
      continue;
    }
    const atEdge = c.x0 === 0 || c.y0 === 0 || c.x1 === gw - 1 || c.y1 === gh - 1;
    if (hint || (ratio >= 1.15 && !atEdge)) units.push({ c, ratio, hint });
  }
  if (!units.length) return null;
  // На отбор — не больше 48 «слов», крупные первыми.
  units.sort((a, b) => b.c.px.length - a.c.px.length).splice(48);

  // 4. Отбор моделью: каждое «слово» — в контексте (кусок мастера вокруг него, в рамке):
  //    накладной элемент рекламы (роль) или сцена (лого на кепке, надпись на фургоне, огонь).
  //    Пиксели режем только по своим пятнам — рамок у модели не просим.
  //    Отбор недоступен — по разметке и краям, строго.
  const verdict = classify ? await classify(mi, units.map((u) => frac(u.c))) : null;
  const roleOf: (string | null)[] = units.map((u, i) =>
    verdict ? (verdict[i] ?? null) : u.hint || u.ratio >= 1.6 ? (u.hint?.role ?? "headline") : null,
  );

  // 5. Элементы: «слова» одной роли, стоящие рядом (строки заголовка, иконка с подписью,
  //    буквы кнопки с плашкой), — один слой. Мелкие пятна у слова пришиваются к нему.
  const roles = [...new Set(roleOf.filter((r): r is string => !!r))];
  type Elem = { role: string; px: number[] };
  const elems: Elem[] = [];
  for (const role of roles) {
    const mask = new Uint8Array(N);
    units.forEach((u, i) => {
      if (roleOf[i] === role) for (const p of u.c.px) mask[p] = 1;
    });
    const near = dilate(mask, gw, gh, r1);
    for (const s of small) if (s.px.some((p) => near[p]) && !s.px.some((p) => mask[p])) for (const p of s.px) mask[p] = 1;
    const join = dilate(mask, gw, gh, r1 * 3);
    const lab = new Int32Array(N).fill(-1);
    const groups: number[][] = [];
    for (let s0 = 0; s0 < N; s0++) {
      if (!join[s0] || lab[s0] >= 0) continue;
      const g: number[] = [];
      const st = [s0];
      lab[s0] = groups.length;
      while (st.length) {
        const i = st.pop()!;
        if (mask[i]) g.push(i);
        const x = i % gw,
          y = (i / gw) | 0;
        for (const j of [x > 0 ? i - 1 : -1, x < gw - 1 ? i + 1 : -1, y > 0 ? i - gw : -1, y < gh - 1 ? i + gw : -1])
          if (j >= 0 && join[j] && lab[j] < 0) {
            lab[j] = groups.length;
            st.push(j);
          }
      }
      groups.push(g);
    }
    for (const g of groups) if (g.length >= minArea * 0.5) elems.push({ role, px: g });
  }
  const mc = pixels(mi, W, H),
    pc = pixels(pi, W, H);
  const makePiece = (c: Comp, lo: number, hi: number) => {
    const own = new Uint8Array(N);
    for (const i of c.px) own[i] = 1;
    const Sc = softMask(dilate(own, gw, gh, 1), gw, gh, W, H, Math.max(1, Math.round(W / gw / 2)));
    const pad = 3;
    const X0 = Math.max(0, Math.floor(((c.x0 - pad) / gw) * W)),
      Y0 = Math.max(0, Math.floor(((c.y0 - pad) / gh) * H)),
      X1 = Math.min(W, Math.ceil(((c.x1 + 1 + pad) / gw) * W)),
      Y1 = Math.min(H, Math.ceil(((c.y1 + 1 + pad) / gh) * H));
    const cw = X1 - X0,
      ch = Y1 - Y0;
    if (cw < 4 || ch < 4) return null;
    const A = new Float32Array(cw * ch);
    for (let y = 0; y < ch; y++)
      for (let x = 0; x < cw; x++) {
        const o = ((Y0 + y) * W + X0 + x) * 4;
        A[y * cw + x] = Math.min(1, Math.max(0, (dist(mc, pc, o) - lo) / (hi - lo)));
      }
    // +1 px по краю букв: сглаживание и тонкая обводка не обрезаются.
    const pc2 = document.createElement("canvas");
    pc2.width = cw;
    pc2.height = ch;
    const g2 = pc2.getContext("2d")!;
    const id = g2.createImageData(cw, ch);
    let x0 = cw,
      y0 = ch,
      x1 = -1,
      y1 = -1;
    for (let y = 0; y < ch; y++)
      for (let x = 0; x < cw; x++) {
        let a = A[y * cw + x];
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx,
              yy = y + dy;
            if (xx >= 0 && yy >= 0 && xx < cw && yy < ch) a = Math.max(a, A[yy * cw + xx] * 0.8);
          }
        const gi = (Y0 + y) * W + X0 + x;
        const alpha = Math.round(a * Sc[gi]);
        const o = gi * 4,
          q = (y * cw + x) * 4;
        id.data[q] = mc[o];
        id.data[q + 1] = mc[o + 1];
        id.data[q + 2] = mc[o + 2];
        id.data[q + 3] = alpha;
        if (alpha > 8) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    if (x1 < 0) return null;
    g2.putImageData(id, 0, 0);
    const tw = x1 - x0 + 1,
      th = y1 - y0 + 1;
    const out = document.createElement("canvas");
    out.width = tw;
    out.height = th;
    out.getContext("2d")!.drawImage(pc2, x0, y0, tw, th, 0, 0, tw, th);
    return { box: { x: (X0 + x0) / W, y: (Y0 + y0) / H, w: tw / W, h: th / H }, canvas: out };
  };
  type Kept = { c: Comp; role: string; text: string; box: Box01; canvas: HTMLCanvasElement };
  const kept: Kept[] = [];
  for (const e of elems) {
    const c = box(e.px);
    const p = makePiece(c, t * 0.4, t * 1.0);
    if (p) kept.push({ c, role: e.role, text: hintOf(c)?.text ?? "", box: p.box, canvas: p.canvas });
  }
  if (!kept.length) return null;

  // 6. Подложка: мастер, а под вырезанными элементами — чистая копия. Маска — та же, что
  //    ограничивает прозрачность слоёв (пятно +1 клетка, мягкий край): копия видна только
  //    там, где сверху лежит слой, — дыр в пересборке нет.
  const under = new Uint8Array(N);
  for (const { c } of kept) for (const i of c.px) under[i] = 1;
  const S = softMask(dilate(under, gw, gh, 1), gw, gh, W, H, Math.max(1, Math.round(W / gw / 2)));
  const plateC = document.createElement("canvas");
  plateC.width = W;
  plateC.height = H;
  const pg = plateC.getContext("2d")!;
  const pd = pg.createImageData(W, H);
  for (let i = 0; i < W * H; i++) {
    const a = S[i] / 255,
      o = i * 4;
    pd.data[o] = mc[o] * (1 - a) + pc[o] * a;
    pd.data[o + 1] = mc[o + 1] * (1 - a) + pc[o + 1] * a;
    pd.data[o + 2] = mc[o + 2] * (1 - a) + pc[o + 2] * a;
    pd.data[o + 3] = 255;
  }
  pg.putImageData(pd, 0, 0);

  const pieces: CutPiece[] = kept
    .sort((a, b) => a.box.y - b.box.y)
    .map((k) => ({ role: k.role, text: k.text, box: k.box, src: k.canvas.toDataURL("image/png") }));
  return { plate: plateC.toDataURL("image/jpeg", 0.92), pieces };
}

/** Отбор: по каждому «слову» (по порядку) — роль накладного элемента или null (сцена); null — отбор недоступен. */
export type CutClassifier = (master: HTMLImageElement, units: Box01[]) => Promise<(string | null)[] | null>;

/** Отбор моделью (/api/classify-layers): весь баннер + каждое «слово» в контексте, в рамке. */
export const classifyByModel: CutClassifier = async (master, units) => {
  try {
    const MW = master.naturalWidth,
      MH = master.naturalHeight;
    const shot = (sx: number, sy: number, sw: number, sh: number, L: number) => {
      const k = Math.min(1, L / Math.max(sw, sh));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(sw * k));
      c.height = Math.max(1, Math.round(sh * k));
      c.getContext("2d")!.drawImage(master, sx, sy, sw, sh, 0, 0, c.width, c.height);
      return { c, k };
    };
    const whole = shot(0, 0, MW, MH, 1024).c.toDataURL("image/jpeg", 0.85);
    // «Слово» с полями вокруг — чтобы было видно, на чём оно: на кепке, фургоне или поверх кадра.
    const crops = units.map((b) => {
      const x = b.x * MW,
        y = b.y * MH,
        w = b.w * MW,
        h = b.h * MH;
      const pad = Math.max(0.6 * Math.max(w, h), 0.06 * Math.max(MW, MH));
      const sx = Math.max(0, x - pad),
        sy = Math.max(0, y - pad);
      const sw = Math.min(MW, x + w + pad) - sx,
        sh = Math.min(MH, y + h + pad) - sy;
      const { c, k } = shot(sx, sy, sw, sh, 384);
      const g = c.getContext("2d")!;
      g.strokeStyle = "#00e5ff";
      g.lineWidth = 2;
      g.strokeRect((x - sx) * k - 3, (y - sy) * k - 3, w * k + 6, h * k + 6);
      return c.toDataURL("image/jpeg", 0.85);
    });
    const res = await apiFetch("/api/classify-layers", { method: "POST", json: { image: whole, crops } });
    if (!res.ok) return null;
    const data = (await res.json()) as { items?: { n: number; role: string; on?: string }[] };
    const out: (string | null)[] = units.map(() => null);
    for (const it of data.items ?? []) out[it.n - 1] = it.role === "scene" ? null : it.role;
    return out;
  } catch {
    return null;
  }
};
