// Логотип из файла на баннере: размер, место и подача. Чистые функции над пикселями —
// одни и те же на сервере (sharp, logoComposite.ts) и в браузере (канвас, bannerLayers.ts).
//
// Модель логотип не рисует: она оставляет спокойное место над заголовком, а место выбираем
// по готовой картинке — самый ровный участок, ближе к верху, не на тексте и не на герое.
// Если знак на этом месте теряется — тень, а если теряется сильно — подложка.

export type Frac = { x: number; y: number; w: number; h: number };
/** none — как есть; shadow — мягкая тень/свечение; plate — подложка со скруглением. */
export type LogoTreat = { kind: "none" | "shadow" | "plate"; tone: "dark" | "light" };
/** Логотип мастера: место знака, подача и пиксели мастера под ним (patch) с их рамкой. */
export type LogoLayer = {
  box: Frac;
  treat: LogoTreat;
  patch: string;
  patchBox: Frac;
};

/**
 * Размер знака в пикселях кадра W×H. Площадь — доля кадра, чтобы длинное лого и
 * круглый знак смотрелись одинаково; у мелких размеров доля больше — иначе не прочесть.
 */
export function logoSize(W: number, H: number, aspect: number): { w: number; h: number } {
  const px = W * H;
  const share = px < 60_000 ? 0.06 : px < 200_000 ? 0.04 : 0.026;
  let h = Math.sqrt((px * share) / aspect);
  h = Math.min(Math.max(h, 18), H * 0.55, Math.max(Math.min(W, H) * 0.16, 18));
  let w = h * aspect;
  const maxW = W * (W < H ? 0.46 : 0.34);
  if (w > maxW) [w, h] = [maxW, maxW / aspect];
  return { w: Math.round(w), h: Math.max(1, Math.round(h)) };
}

/** Рамка подложки вокруг знака (в долях) — поле зависит от высоты знака. */
export function plateBox(box: Frac, W: number, H: number): Frac {
  const hPx = box.h * H;
  const wPx = box.w * W;
  const p = Math.max(4, Math.round(Math.min(hPx, wPx) * 0.24));
  const py = Math.max(3, Math.round(p * 0.75));
  return { x: box.x - p / W, y: box.y - py / H, w: box.w + (2 * p) / W, h: box.h + (2 * py) / H };
}

/** Рамка, которую знак с тенью или подложкой может закрасить. */
export function inkBox(box: Frac, treat: LogoTreat, W: number, H: number): Frac {
  const b = plateBox(box, W, H);
  const grow = treat.kind === "none" ? 0.1 : 0.35;
  const p = Math.round(box.h * H * grow) + 4;
  const x0 = Math.max(0, Math.floor(b.x * W - p));
  const y0 = Math.max(0, Math.floor(b.y * H - p));
  const x1 = Math.min(W, Math.ceil((b.x + b.w) * W + p));
  const y1 = Math.min(H, Math.ceil((b.y + b.h) * H + p));
  return { x: x0 / W, y: y0 / H, w: (x1 - x0) / W, h: (y1 - y0) / H };
}

const lumOf = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

export type SlotOpts = {
  /** Поля кадра (доли): ближе к краю знак не ставим — при обрезке под формат его срежет. */
  margin?: { x: number; y: number };
};

/**
 * Место под знак w×h (доли кадра) на картинке d (RGBA, sw×sh — уменьшенная).
 * Возвращает рамку и цену: чем больше, тем «шумнее» место.
 */
export function pickLogoSlot(
  d: ArrayLike<number>,
  sw: number,
  sh: number,
  size: { w: number; h: number },
  opts: SlotOpts = {},
): Found {
  let best: Found | null = null;
  for (const f of scanSlots(d, sw, sh, size, opts)) if (!best || f.cost < best.cost) best = f;
  return best ?? { box: { x: (1 - size.w) / 2, y: 0.05, w: size.w, h: size.h }, noise: 999, cost: 999 };
}

type Found = { box: Frac; noise: number; cost: number };

/** Все места под знак с ценой каждого. */
function scanSlots(
  d: ArrayLike<number>,
  sw: number,
  sh: number,
  size: { w: number; h: number },
  opts: SlotOpts = {},
): Found[] {
  const L = new Float32Array(sw * sh);
  for (let i = 0; i < L.length; i++) L[i] = lumOf(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
  // Градиент по трём каналам: красный герой на синем фоне — край и при равной яркости.
  const G = new Float32Array(sw * sh);
  for (let y = 0; y < sh; y++)
    for (let x = 0; x < sw; x++) {
      const i = y * sw + x;
      const r = x < sw - 1 ? i + 1 : i;
      const b = y < sh - 1 ? i + sw : i;
      let s = 0;
      for (let c = 0; c < 3; c++)
        s += Math.abs(d[r * 4 + c] - d[i * 4 + c]) + Math.abs(d[b * 4 + c] - d[i * 4 + c]);
      G[i] = Math.min(160, s);
    }
  const integral = (a: Float32Array) => {
    const out = new Float64Array((sw + 1) * (sh + 1));
    for (let y = 0; y < sh; y++) {
      let row = 0;
      for (let x = 0; x < sw; x++) {
        row += a[y * sw + x];
        out[(y + 1) * (sw + 1) + x + 1] = out[y * (sw + 1) + x + 1] + row;
      }
    }
    return (x0: number, y0: number, x1: number, y1: number) =>
      out[y1 * (sw + 1) + x1] - out[y0 * (sw + 1) + x1] - out[y1 * (sw + 1) + x0] + out[y0 * (sw + 1) + x0];
  };
  const sumG = integral(G);
  const sumL = integral(L);
  const L2 = L.map((v) => v * v);
  const sumL2 = integral(L2);
  // Сильный край внутри рамки — буква или контур предмета: за каждый штраф сильнее среднего.
  const sumHard = integral(G.map((v) => (v > 60 ? 1 : 0)));

  const bw = Math.max(2, Math.round(size.w * sw));
  const bh = Math.max(2, Math.round(size.h * sh));
  // Воздух вокруг знака: подложка (четверть высоты) и ещё столько же до соседа.
  const pad = Math.max(1, Math.round(Math.min(bh, bw) * 0.5));
  const mx = Math.max(1, Math.round(sw * (opts.margin?.x ?? 0.07)));
  const my = Math.max(1, Math.round(sh * (opts.margin?.y ?? 0.07)));
  const found: Found[] = [];
  const step = Math.max(1, Math.round(Math.max(sw, sh) / 160));
  for (let y = my; y + bh <= sh - my; y += step)
    for (let x = mx; x + bw <= sw - mx; x += step) {
      const x0 = Math.max(0, x - pad), y0 = Math.max(0, y - pad);
      const x1 = Math.min(sw, x + bw + pad), y1 = Math.min(sh, y + bh + pad);
      const n = (x1 - x0) * (y1 - y0);
      const g = sumG(x0, y0, x1, y1) / n;
      const m = sumL(x0, y0, x1, y1) / n;
      const std = Math.sqrt(Math.max(0, sumL2(x0, y0, x1, y1) / n - m * m));
      const hard = sumHard(x0, y0, x1, y1) / n;
      // Чужой предмет у самого угла теряется в среднем по рамке — смотрим и по клеткам 4×2.
      let cell = 0;
      for (let j = 0; j < 2; j++)
        for (let i = 0; i < 4; i++) {
          const ax = Math.floor(x0 + ((x1 - x0) * i) / 4), ay = Math.floor(y0 + ((y1 - y0) * j) / 2);
          const bx = Math.ceil(x0 + ((x1 - x0) * (i + 1)) / 4), by = Math.ceil(y0 + ((y1 - y0) * (j + 1)) / 2);
          cell = Math.max(cell, sumHard(ax, ay, bx, by) / ((bx - ax) * (by - ay)));
        }
      const noise = g * 1.2 + std * 0.7 + Math.max(hard * 420, cell * 190);
      // Предпочтения: верх; в широком кадре — левый край, в квадрате и высоком — центр.
      // Низ — крайний случай: там кнопка и ряд преимуществ.
      const cx = (x + bw / 2) / sw, cy = (y + bh / 2) / sh;
      let place = cy < 0.22 ? cy * 14 : 3 + (cy - 0.22) * 70 + (cy > 0.5 ? 25 : 0);
      const wide = sw > sh * 1.15;
      place += Math.min(
        (Math.abs(x - mx) / sw) * 40 + (wide ? 0 : 7),
        Math.abs(cx - 0.5) * 40 + (wide ? 3 : 0),
        (Math.abs(sw - mx - x - bw) / sw) * 40 + (wide ? 6 : 9),
      );
      const cost = noise + place;
      found.push({ box: { x: x / sw, y: y / sh, w: size.w, h: size.h }, noise, cost });
    }
  return found;
}

/** Спокойнее этого место не ищем; шумнее — пробуем знак поменьше. */
const CALM = 46;
/** Место под знак: сначала полный размер, а если спокойного места нет — до 65% от него. */
export function placeLogo(
  d: ArrayLike<number>,
  sw: number,
  sh: number,
  size: { w: number; h: number },
  opts: SlotOpts = {},
): { box: Frac; noise: number } {
  let best: Found | null = null;
  for (const k of [1, 0.82, 0.65]) {
    const r = pickLogoSlot(d, sw, sh, { w: size.w * k, h: size.h * k }, opts);
    // Спокойно и место хорошее (не низ) — берём сразу; иначе сравниваем с местом помельче.
    if (r.noise <= CALM && r.box.y < 0.5) return r;
    const cost = r.cost + (1 - k) * 45;
    if (!best || cost < best.cost) best = { ...r, cost };
  }
  return best!;
}

/** Кандидат: рамка знака, она же с подложкой (frame), k — доля от полного размера. */
export type LogoSlot = { box: Frac; frame: Frac; noise: number; k: number };

/**
 * До max разных мест под знак, от лучшего к худшему. Только чистые: рамка с воздухом без букв
 * и резких контуров; чистых нет — просто самые спокойные. На каждом месте знак такого
 * размера, какой там помещается (до 55% от полного).
 */
export function logoSlots(
  d: ArrayLike<number>,
  sw: number,
  sh: number,
  size: { w: number; h: number },
  opts: SlotOpts = {},
  max = 8,
): LogoSlot[] {
  const all: (Found & { k: number })[] = [];
  for (const k of [1, 0.88, 0.76, 0.65, 0.55])
    for (const f of scanSlots(d, sw, sh, { w: size.w * k, h: size.h * k }, opts))
      all.push({ ...f, cost: f.cost + (1 - k) * 120, k });
  const clash = (a: Frac, b: Frac) => {
    const ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    return ix > 0 && iy > 0 && ix * iy > 0.02 * Math.min(a.w * a.h, b.w * b.h);
  };
  all.sort((a, b) => a.cost - b.cost);
  const out: LogoSlot[] = [];
  const take = (list: typeof all, upTo: number) => {
    for (const f of list) {
      if (out.length >= upTo) return;
      const frame = plateBox(f.box, sw, sh);
      if (!out.some((o) => clash(o.frame, frame))) out.push({ box: f.box, frame, noise: f.noise, k: f.k });
    }
  };
  take(all.filter((f) => f.noise <= CALM * 1.5), max - 2);
  // Сверху пускаем и места пошумнее (мягкий край рамки, огни): решит зрение.
  if (!out.some((o) => o.box.y < 0.2)) take(all.filter((f) => f.box.y < 0.2 && f.noise <= CALM * 2.6), out.length + 3);
  if (!out.length) take(all, max);
  return out;
}

/**
 * Как подать знак, чтобы не потерялся: logo и bg — RGBA одного размера
 * (знак на прозрачном и кусок баннера под ним).
 * noise — шумность места: на пёстром фоне тень нужна и контрастному знаку, а на очень
 * пёстром — подложка.
 */
export function logoTreat(logo: ArrayLike<number>, bg: ArrayLike<number>, noise = 0): LogoTreat {
  let n = 0, lost = 0, lostDark = 0, lostLight = 0, bgL = 0, lum = 0;
  let opaque = true;
  const dist = (i: number, r: number, g: number, b: number) => {
    const dl = Math.abs(lumOf(logo[i], logo[i + 1], logo[i + 2]) - lumOf(r, g, b));
    const dc = Math.abs(logo[i] - r) + Math.abs(logo[i + 1] - g) + Math.abs(logo[i + 2] - b);
    return dl + dc * 0.12;
  };
  for (let i = 0; i + 3 < logo.length; i += 4) {
    const a = logo[i + 3];
    if (a < 250) opaque = false;
    if (a < 128) continue;
    n++;
    lum += lumOf(logo[i], logo[i + 1], logo[i + 2]);
    bgL += lumOf(bg[i], bg[i + 1], bg[i + 2]);
    if (dist(i, bg[i], bg[i + 1], bg[i + 2]) < 62) lost++;
    if (dist(i, 14, 12, 24) < 62) lostDark++;
    if (dist(i, 250, 250, 250) < 62) lostLight++;
  }
  if (!n) return { kind: "none", tone: "dark" };
  // Файл без прозрачности сам себе подложка.
  if (opaque) return { kind: "shadow", tone: "dark" };
  // Цвет, на котором знак читается лучше: тень светлому знаку — тёмная, и наоборот.
  const tone: LogoTreat["tone"] = lostDark <= lostLight ? "dark" : "light";
  const share = lost / n;
  if (noise > CALM * 1.7) return { kind: "plate", tone };
  if (share < 0.12) return { kind: noise > CALM || (lum > bgL && share > 0.02) ? "shadow" : "none", tone };
  if (share < 0.3) return { kind: "shadow", tone };
  return { kind: "plate", tone };
}

export const PLATE_FILL = { dark: "rgba(12,10,22,0.82)", light: "rgba(255,255,255,0.94)" } as const;
export const SHADOW_FILL = { dark: "rgba(0,0,0,0.75)", light: "rgba(255,255,255,0.85)" } as const;
export const plateRadius = (wPx: number, hPx: number) => Math.round(Math.min(wPx, hPx) * 0.24);
export const shadowBlur = (hPx: number) => Math.max(2, Math.round(hPx * 0.14));
