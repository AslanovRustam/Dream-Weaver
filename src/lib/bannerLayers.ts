// Тонкие форматы баннеров (728×90, 970×90, 468×60, 320×50, 160×600, 300×1050…)
// собираются слоями, а не кропом мастера.
//
// Модель не рисует 8:1 (максимум 3:1), а кроп из 16:9 режет героя и текст. Поэтому:
//   1. «чистая подложка» — та же сцена и персонаж, что в мастере, но без единого
//      текста (generate-image с plate: wide → 3:1, герой слева; tall → 1:3, герой внизу);
//   2. поверх код кладёт лого, заголовок, оффер и кнопку — шрифт и кириллица всегда
//      верные, текст читается на любом размере, автоподгонка как у кнопок плейблов.
//
// layoutBanner — чистая раскладка (без DOM, проверяется в scripts/banner-layers-check.mts),
// renderBanner — отрисовка раскладки на canvas в браузере.

import { drawLogo } from "./logoCanvas";
import { logoTreat, type LogoTreat } from "./logoLayer";
import { cleanTexts, compactOffer, fontSizer, isMicroStrip, LINE, mainPart, MICRO_READ_PX, offerRows, poster, stripText, wrapUnits, type PosterRow } from "./bannerPoster";
import { softenHeroCuts, type HeroCuts } from "./heroEdge";
import { artWords, dropCrumbs, type ArtPiece } from "./textArt";

export { cleanTexts, compactOffer, offerRows, wrapUnits };

/**
 * strip / tower — тонкие форматы (статика и GIF); square / landscape / portrait —
 * остальные пропорции: статика у них от модели, а GIF собирается слоями.
 */
export type LayerKind = "strip" | "tower" | "square" | "landscape" | "portrait";

/** Связки не сверяем: строки оффера пишут «и 100 фриспинов» как «+ 100 фриспинов». */
const LINK = new Set(["+", "&", "И", "І", "ТА", "AND", "Y", "E", "UND", "ET"]);
const core = (ws: string[]) => ws.map((x) => x.replace(/^\+(?=\d)/, "")).filter((x) => !LINK.has(x));

/** Какие размеры собираем слоями: очень вытянутые. Остальные — как раньше (i2i + кроп). */
export function layerKind(w: number, h: number): LayerKind | null {
  if (w / h >= 3.2) return "strip";
  if (h / w >= 2.2) return "tower";
  return null;
}

/** sub — доп-текст (подзаголовок): в статике не помещается, в GIF — отдельным кадром. */
/** Форма для GIF: тонкие — как в статике, остальные — квадрат / горизонталь / портрет. */
export function gifKind(w: number, h: number): LayerKind {
  const k = layerKind(w, h);
  if (k) return k;
  const r = w / h;
  return r >= 1.3 ? "landscape" : r <= 0.87 ? "portrait" : "square";
}

/** Подложка каждой формы — как её рисует generate-image (plate). */
export const PLATES: Record<LayerKind, { w: number; h: number; ratio: string }> = {
  strip: { w: 1536, h: 512, ratio: "3:1" },
  tower: { w: 512, h: 1536, ratio: "1:3" },
  square: { w: 1024, h: 1024, ratio: "1:1" },
  landscape: { w: 1536, h: 1024, ratio: "3:2" },
  portrait: { w: 1024, h: 1536, ratio: "2:3" },
};

/**
 * Какой подложкой собирается статика формы: квадрат — горизонтальной (герой справа, текст
 * колонкой слева): в квадратной тексту над головой героя остаётся полоска.
 */
export const plateForm = (kind: LayerKind): LayerKind => (kind === "square" ? "landscape" : kind);

export type BannerTexts = {
  headline: string;
  offer: string;
  cta: string;
  sub?: string;
  /** Мелкая подпись к офферу (условие), если осталось место — остаток склеенного оффера мастера. */
  note?: string;
  /** Лица на подложках форм (read-layout по подложке) — на них не кладётся ничего. */
  plateHeads?: Partial<Record<LayerKind, Box01[]>>;
  /** Списки преимуществ мастера по бокам (пересборка мастера в «Слоях»). */
  sideL?: string[];
  sideR?: string[];
  /** У мастера была плашка 18+. */
  age?: boolean;
  /** Название бренда — в свободную верхнюю плашку мастера (если она была). */
  brand?: string;
  /** Слоган из логотипа мастера («PLAY BIGGER») — мелко под брендом, не в заголовок. */
  tagline?: string;
  /** Преимущества рядом (у мастера были строкой внизу, а не колонками по бокам). */
  row?: string[];
  /** Разметка мастера — сохраняется в карточку вместе с текстами. */
  layout?: TextSlots | null;
};

/** Рамка в долях кадра (0..1). */
export type Box01 = { x: number; y: number; w: number; h: number };
/** Места надписей мастера (разница мастера и его чистой копии). */
export type TextSlots = {
  /** Пятна разницы мастер ↔ чистая копия (запасной путь), от крупного к мелкому. */
  blocks: Box01[];
  btn?: Box01;
  /** Из разметки мастера (read-layout): места по ролям надписей. */
  head?: Box01;
  /** Строки заголовка мастера сверху вниз (текст и рамка каждой): «APPARAT» мелко,
   *  «SLOT» крупно — пересборка повторяет те же строки и их пропорции кегля. */
  headRows?: { text: string; box: Box01 }[];
  offer?: Box01;
  brand?: Box01;
  /** Ряд преимуществ (у мастера — внизу). */
  row?: Box01;
  /** Лица персонажей — на них не кладётся ничего. */
  faces?: Box01[];
};

/** Декор листа (generate-text-art, kind "decor"): лавр (левая ветвь), корона, искра. */
export type DecorName = "laurel" | "crown" | "sparkle";

export type LayerOpts = {
  texts: BannerTexts;
  /** Цвет кнопки и оффера. */
  accent: string;
  /** Есть ли лого (сама картинка — у renderBanner). */
  logo?: { w: number; h: number } | null;
  /** Место логотипа на мастере — пересборка мастера ставит его туда же. */
  logoBox?: Box01;
  /** Кнопка-ассет (нарисована моделью вместе с надписью) — её пропорции; нет — кнопка кодом. */
  ctaArt?: { w: number; h: number } | null;
  /** Кадр GIF «лого»: лого крупно в зоне текста, без надписей. */
  logoHero?: boolean;
  /** Строка одиночным кадром — акцентным цветом (кадр оффера). */
  lineAccent?: boolean;
  /** Персонаж отдельным слоем (фон без него) — пропорции вырезки; код ставит его с учётом текста. */
  /** cuts — длинный срез у края вырезки: ставим этим краем вплотную к краю баннера. */
  hero?: { w: number; h: number; cuts?: HeroCuts | null } | null;
  /** Пересборка самого мастера: подложка — его чистая копия, заголовок сверху, оффер и кнопка снизу. */
  split?: boolean;
  /** Размер картинки подложки (нет — как у формы, PLATES). */
  plateSize?: { w: number; h: number };
  /** Лица на подложке с персонажем внутри — граница текста и кнопки. */
  plateFaces?: Box01[];
  /** Декор, нарисованный моделью в стиле мастера, — пропорции каждого элемента. */
  decor?: Partial<Record<DecorName, { w: number; h: number }>> | null;
  /** Где у мастера стояли заголовок, оффер и кнопка — туда и кладём новые. */
  slots?: TextSlots | null;
  /** Надписи, вырезанные из пикселей мастера (masterCut): каждая — на своё место, как у мастера.
   *  Есть — раскладка не нужна: подложка + эти слои. Картинки — у renderBanner (pieceSrc). */
  pieces?: { box: Box01; role: string }[] | null;
  /** Какая из вырезок — логотип из файла (role "brand", как и вырезанные надписи бренда). */
  logoPiece?: number;
};

/** Ширина строки текста данным шрифтом (canvas.measureText или оценка в проверке). */
export type Measure = (text: string, font: string) => number;

export type Box = { x: number; y: number; w: number; h: number };
export type TextOp = {
  kind: "text";
  text: string;
  x: number;
  y: number;
  size: number;
  font: string;
  color: string;
  align: CanvasTextAlign;
  maxW: number;
  /** Текст кнопки — всегда шрифтом, не надписями-ассетами. */
  noArt?: boolean;
};
export type Op =
  | { kind: "plate"; mode: "strip-left" | "cover"; box: Box; shift?: { x: number; y: number } }
  | { kind: "shade"; dir: "right" | "top" | "left" | "bottom" | "full"; box: Box }
  | { kind: "logo"; box: Box }
  | { kind: "hero"; box: Box }
  | { kind: "decor"; name: DecorName; box: Box; flip?: boolean }
  | { kind: "badge"; text: string; box: Box }
  | { kind: "button"; box: Box; color: string; art?: boolean }
  | { kind: "piece"; i: number; role: string; box: Box }
  | TextOp;

export const HEAD_FONT = `"Unbounded","Arial Black",Arial,sans-serif`;
export const BODY_FONT = `"Manrope","Segoe UI",Roboto,Arial,sans-serif`;
const font = (weight: number, size: number, family: string) =>
  `${weight} ${Math.round(size * 10) / 10}px ${family}`;

/** Самый крупный кегль от max вниз до min, при котором строка влезает в ширину; null — не влезает. */
function fitSize(
  m: Measure,
  text: string,
  weight: number,
  family: string,
  maxW: number,
  max: number,
  min: number,
): number | null {
  for (let s = max; s >= min; s -= 0.5) if (m(text, font(weight, s, family)) <= maxW) return s;
  return null;
}

/** Перенос по словам в не более чем lines строк заданной ширины. */
function wrap(m: Measure, text: string, f: string, maxW: number, lines: number): string[] | null {
  // Кусок шире строки — смысл не рвём: не влезает (вызывающий возьмёт сжатый оффер или
  // кегль мельче). Делим на слова только одно слово-кусок не делится — тогда тоже нет.
  const units = wrapUnits(text).map((u) => u.join(" "));
  const out: string[] = [];
  let cur = "";
  for (const u of units) {
    const t = cur ? `${cur} ${u}` : u;
    if (m(t, f) <= maxW) cur = t;
    else {
      if (!cur) return null; // одно слово шире строки
      out.push(cur);
      cur = u;
    }
  }
  if (cur) out.push(cur);
  return out.length <= lines ? out : null;
}

/** Контрастный цвет текста на кнопке. */
export function inkOn(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return "#0b0815";
  const n = parseInt(m[1], 16);
  const l = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return l > 0.6 ? "#0b0815" : "#ffffff";
}

export function layoutBanner(
  w: number,
  h: number,
  kind: LayerKind,
  o: LayerOpts,
  m: Measure,
): Op[] {
  // Вырезанные из мастера надписи — ровно на свои места, без перенабора.
  // Пустой список — пересборка = сам мастер (вырезать не вышло), тоже без перенабора.
  if (o.pieces)
    return [
      { kind: "plate", mode: "cover", box: { x: 0, y: 0, w, h } },
      ...o.pieces.map((p, i): Op => ({
        kind: "piece",
        i,
        role: p.role,
        box: { x: p.box.x * w, y: p.box.y * h, w: p.box.w * w, h: p.box.h * h },
      })),
    ];
  if (o.split && kind !== "strip" && kind !== "tower") return layoutSplit(w, h, o, m);
  if (kind === "square" && w < 250 && h < 250 && o.texts.offer.trim() && !o.logoHero && !o.hero) return layoutTextOnly(w, h, o, m);
  if (kind !== "strip" && Math.min(w, h) <= 250 && !o.logoHero) return layoutTinyColumn(w, h, kind, o, m);
  return kind === "strip" ? layoutStrip(w, h, o, m) : layoutColumn(w, h, kind, o, m);
}

/**
 * Совсем мелкий квадрат (125×125): персонаж в таком размере не читается и мешает тексту —
 * главное донести оффер (правило пользователя). Фон подложки затемнён, сверху вниз по центру
 * одна группа: оффер (число, строки) и кнопка; лого, заголовок и 18+ не влезают читаемо.
 */
function layoutTextOnly(w: number, h: number, o: LayerOpts, m: Measure): Op[] {
  const ops: Op[] = [
    { kind: "plate", mode: "cover", box: { x: 0, y: 0, w, h } },
    { kind: "shade", dir: "full", box: { x: 0, y: 0, w, h } },
  ];
  const pad = Math.max(5, Math.round(w * 0.07));
  const G = Math.round(pad * 0.8);
  const colW = w - pad * 2;
  const cx = w / 2;
  const ctaAny = !!o.ctaArt || !!o.texts.cta.trim();
  const bTry = ctaAny ? buttonOps(o, m, colW * 0.8, h * 0.2, () => ({ x: 0, y: 0 })) : null;
  const bh = bTry?.box?.h ?? 0;
  // Лого и 18+ — только где читаемы (от 150 px): сверху знак, под кнопкой дисклеймер.
  const roomy = w >= 150;
  let lw = 0, lh = 0;
  if (roomy && o.logo) {
    const k = Math.min((colW * 0.6) / o.logo.w, (h * 0.1) / o.logo.h);
    [lw, lh] = [Math.round(o.logo.w * k), Math.round(o.logo.h * k)];
  }
  const note = roomy ? (o.texts.note ?? "").trim() : "";
  const noteFont = (sz: number) => font(700, sz, BODY_FONT);
  const nSize = note ? Math.min(h * 0.045, fontSizer(m, noteFont)(note, colW)) : 0;
  const nH = nSize >= 7 ? Math.round(nSize * 1.2 + G * 0.5) : 0;
  const others = (lh ? lh + G : 0) + (bh ? bh + G : 0) + nH;
  const p = poster(m, headFont, { headline: "", offer: o.texts.offer, note: "" }, colW, h - pad * 2 - others, 7, true);
  let y = Math.round((h - (p?.height ?? 0) - others) / 2);
  if (lh) {
    ops.push({ kind: "logo", box: { x: Math.round(cx - lw / 2), y, w: lw, h: lh } });
    y += lh + G;
  }
  for (const r of p?.rows ?? []) {
    y += r.gap;
    ops.push(rowOp(r, cx, y, "center", colW, o));
    y += r.size * LINE;
  }
  if (ctaAny) {
    const by = Math.round(y + G);
    ops.push(...buttonOps(o, m, colW * 0.8, h * 0.2, (bw) => ({ x: Math.round(cx - bw / 2), y: by })).ops);
    y = by + bh;
  }
  if (nH) ops.push({ kind: "text", text: note, x: cx, y: y + G * 0.5 + nSize * 0.62, size: nSize, font: noteFont(nSize), color: "#ffffffd9", align: "center", maxW: colW, noArt: true });
  return ops;
}

/**
 * Мелкая колонка (160×90, 125×125, 180×150): всё сразу не влезает, и афиша теряла оффер, оставляя заголовок.
 * Как у мелких полос: оффер главный — убираем по очереди заголовок, дисклеймер, лого, кнопку,
 * пока оффер не встанет целиком и читаемо; иначе — вариант с самым крупным текстом.
 */
function layoutTinyColumn(w: number, h: number, kind: LayerKind, o: LayerOpts, m: Measure): Op[] {
  const offer = o.texts.offer.trim();
  if (!offer) return layoutColumn(w, h, kind, o, m);
  const t = { ...o.texts, headline: "" };
  const steps: LayerOpts[] = [
    o,
    { ...o, texts: t },
    { ...o, texts: { ...t, note: "" } },
    { ...o, texts: { ...t, note: "" }, logo: null },
    { ...o, texts: { ...t, note: "", cta: "" }, logo: null, ctaArt: null },
  ];
  let best: { ops: Op[]; px: number } | null = null;
  for (const v of steps) {
    const ops = layoutColumn(w, h, kind, v, m);
    if (!offerWhole(ops, offer)) continue;
    const sizes = ops.flatMap((op) => (op.kind === "text" && !op.noArt ? [op.size] : []));
    const px = sizes.length ? Math.min(...sizes) : 0;
    if (px >= 8) return ops;
    if (!best || px > best.px) best = { ops, px };
  }
  // Целиком не встал ни в одном варианте (125×125) — последний: в нём у оффера больше всего места.
  return best?.ops ?? layoutColumn(w, h, kind, steps[steps.length - 1], m);
}

// Как у мастера: подложка — его же чистая копия во весь кадр. Места надписей — из разметки
// мастера (o.slots: роли и рамки надписей, лица) или по разнице с чистой копией; нет мест —
// заголовок сверху, оффер и кнопка снизу.
// ЖЁСТКОЕ ПРАВИЛО: на лица персонажей не ложится ничего — ни текст, ни кнопка, ни декор.
// Зоны текста обрезаются вокруг лиц, а что всё равно задело лицо — не ставится.
function layoutSplit(w: number, h: number, o: LayerOpts, m: Measure): Op[] {
  const S = o.slots ?? null;
  const ops: Op[] = [{ kind: "plate", mode: "cover", box: { x: 0, y: 0, w, h } }];
  const hasSlots = !!S && (!!S.head || !!S.offer || S.blocks.length > 0);
  if (!hasSlots)
    ops.push(
      { kind: "shade", dir: "top", box: { x: 0, y: 0, w, h: Math.round(h * 0.3) } },
      { kind: "shade", dir: "bottom", box: { x: 0, y: Math.round(h * 0.58), w, h: h - Math.round(h * 0.58) } },
    );
  const decorAt = ops.length;
  const pad = Math.round(Math.min(w, h) * 0.05);
  const colW = w - pad * 2;
  const dec = o.decor ?? {};
  const px = (b: Box01): Box => ({ x: b.x * w, y: b.y * h, w: b.w * w, h: b.h * h });
  const faces = (S?.faces ?? []).map(px).map((f) => ({
    x: f.x - f.w * 0.08, y: f.y - f.h * 0.08, w: f.w * 1.16, h: f.h * 1.16,
  }));
  const hits = (b: Box) => faces.some((f) => b.x < f.x + f.w && b.x + b.w > f.x && b.y < f.y + f.h && b.y + b.h > f.y);
  /** Часть зоны без лиц: самая большая из областей над / под / слева / справа от лица. */
  const clear = (z: Box): Box => {
    let r = z;
    for (const f of faces) {
      if (!(r.x < f.x + f.w && r.x + r.w > f.x && r.y < f.y + f.h && r.y + r.h > f.y)) continue;
      const parts: Box[] = [
        { x: r.x, y: r.y, w: r.w, h: f.y - r.y },
        { x: r.x, y: f.y + f.h, w: r.w, h: r.y + r.h - (f.y + f.h) },
        { x: r.x, y: r.y, w: f.x - r.x, h: r.h },
        { x: f.x + f.w, y: r.y, w: r.x + r.w - (f.x + f.w), h: r.h },
      ].filter((p) => p.w > 0 && p.h > 0);
      r = parts.sort((p, q) => q.w * q.h - p.w * p.h)[0] ?? { ...r, h: 0 };
    }
    return r;
  };
  const textBox = (op: TextOp): Box => {
    const tw = Math.min(op.maxW, m(op.text, op.font));
    const x = op.align === "center" ? op.x - tw / 2 : op.align === "right" ? op.x - tw : op.x;
    return { x, y: op.y - op.size * 0.55, w: tw, h: op.size * 1.1 };
  };
  const push = (op: Op) => {
    // Последний рубеж правила лиц: элемент, задевший лицо, не ставится.
    const b = op.kind === "text" ? textBox(op) : "box" in op ? op.box : null;
    if (b && op.kind !== "plate" && op.kind !== "shade" && hits(b)) return false;
    if (op.kind === "decor") ops.splice(decorAt, 0, op);
    else ops.push(op);
    return true;
  };

  // Роли мест: из разметки по ролям; иначе по пятнам разницы (оффер с числом — в самое
  // крупное, заголовок — над ним; без оффера заголовок — в самое крупное).
  const blocks = S?.blocks ?? [];
  const hasOffer = !!o.texts.offer.trim();
  const offerS = S?.offer ?? (hasOffer ? blocks[0] : undefined);
  const headS =
    S?.head ??
    (hasOffer ? blocks.slice(1).filter((b) => b.y + b.h <= (offerS?.y ?? 1) + 0.03)[0] : blocks[0]);
  const brandS =
    S?.brand ?? (S?.head ? undefined : blocks.find((b) => b !== offerS && b !== headS && b.y < 0.3 && b.h < 0.14));

  // ---- заголовок
  let hz: Box = { x: pad, y: pad, w: colW, h: h * 0.22 };
  if (headS) {
    const b = px(headS);
    const ww = Math.min(colW, b.w * 1.08);
    // Ось — по самой крупной строке мастера: рамки мелких строк модель часто даёт шире.
    const big = [...(S?.headRows ?? [])].sort((p, q) => q.box.h - p.box.h)[0];
    const cx = big ? (big.box.x + big.box.w / 2) * w : b.x + b.w / 2;
    hz = { x: Math.max(pad * 0.5, Math.min(w - pad * 0.5 - ww, cx - ww / 2)), y: b.y, w: ww, h: b.h };
  }
  if (o.logo && (o.logoBox || brandS)) {
    const b = px((o.logoBox ?? brandS)!);
    const k = Math.min(b.w / o.logo.w, b.h / o.logo.h);
    const lw = Math.round(o.logo.w * k), lh = Math.round(o.logo.h * k);
    push({ kind: "logo", box: { x: Math.round(b.x + (b.w - lw) / 2), y: Math.round(b.y + (b.h - lh) / 2), w: lw, h: lh } });
  } else if (o.logo) {
    const lh = Math.round(h * 0.07);
    const lw = Math.min(colW * 0.3, Math.round((lh * o.logo.w) / Math.max(1, o.logo.h)));
    const ly = headS ? Math.max(pad * 0.4, hz.y - lh - pad * 0.3) : hz.y;
    push({ kind: "logo", box: { x: Math.round(hz.x + hz.w / 2 - lw / 2), y: Math.round(ly), w: lw, h: lh } });
    if (!headS) hz = { ...hz, y: hz.y + lh + pad * 0.4 };
  } else if (dec.crown && !headS) {
    // Корона — только в стандартной раскладке: в местах мастера над заголовком обычно
    // уже стоит что-то из сцены (у короля — своя корона, вышло две).
    const ch = Math.round(h * 0.06);
    const cw = Math.round((ch * dec.crown.w) / Math.max(1, dec.crown.h));
    const cy = Math.max(pad * 0.3, hz.y - ch * 0.75);
    if (push({ kind: "decor", name: "crown", box: { x: Math.round(hz.x + hz.w / 2 - cw / 2), y: Math.round(cy), w: cw, h: ch } }))
      hz = { ...hz, y: Math.round(cy + ch * 0.85) };
  }
  // Кнопки у мастера не было, а колонка текста сбоку — кнопка встанет под заголовком
  // (см. «кнопка» ниже). Заголовок поднимаем на половину её высоты: группа «заголовок +
  // кнопка» стоит по центру прежнего места заголовка, а не сползает к полу. Выше бренда — нет.
  const colBtn = !S?.btn && !!headS && !hasOffer && !!o.texts.cta.trim();
  if (colBtn) {
    const top = brandS ? px(brandS).y + px(brandS).h + pad * 0.5 : pad;
    hz = { ...hz, y: Math.max(top, hz.y - (pad * 0.7 + h * 0.1) / 2) };
  }
  hz = clear(hz);
  const headline = o.texts.headline.trim().toUpperCase();
  let headBottom = hz.y;
  /** Строки заголовка по центру места: каждая своим кеглем. false — задела лицо. */
  const placeHead = (rows: { text: string; size: number }[]) => {
    const hcx = hz.x + hz.w / 2;
    const total = rows.reduce((t, r) => t + r.size * 1.05, 0);
    let yy = hz.y + (hz.h - total) / 2;
    const y0 = yy;
    const lineOps: TextOp[] = rows.map((r) => {
      const op: TextOp = { kind: "text", text: r.text, x: hcx, y: yy + r.size * 0.52, size: r.size, font: font(900, r.size, HEAD_FONT), color: "#ffffff", align: "center", maxW: hz.w };
      yy += r.size * 1.05;
      return op;
    });
    // Блок целиком: задела лицо хоть одна строка — мельче, а не без строки.
    if (lineOps.some((op) => hits(textBox(op)))) return false;
    const headW = Math.max(...rows.map((r) => m(r.text, font(900, r.size, HEAD_FONT))));
    lineOps.forEach(push);
    headBottom = y0 + total;
    if (dec.sparkle) {
      const sz = Math.round(Math.min(w, h) * 0.07);
      for (const [x, y] of [
        [hcx - headW / 2 - sz * 0.35, y0 - sz * 0.25],
        [hcx + headW / 2 - sz * 0.65, headBottom - sz * 0.75],
      ])
        push({ kind: "decor", name: "sparkle", box: { x: Math.round(x), y: Math.round(y), w: sz, h: sz } });
    }
    return true;
  };
  if (headline && hz.h > 10) {
    let placed = false;
    // Строки мастера: тот же текст по строкам — те же строки и пропорции кегля
    // («APPARAT» мелко, «SLOT» крупно, «TOURNAMENT» средне), а не перенос по ширине.
    const rows = S?.headRows ?? [];
    const key = (s: string) => s.toUpperCase().replace(/[^\p{L}\p{N}]/gu, "");
    if (rows.length >= 2 && key(rows.map((r) => r.text).join("")) === key(headline)) {
      // Кегль строки ~ высота её рамки (заглавные ≈ 0.78 кегля); общий множитель — чтобы
      // самая широкая влезла в ширину места, а все вместе — в его высоту.
      const base = rows.map((r) => ({ text: r.text.toUpperCase(), size: (r.box.h * h) / 0.78 }));
      let k = Math.min(
        1.1,
        hz.h / base.reduce((t, r) => t + r.size * 1.05, 0),
        ...base.map((r) => hz.w / Math.max(1, m(r.text, font(900, r.size, HEAD_FONT)))),
      );
      for (; !placed && k > 0 && Math.min(...base.map((r) => r.size * k)) >= 9; k *= 0.94)
        placed = placeHead(base.map((r) => ({ text: r.text, size: r.size * k })));
    }
    if (!placed) {
      // Высокое место заголовка мастера (афиша в 3 строки) — до 3–4 строк, а не 2 мелкие
      // посередине с пустотой сверху и снизу. У мастера было n строк — сначала ровно n.
      const n = rows.length;
      const maxLines = Math.max(n, hz.h > hz.w * 0.55 ? 4 : hz.h > hz.w * 0.3 ? 3 : 2);
      for (const exact of n >= 2 ? [true, false] : [false]) {
        if (placed) break;
        for (let s = Math.min(hz.h * 0.62, hz.w * 0.16); s >= 9; s -= 1) {
          const ls = wrap(m, headline, font(900, s, HEAD_FONT), hz.w, maxLines);
          if (!ls || ls.length * s * 1.05 > hz.h || (exact && ls.length !== n)) continue;
          if ((placed = placeHead(ls.map((text) => ({ text, size: s }))))) break;
        }
      }
    }
  }

  // ---- кнопка
  let btnTop = h - pad;
  let btnBottom = h - pad;
  const cta = o.texts.cta.trim().toUpperCase();
  let bc = S?.btn ? px(S.btn) : null;
  let btnInCol = false;
  // У мастера не было кнопки, но было своё место заголовка (колонка текста сбоку) и нет
  // оффера — кнопка под заголовком в той же колонке, а не внизу по центру поверх сцены.
  if (!bc && headS && !hasOffer && cta) {
    const bh = h * 0.1;
    const top = headBottom + pad * 0.7;
    if (top + bh <= h - pad * 0.5) {
      bc = { x: hz.x + hz.w * 0.2, y: top, w: hz.w * 0.6, h: bh };
      btnInCol = true;
    }
  }
  const bcx = bc ? bc.x + bc.w / 2 : w / 2;
  const placeBtn = (box: Box) => {
    // На лицо — нельзя: сдвигаем под лицо, если там есть место, иначе над ним.
    for (const f of faces)
      if (box.x < f.x + f.w && box.x + box.w > f.x && box.y < f.y + f.h && box.y + box.h > f.y)
        box = { ...box, y: f.y + f.h + box.h <= h - pad * 0.3 ? f.y + f.h + pad * 0.2 : Math.max(pad * 0.3, f.y - box.h - pad * 0.2) };
    return box;
  };
  if (cta && o.ctaArt) {
    const a = o.ctaArt.w / o.ctaArt.h;
    let bw = bc ? (btnInCol ? bc.w : Math.min(colW * 0.7, Math.max(colW * 0.45, bc.w * 1.1))) : colW * 0.62;
    let bh = bw / a;
    const maxH = h * (bc ? 0.12 : 0.11);
    if (bh > maxH) [bh, bw] = [maxH, maxH * a];
    const cy = bc ? (bc.h > h * 0.13 ? bc.y + bc.h - bh / 2 - h * 0.01 : bc.y + bc.h / 2) : h - pad - bh / 2;
    const box = placeBtn({ x: Math.round(bcx - bw / 2), y: Math.round(Math.min(h - pad * 0.3 - bh, cy - bh / 2)), w: Math.round(bw), h: Math.round(bh) });
    if (push({ kind: "button", box, color: o.accent, art: true })) [btnTop, btnBottom] = [box.y, box.y + box.h];
  } else if (cta) {
    const bh = Math.round(h * 0.085);
    const bw = Math.round(bc ? (btnInCol ? bc.w : Math.min(colW * 0.7, Math.max(colW * 0.45, bc.w * 1.1))) : colW * 0.6);
    const size = fitSize(m, cta, 800, BODY_FONT, bw - bh * 0.6, bh * 0.42, 7) ?? 7;
    const cy = bc ? (bc.h > h * 0.13 ? bc.y + bc.h - bh / 2 - h * 0.01 : bc.y + bc.h / 2) : h - pad - bh / 2;
    const box = placeBtn({ x: Math.round(bcx - bw / 2), y: Math.round(cy - bh / 2), w: bw, h: bh });
    if (push({ kind: "button", box, color: o.accent })) {
      ops.push({ kind: "text", text: cta, x: box.x + bw / 2, y: box.y + bh / 2, size, font: font(800, size, BODY_FONT), color: inkOn(o.accent), noArt: true, align: "center", maxW: bw - 6 });
      [btnTop, btnBottom] = [box.y, box.y + box.h];
    }
  }
  if (o.texts.age) {
    const bs = Math.round(Math.min(w, h) * 0.075);
    push({ kind: "badge", text: "18+", box: { x: w - pad - bs, y: h - pad - bs, w: bs, h: bs } });
  }

  // ---- оффер: в своём месте мастера или над кнопкой. Не теряется никогда: не влезает
  // афишей — сжатый вид, затем одной строкой любого размера от 8 px.
  let oz: Box = { x: pad, y: h * 0.64, w: colW, h: btnTop - pad * 0.5 - h * 0.64 };
  if (offerS) {
    const b = px(offerS);
    const ww = Math.min(colW, b.w * 1.05);
    const bottom = b.y + b.h > btnTop && b.y < btnTop ? btnTop - pad * 0.3 : b.y + b.h;
    oz = { x: b.x + b.w / 2 - ww / 2, y: b.y, w: ww, h: Math.max(h * 0.06, bottom - b.y) };
  }
  oz = clear(oz);
  const ocx = oz.x + oz.w / 2;
  const offer = o.texts.offer.trim();
  let offerPlaced = !offer;
  for (const vo of offer ? [offer, compactOffer(offer), mainPart(offer)] : []) {
    if (offerPlaced) break;
    const spec = offerRows(vo);
    for (let k = Math.min(oz.w * 0.28, oz.h * 0.75); k * Math.min(...spec.map((r) => r.rel)) >= 8; k -= 0.5) {
      const rows: { text: string; size: number; color: string; width: number }[] = [];
      let fit = true;
      for (const r of spec) {
        const size = k * r.rel;
        const ls = wrap(m, r.text, font(900, size, HEAD_FONT), oz.w, 1);
        if (!ls) {
          fit = false;
          break;
        }
        rows.push({ text: ls[0], size, color: r.accent ? o.accent : "#ffffff", width: m(ls[0], font(900, size, HEAD_FONT)) });
      }
      if (!fit) continue;
      const hgt = rows.reduce((s, r) => s + r.size * 1.06, 0);
      if (hgt > oz.h) continue;
      let yy = offerS ? oz.y + (oz.h - hgt) / 2 : oz.y + oz.h - hgt;
      const blockTop = yy;
      const rowOps: TextOp[] = rows.map((r) => {
        const op: TextOp = { kind: "text", text: r.text, x: ocx, y: yy + r.size * 0.52, size: r.size, font: font(900, r.size, HEAD_FONT), color: r.color, align: "center", maxW: oz.w };
        yy += r.size * 1.06;
        return op;
      });
      if (rowOps.some((op) => hits(textBox(op)))) continue;
      rowOps.forEach(push);
      if (dec.laurel) {
        const lh = Math.round(hgt * 1.15);
        const lw = Math.round((lh * dec.laurel.w) / Math.max(1, dec.laurel.h));
        const half = Math.max(...rows.map((r) => r.width)) / 2;
        const lx = Math.round(ocx - half - lw * 0.85);
        const ly = Math.round(blockTop - (lh - hgt) / 2);
        if (lx >= pad * 0.3 && ocx + half + lw * 0.85 <= w - pad * 0.3) {
          push({ kind: "decor", name: "laurel", box: { x: lx, y: ly, w: lw, h: lh } });
          push({ kind: "decor", name: "laurel", flip: true, box: { x: Math.round(ocx + half - lw * 0.15), y: ly, w: lw, h: lh } });
        }
      }
      offerPlaced = true;
      break;
    }
  }
  if (!offerPlaced) {
    // Последний шанс: одна строка во всю свободную ширину над кнопкой, сколь угодно мелко.
    const line = compactOffer(offer).toUpperCase();
    const zone = clear({ x: pad, y: Math.max(headBottom, btnTop - h * 0.16), w: colW, h: Math.min(h * 0.14, btnTop - Math.max(headBottom, btnTop - h * 0.16)) });
    const s = Math.max(8, Math.min(zone.h * 0.8, fitSize(m, line, 900, HEAD_FONT, zone.w, zone.h * 0.8, 8) ?? 8));
    push({ kind: "text", text: line, x: zone.x + zone.w / 2, y: zone.y + zone.h / 2, size: s, font: font(900, s, HEAD_FONT), color: o.accent, align: "center", maxW: zone.w });
  }

  // ---- бренд — в свою плашку
  const brand = (o.texts.brand ?? "").trim();
  if (brandS && brand && !o.logo) {
    // Место логотипа мастера целиком (эмблема + название + слоган): название крупно,
    // слоган строкой под ним — блок по центру места, без пустоты на месте эмблемы.
    const b = clear(px(brandS));
    const tag = (o.texts.tagline ?? "").trim().toUpperCase();
    const f = (s: number) => font(900, s, HEAD_FONT);
    const tf = (s: number) => font(700, s, BODY_FONT);
    const k = tag ? 0.36 : 0; // кегль слогана от кегля названия
    for (let s = Math.min(b.h / (1.05 + k * 1.6), b.w * 0.3); s >= 9; s -= 0.5) {
      if (m(brand, f(s)) > b.w * 0.92) continue;
      const ts = Math.max(8, s * k);
      if (tag && m(tag, tf(ts)) > b.w * 0.92) continue;
      const total = s * 1.05 + (tag ? ts * 1.6 : 0);
      const y0 = b.y + (b.h - total) / 2;
      const ok = push({ kind: "text", text: brand, x: b.x + b.w / 2, y: y0 + s * 0.52, size: s, font: f(s), color: "#ffffff", align: "center", maxW: b.w, noArt: true });
      if (ok && tag)
        push({ kind: "text", text: tag, x: b.x + b.w / 2, y: y0 + s * 1.05 + ts * 0.9, size: ts, font: tf(ts), color: o.accent, align: "center", maxW: b.w, noArt: true });
      break;
    }
  }

  // ---- преимущества: рядом внизу (как у мастера) или колонками по бокам
  const rowItems = (o.texts.row ?? []).slice(0, 5).map((t) => t.trim().toUpperCase()).filter(Boolean);
  if (rowItems.length) {
    const rz0 = S?.row ? px(S.row) : null;
    const top = Math.max(btnBottom + pad * 0.3, rz0 ? rz0.y : 0);
    const zone = clear({ x: rz0 ? Math.max(pad * 0.5, rz0.x - rz0.w * 0.05) : pad, y: top, w: rz0 ? Math.min(w - pad, rz0.w * 1.1) : colW, h: h - pad * 0.4 - top });
    const cell = zone.w / rowItems.length;
    if (zone.h >= h * 0.04)
      for (let s = Math.min(zone.h * 0.32, cell * 0.14); s >= 7; s -= 0.5) {
        const f = font(700, s, BODY_FONT);
        const wr = rowItems.map((t) => wrap(m, t, f, cell * 0.92, 2));
        if (wr.some((x) => !x) || Math.max(...wr.map((x) => x!.length)) * s * 1.2 > zone.h) continue;
        wr.forEach((ls, i) => {
          const lines = ls!;
          const y0 = zone.y + (zone.h - lines.length * s * 1.2) / 2;
          lines.forEach((l, j) =>
            push({ kind: "text", text: l, x: zone.x + cell * (i + 0.5), y: y0 + s * 0.6 + j * s * 1.2, size: s, font: f, color: "#ffffff", align: "center", maxW: cell * 0.92, noArt: true }),
          );
        });
        break;
      }
  }
  const sides: [string[] | undefined, "left" | "right"][] = [
    [o.texts.sideL, "left"],
    [o.texts.sideR, "right"],
  ];
  if (w / h >= 0.9)
    for (const [items, side] of sides) {
      const list = (items ?? []).slice(0, 4).map((t) => t.trim().toUpperCase()).filter(Boolean);
      if (!list.length) continue;
      const sw = Math.round(w * 0.2);
      const y0 = Math.max(headBottom + pad * 0.6, h * 0.26);
      const y1 = h * 0.6;
      for (let s = Math.min(h * 0.026, sw * 0.12); s >= 8; s -= 0.5) {
        const f = font(700, s, BODY_FONT);
        const wrapped = list.map((t) => wrap(m, t, f, sw, 2));
        if (wrapped.some((x) => !x)) continue;
        const lines = wrapped.reduce((n, x) => n + x!.length, 0);
        const gapItem = s * 1.1;
        const total = lines * s * 1.2 + gapItem * (list.length - 1);
        if (total > y1 - y0) continue;
        let yy = y0 + (y1 - y0 - total) / 2;
        const x = side === "left" ? pad : w - pad;
        wrapped.forEach((ls) => {
          ls!.forEach((l) => {
            push({ kind: "text", text: l, x, y: yy + s * 0.6, size: s, font: f, color: "#ffffff", align: side, maxW: sw, noArt: true });
            yy += s * 1.2;
          });
          yy += gapItem;
        });
        break;
      }
    }
  return ops;
}

const headFont = (size: number) => font(900, size, HEAD_FONT);

/** Строка афиши → надпись: y — верх строки. */
const rowOp = (r: PosterRow, x: number, y: number, align: "left" | "center" | "right", maxW: number, o: LayerOpts): TextOp => ({
  kind: "text",
  text: r.text,
  x,
  y: y + (r.size * LINE) / 2,
  size: r.size,
  font: headFont(r.size),
  color: r.accent || o.lineAccent ? o.accent : "#ffffff",
  align,
  maxW,
});

/** Кнопка в рамку maxW × maxH: нарисованная — в своих пропорциях, кодовая — по надписи. */
function buttonOps(
  o: LayerOpts,
  m: Measure,
  maxW: number,
  maxH: number,
  at: (bw: number, bh: number) => { x: number; y: number },
): { ops: Op[]; box: Box | null } {
  const cta = o.texts.cta.trim().toUpperCase();
  if (!cta) return { ops: [], box: null };
  if (o.ctaArt) {
    const a = o.ctaArt.w / o.ctaArt.h;
    const bw = Math.round(Math.min(maxW, maxH * a));
    const bh = Math.round(bw / a);
    const box = { ...at(bw, bh), w: bw, h: bh };
    return { ops: [{ kind: "button", box, color: o.accent, art: true }], box };
  }
  const bodyFont = (s: number) => font(800, s, BODY_FONT);
  const bh = Math.round(Math.min(maxH, maxW * 0.34));
  const size = Math.max(7, Math.min(bh * 0.44, fontSizer(m, bodyFont)(cta, maxW - bh * 0.6)));
  const bw = Math.round(Math.min(maxW, Math.max(bh * 2.4, m(cta, bodyFont(size)) + bh * 1.1)));
  const box = { ...at(bw, bh), w: bw, h: bh };
  return {
    box,
    ops: [
      { kind: "button", box, color: o.accent },
      {
        kind: "text",
        text: cta,
        x: box.x + bw / 2,
        y: box.y + bh / 2,
        size,
        font: bodyFont(size),
        color: inkOn(o.accent),
        noArt: true,
        align: "center",
        maxW: bw - 6,
      },
    ],
  };
}

// [герой из подложки | лого | текст | кнопка] в одну линию.
/** Все слова оффера (в сжатом виде — «300K», «FS» не потеря) есть среди надписей. */
function offerWhole(ops: Op[], offer: string): boolean {
  const words = (x: string) => compactOffer(x).toUpperCase().match(/[\p{L}\d]+/gu) ?? [];
  const have = new Set(words(ops.map((op) => (op.kind === "text" ? op.text : "")).join(" ")));
  return words(offer).every((x) => /^(И|AND|Y|E|UND|ET|VE|ТА|І)$/.test(x) || have.has(x));
}

/**
 * Полоса. На узкой (320×50) логотип и кнопка съедают колонку, и от оффера остаётся половина
 * («до 300K ₸» без «+ 100 FS») — тогда логотип уступает место: оффер из ТЗ важнее знака,
 * бренд есть на остальных размерах. Надписи-картинки мастера (pieces) не трогаем.
 */
function layoutStrip(w: number, h: number, o: LayerOpts, m: Measure): Op[] {
  if (isMicroStrip({ w, h }) && !o.pieces && !o.logoHero) return layoutMicroStrip(w, h, o, m);
  const ops = layoutStripOnce(w, h, o, m);
  const offer = o.texts.offer.trim();
  if (!offer || !o.logo || o.logoHero || o.pieces || offerWhole(ops, offer)) return ops;
  const bare = layoutStripOnce(w, h, { ...o, logo: null }, m);
  return offerWhole(bare, offer) ? bare : ops;
}

/**
 * Мелкая полоса: оффер должен читаться. Пробуем всё; не читается — без дисклеймера, потом
 * ещё без лого, потом ещё без кнопки. Берём первый вариант с целым и читаемым оффером,
 * иначе — с самым крупным текстом.
 */
function layoutMicroStrip(w: number, h: number, o: LayerOpts, m: Measure): Op[] {
  const offer = o.texts.offer.trim();
  const steps: LayerOpts[] = [
    o,
    { ...o, texts: { ...o.texts, note: "" } },
    { ...o, texts: { ...o.texts, note: "" }, logo: null },
    { ...o, texts: { ...o.texts, note: "", cta: "" }, logo: null, ctaArt: null },
  ];
  let best: { ops: Op[]; px: number } | null = null;
  for (const v of steps) {
    const ops = layoutStripOnce(w, h, v, m);
    const sizes = ops.flatMap((op) => (op.kind === "text" && !op.noArt ? [op.size] : []));
    const px = sizes.length ? Math.min(...sizes) : 0;
    if (offer && !offerWhole(ops, offer)) continue;
    if (px >= MICRO_READ_PX) return ops;
    if (!best || px > best.px) best = { ops, px };
  }
  return best?.ops ?? layoutStripOnce(w, h, o, m);
}

function layoutStripOnce(w: number, h: number, o: LayerOpts, m: Measure): Op[] {
  const ops: Op[] = [];
  const pad = Math.max(4, Math.round(h * 0.12));
  // Подложка 3:1 по высоте баннера — герой слева целиком; правее — она же, размытая.
  // Персонаж отдельным слоем: фон — подложка целиком, персонаж слева по высоте полосы.
  let heroW = Math.min(Math.round(h * 3), Math.round(w * 0.42));
  // Герой подложки — в её левой трети: по высоте баннера это чуть шире самой высоты.
  let heroRight = Math.round(Math.min(heroW * 0.9, h * 1.12));
  if (o.hero) {
    const a = o.hero.w / Math.max(1, o.hero.h);
    let hh = h;
    let hw = hh * a;
    if (hw > w * 0.3) [hw, hh] = [w * 0.3, (w * 0.3) / a];
    const box = {
      x: o.hero.cuts?.left ? 0 : Math.round(pad * 0.4),
      y: h - Math.round(hh),
      w: Math.round(hw),
      h: Math.round(hh),
    };
    heroW = Math.round(box.x + box.w);
    heroRight = heroW;
    ops.push({ kind: "plate", mode: "cover", box: { x: 0, y: 0, w, h } });
    ops.push({
      kind: "shade",
      dir: "right",
      box: { x: Math.round(heroW * 0.5), y: 0, w: w - Math.round(heroW * 0.5), h },
    });
    ops.push({ kind: "hero", box });
  } else {
    ops.push({ kind: "plate", mode: "strip-left", box: { x: 0, y: 0, w: heroW, h } });
    ops.push({
      kind: "shade",
      dir: "right",
      box: { x: Math.round(heroW * 0.3), y: 0, w: w - Math.round(heroW * 0.3), h },
    });
  }

  let right = w - pad;
  const note = (o.texts.note ?? "").trim();
  const noteFont = (s: number) => font(700, s, BODY_FONT);
  /** Строка условий по низу [x0, x1]: кегль по ширине, не крупнее cap и не мельче 6 px. */
  const noteOp = (x0: number, x1: number, cap: number, bottom: number): TextOp | null => {
    if (!note) return null;
    const size = Math.max(6, Math.min(cap, fontSizer(m, noteFont)(note, x1 - x0)));
    return { kind: "text", text: note, x: (x0 + x1) / 2, y: bottom - size * 0.6, size, font: noteFont(size), color: "#ffffffd9", align: "center", maxW: x1 - x0, noArt: true };
  };
  // Крупная полоса (970×250): справа от героя одна ось — лого сверху, текст, кнопка снизу.
  // Поля сверху и снизу равны, отступы «лого — текст» и «текст — кнопка» тоже.
  // Кнопка не зависит от текста: в GIF по кадрам она стоит на месте.
  if (h >= 160) {
    const edge = Math.round(h * 0.08);
    const x0 = (o.hero ? heroRight : Math.round(heroRight * 0.98)) + edge;
    const xr = w - edge;
    // Широкая зона (970×250): две колонки — текстовый блок и кнопка справа по центру высоты.
    // Всё по одной оси столбиком мельчит оффер и оставляет пустые бока.
    const twoCol = !o.logoHero && (!!o.ctaArt || !!o.texts.cta.trim()) && (xr - x0) / h > 2.4;
    const btnCol = twoCol ? Math.round((xr - x0) * 0.32) : 0;
    const x1 = twoCol ? xr - btnCol - edge : xr;
    // В две колонки текст шире и подходит к герою вплотную — ещё поле от персонажа.
    const cx = (x0 + (twoCol ? edge : 0) + x1) / 2;
    // Правая колонка — лого, кнопка и условия одной группой по центру высоты.
    const gapR = Math.round(h * 0.06);
    let lw = 0, lh = 0;
    if (twoCol && o.logo) {
      const k = Math.min((btnCol * 0.75) / o.logo.w, (h * 0.15) / o.logo.h);
      [lw, lh] = [Math.round(o.logo.w * k), Math.round(o.logo.h * k)];
    }
    const noteProbe = twoCol ? noteOp(xr - btnCol, xr, h * 0.05, h) : null;
    const noteH = noteProbe ? Math.round(noteProbe.size * 1.2) : 0;
    let btnY = 0, btnH = 0;
    const b = twoCol
      ? buttonOps(o, m, btnCol, h * (o.ctaArt ? 0.26 : 0.22), (bw, bh) => {
          btnH = bh;
          const total = (lh ? lh + gapR : 0) + bh + (noteH ? noteH + gapR * 0.6 : 0);
          btnY = Math.round((h - total) / 2 + (lh ? lh + gapR : 0));
          return { x: Math.round(xr - btnCol / 2 - bw / 2), y: btnY };
        })
      : buttonOps(o, m, (x1 - x0) * 0.46, h * (o.ctaArt ? 0.21 : 0.19), (bw, bh) => ({ x: Math.round(cx - bw / 2), y: h - edge - bh }));
    ops.push(...b.ops);
    const gap = Math.round(h * 0.05);
    if (twoCol) {
      const rcx = xr - btnCol / 2;
      if (lh) ops.push({ kind: "logo", box: { x: Math.round(rcx - lw / 2), y: btnY - gapR - lh, w: lw, h: lh } });
      const nt = noteOp(xr - btnCol, xr, h * 0.05, btnY + btnH + gapR * 0.6 + noteH);
      if (nt) ops.push(nt);
      // Левая колонка — только афиша (крупное число, слова мельче) по центру высоты.
      // Колонка уже свободного места: длинная строка оффера ложится в две, а не тянется в одну.
      const colW = x1 - x0 - edge;
      const p = poster(m, headFont, { ...o.texts, note: "" }, colW, h - edge * 2, 8, true);
      let y = Math.round((h - (p?.height ?? 0)) / 2);
      for (const r of p?.rows ?? []) {
        y += r.gap;
        ops.push(rowOp(r, cx, y, "center", colW, o));
        y += r.size * LINE;
      }
      return ops;
    }
    let bottom = b.box ? b.box.y - gap : h - edge;
    const nt = noteOp(x0, x1, h * 0.055, bottom);
    if (nt) {
      ops.push(nt);
      bottom = Math.round(nt.y - nt.size * 0.6 - gap * 0.6);
    }
    let top = edge;
    if (o.logo) {
      const maxH = o.logoHero ? (bottom - top) * 0.8 : h * 0.14;
      const k = Math.min(((x1 - x0) * (o.logoHero ? 0.8 : 0.4)) / o.logo.w, maxH / o.logo.h);
      const lw = Math.round(o.logo.w * k), lh = Math.round(o.logo.h * k);
      const y = o.logoHero ? Math.round((top + bottom - lh) / 2) : top;
      ops.push({ kind: "logo", box: { x: Math.round(cx - lw / 2), y, w: lw, h: lh } });
      if (o.logoHero) return ops;
      top += lh + gap;
    }
    const lines = stripText(m, headFont, o.texts, x1 - x0, bottom - top, true);
    const widths = lines.map((l) => m(l.text, headFont(l.size)));
    // Строки друг под другом — каждая по оси; число со строками справа — по оси весь блок.
    const block = Math.max(...lines.map((l, i) => l.x + widths[i]));
    const oneCol = lines.every((l) => l.x === 0);
    lines.forEach((l, i) => {
      const x = oneCol ? cx : cx - block / 2 + l.x;
      ops.push(rowOp({ ...l, gap: 0 }, x, top + l.y - (l.size * LINE) / 2, oneCol ? "center" : "left", oneCol ? x1 - x0 : x1 - x, o));
    });
    return ops;
  }

  // Средняя полоса (728×90, 970×90, 320×100): справа группа «лого над кнопкой, условия под
  // ней», оффер — по центру всей высоты. Строка условий во всю ширину снизу поднимала оффер
  // к верхнему краю: снаружи сверху воздуха меньше, чем внутри до условий — против близости.
  // Отступы: внутри группы (gapR) меньше полей по краю (edge), разрыв между группами — больше.
  const ctaAny = !!o.ctaArt || !!o.texts.cta.trim();
  if (h >= 80 && h < 160 && w >= 400 && ctaAny && !o.logoHero) {
    const edge = Math.round(h * 0.1);
    const gapR = Math.round(h * 0.05);
    const colR = Math.round(w * (w < 400 ? 0.3 : 0.22));
    const xr = w - pad;
    const rx0 = xr - colR;
    const rcx = xr - colR / 2;
    let lw = 0, lh = 0;
    if (o.logo) {
      const k = Math.min((colR * 0.8) / o.logo.w, (h * 0.17) / o.logo.h);
      [lw, lh] = [Math.round(o.logo.w * k), Math.round(o.logo.h * k)];
    }
    // Условия под кнопкой — если читаемы в ширину колонки, иначе — под оффером.
    const probe = noteOp(rx0 - pad * 0.5, xr + pad * 0.5, h * 0.11, h);
    const noteRight = !!probe && probe.size >= 7;
    const noteH = noteRight ? Math.round(probe!.size * 1.15) : 0;
    const room = h - edge * 2 - (lh ? lh + gapR : 0) - (noteH ? noteH + gapR : 0);
    let btnY = 0, btnH = 0;
    const b = buttonOps(o, m, colR, Math.min(room, h * (o.ctaArt ? 0.42 : 0.36)), (bw, bh) => {
      btnH = bh;
      const total = (lh ? lh + gapR : 0) + bh + (noteH ? noteH + gapR : 0);
      btnY = Math.round((h - total) / 2 + (lh ? lh + gapR : 0));
      return { x: Math.round(rcx - bw / 2), y: btnY };
    });
    ops.push(...b.ops);
    if (lh) ops.push({ kind: "logo", box: { x: Math.round(rcx - lw / 2), y: btnY - gapR - lh, w: lw, h: lh } });
    if (noteRight) {
      const nt = noteOp(rx0 - pad * 0.5, xr + pad * 0.5, h * 0.11, btnY + btnH + gapR + noteH);
      if (nt) ops.push(nt);
    }
    // Оффер — между героем и группой справа, по центру высоты.
    // Поле от персонажа — как между группами: оффер не наезжает на героя.
    const left = heroRight + Math.round(pad * 1.5);
    const right = rx0 - pad * 1.5;
    const colW = right - left;
    if (colW < 30) return ops;
    let tH = h;
    if (!noteRight && note) {
      const nt = noteOp(left, right, h * 0.11, h - edge * 0.6);
      if (nt) {
        ops.push(nt);
        tH = Math.round(nt.y - nt.size * 0.62);
      }
    }
    // Узкая средняя полоса (400×100): в две строки оффер сжат («300K», «FS») и мелок —
    // столбиком (число, строки оффера) он крупнее и целиком.
    if (w < 500) {
      const p = poster(m, headFont, { ...o.texts, headline: o.texts.offer.trim() ? "" : o.texts.headline, note: "" }, colW, tH - edge * 1.2, 7, true);
      if (p && p.rows.length > 2) {
        const ccx = (left + right) / 2;
        let y = Math.round((tH - p.height) / 2);
        for (const r of p.rows) {
          y += r.gap;
          ops.push(rowOp(r, ccx, y, "center", colW, o));
          y += r.size * LINE;
        }
        return ops;
      }
    }
    for (const l of stripText(m, headFont, o.texts, colW, tH)) {
      const x = left + l.x;
      ops.push({ kind: "text", text: l.text, x, y: l.y, size: l.size, font: headFont(l.size), color: l.accent || o.lineAccent ? o.accent : "#ffffff", align: "left", maxW: right - x });
    }
    return ops;
  }

  // Мелкая высокая полоса (320×100): в строку оффер зажат между героем и кнопкой и дробится
  // в мелочь. Колонкой справа от героя: лого, оффер (крупное число, слова мельче), кнопка,
  // дисклеймер — одной группой по центру высоты; не влезает читаемо — layoutMicroStrip
  // убирает дисклеймер, лого, кнопку.
  if (isMicroStrip({ w, h }) && h >= 90 && !o.logoHero) {
    const edge = Math.round(h * 0.08);
    const gapI = Math.round(h * 0.05);
    const left = heroRight + Math.round(pad * 0.8);
    const right = w - edge;
    const colW = right - left;
    const cx = (left + right) / 2;
    let lw = 0, lh = 0;
    if (o.logo) {
      const k = Math.min((colW * 0.5) / o.logo.w, (h * 0.14) / o.logo.h);
      [lw, lh] = [Math.round(o.logo.w * k), Math.round(o.logo.h * k)];
    }
    const probe = noteOp(left, right, h * 0.09, h);
    const noteH = probe ? Math.round(probe.size * 1.15) : 0;
    const ctaAny = !!o.ctaArt || !!o.texts.cta.trim();
    // Кнопку меряем заранее (в стороне), чтобы знать её высоту для зоны оффера.
    const bTry = ctaAny ? buttonOps(o, m, colW * 0.62, h * 0.24, () => ({ x: 0, y: 0 })) : null;
    const bh = bTry?.box?.h ?? 0;
    const others = (lh ? lh + gapI : 0) + (bh ? bh + gapI : 0) + (noteH ? noteH + gapI * 0.6 : 0);
    // Заголовок на 320×100 — лишний, если есть оффер (кадр GIF только с заголовком — оставляем).
    const p = poster(m, headFont, { ...o.texts, headline: o.texts.offer.trim() ? "" : o.texts.headline, note: "" }, colW, h - edge * 2 - others, 7, true);
    const total = others + (p?.height ?? 0);
    let y = Math.round((h - total) / 2);
    if (lh) {
      ops.push({ kind: "logo", box: { x: Math.round(cx - lw / 2), y, w: lw, h: lh } });
      y += lh + gapI;
    }
    for (const r of p?.rows ?? []) {
      y += r.gap;
      ops.push(rowOp(r, cx, y, "center", colW, o));
      y += r.size * LINE;
    }
    if (ctaAny) {
      const by = Math.round(y + gapI);
      const b = buttonOps(o, m, colW * 0.62, h * 0.24, (bw2) => ({ x: Math.round(cx - bw2 / 2), y: by }));
      ops.push(...b.ops);
      y = by + (b.box?.h ?? 0);
    }
    if (probe) {
      const nt = noteOp(left, right, h * 0.09, y + gapI * 0.6 + noteH);
      if (nt) ops.push(nt);
    }
    return ops;
  }

  // Условия — строкой по низу полосы правее героя; всё остальное — над ней.
  // Короткая высокая полоса (234×60): строке условий места нет — они в афише, если влезут.
  const nt = w / h < 5 && h < 90 ? null : noteOp(heroRight + pad * 0.5, w - pad * 0.5, h * 0.16, h - Math.max(2, pad * 0.25));
  const band = nt ? Math.round(h - (nt.y - nt.size * 0.62)) : 0;
  const hh = h - band;
  if (nt) ops.push(nt);
  // Кнопка справа: заметная, но уже текста.
  const btn = buttonOps(o, m, w * (w < 400 ? 0.28 : 0.22), hh * (o.ctaArt ? 0.66 : 0.52) * (nt ? 1.15 : 1), (bw, bh) => ({
    x: w - pad - bw,
    y: Math.round((hh - bh) / 2),
  }));
  ops.push(...btn.ops);
  if (btn.box) right = btn.box.x - pad;

  // Лого — после героя, если место есть.
  // Герой в подложке — в левой трети (до ~36% её ширины); текст сразу за ним.
  let left = o.hero ? heroRight + Math.round(pad * 0.5) : heroRight;
  if (o.logoHero && o.logo) {
    const colW0 = right - left;
    let lh = Math.round(h * 0.7);
    let lw = Math.round((lh * o.logo.w) / Math.max(1, o.logo.h));
    if (lw > colW0 * 0.9)
      [lw, lh] = [
        Math.round(colW0 * 0.9),
        Math.round((colW0 * 0.9 * o.logo.h) / Math.max(1, o.logo.w)),
      ];
    ops.push({
      kind: "logo",
      box: { x: Math.round(left + (colW0 - lw) / 2), y: Math.round((h - lh) / 2), w: lw, h: lh },
    });
    return ops;
  }
  // Высокая полоса (970×250) — лого над текстом, в той же колонке; низкая — перед текстом.
  const tall = w / h < 5;
  let textTop = 0;
  if (o.logo && tall) {
    const lh = Math.round(h * (h < 160 ? 0.2 : 0.15));
    const lw = Math.min(Math.round((lh * o.logo.w) / Math.max(1, o.logo.h)), Math.round((right - left) * 0.75));
    ops.push({ kind: "logo", box: { x: left + Math.round(lh * 0.26), y: Math.round(pad * 0.6), w: lw, h: lh } });
    textTop = Math.round(pad * 0.6 + lh * 1.15);
  } else if (o.logo && (w >= 400 || right - left > w * 0.42)) {
    // На узкой полосе (320×50) логотип мельче и только если тексту остаётся место.
    const lh = Math.round(hh * (w >= 400 ? 0.46 : 0.42));
    const lw = Math.min(Math.round((lh * o.logo.w) / Math.max(1, o.logo.h)), Math.round(w * (w >= 400 ? 0.15 : 0.17)));
    // Запас на подложку: у тёмного знака на тёмном она шире самого знака.
    const air = Math.round(Math.min(lw, lh) * 0.26);
    ops.push({ kind: "logo", box: { x: left + air, y: Math.round((hh - lh) / 2), w: lw, h: lh } });
    left += lw + air * 2 + pad;
  }

  const colW = right - left;
  if (colW < 30) return ops;
  // Высокая полоса — та же афиша, что в колонке, только слева.
  if (tall) {
    const zone = hh - textTop - pad * (textTop ? 0.9 : 2);
    // Условия уже строкой по низу — в афише второй раз не нужны.
    const p = poster(m, headFont, nt ? { ...o.texts, note: "" } : o.texts, colW, zone, 8);
    let y = textTop + (textTop ? 0 : pad) + (zone - (p?.height ?? 0)) / 2;
    // Без кнопки (234×60 после отсева) оффер — к правому краю и выровнен по нему: слева
    // персонаж, справа пустое поле читалось как дыра.
    const flush = !btn.box && !o.logo;
    // Там же число — слева от строк на всю высоту текста: столбиком оффер занимал половину
    // ширины, а между ним и персонажем оставалась пустота. Блок прижат к правому краю.
    const rows = p?.rows ?? [];
    if (flush && rows.length > 1 && /\d/.test(rows[0].text) && rows[0].size >= Math.max(...rows.map((r) => r.size))) {
      const fit = fontSizer(m, headFont);
      // Строки справа от числа — заново на 2–4 строки: какой разбивкой буквы крупнее.
      const words = wrapUnits(rows.slice(1).map((r) => r.text).join(" ")).map((u) => u.join(" "));
      const accentRest = rows.slice(1).some((r) => r.accent);
      const splits = (n: number): string[][] => {
        if (n === 1) return [[words.join(" ")]];
        const out: string[][] = [];
        const go = (i: number, left: number, acc: string[]) => {
          if (left === 1) { if (i < words.length) out.push([...acc, words.slice(i).join(" ")]); return; }
          for (let j = i + 1; j <= words.length - left + 1; j++) go(j, left - 1, [...acc, words.slice(i, j).join(" ")]);
        };
        go(0, n, []);
        return out;
      };
      const ws = (l: string[]) => Math.max(...l.map((t) => m(t, headFont(100))));
      const options = [2, 3, 4].filter((n) => n <= words.length).map((n) => splits(n).sort((a, b) => ws(a) - ws(b))[0]);
      let rest: PosterRow[] = [];
      const H = hh - pad * 1.2;
      let pick: { ns: number; s: number; nw: number; gap: number } | null = null;
      for (const lines of options)
        for (let ns = H / LINE; ns >= H * 0.35; ns -= H * 0.03) {
          const nw = m(rows[0].text, headFont(ns));
          const gap = ns * 0.14;
          const rw = colW - nw - gap;
          if (rw < colW * 0.3) continue;
          const sz = Math.min(H / (lines.length * LINE), ns * 0.42, ...lines.map((t) => fit(t, rw)));
          if (sz < MICRO_READ_PX * 0.9) continue;
          if (!pick || Math.sqrt(ns) * sz > Math.sqrt(pick.ns) * pick.s) {
            pick = { ns, s: sz, nw, gap };
            rest = lines.map((text) => ({ text, size: sz, accent: accentRest && /\d/.test(text), gap: 0 }));
          }
        }
      if (pick) {
        const rw = Math.max(...rest.map((r) => m(r.text, headFont(pick!.s))));
        const x0 = right - rw - pick.gap - pick.nw;
        const cy = hh / 2;
        ops.push(rowOp({ ...rows[0], size: pick.ns, gap: 0 }, x0, cy - (pick.ns * LINE) / 2, "left", pick.nw + 2, o));
        let ry = cy - (rest.length * pick.s * LINE) / 2;
        for (const r of rest) {
          ops.push(rowOp({ ...r, size: pick.s, gap: 0 }, right, ry, "right", rw + 2, o));
          ry += pick.s * LINE;
        }
        return ops;
      }
    }
    for (const r of rows) {
      y += r.gap;
      ops.push(rowOp(r, flush ? right : left, y, flush ? "right" : "left", colW, o));
      y += r.size * LINE;
    }
    return ops;
  }
  for (const l of stripText(m, headFont, o.texts, colW, hh - textTop)) {
    const x = left + l.x;
    ops.push({
      kind: "text",
      text: l.text,
      x,
      y: textTop + l.y,
      size: l.size,
      font: headFont(l.size),
      color: l.accent || o.lineAccent ? o.accent : "#ffffff",
      align: "left",
      maxW: right - x,
    });
  }
  return ops;
}

/** Лица на подложке (доли) → общая рамка; null — не знаем. */
function faceUnion(list: Box01[] | undefined): Box01 | null {
  const f = (list ?? []).filter((b) => b.w > 0.04 && b.h > 0.04);
  if (!f.length) return null;
  const x = Math.min(...f.map((b) => b.x)), y = Math.min(...f.map((b) => b.y));
  return { x, y, w: Math.max(...f.map((b) => b.x + b.w)) - x, h: Math.max(...f.map((b) => b.y + b.h)) - y };
}

// Колонка: лого, текст афишей, кнопка.
//  • горизонталь и квадрат с персонажем слоем — колонка слева, герой справа;
//  • остальные — текст сверху, герой под ним, кнопка внизу поверх героя, но не на лице.
// Лицо (или макушка персонажа) задаёт границу: текст — до него, подложка при нужде сдвигается.
function layoutColumn(w: number, h: number, kind: LayerKind, o: LayerOpts, m: Measure): Op[] {
  const P = o.plateSize ?? PLATES[kind];
  // Мелкий квадрат (180×150, 200×200): колонка в полширины — узкая, оффер мельчит и жмётся
  // к персонажу; как на портретах — текст сверху во всю ширину, персонаж под ним.
  const land = kind === "landscape" || (kind === "square" && (w >= 250 || !!o.hero || !!faceUnion(o.plateFaces)) && (!!o.hero || P.w / P.h > 1.2));
  const pad = kind === "tower" ? Math.round(w * 0.08) : Math.round(Math.min(w, h) * 0.06);
  // Без слоя персонажа и без его лица на подложке (квадраты, 4:3) персонаж с барабаном и
  // монетами начинается почти с середины: колонка в половину ширины заезжала на него
  // длинной строкой («+100 фриспинов»). Там колонка уже; на широких (750×300) места хватает.
  const blind = land && !o.hero && !faceUnion(o.plateFaces) && w / h < 2;
  const colW = land ? Math.round(w * (blind ? 0.45 : kind === "square" ? 0.5 : 0.52)) - pad : w - pad * 2;
  const cx = pad + colW / 2;

  // Дисклеймер (18+) у вертикальных — под кнопкой (правило пользователя): кнопка поднимается
  // на его высоту. Узко (120×600) — в две строки, но не мельче 7 px.
  const vNote = !land ? (o.texts.note ?? "").trim() : "";
  const vNoteFont = (sz: number) => font(700, sz, BODY_FONT);
  let vNoteLines: string[] = [];
  let vNoteSize = 0;
  if (vNote) {
    const fitN = fontSizer(m, vNoteFont);
    const cap = Math.max(8, Math.min(h, w * 1.6) * 0.022);
    const one = Math.min(cap, fitN(vNote, colW));
    if (one >= 7) [vNoteLines, vNoteSize] = [[vNote], one];
    else {
      const words = vNote.split(/\s+/);
      const cut = Math.ceil(words.length / 2);
      vNoteLines = [words.slice(0, cut).join(" "), words.slice(cut).join(" ")];
      vNoteSize = Math.max(7, Math.min(cap, ...vNoteLines.map((l) => fitN(l, colW))));
    }
  }
  const vNoteH = vNoteLines.length ? Math.round(vNoteSize * 1.2 * vNoteLines.length + pad * 0.3) : 0;

  // Кнопка — по колонке и по высоте баннера: видна сразу, но не спорит с оффером.
  const btn = buttonOps(
    o,
    m,
    colW * (land ? 0.82 : kind === "tower" ? 1 : 0.62),
    Math.max(
      Math.min(26, h * 0.16),
      o.ctaArt
        ? Math.min(colW * 0.27, h * (land ? 0.17 : kind === "square" ? 0.15 : 0.115))
        : Math.min(colW * 0.2, h * (land ? 0.13 : kind === "square" ? 0.12 : 0.085)),
    ),
    (bw, bh) => ({ x: Math.round(cx - bw / 2), y: Math.round(h - pad - bh - vNoteH) }),
  );
  const btnTop = btn.box ? btn.box.y : h;

  let logoBox: Box | null = null;
  if (o.logo && !o.logoHero) {
    let lh = Math.min(colW * (kind === "tower" ? 0.4 : 0.24), h * (kind === "tower" ? 0.06 : kind === "portrait" ? 0.075 : 0.11));
    let lw = (lh * o.logo.w) / Math.max(1, o.logo.h);
    const maxLw = colW * (kind === "tower" ? 0.88 : 0.72);
    if (lw > maxLw) [lw, lh] = [maxLw, (lh * maxLw) / lw];
    logoBox = { x: Math.round(cx - lw / 2), y: pad, w: Math.round(lw), h: Math.round(lh) };
  }
  const top = logoBox ? logoBox.y + logoBox.h + pad * 0.55 : pad;

  // Низ текста и герой.
  const plate: Extract<Op, { kind: "plate" }> = { kind: "plate", mode: "cover", box: { x: 0, y: 0, w, h } };
  let bottom = btnTop - pad * 0.5;
  let heroBox: Box | null = null;
  if (land) {
    if (o.hero) {
      const a = o.hero.w / Math.max(1, o.hero.h);
      const zx = pad + colW + pad * 0.2;
      const zw = w - zx;
      // Край персонажа (плечо, рука) может уйти за правый край — так он крупнее.
      const hh = Math.min(h * 0.97, (zw * 1.18) / a);
      const hw = hh * a;
      const x = hw > zw ? zx : o.hero.cuts?.right ? w - hw : zx + (zw - hw) / 2;
      heroBox = { x: Math.round(x), y: h - Math.round(hh), w: Math.round(hw), h: Math.round(hh) };
    } else {
      const f = faceUnion(o.plateFaces);
      if (f) {
        // Лицо левее колонки — сдвигаем подложку вправо (слева — её зеркало).
        const s = Math.max(w / P.w, h / P.h);
        const pw = P.w * s;
        const ox = (w - pw) / 2;
        // Плечо и рука — до 0.7 ширины лица левее него: текст лучше не класть и на них.
        const body = Math.max(0, f.x - f.w * 0.7) * pw;
        const need = pad + colW + pad * 0.6 - (ox + body);
        const room = w - (ox + (f.x + f.w * 1.25) * pw);
        const dx = Math.round(Math.min(need, room, body * 0.95 - ox));
        if (dx > 0) plate.shift = { x: dx, y: 0 };
      }
      // Баннер шире подложки (750×300 при 1200×628): cover режет верх и низ поровну, и голова
      // персонажа уходит за край. Опускаем подложку, пока макушка не войдёт с полем; лица не
      // знаем — показываем больше верха (персонаж обычно в верхней части кадра).
      const s = Math.max(w / P.w, h / P.h);
      const ph = P.h * s;
      const oy = (h - ph) / 2;
      if (oy < -1) {
        const dy = f ? Math.min(-oy, Math.max(0, pad * 0.6 - (oy + f.y * ph))) : -oy * 0.6;
        if (dy > 0) plate.shift = { x: plate.shift?.x ?? 0, y: Math.round(dy) };
      }
    }
  } else {
    const zoneMax = top + (btnTop - top) * (kind === "tower" ? 0.52 : kind === "square" ? 0.56 : 0.5);
    if (o.hero) {
      const a = o.hero.w / Math.max(1, o.hero.h);
      bottom = Math.min(btnTop - pad * 0.5, zoneMax);
      // Персонаж крупно: почти во всю ширину, низ может уйти за край баннера (там кнопка).
      const zoneH = h - bottom - pad * 0.2;
      // Небоскрёб: широкий персонаж (руки в стороны) по ширине баннера мельчает до полоски —
      // здесь руки уходят за края, фигура заполняет зону под текстом.
      let hw = Math.min(w * (kind === "tower" ? 1.9 : 1.04), zoneH * 1.3 * a);
      let hh = hw / a;
      if (hh < zoneH * 0.75 && hw < w) [hh, hw] = [zoneH * 0.75, zoneH * 0.75 * a];
      const y = Math.max(bottom + pad * 0.2, h - hh);
      heroBox = { x: Math.round((w - hw) / 2), y: Math.round(y), w: Math.round(hw), h: Math.round(hh) };
    } else {
      const s = Math.max(w / P.w, h / P.h);
      const ph = P.h * s;
      const oy = (h - ph) / 2;
      const f = faceUnion(o.plateFaces);
      if (f) {
        const faceTop = oy + f.y * ph;
        // Подбородок размечен на глаз — с запасом.
        const faceBot = faceTop + f.h * 1.12 * ph;
        // Сдвиг вниз: текст получает до zoneMax, лицо остаётся над кнопкой; сверху — зеркало
        // чистого верха подложки, поэтому не дальше, чем там пусто.
        const dy = Math.round(
          Math.max(0, Math.min(zoneMax - faceTop, btnTop - pad * 0.3 - faceBot, f.y * ph * 0.95 - oy)),
        );
        if (dy > 0) plate.shift = { x: 0, y: dy };
        bottom = Math.min(btnTop - pad * 0.5, faceTop + dy - pad * 0.3);
      } else {
        // Лиц не знаем: в подложке герой в нижней половине, от ~45% высоты.
        const heroTop = oy + ph * 0.45;
        bottom = Math.max(top + h * (kind === "tower" ? 0.2 : 0.3), Math.min(heroTop, btnTop) - pad * 0.5);
        bottom = Math.min(bottom, btnTop - pad * 0.5);
      }
    }
  }

  const ops: Op[] = [
    plate,
    land
      ? { kind: "shade", dir: "left", box: { x: 0, y: 0, w: Math.round(w * 0.72), h } }
      : { kind: "shade", dir: "top", box: { x: 0, y: 0, w, h: Math.round(Math.min(h, bottom * 1.25)) } },
  ];
  if (heroBox) ops.push({ kind: "hero", box: heroBox });
  if (logoBox) ops.push({ kind: "logo", box: logoBox });

  if (o.logoHero && o.logo) {
    const zone = bottom - top;
    let lw = colW * 0.94;
    let lh = (lw * o.logo.h) / Math.max(1, o.logo.w);
    if (lh > zone * 0.6) [lh, lw] = [zone * 0.6, (zone * 0.6 * o.logo.w) / Math.max(1, o.logo.h)];
    ops.push({
      kind: "logo",
      box: {
        x: Math.round(cx - lw / 2),
        y: Math.round(top + (zone - lh) / 2),
        w: Math.round(lw),
        h: Math.round(lh),
      },
    });
  }

  // Колонка слева (горизонталь, квадрат): правило близости — лого, текст и кнопка одной
  // плотной группой с равными отступами G, группа по центру высоты; лишнее место — наружу
  // (поля сверху и снизу не меньше pad > G), а не дырами между лого, текстом и кнопкой.
  if (land && !o.logoHero) {
    const G = Math.round(pad * 0.6);
    const lH = logoBox ? logoBox.h + G : 0;
    const bH = btn.box ? btn.box.h + G : 0;
    // Дисклеймер (18+) — под кнопкой, в той же группе: между оффером и кнопкой он рвёт связь
    // «предложение → действие». Без кнопки — под оффером.
    const note = (o.texts.note ?? "").trim();
    const noteFont = (sz: number) => font(700, sz, BODY_FONT);
    const nSize = note ? Math.max(8, Math.min(h * 0.032, fontSizer(m, noteFont)(note, colW))) : 0;
    const nH = note ? Math.round(nSize * 1.25 + G * 0.5) : 0;
    // Низкая широкая горизонталь (750×300): длинная строка оффера во всю колонку мелкая и
    // упирается в персонажа — бьём её на две, как на портретах.
    const p = poster(m, headFont, { ...o.texts, note: "" }, colW, h - pad * 2 - lH - bH - nH, Math.max(8, Math.min(w, h) * 0.03), kind === "landscape" && w / h >= 2.2, kind === "landscape" && w / h >= 2.2 ? 0.36 : undefined);
    const total = lH + (p?.height ?? 0) + bH + nH;
    let y = Math.round((h - total) / 2);
    if (logoBox) {
      logoBox.y = y;
      y += lH;
    }
    for (const r of p?.rows ?? []) {
      y += r.gap;
      ops.push(rowOp(r, cx, y, "center", colW, o));
      y += r.size * LINE;
    }
    const dy = btn.box ? Math.round(y + (p ? G : 0) - btn.box.y) : 0;
    for (const b of btn.ops) {
      if (b.kind === "button") ops.push({ ...b, box: { ...b.box, y: b.box.y + dy } });
      else if (b.kind === "text") ops.push({ ...b, y: b.y + dy });
    }
    if (note) {
      const base = btn.box ? btn.box.y + dy + btn.box.h : y;
      const ny = base + G * 0.5 + nSize * 0.62;
      ops.push({ kind: "text", text: note, x: cx, y: ny, size: nSize, font: noteFont(nSize), color: "#ffffffd9", align: "center", maxW: colW, noArt: true });
    }
    return ops;
  }

  // Самая мелкая строка — читаемая: доля меньшей стороны, но не меньше 8 px.
  // Узкая башня (120×600): оффер дробим на строки от двух слов — буквы крупнее.
  const p = poster(m, headFont, vNote ? { ...o.texts, note: "" } : o.texts, colW, bottom - top, Math.max(8, Math.min(w, h) * 0.03), kind === "tower" ? (colW < 130 ? 2 : true) : kind === "portrait");
  let shiftBtn = 0;
  if (p) {
    // Лишнее место — воздухом между строками, а не дырой сверху и снизу.
    // Строки одного заголовка не разносим.
    const loose = p.rows.map((r, i) => i > 0 && (r.accent !== p.rows[i - 1].accent || Math.abs(r.size - p.rows[i - 1].size) > 0.5));
    const n = loose.filter(Boolean).length;
    const spread = n ? Math.min(((bottom - top - p.height) * 0.45) / n, Math.min(...p.rows.map((r) => r.size)) * 0.5) : 0;
    const free = bottom - top - p.height - spread * n;
    // Горизонталь: лого, текст и кнопка — одной группой по центру, без дыр между ними.
    const lift = land && free > pad ? Math.min(free * 0.5, h * 0.12) : 0;
    let y = top + (free - lift) / 2;
    shiftBtn = Math.round(lift * 0.8);
    for (const [i, r] of p.rows.entries()) {
      y += r.gap + (loose[i] ? spread : 0);
      ops.push(rowOp(r, cx, y, "center", colW, o));
      y += r.size * LINE;
    }
  }
  for (const b of btn.ops) {
    if (b.kind === "button") ops.push({ ...b, box: { ...b.box, y: b.box.y - shiftBtn } });
    else if (b.kind === "text") ops.push({ ...b, y: b.y - shiftBtn });
  }
  if (vNoteLines.length) {
    let ny = (btn.box ? btn.box.y - shiftBtn + btn.box.h : h - pad - vNoteH) + pad * 0.3 + vNoteSize * 0.62;
    for (const line of vNoteLines) {
      ops.push({ kind: "text", text: line, x: cx, y: ny, size: vNoteSize, font: vNoteFont(vNoteSize), color: "#ffffffd9", align: "center", maxW: colW, noArt: true });
      ny += vNoteSize * 1.2;
    }
  }
  return ops;
}

// ---------------------------------------------------------------- браузер

/** Персонаж слоем: срезы по краям вырезки скруглены или погашены (heroEdge). */
async function loadHero(src: string): Promise<{ img: HTMLImageElement; cuts: HeroCuts | null }> {
  const img = await loadImg(src);
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g || !c.width || !c.height) return { img, cuts: null };
  try {
    g.drawImage(img, 0, 0);
    const id = g.getImageData(0, 0, c.width, c.height);
    const cuts = softenHeroCuts(id.data, c.width, c.height);
    if (!cuts) return { img, cuts };
    g.putImageData(id, 0, 0);
    return { img: await loadImg(c.toDataURL("image/png")), cuts };
  } catch {
    return { img, cuts: null };
  }
}

/** Надпись-ассет без огрызков соседних строк листа (у карточек, сохранённых раньше, они есть). */
async function loadArt(src: string, trim = false): Promise<HTMLImageElement> {
  const img = await loadImg(src);
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g || !c.width || !c.height) return img;
  try {
    g.drawImage(img, 0, 0);
    const id = g.getImageData(0, 0, c.width, c.height);
    const dropped = dropCrumbs(id.data, c.width, c.height);
    // Прозрачные поля по бокам (рамка вырезки с листа шире букв) дают дыры между
    // словами строки — срезаем их; по высоте не трогаем, чтобы не сбить базовую линию.
    const [x0, x1] = trim ? inkColumns(id.data, c.width, c.height) : [0, c.width];
    if (!dropped && x0 === 0 && x1 === c.width) return img;
    g.putImageData(id, 0, 0);
    if (x0 === 0 && x1 === c.width) return await loadImg(c.toDataURL("image/png"));
    const t = document.createElement("canvas");
    t.width = x1 - x0;
    t.height = c.height;
    t.getContext("2d")!.drawImage(c, x0, 0, t.width, t.height, 0, 0, t.width, t.height);
    return await loadImg(t.toDataURL("image/png"));
  } catch {
    return img;
  }
}

/** Средний цвет букв ассета: непрозрачные и не тёмные (обводка) пиксели. */
function inkColor(img: HTMLImageElement): string | null {
  const c = document.createElement("canvas");
  const k = Math.min(1, 160 / Math.max(1, img.naturalWidth));
  c.width = Math.max(1, Math.round(img.naturalWidth * k));
  c.height = Math.max(1, Math.round(img.naturalHeight * k));
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) return null;
  try {
    g.drawImage(img, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let r = 0, gg = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 200) continue;
      const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
      if (mx < 90 || mx - mn < 40) continue; // обводка, тени и белые блики — не цвет надписи
      r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++;
    }
    if (n < 30) return null;
    const hex = (v: number) => Math.round(v / n).toString(16).padStart(2, "0");
    return `#${hex(r)}${hex(gg)}${hex(b)}`;
  } catch {
    return null;
  }
}

/**
 * Полоса основных букв слова-картинки (доли высоты): строки, где краски много.
 * Точки над Ё, хвосты Д/Щ и одиночные выносы занимают мало столбцов — в полосу не входят.
 */
export function capBand(img: HTMLImageElement): [number, number] {
  const c = document.createElement("canvas");
  const k = Math.min(1, 200 / Math.max(1, img.naturalHeight));
  c.width = Math.max(1, Math.round(img.naturalWidth * k));
  c.height = Math.max(1, Math.round(img.naturalHeight * k));
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) return [0, 1];
  try {
    g.drawImage(img, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    // Меряем лицо букв, а не всю краску: объёмный торец и обводка темнее лица, а толщина
    // торца у слов разная — по альфе «ФИНАЛ» выходил ниже «СЕЗОНА» в одной строке.
    const lum = (i: number) => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
    const ls: number[] = [];
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 60) ls.push(lum(i));
    ls.sort((a, b) => a - b);
    const cut = (ls[Math.floor(ls.length * 0.8)] ?? 0) * 0.62;
    const rows = Array.from({ length: c.height }, (_, y) => {
      let n = 0;
      for (let x = 0; x < c.width; x++) {
        const i = (y * c.width + x) * 4;
        if (d[i + 3] > 60 && lum(i) >= cut) n++;
      }
      return n;
    });
    const max = Math.max(...rows);
    if (!max) return [0, 1];
    const t = rows.findIndex((n) => n >= max * 0.25);
    let b = rows.length - 1;
    while (b > t && rows[b] < max * 0.25) b--;
    return b > t ? [t / c.height, (b + 1) / c.height] : [0, 1];
  } catch {
    return [0, 1];
  }
}

/** Столбцы с краской (альфа заметная) — [от, до) с небольшим запасом. */
export function inkColumns(data: Uint8ClampedArray, w: number, h: number): [number, number] {
  const has = (x: number) => {
    let n = 0;
    for (let y = 0; y < h; y++) if (data[(y * w + x) * 4 + 3] > 40 && ++n >= 2) return true;
    return false;
  };
  let x0 = 0, x1 = w;
  while (x0 < w && !has(x0)) x0++;
  while (x1 > x0 && !has(x1 - 1)) x1--;
  if (x1 - x0 < w * 0.1) return [0, w];
  const m = Math.round(h * 0.03);
  return [Math.max(0, x0 - m), Math.min(w, x1 + m)];
}

const loadImg = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.crossOrigin = "anonymous";
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("Не удалось загрузить картинку"));
    i.src = src;
  });

let fontsReady: Promise<void> | null = null;
/** Шрифты лендингов (Unbounded, Manrope) — те же, что в промо-раскладке. */
/** Название бренда надписью — картинкой, как логотип: белое, с тенью для любого фона. */
async function wordmark(text: string): Promise<HTMLImageElement> {
  const size = 96;
  const f = font(900, size, HEAD_FONT);
  const c = document.createElement("canvas");
  const g = c.getContext("2d")!;
  g.font = f;
  const tw = Math.ceil(g.measureText(text).width);
  const padX = Math.round(size * 0.18), padY = Math.round(size * 0.22);
  c.width = Math.max(1, tw + padX * 2);
  c.height = Math.round(size * 1.15 + padY * 2);
  g.font = f;
  g.textBaseline = "middle";
  g.fillStyle = "#ffffff";
  g.shadowColor = "rgba(0,0,0,.65)";
  g.shadowBlur = size * 0.12;
  g.shadowOffsetY = size * 0.03;
  g.fillText(text, padX, c.height / 2);
  return loadImg(c.toDataURL("image/png"));
}

function ensureFonts(): Promise<void> {
  if (fontsReady) return fontsReady;
  fontsReady = (async () => {
    if (!document.querySelector("link[data-banner-fonts]")) {
      const l = document.createElement("link");
      l.rel = "stylesheet";
      l.href =
        "https://fonts.googleapis.com/css2?family=Manrope:wght@600;800&family=Unbounded:wght@800;900&display=swap";
      l.dataset.bannerFonts = "1";
      document.head.appendChild(l);
      await new Promise((r) => {
        l.onload = r;
        l.onerror = r;
      });
    }
    await Promise.all(
      ["900 20px Unbounded", "800 20px Manrope"].map((f) =>
        document.fonts.load(f, "АБВ abc 123").catch(() => []),
      ),
    );
  })();
  return fontsReady;
}

export type LayerSource = {
  kind: LayerKind;
  plate: string;
  opts: LayerOpts & {
    logoSrc?: string;
    heroSrc?: string;
    art?: ArtPiece[];
    cta?: ArtPiece | null;
    decorSrc?: Partial<Record<DecorName, string>>;
    /** Картинки вырезанных надписей — по порядку opts.pieces. */
    pieceSrc?: string[];
    /** Надписи модели целыми блоками (заголовок, оффер) — встают на место своих строк. */
    blocks?: ArtBlock[];
  };
};

/**
 * Надпись модели целым блоком (наклон, наложение, мазок — как нарисовала модель).
 * variants — та же надпись в разной вёрстке (в столбик, в строку): берём ту, что
 * крупнее встаёт в место, которое раскладка отвела под эти строки.
 */
export type ArtBlock = {
  text: string;
  role?: string;
  /** minK — высота самой мелкой строки к высоте варианта (для правила «оффер читаемый»);
   *  line — оффер одной строкой: только для мелких полос, когда иначе строки нечитаемы. */
  variants: { src: string; w: number; h: number; minK?: number; line?: boolean }[];
};

/**
 * Кадры GIF «по очереди» для мелких размеров: всё сразу не помещается (лого, заголовок,
 * оффер, доп-текст), поэтому показываем по одному — заголовок → оффер → доп-текст →
 * лого крупно. Фон, герой и кнопка общие для всех кадров.
 */
export type SlideName = "headline" | "offer" | "note" | "sub" | "brand";
export function bannerSlides(o: LayerOpts): { name: SlideName; opts: LayerOpts }[] {
  // Надписи мастера — картинки на своих местах: по кадрам их не разложить.
  if (o.pieces) return [];
  const t = o.texts;
  const base: LayerOpts = { ...o, logo: null, logoHero: false, lineAccent: false };
  const headline = t.headline.trim();
  const offer = t.offer.trim();
  const sub = (t.sub ?? "").trim();
  const notes = (t.note ?? "").split(" · ").map((x) => x.trim()).filter(Boolean);
  const none = { ...t, headline: "", offer: "", sub: "", note: "" };
  const one = (text: string) => ({ ...none, offer: text });
  const out: { name: SlideName; opts: LayerOpts }[] = [];
  if (headline) out.push({ name: "headline", opts: { ...base, texts: { ...none, headline } } });
  if (offer) out.push({ name: "offer", opts: { ...base, lineAccent: true, texts: one(offer) } });
  // Условия из ТЗ обязательны — им свои кадры (не больше двух: ролик не растягиваем).
  const half = Math.ceil(notes.length / 2);
  for (const part of notes.length > 2 ? [notes.slice(0, half), notes.slice(half)] : notes.map((x) => [x]))
    out.push({ name: "note", opts: { ...base, texts: { ...none, headline: part.join(" · ") } } });
  if (sub) out.push({ name: "sub", opts: { ...base, texts: one(sub) } });
  if (o.logo)
    out.push({ name: "brand", opts: { ...base, logo: o.logo, logoHero: true, texts: one("") } });
  return out;
}

/** Длина одного кадра «по очереди», с (без плавных переходов — кратна шагу 250 мс). */
export const SLIDE_S = 1.8;
export const CUT_S = 1.75;

/** Собранный баннер: раскладка готова, картинки загружены; draw рисует кадр. */
export type PreparedBanner = {
  w: number;
  h: number;
  /** t — секунда цикла анимации (BANNER_LOOP_S); без t — статичный баннер. */
  draw: (g: CanvasRenderingContext2D, t?: number, style?: BannerMotion) => void;
  /** Кадры «по очереди» (пусто, если показывать нечего — одна надпись без лого). */
  slides: SlideName[];
  /** Что из текста в раскладку целиком не вошло (заголовок, часть оффера, условие). */
  missing: SlideName[];
  /** Ошибки проверки готовой раскладки (наложение, мелкие буквы, край, нет числа оффера). */
  issues: string[];
  /** Цикл GIF и с какой секунды его начинать (всё уже на месте). */
  timing: (style: BannerMotion) => { loop: number; start: number };
  /** Баннер по слоям для анимированного hero: фон (JPEG) и каждый элемент — прозрачный PNG со своей рамкой. */
  sprites: () => BannerSprites;
};

export type BannerSprite = {
  kind: "text" | "logo" | "button" | "decor" | "badge" | "hero";
  /** Строка оффера (цвет акцента) — ей «удар» и искры. */
  accent?: boolean;
  src: string;
  /** Доли кадра 0..1. */
  box: Box01;
};
export type BannerSprites = { w: number; h: number; bg: string; items: BannerSprite[] };

/** full — надписи влетают по словам; light — надписи стоят, двигаются кнопка, оффер, блик, искры (лёгкий GIF). */
/** slides — кадры по очереди (мелкие размеры: лого, заголовок, оффер, доп-текст); cuts — они же без переходов. */
/** build — заголовок и кнопка стоят, остальные надписи добавляются по одной (4 кадр/с). */
export type BannerMotion = "full" | "light" | "slides" | "cuts" | "build";

/** Длина цикла анимации баннера, с. */
export const BANNER_LOOP_S = 4;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const easeOutCubic = (x: number) => 1 - (1 - x) ** 3;
/** С перелётом: 0 → ~1.1 → 1 — «пружинка» при появлении. */
const easeOutBack = (x: number) => {
  const c1 = 1.70158;
  return 1 + (c1 + 1) * (x - 1) ** 3 + c1 * (x - 1) ** 2;
};
/** Короткий «удар» вокруг момента c (0…1). */
const beat = (t: number, c: number, wdt = 0.13) =>
  Math.abs(t - c) > wdt * 2.2 ? 0 : Math.exp(-(((t - c) / wdt) ** 2));

/**
 * Тайминг анимации (как у дизайнеров в баннерах казино): надписи падают сверху по
 * одному слову с пружинкой, потом выскакивает кнопка; оффер дважды «бьётся», кнопка
 * дышит, по ней дважды пробегает блик, рядом мерцают искры. В конце цикла надписи
 * и кнопка гаснут и прилетают заново — шов цикла не виден.
 */
type Motion = { alpha: number; scale: number; dy: number };
const STILL: Motion = { alpha: 1, scale: 1, dy: 0 };

/** Загружает картинки и раскладывает баннер — один раз; кадры потом рисуются быстро. */
export async function prepareBanner(
  w: number,
  h: number,
  kind: LayerKind,
  plateSrc: string,
  o: LayerSource["opts"],
): Promise<PreparedBanner> {
  await ensureFonts();
  const [plate, logoFile, artImgs] = await Promise.all([
    loadImg(plateSrc),
    o.logoSrc ? loadImg(o.logoSrc).catch(() => null) : Promise.resolve(null),
    Promise.all(
      (o.art ?? []).map((p) =>
        loadArt(p.src, true)
          // Ширина — по обрезанной картинке, высота прежняя (общий масштаб листа).
          .then((img) => ({ ...p, img, w: (p.h * img.naturalWidth) / Math.max(1, img.naturalHeight), cap: capBand(img) }))
          .catch(() => null),
      ),
    ),
  ]);
  // Логотип — только файл из формы. Не выбран — на ресайзах логотипа нет вовсе
  // (ни нарисованного моделью, ни названия нашим шрифтом).
  const logo = logoFile;
  const pieceImgs = await Promise.all((o.pieceSrc ?? []).map((s) => loadImg(s).catch(() => null)));
  // Блоки-надписи — в общий список картинок вырезок, после pieceSrc.
  const blockBase = pieceImgs.length;
  for (const bl of o.blocks ?? []) pieceImgs.push(...(await Promise.all(bl.variants.map((v) => loadImg(v.src).catch(() => null)))));
  /**
   * Кнопка-картинка модели мелко (подпись в ней мельче ~10 px) — не читается: рисуем свою,
   * цветом кнопки модели, с подписью шрифтом.
   */
  const withSmallButton = (list: Op[]): Op[] => {
    if (!ctaImg) return list;
    // Доля высоты картинки, занятая телом кнопки (непрозрачное по центру): у кнопок NB3
    // широкое свечение — по рамке подпись казалась крупной, а на деле была вдвое мельче.
    let bodyK = 1;
    {
      const c = document.createElement("canvas");
      c.width = 64;
      c.height = 64;
      const g = c.getContext("2d", { willReadFrequently: true });
      if (g) {
        g.drawImage(ctaImg, 0, 0, 64, 64);
        const d = g.getImageData(0, 0, 64, 64).data;
        let n = 0;
        for (let y = 0; y < 64; y++) if (d[(y * 64 + 32) * 4 + 3] > 200) n++;
        if (n > 8) bodyK = n / 64;
      }
    }
    // Высота подписи на кнопке-картинке — по пикселям: строки тела, где в средней части есть
    // заметно отличающиеся от фона строки точки (буквы). Оценка «0.36 тела» сильно занижала
    // подпись кнопок GPT — нормальная «PLAY» менялась на плоскую кнопку шрифтом.
    let textK = 0;
    {
      const cw = 128;
      const ch = Math.max(24, Math.min(128, Math.round((cw * ctaImg.naturalHeight) / Math.max(1, ctaImg.naturalWidth))));
      const c = document.createElement("canvas");
      c.width = cw;
      c.height = ch;
      const g = c.getContext("2d", { willReadFrequently: true });
      if (g) {
        g.drawImage(ctaImg, 0, 0, cw, ch);
        const d = g.getImageData(0, 0, cw, ch).data;
        const lum = (i: number) => d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
        let y0 = -1, y1 = -1;
        for (let y = 0; y < ch; y++) {
          if (d[(y * cw + cw / 2) * 4 + 3] <= 200) continue;
          const row: number[] = [];
          for (let x = Math.round(cw * 0.2); x < cw * 0.8; x++) if (d[(y * cw + x) * 4 + 3] > 200) row.push(lum((y * cw + x) * 4));
          if (row.length < 8) continue;
          const med = [...row].sort((a, b) => a - b)[row.length >> 1];
          const hits = row.filter((v) => Math.abs(v - med) > 55).length;
          if (hits >= Math.max(3, row.length * 0.06)) {
            if (y0 < 0) y0 = y;
            y1 = y;
          }
        }
        const span = y0 >= 0 ? (y1 - y0 + 1) / ch : 0;
        if (span > 0.12 && span < bodyK * 0.85) textK = span;
      }
    }
    const labOf = (bh: number) => (textK ? bh * textK : bh * bodyK * 0.36);
    // Подпись кнопки-картинки — не мельче ~1/25 меньшей стороны (10–14 px): растим кнопку от
    // центра, если рядом свободно (не задевает надписи, лого и край).
    // Полоса (728×90, 970×90, 320×50): кнопка — главный элемент справа, подпись ~16% высоты
    // (728×90 → 14 px), а не по ширине-лимиту раскладки с пустотой перед кнопкой.
    const strip = w / h >= 3;
    const want = strip ? Math.max(10, Math.min(16, h * 0.16)) : Math.max(10, Math.min(14, Math.min(w, h) * 0.04));
    const e = Math.max(2, Math.min(w, h) * 0.06);
    const others = list.filter((x) => x.kind === "piece" || x.kind === "logo" || (x.kind === "text" && !x.noArt));
    const boxOf = (x: Op): Box | null =>
      x.kind === "text"
        ? (() => {
            // Фактическая ширина строки, а не maxW (иначе пустота за текстом считалась занятой).
            const tw = Math.min(x.maxW, measure(x.text, x.font));
            return { x: x.x - (x.align === "center" ? tw / 2 : x.align === "right" ? tw : 0), y: x.y - x.size / 2, w: tw, h: x.size };
          })()
        : "box" in x
          ? x.box
          : null;
    const free = (b: Box) =>
      b.x >= 0 && b.y >= 0 && b.x + b.w <= w && b.y + b.h <= h &&
      others.every((x) => {
        const q = boxOf(x);
        return !q || q.x >= b.x + b.w || q.x + q.w <= b.x || q.y >= b.y + b.h || q.y + q.h <= b.y;
      });
    list = list.map((op) => {
      if (op.kind !== "button" || !op.art) return op;
      const lab = labOf(op.box.h);
      if (lab >= want * 0.9) return op;
      // У правого края (полоса) — растёт влево, правый край на месте.
      const atRight = op.box.x + op.box.w > w * 0.85;
      // Самый крупный масштаб до нужного, который влезает в свободное место (шаг 0.05).
      const top = Math.min(1.8, want / lab);
      const ks: number[] = [];
      for (let k = top; k > 1.05; k -= 0.05) ks.push(k);
      for (const k of ks) {
        const nw = op.box.w * k, nh = op.box.h * k;
        // У края — сдвигаем внутрь кадра (кнопка внизу небоскрёба росла бы за низ).
        const nb = {
          x: atRight ? op.box.x + op.box.w - nw : Math.min(w - nw, Math.max(0, op.box.x + (op.box.w - nw) / 2)),
          y: Math.min(h - nh, Math.max(0, op.box.y + (op.box.h - nh) / 2)),
          w: nw,
          h: nh,
        };
        // Тело кнопки (без свечения) — не ближе e к краям кадра.
        const gy = (nh * (1 - bodyK)) / 2;
        if (nw <= w && nb.y + gy >= e * 0.5 && nb.y + nh - gy <= h - e * 0.5 && free(nb)) return { ...op, box: nb };
      }
      return op;
    });
    return list.flatMap((op): Op[] => {
      // Своя кнопка вместо картинки — только когда подпись на картинке правда мелкая.
      if (op.kind !== "button" || !op.art || labOf(op.box.h) >= (textK ? 8 : 10)) return [op];
      const color = inkColor(ctaImg) ?? o.accent;
      // Своя кнопка — с читаемой подписью (≥ 10 px, если влезает по ширине баннера): узкий
      // небоскрёб давал кнопку в 15 px высотой и подпись в 6 px. Растёт от центра, в пределах кадра.
      const e = Math.max(2, Math.min(w, h) * 0.04);
      const est = (sz: number) => o.texts.cta.length * 0.62 * sz;
      const sizeIn = (bx: Box) => Math.min(bx.h * 0.42, (bx.w - bx.h * 0.6) / Math.max(1, o.texts.cta.length * 0.62));
      // Подпись и так ≥ 9 px — кнопку не трогаем (рост задевал соседний текст на полосах).
      const lab = sizeIn(op.box) >= 9 ? 0 : Math.max(7, Math.min(10, (w - e * 2) / (o.texts.cta.length * 0.62 + 1.2)));
      const bw2 = lab ? Math.min(w - e * 2, Math.max(op.box.w, est(lab) + lab * 1.4)) : op.box.w;
      const bh2 = lab ? Math.max(op.box.h, Math.min(lab / 0.42, h * 0.2)) : op.box.h;
      const cxb = op.box.x + op.box.w / 2, cyb = op.box.y + op.box.h / 2;
      const b = !lab
        ? op.box
        : {
            x: Math.min(w - e - bw2, Math.max(e, cxb - bw2 / 2)),
            y: Math.min(h - e - bh2, Math.max(e, cyb - bh2 / 2)),
            w: bw2,
            h: bh2,
          };
      const size = Math.max(7, sizeIn(b));
      return [
        { ...op, box: b, art: false, color },
        { kind: "text", text: o.texts.cta, x: b.x + b.w / 2, y: b.y + b.h / 2, size, font: `800 ${size}px ${BODY_FONT}`, color: inkOn(color), noArt: true, align: "center", maxW: b.w - 6 },
      ];
    });
  };
  /**
   * 18+ — всегда наш, моделям его не заказываем: кружок справа от кнопки (влезает — рядом,
   * нет — под ней), без кнопки — в правом нижнем углу. Уже есть (плашка, дисклеймер) — не дублируем.
   */
  const withAge = (list: Op[]): Op[] => {
    if (!o.texts.age) return list;
    if (list.some((op) => op.kind === "text" && /\b(18|21)\s*\+/.test(op.text))) return list;
    // Мелко, в угол: снизу справа; занят кнопкой или надписью — сверху справа, затем снизу слева.
    const rest = list.filter((op) => op.kind !== "badge");
    const bs = Math.max(11, Math.min(28, Math.round(Math.min(w, h) * 0.065)));
    const e = Math.max(3, Math.round(bs * 0.35));
    const busy = (b: Box) =>
      rest.some((op) => (op.kind === "button" || op.kind === "piece" || op.kind === "logo") && op.box.x < b.x + b.w && op.box.x + op.box.w > b.x && op.box.y < b.y + b.h && op.box.y + op.box.h > b.y);
    const spots = [
      { x: w - e - bs, y: h - e - bs, w: bs, h: bs },
      { x: w - e - bs, y: e, w: bs, h: bs },
      { x: e, y: h - e - bs, w: bs, h: bs },
    ];
    return [...rest, { kind: "badge", text: "18+", box: spots.find((b) => !busy(b)) ?? spots[0] }];
  };
  /**
   * Надписи модели блоками: колонку текста собираем заново вокруг блоков, а не подставляем
   * их в строки шрифта (там место под строку шрифта — блок в нём мельчает, между строк дыры).
   * От раскладки берём только место колонки, героя и кнопку. Порядок: заголовок, оффер,
   * условия шрифтом, кнопка — одной группой; не влезает — первым уходит заголовок.
   * null — блоков на заголовок и оффер нет, остаётся подстановка по строкам.
   */
  /** Видимая часть героя в долях его коробки (по альфе): прозрачные поля не считаются местом героя. */
  let heroVisMemo: { x0: number; x1: number; y0: number; y1: number; rowL: number[]; rowR: number[] } | null = null;
  const heroVis = () => {
    if (heroVisMemo) return heroVisMemo;
    heroVisMemo = { x0: 0, x1: 1, y0: 0, y1: 1, rowL: [], rowR: [] };
    if (!heroImg) return heroVisMemo;
    const S = 96;
    const c = document.createElement("canvas");
    c.width = S;
    c.height = S;
    const g = c.getContext("2d", { willReadFrequently: true });
    if (!g) return heroVisMemo;
    g.drawImage(heroImg, 0, 0, S, S);
    const d = g.getImageData(0, 0, S, S).data;
    let x0 = S, x1 = -1, y0 = S, y1 = -1;
    const rowL: number[] = [], rowR: number[] = [];
    for (let y = 0; y < S; y++) {
      let l = 2, r = -1;
      for (let x = 0; x < S; x++)
        if (d[(y * S + x) * 4 + 3] > 60) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
          if (x / S < l) l = x / S;
          r = (x + 1) / S;
        }
      rowL.push(l);
      rowR.push(r);
    }
    if (x1 >= x0) heroVisMemo = { x0: x0 / S, x1: (x1 + 1) / S, y0: y0 / S, y1: (y1 + 1) / S, rowL, rowR };
    return heroVisMemo;
  };
  const restack = (list: Op[], mode: "auto" | "2col" = "auto"): Op[] | null => {
    if (!o.blocks?.length) return null;
    const headWords = artWords(o.texts.headline ?? "");
    const offerWords = artWords(o.texts.offer ?? "");
    let off = blockBase;
    const found = o.blocks
      .map((bl) => {
        const vs = bl.variants.map((v, j) => ({ i: off + j, w: v.w, h: v.h, minK: v.minK ?? 1, line: !!v.line })).filter((x) => pieceImgs[x.i]);
        off += bl.variants.length;
        return { words: artWords(bl.text), vs };
      })
      .filter((b) => b.vs.length);
    const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
    const head = headWords.length ? found.find((b) => same(b.words, headWords)) : undefined;
    const offer = found.find((b) => b.words.length && same(b.words, offerWords.slice(0, b.words.length)));
    if (!offer || (headWords.length && !head)) return null;
    // Условия — хвост оффера после блока, как написаны в брифе (не капсом).
    const raw = (o.texts.offer ?? "").trim().split(/\s+/);
    const cond = (raw.length === offerWords.length ? raw.slice(offer.words.length) : offerWords.slice(offer.words.length)).join(" ");

    const mine = (op: Op): op is TextOp =>
      op.kind === "text" && !op.noArt && core(artWords(op.text)).every((x) => headWords.includes(x) || offerWords.includes(x));
    const lines = list.filter(mine);
    if (!lines.length) return null;
    const span = (op: TextOp) => {
      const x0 = op.align === "center" ? op.x - op.maxW / 2 : op.align === "right" ? op.x - op.maxW : op.x;
      return { x0, x1: x0 + op.maxW, y0: op.y - op.size * 0.55, y1: op.y + op.size * 0.55 };
    };
    const sp = lines.map(span);
    const U = { x0: Math.min(...sp.map((b) => b.x0)), x1: Math.max(...sp.map((b) => b.x1)), y0: Math.min(...sp.map((b) => b.y0)), y1: Math.max(...sp.map((b) => b.y1)) };
    const btn = list.find((op): op is Extract<Op, { kind: "button" }> => op.kind === "button");
    const hero = list.find((op): op is Extract<Op, { kind: "hero" }> => op.kind === "hero");
    const logo = list.find((op): op is Extract<Op, { kind: "logo" }> => op.kind === "logo");
    const inBox = (op: Op, b: Box) => op.kind === "text" && op.x >= b.x && op.x <= b.x + b.w && op.y >= b.y && op.y <= b.y + b.h;
    const labels = btn ? list.filter((op) => op.kind === "text" && op.noArt && inBox(op, btn.box)) : [];
    const pad = Math.round(Math.min(w, h) * 0.06);
    const ar = (v: { w: number; h: number }) => v.h / v.w;
    /** Вариант блока под место: широкое место — самый вытянутый, иначе самый «столбиком». */
    const pick = <V extends { i: number; w: number; h: number; line?: boolean }>(vs0: V[], wide: boolean) => {
      // «Одной строкой» — запасной вариант мелких полос, по форме места его не выбираем.
      const vs = vs0.some((v) => !v.line) ? vs0.filter((v) => !v.line) : vs0;
      return vs.reduce((p, c) => (wide ? ar(c) < ar(p) : ar(c) > ar(p)) ? c : p);
    };
    const condFont = (size: number) => font(800, size, BODY_FONT);
    const mineAny = (op: Op): boolean => mine(op);
    // Дисклеймер («18+ · …»): всегда внизу баннера — по центру, а если там кнопка или надпись,
    // у левого или правого края. Место под него снизу отнимаем у группы.
    const noteWords = artWords(o.texts.note ?? "");
    const notes = noteWords.length
      ? list.filter((op): op is TextOp => op.kind === "text" && !mineAny(op) && !labels.includes(op) && artWords(op.text).every((x) => noteWords.includes(x)))
      : [];
    // Кегль — от размера баннера (~1,8% короткой стороны), не мельче раскладки и 7 px.
    const nSize = notes.length ? Math.max(7, Math.min(...notes.map((n) => n.size)), Math.min(w, h) * 0.018) : 0;
    const ne = Math.max(3, Math.round(Math.min(w, h) * 0.025));
    let noteLines: string[] = [];
    let noteSz = 0;
    if (notes.length) {
      const all = notes.map((n) => n.text).join(" ");
      const one = fitSize(measure, all, 700, BODY_FONT, w - ne * 2, nSize, 6);
      if (one) [noteLines, noteSz] = [[all], one];
      else {
        noteLines = notes.map((n) => n.text);
        noteSz = Math.min(nSize, ...noteLines.map((t) => fitSize(measure, t, 700, BODY_FONT, w - ne * 2, nSize, 6) ?? 6));
      }
    }
    const band = noteLines.length ? noteSz * 1.2 * noteLines.length + ne : 0;
    const noteTop = h - band;
    const placeNotes = (into: Op[]) => {
      if (!noteLines.length) return;
      const f = font(700, noteSz, BODY_FONT);
      const tw = Math.min(w - ne * 2, Math.max(...noteLines.map((t) => measure(t, f))));
      const y0 = noteTop;
      const hits = (x0: number) =>
        into.some((op) => {
          const b = op.kind === "text" ? { x: op.x - 1, y: op.y - op.size * 0.55, w: 2, h: op.size * 1.1 } : "box" in op && op.kind !== "plate" && op.kind !== "shade" && op.kind !== "hero" ? op.box : null;
          return !!b && b.x < x0 + tw && b.x + b.w > x0 && b.y < h && b.y + b.h > y0;
        });
      const spots: [number, CanvasTextAlign, number][] = [[(w - tw) / 2, "center", w / 2], [ne, "left", ne], [w - ne - tw, "right", w - ne]];
      const [, align, x] = spots.find(([x0]) => !hits(x0)) ?? spots[0];
      noteLines.forEach((text, i) =>
        into.push({ kind: "text", text, x, y: y0 + noteSz * 1.2 * i + noteSz * 0.6, size: noteSz, font: f, color: "#ffffffd9", align, maxW: w - ne * 2, noArt: true }),
      );
    };
    const out: Op[] = list.filter((op) => !mine(op) && op !== btn && !labels.includes(op) && !(notes as Op[]).includes(op));
    const piece = (v: { i: number }, box: Box): Op => ({ kind: "piece", i: v.i, role: "text", box });
    const condOp = (x: number, y: number, size: number, align: CanvasTextAlign, maxW: number): TextOp => ({
      kind: "text", text: cond, x, y, size, font: condFont(size), color: "#ffffff", align, maxW, noArt: true,
    });
    const moveBtn = (nb: Box) => {
      if (!btn) return;
      const dx = nb.x - btn.box.x, dy = nb.y - btn.box.y;
      out.push({ ...btn, box: nb });
      for (const l of labels) if (l.kind === "text") out.push({ ...l, x: l.x + dx, y: l.y + dy });
    };

    // Низкая полоса: в ряд — [заголовок] [оффер над условиями], кнопка где была.
    const btnBelow = !!btn && btn.box.y >= U.y1 - 2;
    // Очень длинная полоса (970×90): [заголовок] [оффер | условия рядом] [кнопка крупнее] [дисклеймер столбиком на всю высоту].
    if (kind === "strip" && h < 130 && !btnBelow && w / h >= 9.5 && head && btn && btn.box.x > U.x0) {
      const hv0 = heroVis();
      const heroR = hero ? hero.box.x + hero.box.w * hv0.x1 : 0;
      const rowX0 = hero && heroR < U.x0 + 2 ? heroR + pad * 0.3 : U.x0;
      const zy0 = Math.max(3, h * 0.08), zh = h - zy0 * 2;
      const edgeR = w - Math.max(4, h * 0.08);
      // Дисклеймер: по словам в 2–6 строк, кегль побольше, чтобы влез по высоте и не шире ~15% баннера.
      let note: { lines: string[]; size: number; w: number } | null = null;
      if (notes.length) {
        const words = notes.map((n) => n.text).join(" ").split(/\s+/);
        // Крупнейший кегль, при котором перенос по ширине (не шире 15% баннера) влезает по высоте.
        const wrap = (fnt: string, maxW: number) => {
          const lines: string[] = [];
          let cur = "";
          for (const wd of words) {
            const t = cur ? cur + " " + wd : wd;
            if (cur && measure(t, fnt) > maxW) (lines.push(cur), (cur = wd));
            else cur = t;
          }
          if (cur) lines.push(cur);
          return lines;
        };
        for (let size = h * 0.13; size >= 7 && !note; size -= 0.5) {
          const fnt = font(700, size, BODY_FONT);
          const maxLines = Math.floor(zh / (size * 1.2));
          const minW = Math.max(...words.map((wd) => measure(wd, fnt)));
          for (let mw = minW; mw <= w * 0.15 && !note; mw += 4) {
            const lines = wrap(fnt, mw);
            if (lines.length <= maxLines) note = { lines, size, w: Math.max(...lines.map((l) => measure(l, fnt))) };
          }
        }
      }
      const rowX1 = note ? edgeR - note.w - h * 0.15 : edgeR;
      const gap = Math.max(4, zh * 0.1);
      // Кнопка крупнее: ~62% высоты.
      const bk = Math.max(1, (zh * 0.62) / btn.box.h);
      const bw = btn.box.w * bk, bh = btn.box.h * bk;
      const ov = pick(offer.vs, true);
      const hv = pick(head.vs, true);
      // Оффер и условия рядом: [блок] [на первую / ставку] — условия в две строки, если слов больше одного.
      const cw0 = cond.split(" ");
      let cLines = [cond];
      if (cw0.length > 1) {
        let bestI = 1, bestW = Infinity;
        for (let i = 1; i < cw0.length; i++) {
          const mw = Math.max(measure(cw0.slice(0, i).join(" "), condFont(10)), measure(cw0.slice(i).join(" "), condFont(10)));
          if (mw < bestW) [bestW, bestI] = [mw, i];
        }
        cLines = [cw0.slice(0, bestI).join(" "), cw0.slice(bestI).join(" ")];
      }
      let oh = zh * 0.86;
      let cs = cond ? (cLines.length > 1 ? oh * 0.36 : oh * 0.34) : 0;
      let hh = zh * 0.94;
      const widths = () => {
        const ow = oh / ar(ov);
        const cw = cond ? Math.max(...cLines.map((l) => measure(l, condFont(cs)))) : 0;
        return { ow, cw, hw: hh / ar(hv), grp: ow + (cond ? gap + cw : 0) };
      };
      let m = widths();
      const avail = rowX1 - rowX0 - bw - gap * 4;
      if (m.hw + m.grp > avail) {
        const k = avail / (m.hw + m.grp);
        [oh, cs, hh] = [oh * k, cs * k, hh * k];
        m = widths();
      }
      const sGap = (rowX1 - rowX0 - m.hw - m.grp - bw) / 4;
      let x = rowX0 + sGap;
      out.push(piece(hv, { x, y: zy0 + (zh - hh) / 2, w: m.hw, h: hh }));
      x += m.hw + sGap;
      out.push(piece(ov, { x, y: zy0 + (zh - oh) / 2, w: m.ow, h: oh }));
      if (cond)
        cLines.forEach((t, i) =>
          out.push({ ...condOp(x + m.ow + gap, zy0 + zh / 2 + (i - (cLines.length - 1) / 2) * cs * 1.12, cs, "left", m.cw + 2), text: t }),
        );
      x += m.grp + sGap;
      const nb = { x, y: zy0 + (zh - bh) / 2, w: bw, h: bh };
      out.push({ ...btn, box: nb });
      for (const l of labels)
        if (l.kind === "text") {
          const size = l.size * bk;
          out.push({ ...l, x: nb.x + (l.x - btn.box.x) * bk, y: nb.y + (l.y - btn.box.y) * bk, size, font: l.font.replace(/[\d.]+px/, `${size}px`), maxW: l.maxW * bk });
        }
      if (note) {
        const n = note;
        const ny = zy0 + (zh - n.lines.length * n.size * 1.2) / 2;
        n.lines.forEach((text, i) =>
          out.push({ kind: "text", text, x: edgeR - n.w, y: ny + n.size * 1.2 * i + n.size * 0.6, size: n.size, font: font(700, n.size, BODY_FONT), color: "#ffffffd9", align: "left", maxW: n.w + 2, noArt: true }),
        );
      } else placeNotes(out);
      return out;
    }

    if (kind === "strip" && h < 130 && !btnBelow) {
      // Ряд от героя до правого края: [заголовок] [оффер] [кнопка] с равными промежутками — без дыр.
      // Правило мелких полос: оффер читаемый (строки букв ≥ 10 px). Не выходит — по очереди
      // убираем заголовок, потом кнопку; оффер пробуем как был и одной строкой.
      const hv0 = heroVis();
      const heroR = hero ? hero.box.x + hero.box.w * hv0.x1 : 0;
      const rowX0 = hero && heroR < U.x0 + 2 ? heroR + pad * 0.3 : U.x0;
      const tries: { head: boolean; btn: boolean; ov: (typeof offer.vs)[number] }[] = [];
      const rowVs = [pick(offer.vs, true), ...offer.vs.filter((v) => v.line)];
      for (const [hd, bt] of [[true, true], [false, true], [false, false]] as const)
        for (const v of rowVs) if ((hd || head) && (bt || btn)) tries.push({ head: hd && !!head, btn: bt && !!btn, ov: v });
      const plan = (t: (typeof tries)[number]) => {
        const sideBtn = t.btn && !!btn && btn.box.x > U.x0;
        const rowX1 = sideBtn ? w - Math.max(4, pad * 0.5) : U.x1 > w * 0.7 || !t.btn ? w - Math.max(4, pad * 0.5) : U.x1;
        const zx1 = sideBtn && btn ? rowX1 - btn.box.w - pad * 0.5 : rowX1;
        const zw = zx1 - rowX0, zy0 = Math.max(2, pad * 0.4), zh = h - zy0 * 2 - band;
        const gap = Math.max(3, zh * 0.08);
        let cSize = cond ? Math.max(7, zh * 0.22) : 0;
        let oh = cond ? zh - cSize * 1.15 - gap * 0.5 : zh * 0.9;
        let ow = oh / ar(t.ov);
        const bwid = sideBtn && btn ? btn.box.w : 0;
        const rowRoom = rowX1 - rowX0 - bwid - gap * (sideBtn ? 3 : 2);
        let hv = t.head && head ? pick(head.vs, true) : null;
        // С заголовком ряд делится: заголовок — высотой в половину блока оффера (как число к строкам).
        const HK = 0.5;
        const room0 = Math.min(zw, rowRoom) - (hv ? gap : 0);
        const ohMax = hv ? room0 / (1 / ar(t.ov) + HK / ar(hv)) : room0 * ar(t.ov);
        if (oh > ohMax) oh = ohMax;
        ow = oh / ar(t.ov);
        if (cond) cSize = Math.min(cSize, fitSize(measure, cond, 800, BODY_FONT, zw, cSize, 7) ?? 0);
        const stackW = Math.max(ow, cond && cSize ? Math.min(zw, measure(cond, condFont(cSize))) : 0);
        let hw = 0, hh = 0;
        if (hv) {
          hh = Math.min(zh * 0.92, oh * HK);
          hw = hh / ar(hv);
        }
        // Буквы — около 70% высоты строки слоя (поля NB3 вокруг надписи).
        // Заголовок тоже должен читаться: мелкий — не оставляем (правило: уходит первым).
        // Строк в блоке — по пропорции: строка из N знаков шириной ≈ 0,55·N высоты (OCR иногда
        // отдаёт две косые строки одной рамкой).
        const rows = (v: NonNullable<typeof hv>) => Math.max(1, Math.round(Math.sqrt(head!.words.join(" ").length * 0.55 * ar(v))));
        const headPx = hv ? hh * Math.min(hv.minK ?? 1, 1 / rows(hv)) * 0.7 : Infinity;
        const minPx = Math.min(oh * (t.ov.minK ?? 1) * 0.7, headPx < 10 ? 0 : Infinity);
        return { t, sideBtn, rowX1, zw, zy0, zh, gap, cSize, oh, ow, stackW, hv, hw, hh, bwid, minPx };
      };
      const plans = tries.map(plan);
      // 10 px — порог правила; высота букв тут оценка (0,7 строки), поэтому допуск полпикселя.
      const P = plans.find((q) => q.minPx >= 9.5) ?? plans.reduce((a, b) => (b.minPx > a.minPx + 0.5 ? b : a));
      if (P.t !== tries[0]) console.warn(`[bannerLayers] ${w}x${h}: оффер читаемо — ${P.t.head ? "с заголовком" : "без заголовка"}${P.t.btn ? "" : ", без кнопки"}${P.t.ov.line ? ", одной строкой" : ""} (${P.minPx.toFixed(1)} px)`);
      {
        const { sideBtn, rowX1, zy0, zh, gap, cSize, oh, ow, stackW, hv, hw, hh, bwid } = P;
        const ov = P.t.ov;
        const items = (hv ? 1 : 0) + 1 + (sideBtn ? 1 : 0);
        const used = (hv ? hw : 0) + stackW + bwid;
        const sGap = Math.max(gap, (rowX1 - rowX0 - used) / (items + 1));
        let x = rowX0 + sGap;
        if (hv) {
          out.push(piece(hv, { x, y: zy0 + (zh - hh) / 2, w: hw, h: hh }));
          x += hw + sGap;
        }
        const stackH = oh + (cSize ? cSize * 1.15 + gap * 0.5 : 0);
        const sy = zy0 + (zh - stackH) / 2;
        out.push(piece(ov, { x: x + (stackW - ow) / 2, y: sy, w: ow, h: oh }));
        if (cSize) out.push(condOp(x + stackW / 2, sy + oh + gap * 0.5 + cSize * 0.575, cSize, "center", P.zw));
        if (btn && P.t.btn) moveBtn(sideBtn ? { ...btn.box, x: x + stackW + sGap, y: zy0 + (zh - btn.box.h) / 2 } : band ? { ...btn.box, y: zy0 + (zh - btn.box.h) / 2 } : btn.box);
        placeNotes(out);
        return out;
      }
    }

    // Высокая полоса (970×250): две колонки от героя до края — [заголовок] | [оффер, условия, кнопка].
    // Заголовок-подводка в одну строку («Приветственный бонус» над «200%») — не колонка сам по себе:
    // главное — оффер, подводка остаётся над ним в одной колонке, как на мастере.
    const kicker = !!head && head.vs.every((v) => v.w / v.h > 6);
    if (head && !kicker && ((kind === "strip" && h >= 130) || mode === "2col")) {
      const hv0 = heroVis();
      const heroR = hero ? hero.box.x + hero.box.w * hv0.x1 : 0;
      const heroL = hero ? hero.box.x + hero.box.w * hv0.x0 : w;
      const heroLeft = !!hero && (heroL + heroR) / 2 < w / 2;
      const zx0 = heroLeft ? Math.max(pad, heroR + pad * 0.3) : pad;
      const zx1 = hero && !heroLeft && heroL > w * 0.4 ? heroL - pad * 0.3 : w - pad;
      const zy0 = pad * 0.8, zy1 = (band ? noteTop : h) - pad * 0.8;
      const Z = zx1 - zx0, H = zy1 - zy0;
      const gap = Math.max(4, H * 0.05);
      const hv = pick(head.vs, false);
      const ov = pick(offer.vs, true);
      const bh = btn ? btn.box.h : 0, bw = btn ? btn.box.w : 0;
      // Колонка Б: оффер + условия (0,3 высоты оффера) + кнопка — по высоте H.
      const solveB = (oh: number) => {
        const cs = cond ? Math.max(8, oh * 0.3) : 0;
        return { oh, ow: oh / ar(ov), cs, tot: oh + (cs ? cs * 1.2 + gap : 0) + (btn ? bh + gap : 0) };
      };
      let b = solveB((H - (btn ? bh + gap : 0) - (cond ? gap : 0)) / (1 + (cond ? 0.36 : 0)));
      let hh = H * 0.92, hw = hh / ar(hv);
      // Не влезает по ширине — ужимаем обе колонки поровну (кнопка своего размера).
      const sp = Z - Math.max(b.ow, bw) - hw;
      if (sp < pad * 3) {
        const k = (Z - pad * 3) / (hw + Math.max(b.ow, bw));
        hw *= k;
        hh *= k;
        b = solveB(b.oh * k);
      }
      if (cond) b.cs = Math.min(b.cs, fitSize(measure, cond, 800, BODY_FONT, Math.max(b.ow, bw) * 1.1, Math.max(b.cs, 7), 7) ?? 7);
      b.tot = b.oh + (cond ? b.cs * 1.2 + gap : 0) + (btn ? bh + gap : 0);
      const colB = Math.max(b.ow, bw);
      const sGap = (Z - hw - colB) / 3;
      const ax = zx0 + sGap;
      out.push(piece(hv, { x: ax, y: zy0 + (H - hh) / 2, w: hw, h: hh }));
      const bx = ax + hw + sGap, bc = bx + colB / 2;
      let y = zy0 + (H - b.tot) / 2;
      out.push(piece(ov, { x: bc - b.ow / 2, y, w: b.ow, h: b.oh }));
      y += b.oh + gap;
      if (cond) {
        out.push(condOp(bc, y + b.cs * 0.6, b.cs, "center", colB * 1.1));
        y += b.cs * 1.2 + gap;
      }
      if (btn) moveBtn({ ...btn.box, x: bc - bw / 2, y });
      placeNotes(out);
      return out;
    }

    // Колонка. Кнопка в той же колонке сразу под текстом — едет с группой.
    // Полоса: колонка — всё место между героем и кнопкой (раскладка шрифта брала уже).
    if (kind === "strip") {
      const heroR = hero ? hero.box.x + hero.box.w * 0.85 : -1;
      if (hero && heroR < U.x0) U.x0 = heroR + pad * 0.5;
      if (btn && !btnBelow && btn.box.x > U.x1) U.x1 = btn.box.x - pad;
    }
    // Колонка — всё свободное место до видимого края героя (раскладка шрифта брала уже: дыры).
    const hvis = heroVis();
    const heroOverlapX = !!hero && Math.min(U.x1, hero.box.x + hero.box.w) - Math.max(U.x0, hero.box.x) > (U.x1 - U.x0) * 0.3;
    if (kind !== "strip" && hero) {
      const hL = hero.box.x + hero.box.w * hvis.x0, hR = hero.box.x + hero.box.w * hvis.x1;
      const hc = (hL + hR) / 2, uc = (U.x0 + U.x1) / 2;
      if (heroOverlapX && hero.box.y > U.y0) {
        U.x0 = Math.min(U.x0, pad * 0.7);
        U.x1 = Math.max(U.x1, w - pad * 0.7);
      } else if (hc > uc) {
        U.x0 = Math.min(U.x0, pad);
        U.x1 = Math.max(U.x1, Math.min(w - pad, hL - pad * 0.3));
      } else {
        U.x0 = Math.min(U.x0, Math.max(pad, hR + pad * 0.3));
        U.x1 = Math.max(U.x1, w - pad);
      }
    }
    let cx = (U.x0 + U.x1) / 2;
    let W = U.x1 - U.x0;
    const btnIn = !!btn && btn.box.x + btn.box.w / 2 > U.x0 && btn.box.x + btn.box.w / 2 < U.x1 && btn.box.y >= U.y1 - 2 && btn.box.y - U.y1 < h * 0.22;
    const heroBelow = !!hero && Math.min(U.x1, hero.box.x + hero.box.w) - Math.max(U.x0, hero.box.x) > W * 0.3 && hero.box.y > U.y0;
    let top = pad;
    if (logo && logo.box.y + logo.box.h <= U.y0 + 2) top = logo.box.y + logo.box.h + pad * 0.5;
    let bottom = h - pad;
    // Герой под текстом: текст не заходит на него (на голову).
    if (heroBelow && hero) bottom = Math.max(U.y1, hero.box.y);
    // Кнопка под колонкой (не сбоку) — колонка кончается над ней.
    const btnUnder = !!btn && btn.box.x < U.x1 && btn.box.x + btn.box.w > U.x0 && btn.box.y > U.y0;
    if (btn && !btnIn && btnUnder) bottom = Math.min(bottom, btn.box.y - pad * 0.5);
    if (btnIn && btn) bottom = Math.max(bottom, btn.box.y + btn.box.h);
    if (band) bottom = Math.min(bottom, noteTop - Math.max(2, pad * 0.3));
    const zh = bottom - top;
    const gap = Math.max(3, Math.round(zh * 0.035));
    const wide = W / zh > 2.6;
    // Меньшая сторона ≤ 250 — «оффер главный»: вариант, в котором строки оффера крупнее в этой колонке.
    const readK = (v: (typeof offer.vs)[number]) => Math.min(W / v.w, (zh * 0.6) / v.h) * v.h * (v.minK ?? 1);
    const ov =
      Math.min(w, h) <= 250
        ? offer.vs.filter((v) => !v.line).reduce((a, b) => (readK(b) > readK(a) * 1.05 ? b : a))
        : pick(offer.vs, wide);
    const fixed = btnIn && btn ? btn.box.h + gap : 0;
    // Высота: заголовку — не больше ~40% колонки, остальное офферу с условиями (оффер важнее).
    const build = (hv: { i: number; w: number; h: number; minK?: number } | null) => {
      const n = (hv ? 1 : 0) + 1 + (cond ? 1 : 0);
      const avail = zh - fixed - gap * (n - 1);
      let hw = 0, hh = 0;
      if (hv) {
        hw = W * 0.82;
        hh = hw * ar(hv);
        if (hh > avail * 0.42) [hh, hw] = [avail * 0.42, (avail * 0.42) / ar(hv)];
      }
      let ow = W, oh = W * ar(ov);
      let cs = cond ? Math.max(8, oh * 0.3) : 0;
      const k = Math.min(1, (avail - hh) / (oh + cs * 1.2));
      [ow, oh, cs] = [ow * k, oh * k, cs * k];
      if (cond) cs = Math.min(cs, fitSize(measure, cond, 800, BODY_FONT, W, Math.max(cs, 7), 7) ?? 7);
      return { hv, hw, hh, ow, oh, cs, total: hh + oh + (cond ? cs * 1.2 : 0) + fixed + gap * (n - 1) };
    };
    const make = () => {
      const g0 = build(head ? pick(head.vs, wide) : null);
      // Заголовок мельче трети колонки или ниже 14 px — не читается рядом с оффером: убираем.
      // Буквы заголовка (по самой мелкой строке варианта) мельче 8 px — тоже не читается: убираем.
      if (g0.hv && (g0.hw < W * 0.33 || g0.hh < 14 || g0.hh * (g0.hv.minK ?? 1) * 0.7 < 8)) return build(null);
      // Меньшая сторона ≤ 250 — «оффер главный»: строки оффера мельче 10 px, а без заголовка
      // крупнее — заголовок уходит первым (правило мелких размеров).
      if (g0.hv && Math.min(w, h) <= 250 && g0.oh * (ov.minK ?? 1) * 0.7 < 10) {
        const g1 = build(null);
        if (g1.oh > g0.oh * 1.1) return g1;
      }
      return g0;
    };
    let g = make();
    const align = lines[0].align;
    const xAt = (bw: number) => (align === "center" ? cx - bw / 2 : align === "right" ? U.x1 - bw : U.x0);
    // Герой сбоку: колонка растёт, пока блоки не упрутся в силуэт героя (по строкам альфы),
    // а не в его прямоугольник — у фигуры в прыжке сверху и снизу много свободного места.
    if (kind !== "strip" && hero && !heroBelow && hvis.rowL.length) {
      const S = hvis.rowL.length;
      const heroRight = (hero.box.x + hero.box.w * (hvis.x0 + hvis.x1) / 2) > (U.x0 + U.x1) / 2;
      const edge = (y0: number, y1: number) => {
        let e = heroRight ? Infinity : -Infinity;
        const r0 = Math.max(0, Math.floor(((y0 - hero.box.y) / hero.box.h) * S));
        const r1 = Math.min(S - 1, Math.ceil(((y1 - hero.box.y) / hero.box.h) * S));
        for (let r = r0; r <= r1; r++) {
          if (hvis.rowR[r] < 0) continue;
          const xL = hero.box.x + hero.box.w * hvis.rowL[r], xR = hero.box.x + hero.box.w * hvis.rowR[r];
          e = heroRight ? Math.min(e, xL) : Math.max(e, xR);
        }
        return e;
      };
      const x0a = U.x0, x1a = U.x1;
      const set = (Wc: number) => {
        W = Wc;
        if (heroRight) [U.x0, U.x1] = [x0a, x0a + Wc];
        else [U.x0, U.x1] = [x1a - Wc, x1a];
        cx = (U.x0 + U.x1) / 2;
        return make();
      };
      const fits = (gg: ReturnType<typeof build>) => {
        let yy = top + (zh - gg.total) / 2;
        const boxes: Box[] = [];
        if (gg.hv) (boxes.push({ x: xAt(gg.hw), y: yy, w: gg.hw, h: gg.hh }), (yy += gg.hh + gap));
        boxes.push({ x: xAt(gg.ow), y: yy, w: gg.ow, h: gg.oh });
        yy += gg.oh + gap;
        if (cond) {
          const cw = Math.min(W, measure(cond, condFont(gg.cs)));
          boxes.push({ x: xAt(cw), y: yy, w: cw, h: gg.cs * 1.2 });
          yy += gg.cs * 1.2 + gap;
        }
        if (btnIn && btn) boxes.push({ x: xAt(btn.box.w), y: yy, w: btn.box.w, h: btn.box.h });
        const m = pad * 0.3;
        return boxes.every((b) => {
          const e = edge(b.y, b.y + b.h);
          return heroRight ? b.x + b.w <= e - m : b.x >= e + m;
        });
      };
      const maxW = heroRight ? w - pad - x0a : x1a - pad;
      let lo = W, hi = Math.max(W, maxW);
      if (fits(set(hi))) lo = hi;
      else
        for (let it = 0; it < 12; it++) {
          const mid = (lo + hi) / 2;
          if (fits(set(mid))) lo = mid;
          else hi = mid;
        }
      g = set(lo);
      // Группа уже колонки (упёрлась в высоту) — прижимаем к внешнему краю баннера.
      const condW = cond ? Math.min(W, measure(cond, condFont(g.cs))) : 0;
      const Gw = Math.max(g.hw, g.ow, condW, btnIn && btn ? btn.box.w : 0);
      const gy = top + (zh - g.total) / 2;
      const e = edge(gy, gy + g.total);
      const m = pad * 0.3;
      const f0 = heroRight ? x0a : Math.max(x1a - maxW, isFinite(e) ? e + m : x0a);
      const f1 = heroRight ? Math.min(x0a + maxW, isFinite(e) ? e - m : x0a + W) : x1a;
      if (Gw < W && f1 - f0 >= Gw) {
        // К внешнему краю (не посередине): пустота слева читалась дырой, у героя — воздух.
        cx = heroRight ? f0 + Gw / 2 : f1 - Gw / 2;
        [U.x0, U.x1] = [cx - Gw / 2, cx + Gw / 2];
        W = Gw;
        // Между группой и героем пусто — двигаем героя к тексту, пока его край не отходит от края баннера.
        const slack = heroRight ? f1 - U.x1 : U.x0 - f0;
        const visR = hero.box.x + hero.box.w * hvis.x1, visL = hero.box.x + hero.box.w * hvis.x0;
        const room = heroRight ? visR - (w - pad * 0.5) : pad * 0.5 - visL;
        // Не дальше половины пустоты: герой встаёт посередине оставшегося места, а не уходит от края целиком.
        const sh = Math.min(slack - pad, Math.max(0, room, slack / 2));
        if (sh > 2) {
          const i = out.indexOf(hero);
          if (i >= 0) out[i] = { ...hero, box: { ...hero.box, x: hero.box.x + (heroRight ? -sh : sh) } };
        }
      }
    }
    let y = heroBelow ? top : top + (zh - g.total) / 2;
    if (g.hv) {
      out.push(piece(g.hv, { x: xAt(g.hw), y, w: g.hw, h: g.hh }));
      y += g.hh + gap;
    }
    out.push(piece(ov, { x: xAt(g.ow), y, w: g.ow, h: g.oh }));
    y += g.oh + gap;
    if (cond) {
      out.push(condOp(align === "center" ? cx : align === "right" ? U.x1 : U.x0, y + g.cs * 0.6, g.cs, align, W));
      y += g.cs * 1.2 + gap;
    }
    // Герой под текстом растёт вверх до группы (низ на месте) — без пустоты между ними.
    if (heroBelow && hero) {
      const target = y + gap * 0.5;
      const visTop = hero.box.y + hero.box.h * hvis.y0;
      if (visTop > target + 4) {
        const bot = hero.box.y + hero.box.h;
        const nh = Math.min(hero.box.h * 1.6, (bot - target) / Math.max(0.2, 1 - hvis.y0));
        const nw = hero.box.w * (nh / hero.box.h);
        const i = out.indexOf(hero);
        if (i >= 0) out[i] = { ...hero, box: { x: hero.box.x + hero.box.w / 2 - nw / 2, y: bot - nh, w: nw, h: nh } };
      }
    }
    // Кнопка не в группе (портрет: внизу под героем) — над строкой дисклеймера.
    if (btn) moveBtn(btnIn ? { ...btn.box, x: xAt(btn.box.w), y } : band && btn.box.y + btn.box.h > noteTop - 2 ? { ...btn.box, y: noteTop - 2 - btn.box.h } : btn.box);
    placeNotes(out);
    return out;
  };
  /** Строки, из которых целиком складывается текст блока, → блок на их место (в отведённую им колонку). */
  const withBlocks = (list: Op[]): Op[] => {
    let out = list;
    let off = blockBase;
    for (const bl of o.blocks ?? []) {
      const want = core(artWords(bl.text));
      const vs = bl.variants.map((v, j) => ({ v, i: off + j })).filter((x) => pieceImgs[x.i]);
      off += bl.variants.length;
      const idx = out.flatMap((op, i) => (op.kind === "text" && !op.noArt ? [i] : []));
      let hit: number[] | null = null;
      for (let a = 0; a < idx.length && !hit; a++) {
        const got: string[] = [];
        const run: number[] = [];
        for (let k = a; k < idx.length && got.length < want.length; k++) {
          got.push(...core(artWords((out[idx[k]] as TextOp).text)));
          run.push(idx[k]);
        }
        if (got.length === want.length && got.every((x, i) => x === want[i])) hit = run;
      }
      if (!hit || !vs.length) continue;
      const lines = hit.map((i) => out[i] as TextOp);
      const boxes = lines.map((op) => {
        const tw = Math.min(op.maxW, measure(op.text, op.font));
        const x = op.align === "center" ? op.x - tw / 2 : op.align === "right" ? op.x - tw : op.x;
        return { x, y: op.y - op.size * 0.55, w: tw, h: op.size * 1.1 };
      });
      const top = Math.min(...boxes.map((b) => b.y));
      const bottom = Math.max(...boxes.map((b) => b.y + b.h));
      const roomW = Math.max(...lines.map((op) => op.maxW), ...boxes.map((b) => b.w));
      const roomH = (bottom - top) * 1.15;
      const best = vs
        .map((x) => ({ ...x, k: Math.min(roomW / x.v.w, roomH / x.v.h) }))
        .reduce((p, c) => (c.k * c.k * c.v.w * c.v.h > p.k * p.k * p.v.w * p.v.h ? c : p));
      const bw = best.v.w * best.k;
      const bh = best.v.h * best.k;
      const { align, x: ax } = lines[0];
      const bx = align === "center" ? ax - bw / 2 : align === "right" ? ax - bw : ax;
      // Низом — к низу своих строк: блок ниже строк по высоте, иначе дыра до следующей строки.
      const piece: Op = { kind: "piece", i: best.i, role: bl.role ?? "text", box: { x: bx, y: Math.max(top - (roomH - (bottom - top)), bottom - bh), w: bw, h: bh } };
      const first = hit[0];
      const drop = new Set(hit);
      // Остаток оффера после блока (условия: «на первую ставку») — шрифтом и тише блока:
      // жирный капс того же кегля перебивал рисованную надпись.
      const offerWords = artWords(o.texts.offer);
      const restOf = (op: Op) =>
        op.kind === "text" && !op.noArt && !drop.has(out.indexOf(op)) &&
        want.every((x) => offerWords.includes(x)) && artWords(op.text).every((x) => offerWords.includes(x) && !want.includes(x));
      out = out.flatMap((op, i): Op[] => {
        if (i === first) return [piece];
        if (drop.has(i)) return [];
        if (op.kind === "text" && restOf(op)) {
          const size = op.size * 0.78;
          return [{ ...op, size, font: `800 ${size}px ${BODY_FONT}`, noArt: true }];
        }
        return [op];
      });
    }
    return out;
  };
  const ctaImg = o.cta ? await loadArt(o.cta.src).catch(() => null) : null;
  const heroLayer = o.heroSrc ? await loadHero(o.heroSrc).catch(() => null) : null;
  const heroImg = heroLayer?.img ?? null;
  const decorImgs: Partial<Record<DecorName, HTMLImageElement>> = {};
  for (const [k, src] of Object.entries(o.decorSrc ?? {}) as [DecorName, string][])
    if (src) {
      const img = await loadImg(src).catch(() => null);
      if (img) decorImgs[k] = img;
    }
  // Надписи-ассеты: слово → картинка. Все слова листа одной высоты букв, поэтому
  // масштаб общий — по медиане высот (у «+» и коротких слов рамка ниже, но буквы те же).
  const art = new Map(
    artImgs.filter((p): p is NonNullable<typeof p> => !!p).map((p) => [p.text, p]),
  );
  const hs = [...art.values()].map((p) => p.h).sort((a, b) => a - b);
  const artRefH = hs.length ? hs[Math.floor(hs.length / 2)] : 1;
  // Акцент шрифтовых строк — цветом акцентной надписи-ассета («150%» золотом), а не
  // цветом из мастера: иначе «+ 100 FS» синим рядом с золотым «150%» — два разных стиля.
  const accentArt = [...art.values()].find((p) => p.role === "accent");
  const inkHex = accentArt ? inkColor(accentArt.img) : null;
  if (inkHex) o = { ...o, accent: inkHex };
  /** Строка целиком из ассетов → слова с масштабом; иначе null (рисуем шрифтом). */
  const artLine = (op: { text: string; size: number; noArt?: boolean }) => {
    if (op.noArt || !art.size) return null;
    const texts = artWords(op.text);
    const words = texts.map((w) => art.get(w));
    if (!words.length || words.some((p) => !p)) return null;
    const k = (op.size * 1.12) / artRefH;
    const gap = op.size * 0.18;
    const list = words as NonNullable<(typeof words)[number]>[];
    // Слова строки — одной высоты букв и на одной базовой линии: рамки у слов разные
    // (точки Ё, хвосты Д и Щ), по рамке «ЗВЁЗДНАЯ» выходит крупнее «НЕДЕЛИ» и выше неё.
    // Знаки без букв и цифр (тире, двоеточие) — в масштабе листа, а не по высоте букв:
    // «—» по своей рамке растягивался до высоты строки в широкую плашку.
    const sign = texts.map((t) => !/[\p{L}\p{N}]/u.test(t));
    const capPx = (p: (typeof list)[number]) => (p.cap[1] - p.cap[0]) * p.h;
    const lettered = list.filter((_, i) => !sign[i]);
    const cap = list.length > 1 && lettered.length ? (k * lettered.reduce((sum, p) => sum + capPx(p), 0)) / lettered.length : 0;
    const ks = list.map((p, i) => (cap && !sign[i] && capPx(p) > 0 ? cap / capPx(p) : k));
    const width = list.reduce((sum, p, i) => sum + p.w * ks[i], 0) + gap * (list.length - 1);
    return { words: list, k, ks, cap, gap, width, sign };
  };
  const sizeOf = (f: string) => parseFloat(/(\d+(?:\.\d+)?)px/.exec(f)?.[1] ?? "16");
  const mc = document.createElement("canvas").getContext("2d")!;
  const measure: Measure = (t, f) => {
    // Шрифт кнопки (Manrope 800, по центру) ассетов не получает — меряем как есть.
    const a = artLine({ text: t, size: sizeOf(f) });
    if (a) return a.width;
    mc.font = f;
    return mc.measureText(t).width;
  };
  const full: LayerOpts = {
    ...o,
    plateSize: { w: plate.naturalWidth, h: plate.naturalHeight },
    logo: logo ? { w: logo.naturalWidth, h: logo.naturalHeight } : null,
    ctaArt: ctaImg ? { w: ctaImg.naturalWidth, h: ctaImg.naturalHeight } : null,
    hero: heroImg ? { w: heroImg.naturalWidth, h: heroImg.naturalHeight, cuts: heroLayer?.cuts } : null,
    decor: Object.fromEntries(
      Object.entries(decorImgs).map(([k, img]) => [k, { w: img.naturalWidth, h: img.naturalHeight }]),
    ),
  };
  const laid = layoutBanner(w, h, kind, full, measure);
  /** Самая большая пустая область (доля площади): сетка 32×32, заняты блоки, кнопка, текст, силуэт героя. */
  const holeScore = (ops: Op[]): number => {
    const N = 32, cw = w / N, ch = h / N;
    const busy: boolean[][] = Array.from({ length: N }, () => Array(N).fill(false));
    const mark = (b: Box, grow = 0) => {
      const x0 = Math.max(0, Math.floor((b.x - grow) / cw)), x1 = Math.min(N - 1, Math.floor((b.x + b.w + grow) / cw));
      const y0 = Math.max(0, Math.floor((b.y - grow) / ch)), y1 = Math.min(N - 1, Math.floor((b.y + b.h + grow) / ch));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) busy[y][x] = true;
    };
    const hv = heroVis();
    for (const op of ops) {
      if (op.kind === "text") {
        const tw = Math.min(op.maxW, measure(op.text, op.font));
        const x = op.align === "center" ? op.x - tw / 2 : op.align === "right" ? op.x - tw : op.x;
        mark({ x, y: op.y - op.size * 0.6, w: tw, h: op.size * 1.2 }, Math.min(w, h) * 0.02);
      } else if (op.kind === "hero") {
        const S = hv.rowL.length;
        if (!S) mark(op.box);
        else
          for (let r = 0; r < S; r++) {
            if (hv.rowR[r] < 0) continue;
            mark({ x: op.box.x + op.box.w * hv.rowL[r], y: op.box.y + (op.box.h * r) / S, w: op.box.w * (hv.rowR[r] - hv.rowL[r]), h: op.box.h / S });
          }
      } else if (op.kind === "piece" || op.kind === "button" || op.kind === "logo" || op.kind === "badge") mark(op.box, Math.min(w, h) * 0.02);
    }
    // Наибольший пустой прямоугольник — по гистограммам строк.
    const hts = Array(N).fill(0);
    let best = 0;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) hts[x] = busy[y][x] ? 0 : hts[x] + 1;
      const st: number[] = [];
      for (let x = 0; x <= N; x++) {
        const cur = x < N ? hts[x] : 0;
        while (st.length && hts[st[st.length - 1]] >= cur) {
          const top = hts[st.pop()!];
          const left = st.length ? st[st.length - 1] + 1 : 0;
          best = Math.max(best, top * (x - left));
        }
        st.push(x);
      }
    }
    return best / (N * N);
  };
  /**
   * Проверка готовой раскладки (работает на проде, бесплатно — без модели): то, что делает размер
   * плохим на любой карточке, а не на одной. Ошибки — мелкие буквы надписи, наложение надписей
   * друг на друга / на кнопку / на лого, надпись за краем, нет числа оффера. Пусто — всё в порядке.
   */
  const blockInfo = new Map<number, { text: string; role: string; minK: number }>();
  {
    let off = blockBase;
    for (const bl of o.blocks ?? []) {
      // Роль не задана — оффер, если в блоке слова оффера («50 000 ₽ и 100 фриспинов»).
      const isOffer = bl.role === "offer" || (!bl.role && !!o.texts.offer && artWords(bl.text).join(" ") === artWords(o.texts.offer).join(" "));
      bl.variants.forEach((v, j) => blockInfo.set(off + j, { text: bl.text, role: isOffer ? "offer" : (bl.role ?? "text"), minK: v.minK ?? 1 }));
      off += bl.variants.length;
    }
  }
  const audit = (list: Op[]): string[] => {
    const out: string[] = [];
    const btn = list.find((op): op is Extract<Op, { kind: "button" }> => op.kind === "button");
    const onBtn = (op: TextOp) => !!btn && op.x >= btn.box.x && op.x <= btn.box.x + btn.box.w && op.y >= btn.box.y && op.y <= btn.box.y + btn.box.h;
    const tBox = (op: TextOp): Box => {
      const tw = Math.min(op.maxW, measure(op.text, op.font));
      const x = op.align === "center" ? op.x - tw / 2 : op.align === "right" ? op.x - tw : op.x;
      return { x, y: op.y - op.size / 2, w: tw, h: op.size };
    };
    type It = { name: string; box: Box; text: boolean };
    const items: It[] = [];
    for (const op of list) {
      if (op.kind === "piece" && op.role !== "decor" && op.role !== "object") {
        const bi = blockInfo.get(op.i);
        // Мастер как есть: вырезки на местах мастера GPT (их наложения — замысел модели);
        // его проверяет сверка с мастером GPT в layeredMaster.
        if (!bi && o.pieces?.length) continue;
        items.push({ name: bi ? `«${bi.text.slice(0, 24)}»` : op.role, box: op.box, text: op.role !== "button" });
        // Высота строки букв: доля самой мелкой строки варианта (minK), ~70% — заглавные.
        if (bi) {
          const px = op.box.h * bi.minK * 0.7;
          const need = bi.role === "offer" ? 9 : 7;
          if (px < need) out.push(`мелко: «${bi.text.slice(0, 24)}» ${px.toFixed(0)}px`);
        }
      } else if (op.kind === "text" && !onBtn(op)) {
        items.push({ name: `«${op.text.slice(0, 24)}»`, box: tBox(op), text: true });
        // Дисклеймер мелкий по замыслу (и одинаковый в любой сборке) — по размеру не судим.
        const isNote = !!o.texts.note && o.texts.note.replace(/\s+/g, " ").toUpperCase().includes(op.text.replace(/\s+/g, " ").toUpperCase().slice(0, 14));
        if (op.size < 7 && !isNote) out.push(`мелко: «${op.text.slice(0, 24)}» ${op.size.toFixed(0)}px`);
      } else if (op.kind === "text" && op.size < 8) out.push(`мелко: кнопка «${op.text.slice(0, 24)}» ${op.size.toFixed(0)}px`);
      else if (op.kind === "button") items.push({ name: "кнопка", box: op.box, text: false });
      else if (op.kind === "logo") items.push({ name: "лого", box: op.box, text: false });
    }
    const area = (b: Box) => Math.max(0, b.w) * Math.max(0, b.h);
    const cross = (a: Box, b: Box) =>
      Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    for (const it of items) {
      // За краем: срезано больше 4% надписи по любой оси.
      const b = it.box;
      const cut = Math.max(0, -b.x) + Math.max(0, b.x + b.w - w);
      const cutY = Math.max(0, -b.y) + Math.max(0, b.y + b.h - h);
      if (it.text && (cut > b.w * 0.04 + 1 || cutY > b.h * 0.04 + 1)) out.push(`за краем: ${it.name}`);
    }
    for (let i = 0; i < items.length; i++)
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i], c = items[j];
        if (!a.text && !c.text) continue;
        // Рамки вырезок с прозрачными полями — касание не считаем, только заметное наложение.
        if (cross(a.box, c.box) > Math.min(area(a.box), area(c.box)) * 0.12) out.push(`наложение: ${a.name} и ${c.name}`);
      }
    // Главное число оффера — на баннере (шрифтом или в блоке надписи).
    const key = /\d[\d\s.,]*/.exec(o.texts.offer ?? "")?.[0]?.replace(/\D/g, "");
    if (key && key.length >= 2) {
      const shown = list.some((op) =>
        op.kind === "text"
          ? op.text.replace(/\D/g, "").includes(key.slice(0, 2))
          : op.kind === "piece" && (blockInfo.get(op.i)?.text ?? "").replace(/\D/g, "").includes(key),
      );
      // Мастер как есть (вырезки без текстов) — число внутри картинок, проверить нечем.
      if (!shown && !o.pieces?.length) out.push(`нет числа оффера «${key}»`);
    }
    return [...new Set(out)];
  };
  // Раскладка с блоками: пробуем варианты композиции и берём тот, где самая большая дыра меньше.
  const restackBest = (list: Op[]): Op[] | null => {
    const first = restack(list);
    if (!first) return null;
    const cands: { name: string; ops: Op[] }[] = [{ name: "auto", ops: first }];
    const add = (name: string, l: Op[], m: "auto" | "2col" = "auto") => {
      const r = restack(l, m);
      if (r) cands.push({ name, ops: r });
    };
    if (kind !== "strip" && w / h >= 1.3) add("2col", list, "2col");
    // Герой крупнее/мельче: якорь — его угол у края баннера (низ, внешняя сторона), текст перестраивается.
    const hero = list.find((op): op is Extract<Op, { kind: "hero" }> => op.kind === "hero");
    if (hero && kind !== "strip") {
      const b = hero.box;
      const cxh = b.x + b.w / 2;
      const ax = Math.abs(cxh - w / 2) < w * 0.15 ? cxh : cxh > w / 2 ? b.x + b.w : b.x;
      for (const k of [0.82, 1.18]) {
        const nb = { x: ax - (ax - b.x) * k, y: b.y + b.h - b.h * k, w: b.w * k, h: b.h * k };
        // Не обрезаем героя сильнее, чем было: голова не уходит за верх, бока — за края.
        const hv = heroVis(), e = Math.min(w, h) * 0.05;
        const vis = (bx: Box) => ({ t: bx.y + bx.h * hv.y0, l: bx.x + bx.w * hv.x0, r: bx.x + bx.w * hv.x1 });
        const o0 = vis(b), n0 = vis(nb);
        if (n0.t < Math.min(o0.t, e) || n0.l < Math.min(o0.l, 0) || n0.r > Math.max(o0.r, w)) continue;
        add(`hero×${k}`, list.map((op) => (op === hero ? { ...hero, box: nb } : op)));
      }
    }
    // Небоскрёб: колонка узкая, широкий персонаж (руки в стороны) мельчал до полоски внизу,
    // а середина пустела. Здесь можно крупнее: руки уходят за края, герой поднимается к тексту.
    // Голова не выше трети баннера — над ней место для оффера.
    if (hero && kind === "tower") {
      const b = hero.box;
      const hv = heroVis();
      const cxh = b.x + b.w / 2;
      for (const k of [1.35, 1.7, 2.1]) {
        const nb = { x: cxh - (b.w * k) / 2, y: b.y + b.h - b.h * k, w: b.w * k, h: b.h * k };
        if (nb.y + nb.h * hv.y0 < h * 0.33) continue;
        add(`tower×${k}`, list.map((op) => (op === hero ? { ...hero, box: nb } : op)));
      }
    }
    // Оценка: самая большая дыра минус бонус за площадь надписей (крупный текст лучше).
    const textFrac = (ops: Op[]) =>
      ops.reduce((a, op) => a + (op.kind === "piece" && op.role === "text" ? op.box.w * op.box.h : 0), 0) / (w * h);
    // Сначала — без ошибок проверки (наложение, мелкие буквы, край), затем — меньшая дыра.
    const scored = cands.map((c) => ({ ...c, s: holeScore(c.ops) - 0.25 * textFrac(c.ops) + 0.5 * audit(withSmallButton(c.ops)).length }));
    const win = scored.reduce((p, c) => (c.s < p.s - 0.01 ? c : p));
    if (process.env.NODE_ENV !== "production") console.log(`[holes] ${w}x${h} ${scored.map((c) => `${c.name}=${(c.s * 100).toFixed(0)}%`).join(" ")} → ${win.name}`);
    return win.ops;
  };
  /**
   * Страховка от дублей (работает и на проде): строка шрифтом, все слова которой уже нарисованы
   * в блоке надписей («+100 ФРИСПИНОВ» под блоком «…и 100 фриспинов»), — лишняя. Убираем её,
   * а не показываем текст дважды. Надпись на кнопке не трогаем.
   */
  const noDup = (list: Op[]): Op[] => {
    const textOf = new Map<number, string>();
    let off = blockBase;
    for (const bl of o.blocks ?? []) {
      bl.variants.forEach((_, j) => textOf.set(off + j, bl.text));
      off += bl.variants.length;
    }
    // Сжатый оффер узких размеров («50K ₽ + 100 FS») — те же слова, что «50 000 ₽ и 100 фриспинов».
    const canon = (x: string) =>
      /^\d+(?:[.,]\d+)?[KК]$/u.test(x)
        ? String(Math.round(parseFloat(x.replace(",", ".")) * 1000))
        : /^(FS|ФС|ФРИСПИН\p{L}*|FREESPINS?|SPINS?)$/u.test(x)
          ? "FS"
          : /^(FB|ФРИБЕТ\p{L}*|FREEBETS?)$/u.test(x)
            ? "FB"
            : x;
    const norm = (t: string) => core(artWords(t)).map((x) => canon(x.replace(/[^\p{L}\d.,]/gu, "").replace(/[.,]$/, ""))).map((x) => x.replace(/[.,]/g, "")).filter(Boolean);
    const drawn = new Set(list.flatMap((op) => (op.kind === "piece" && textOf.has(op.i) ? norm(textOf.get(op.i)!) : [])));
    if (!drawn.size) return list;
    const btns = list.filter((op): op is Extract<Op, { kind: "button" }> => op.kind === "button").map((b) => b.box);
    const onBtn = (op: TextOp) => btns.some((b) => op.x >= b.x && op.x <= b.x + b.w && op.y >= b.y && op.y <= b.y + b.h);
    return list.filter((op) => {
      if (op.kind !== "text" || onBtn(op)) return true;
      const ws = norm(op.text);
      const dup = ws.length > 0 && ws.every((x) => drawn.has(x));
      if (dup) console.warn(`[bannerLayers] ${w}x${h}: строка «${op.text}» уже есть в блоке — убрана`);
      return !dup;
    });
  };
  const ops = withAge(withSmallButton(noDup(restackBest(laid) ?? withBlocks(laid))));
  const issues = audit(ops);
  if (issues.length) console.warn(`[audit] ${w}x${h}: ${issues.join("; ")}`);
  // Условия уже стоят строкой на всех кадрах — отдельный кадр с ними был бы повтором.
  const noteText = (full.texts.note ?? "").trim();
  const noteShown = !!noteText && ops.some((op) => op.kind === "text" && op.noArt && op.text === noteText);
  const slideList = bannerSlides(full).filter((sl) => !(noteShown && sl.name === "note"));
  const slides = slideList.length > 1 ? slideList : [];
  // Из кадра берём только его надписи и лого; фон, герой и кнопка — общие.
  const slideOps = slides.map((sl) =>
    // Со строкой условий в раскладке — надписи кадра встают над ней, а не на неё.
    layoutBanner(w, h, kind, noteShown ? { ...sl.opts, texts: { ...sl.opts.texts, note: noteText } } : sl.opts, measure).filter(
      (op) => op.kind === "logo" || (op.kind === "text" && !op.noArt),
    ),
  );

  // Всё ли из текстов влезло: сверяем по словам (сокращения «50K», «FS» — не потеря).
  const bag = (x: string) => new Set(compactOffer(x).toUpperCase().match(/[\p{L}\d]+/gu) ?? []);
  const onBanner = bag(laid.map((op) => (op.kind === "text" ? op.text : "")).join(" "));
  const lost = (x?: string) => !!x && [...bag(x)].some((word) => !/^(И|AND|Y|E|UND|ET|VE|ТА|І)$/.test(word) && !onBanner.has(word));
  const missing: SlideName[] =
    o.pieces || o.split ? [] : (["headline", "offer", "note"] as const).filter((key) => lost(o.texts[key]));

  // Статичные слои — один раз: размытый фон полосы и резкий герой с мягким краем.
  let bgBlur: HTMLCanvasElement | null = null;
  let hero: HTMLCanvasElement | null = null;
  const plateOp = ops.find((op) => op.kind === "plate");
  if (plateOp?.kind === "plate" && plateOp.mode === "strip-left") {
    bgBlur = document.createElement("canvas");
    bgBlur.width = w;
    bgBlur.height = h;
    const bg = bgBlur.getContext("2d")!;
    bg.filter = `blur(${Math.max(2, Math.round(h * 0.08))}px) brightness(.55)`;
    drawCover(bg, plate, { x: -10, y: -10, w: w + 20, h: h + 20 }, 0.75);
    hero = document.createElement("canvas");
    hero.width = plateOp.box.w;
    hero.height = plateOp.box.h;
    const og = hero.getContext("2d")!;
    drawCover(og, plate, { x: 0, y: 0, w: plateOp.box.w, h: plateOp.box.h }, 0.16);
    og.globalCompositeOperation = "destination-in";
    const fade = og.createLinearGradient(0, 0, plateOp.box.w, 0);
    fade.addColorStop(0, "#000");
    fade.addColorStop(0.62, "#000");
    fade.addColorStop(1, "rgba(0,0,0,0)");
    og.fillStyle = fade;
    og.fillRect(0, 0, plateOp.box.w, plateOp.box.h);
  }

  // Порядок появления: слова надписей по очереди (сверху вниз), затем кнопка.
  const btn = ops.find((op) => op.kind === "button");
  const textOps = ops.filter((op): op is TextOp => op.kind === "text" && !op.noArt);
  const wordStart = new Map<TextOp, number>();
  let k = 0;
  for (const op of textOps) {
    wordStart.set(op, 0.25 + k * 0.1);
    k += artLine(op)?.words.length ?? Math.max(1, op.text.split(/\s+/).length);
  }
  // Вырезанные надписи мастера — по одной сверху вниз; кнопка (тоже вырезка) — после них.
  const pieceStart = new Map<number, number>();
  for (const op of ops)
    if (op.kind === "piece" && op.role !== "button") {
      pieceStart.set(op.i, 0.25 + k * 0.12);
      k++;
    }
  const btnIn = 0.35 + k * 0.1;
  const L = BANNER_LOOP_S;
  // «Сборка»: первая группа (до оффера) и лого стоят всегда, дальше — по надписи раз в полсекунды.
  const buildAt = new Map<Op, number>();
  {
    const list = ops.filter(
      (op) => (op.kind === "text" && !op.noArt) || (op.kind === "piece" && op.role !== "button" && op.role !== "brand"),
    );
    const acc = list.findIndex((op) => op.kind === "text" && op.color === o.accent);
    // Строки одного текста (тот же кегль и цвет) — одним шагом.
    let at = 0.25;
    let prev: Op | null = null;
    const seen: Op[] = list.slice(0, Math.max(1, acc));
    const row = (a: Op, b: Op) => {
      if (a.kind !== "piece" || b.kind !== "piece") return false;
      const over = Math.min(a.box.y + a.box.h, b.box.y + b.box.h) - Math.max(a.box.y, b.box.y);
      return over > Math.min(a.box.h, b.box.h) * 0.4;
    };
    for (const op of list.slice(Math.max(1, acc))) {
      // Вырезки одной строки («UP TO» и «€500» бывают в разных) появляются вместе.
      const mate = seen.find((x) => row(x, op));
      seen.push(op);
      if (mate) {
        buildAt.set(op, buildAt.get(mate) ?? 0);
        continue;
      }
      const same =
        op.kind === "text" && prev?.kind === "text" && op.color === prev.color && Math.abs(op.size - prev.size) < 0.5;
      if (!same) at += 0.5;
      buildAt.set(op, at);
      prev = op;
    }
  }
  const buildReady = Math.max(0, ...buildAt.values());
  const buildLoop = buildReady + 3.5;
  /** Шаг 250 мс, начиная с c: кнопка и оффер «щёлкают» одним кадром. */
  const tick = (t: number, c: number) => t >= c - 0.01 && t < c + 0.24;
  // Удары оффера и блики кнопки — после того, как всё появилось.
  // Между событиями — тишина: в GIF вес — это пиксели, которые меняются.
  const beats = [Math.min(L - 1.2, btnIn + 0.75)];
  // Второй блик кончается до начала цикла GIF (BANNER_GIF_START) — кадры на стыке чистые.
  const shines = [btnIn + 0.4, Math.min(L - 1.1, btnIn + 1.9)];

  // Кадры: слова влетают по одному, в конце кадра уходят вверх; кнопка толкается.
  // Переход кадра — строками целиком и коротко: на мелких размерах вес GIF —
  // это кадры, где что-то движется (по словам с пружинкой — вдвое тяжелее).
  const slideWordAt = slideOps.map((list) => {
    const m = new Map<TextOp, number>();
    let n = 0;
    for (const op of list) if (op.kind === "text") m.set(op, 0.06 + n++ * 0.06);
    return { m, ready: 0.06 + Math.max(0, n - 1) * 0.06 + 0.3 };
  });
  const slideExit = (lt: number) => clamp01((lt - (SLIDE_S - 0.16)) / 0.14);
  const slideWord = (si: number, op: TextOp, _i: number, lt: number): Motion => {
    const p = clamp01((lt - (slideWordAt[si].m.get(op) ?? 0)) / 0.28);
    const q = slideExit(lt);
    return {
      alpha: Math.min(1, p * 2.5) * (1 - q),
      scale: 0.82 + 0.18 * easeOutBack(p),
      dy: (1 - easeOutCubic(p)) * op.size * 0.8 - q * op.size * 0.6,
    };
  };
  const slideLogo = (lt: number): Motion => {
    const p = clamp01((lt - 0.08) / 0.4);
    return {
      alpha: Math.min(1, p * 3) * (1 - slideExit(lt)),
      scale: 0.5 + 0.5 * easeOutBack(p),
      dy: 0,
    };
  };
  const slideButton = (lt: number): Motion => ({
    alpha: 1,
    scale: 1 + beat(lt, 0.6, 0.11) * 0.08,
    dy: 0,
  });

  /** Появление слова i строки op в момент t. */
  const wordMotion = (op: TextOp, i: number, t: number | undefined): Motion => {
    if (t === undefined) return STILL;
    const out = 1 - clamp01((t - (L - 0.3)) / 0.25);
    const p = clamp01((t - (wordStart.get(op) ?? 0) - i * 0.1) / 0.42);
    return {
      alpha: Math.min(1, p * 3) * out,
      scale: 0.55 + 0.45 * easeOutBack(p),
      dy: -(1 - easeOutCubic(p)) * op.size * 0.5,
    };
  };
  /** Появление вырезанной надписи мастера целиком (масштаб от центра, лёгкий сдвиг сверху). */
  const pieceMotion = (i: number, hh: number, t: number | undefined): Motion => {
    if (t === undefined) return STILL;
    const out = 1 - clamp01((t - (L - 0.3)) / 0.25);
    const p = clamp01((t - (pieceStart.get(i) ?? 0.25)) / 0.42);
    return {
      alpha: Math.min(1, p * 3) * out,
      scale: 0.7 + 0.3 * easeOutBack(p),
      dy: -(1 - easeOutCubic(p)) * hh * 0.3,
    };
  };
  /** Удар оффера — строкой целиком (по словам они налезают друг на друга). */
  const lineMotion = (op: TextOp, t: number | undefined): Motion =>
    t === undefined || op.color !== o.accent
      ? STILL
      : { alpha: 1, scale: 1 + beats.reduce((s2, c) => s2 + beat(t, c) * 0.14, 0), dy: 0 };
  const buttonMotion = (t: number | undefined): Motion => {
    if (t === undefined) return STILL;
    const out = 1 - clamp01((t - (L - 0.3)) / 0.25);
    const p = clamp01((t - btnIn) / 0.38);
    // Два толчка между ударами оффера — непрерывное «дыхание» раздувает GIF в разы.
    const push = beats.reduce((s2, c) => s2 + beat(t, c + 0.45, 0.11) * 0.09, 0);
    return { alpha: Math.min(1, p * 4) * out, scale: easeOutBack(p) + push, dy: 0 };
  };
  /** Лёгкий вариант: кнопка всегда на месте, два толчка за цикл. */
  const buttonLight = (t: number): Motion => ({
    alpha: 1,
    scale:
      1 +
      beat(t, btnIn + 0.2, 0.12) * 0.1 +
      beats.reduce((s2, c) => s2 + beat(t, c + 0.45, 0.11) * 0.09, 0),
    dy: 0,
  });
  /** Вокруг (cx, cy): прозрачность, масштаб, сдвиг — и рисуем. */
  const moved = (
    g: CanvasRenderingContext2D,
    m: Motion,
    cx: number,
    cy: number,
    fn: () => void,
  ) => {
    if (m.alpha <= 0.002 || m.scale <= 0.01) return;
    g.save();
    g.globalAlpha *= m.alpha;
    g.translate(cx, cy + m.dy);
    g.scale(m.scale, m.scale);
    g.translate(-cx, -cy);
    fn();
    g.restore();
  };
  /** Блик по кнопке: светлая косая полоса только по самой кнопке. */
  const btnShine = (
    g: CanvasRenderingContext2D,
    b: Box,
    t: number | undefined,
    at: number[] = shines,
  ) => {
    if (t === undefined) return;
    for (const c of at) {
      const p = (t - c) / 0.5;
      if (p <= 0 || p >= 1) continue;
      const off = document.createElement("canvas");
      off.width = Math.ceil(b.w);
      off.height = Math.ceil(b.h);
      const og = off.getContext("2d")!;
      if (btn?.kind === "button" && btn.art && ctaImg) og.drawImage(ctaImg, 0, 0, b.w, b.h);
      else {
        og.fillStyle = "#000";
        og.beginPath();
        og.roundRect(0, 0, b.w, b.h, Math.round(b.h * 0.32));
        og.fill();
      }
      og.globalCompositeOperation = "source-in";
      const x = -b.w * 0.4 + p * b.w * 1.8;
      // Узкая и полупрозрачная: надпись на кнопке под бликом читается.
      const gr = og.createLinearGradient(x - b.h * 0.55, 0, x + b.h * 0.35, b.h * 0.6);
      gr.addColorStop(0, "rgba(255,255,255,0)");
      gr.addColorStop(0.5, "rgba(255,255,255,.55)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
      og.fillStyle = gr;
      og.fillRect(0, 0, b.w, b.h);
      g.drawImage(off, b.x, b.y);
    }
  };
  /** Четырёхлучевая искра. */
  const spark = (g: CanvasRenderingContext2D, x: number, y: number, r: number, a: number) => {
    if (a <= 0.02) return;
    g.save();
    g.globalCompositeOperation = "lighter";
    g.globalAlpha = a;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, "rgba(255,255,240,1)");
    gr.addColorStop(0.25, "rgba(255,230,160,.55)");
    gr.addColorStop(1, "rgba(255,200,80,0)");
    g.fillStyle = gr;
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      const an = (i * Math.PI) / 2;
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(an - 0.18) * r * 0.22, y + Math.sin(an - 0.18) * r * 0.22);
      g.lineTo(x + Math.cos(an) * r, y + Math.sin(an) * r);
      g.lineTo(x + Math.cos(an + 0.18) * r * 0.22, y + Math.sin(an + 0.18) * r * 0.22);
    }
    g.closePath();
    g.fill();
    g.restore();
  };

  // Подача логотипа (тень/подложка) — по тому, что под ним на этом размере.
  let under: CanvasRenderingContext2D | null = null;
  const treats = new Map<string, LogoTreat>();
  const treatAt = (b: Box): LogoTreat => {
    const key = [b.x, b.y, b.w, b.h].map(Math.round).join();
    const known = treats.get(key);
    if (known) return known;
    const none: LogoTreat = { kind: "none", tone: "dark" };
    treats.set(key, none);
    const cw = Math.max(1, Math.round(b.w)), ch = Math.max(1, Math.round(b.h));
    try {
      if (!under) {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        under = c.getContext("2d", { willReadFrequently: true })!;
        draw(under, undefined, "full", (op) => op.kind === "plate" || op.kind === "shade" || op.kind === "hero");
      }
      const c = document.createElement("canvas");
      c.width = cw;
      c.height = ch;
      const lg = c.getContext("2d")!;
      lg.drawImage(logo!, 0, 0, cw, ch);
      const x = Math.max(0, Math.round(b.x)), y = Math.max(0, Math.round(b.y));
      const tr = logoTreat(lg.getImageData(0, 0, cw, ch).data, under.getImageData(x, y, cw, ch).data);
      treats.set(key, tr);
      return tr;
    } catch {
      return none;
    }
  };

  // Контраст вырезанной надписи с тем, что под ней на этом размере (фон, затемнение, герой).
  // Золото на золотых монетах, белое на светлом дыме: по пикселям букв сравниваем яркость
  // надписи и фона; у четверти букв контраст ниже 2.2:1 — под надписью мягкая тёмная тень.
  const backs = new Map<number, boolean>();
  const lin = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const lumOf = (d: Uint8ClampedArray, i: number) => 0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]);
  const needsBack = (op: Extract<Op, { kind: "piece" }>): boolean => {
    if (o.pieces?.length) return false; // мастер как есть — повторяет GPT
    const known = backs.get(op.i);
    if (known !== undefined) return known;
    backs.set(op.i, false);
    const img = pieceImgs[op.i];
    if (!img) return false;
    try {
      if (!under) {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        under = c.getContext("2d", { willReadFrequently: true })!;
        draw(under, undefined, "full", (x) => x.kind === "plate" || x.kind === "shade" || x.kind === "hero");
      }
      const b = op.box;
      const x0 = Math.max(0, Math.round(b.x)), y0 = Math.max(0, Math.round(b.y));
      const cw = Math.min(w - x0, Math.round(b.w)), ch = Math.min(h - y0, Math.round(b.h));
      if (cw < 2 || ch < 2) return false;
      const c = document.createElement("canvas");
      c.width = cw;
      c.height = ch;
      const lg = c.getContext("2d", { willReadFrequently: true })!;
      lg.drawImage(img, x0 - b.x, y0 - b.y, b.w, b.h);
      const pd = lg.getImageData(0, 0, cw, ch).data;
      const ud = under.getImageData(x0, y0, cw, ch).data;
      const step = Math.max(1, Math.floor(Math.sqrt((cw * ch) / 4000))) * 4;
      // Обводка букв NB3 тёмная, под самими буквами фон почти всегда тёмный — мешает то, что
      // вокруг: золотые монеты вплотную к золотым буквам. Сравниваем заливку букв (светлую
      // половину пикселей) со светлыми местами фона между буквами (80-й процентиль).
      const ink: number[] = [], gap: number[] = [];
      for (let y = 0; y < ch; y += step / 4)
        for (let x = 0; x < cw; x += step / 4) {
          const i = (y * cw + x) * 4;
          if (pd[i + 3] >= 200) ink.push(lumOf(pd, i));
          else if (pd[i + 3] < 30) gap.push(lumOf(ud, i));
        }
      if (ink.length < 20 || gap.length < 20) return false;
      ink.sort((p, q) => q - p);
      gap.sort((p, q) => p - q);
      const fill = ink[Math.floor(ink.length * 0.35)];
      const bg = gap[Math.floor(gap.length * 0.9)];
      const ratio = (Math.max(fill, bg) + 0.05) / (Math.min(fill, bg) + 0.05);
      const low = ratio < 3.5;
      backs.set(op.i, low);
      return low;
    } catch {
      return false;
    }
  };

  /** Подпись кодовой кнопки. Бренд и преимущества тоже набраны кодом, но кнопке не принадлежат. */
  const onButton = (op: Op): boolean => {
    if (op.kind !== "text" || !op.noArt || btn?.kind !== "button") return false;
    const b = btn.box;
    return op.y > b.y && op.y < b.y + b.h && op.x >= b.x && op.x <= b.x + b.w;
  };
  const draw = (g: CanvasRenderingContext2D, t?: number, style: BannerMotion = "full", pick?: (op: Op) => boolean) => {
    // Лёгкий вариант: надписи стоят (без вылета, удара и затухания) — двигаются кнопка, блик, искры.
    const wordT = style === "light" || style === "build" ? undefined : t;
    const build = style === "build" && t !== undefined;
    // Кадры по очереди: общие слои из основной раскладки + надписи/лого текущего кадра.
    const sl = (style === "slides" || style === "cuts") && t !== undefined && slides.length > 1;
    const cuts = sl && style === "cuts";
    const slideS = cuts ? CUT_S : SLIDE_S;
    const si = sl ? Math.floor(t / slideS + 1e-6) % slides.length : 0;
    const lt = sl ? t - Math.floor(t / slideS + 1e-6) * slideS : 0;
    const layer = sl
      ? [
          ...ops.filter((op) => op.kind !== "logo" && !(op.kind === "text" && !op.noArt)),
          ...slideOps[si],
        ]
      : ops;
    const shownNow = build ? layer.filter((op) => t! + 0.01 >= (buildAt.get(op) ?? 0)) : layer;
    const only = pick ? shownNow.filter(pick) : shownNow;
    const wm = (op: TextOp, i: number) =>
      cuts ? STILL : sl ? slideWord(si, op, i, lt) : wordMotion(op, i, wordT);
    const lm = (op: TextOp): Motion =>
      sl
        ? STILL
        : build
          ? { ...STILL, scale: op.color === o.accent && tick(t!, buildReady + 0.5) ? 1.05 : 1 }
          : lineMotion(op, style === "light" ? t : wordT);
    /** Кнопка в «Сборке» и кадрах без переходов: стоит и щёлкает. */
    const clickButton = (at: number[]): Motion => ({ ...STILL, scale: at.some((c) => tick(sl ? lt : t!, c)) ? 1.07 : 1 });
    if (!pick) {
      g.fillStyle = "#0b0815";
      g.fillRect(0, 0, w, h);
    }
    const sparkAt: { x: number; y: number }[] = [];
    for (const op of only) {
      if (op.kind === "plate") {
        if (op.mode === "strip-left" && bgBlur && hero) {
          // Фон и герой стоят: в GIF вес — это пиксели, которые меняются; движутся надписи и кнопка.
          g.drawImage(bgBlur, 0, 0);
          g.drawImage(hero, op.box.x, op.box.y);
        } else if (op.shift) drawShifted(g, plate, op.box, op.shift);
        else drawCover(g, plate, op.box, 0.5);
      } else if (op.kind === "shade") {
        const b = op.box;
        if (op.dir === "full") {
          // Ровное затемнение: фон остаётся фоном, а текст на нём читается.
          g.fillStyle = "rgba(11,8,21,.8)";
          g.fillRect(b.x, b.y, b.w, b.h);
          continue;
        }
        const gr =
          op.dir === "right"
            ? g.createLinearGradient(b.x, 0, b.x + Math.min(b.w, h * 2.2), 0)
            : op.dir === "left"
              ? g.createLinearGradient(b.x, 0, b.x + b.w, 0)
              : g.createLinearGradient(0, b.y, 0, b.y + b.h);
        if (op.dir === "left") {
          // Тёмно под колонкой текста, к герою справа — прозрачно.
          gr.addColorStop(0, "rgba(11,8,21,.82)");
          gr.addColorStop(0.6, "rgba(11,8,21,.55)");
          gr.addColorStop(1, "rgba(11,8,21,0)");
        } else if (op.dir === "right" || op.dir === "bottom") {
          // Справа / снизу темнеет к краю: под колонкой текста или под оффером и кнопкой.
          gr.addColorStop(0, "rgba(11,8,21,0)");
          gr.addColorStop(1, "rgba(11,8,21,.72)");
        } else {
          gr.addColorStop(0, "rgba(11,8,21,.78)");
          gr.addColorStop(1, "rgba(11,8,21,0)");
        }
        g.fillStyle = gr;
        g.fillRect(b.x, b.y, b.w, b.h);
      } else if (op.kind === "hero") {
        const b = op.box;
        // Персонаж стоит: в цикле без него баннер на полсекунды пустой, а весит это как вся картинка.
        if (heroImg) g.drawImage(heroImg, b.x, b.y, b.w, b.h);
      } else if (op.kind === "decor") {
        const img = decorImgs[op.name];
        const b = op.box;
        if (img) {
          g.save();
          if (op.flip) {
            g.translate(b.x + b.w, b.y);
            g.scale(-1, 1);
            g.drawImage(img, 0, 0, b.w, b.h);
          } else g.drawImage(img, b.x, b.y, b.w, b.h);
          g.restore();
        }
      } else if (op.kind === "piece") {
        const img = pieceImgs[op.i];
        const b = op.box;
        if (img)
          moved(
            g,
            op.role === "button"
              ? build
                ? clickButton([buildReady + 1, buildReady + 2])
                : style === "light" && t !== undefined
                ? buttonLight(t)
                : buttonMotion(t)
              : pieceMotion(op.i, b.h, wordT),
            b.x + b.w / 2,
            b.y + b.h / 2,
            () => {
              if (op.role !== "button" && op.role !== "brand" && needsBack(op)) {
                // Тень по силуэту букв — фон остаётся фоном, буквы отделяются от него.
                g.save();
                g.shadowColor = "rgba(8,6,18,.85)";
                g.shadowBlur = Math.max(3, Math.min(b.h * 0.18, 40));
                g.drawImage(img, b.x, b.y, b.w, b.h);
                g.drawImage(img, b.x, b.y, b.w, b.h);
                g.restore();
              }
              g.drawImage(img, b.x, b.y, b.w, b.h);
            },
          );
      } else if (op.kind === "badge") {
        const b = op.box;
        g.save();
        // Кружок: мелкий знак в углу, не плашка.
        roundRect(g, b, b.h * 0.5);
        g.fillStyle = "rgba(0,0,0,.45)";
        g.fill();
        g.lineWidth = Math.max(1, b.h * 0.06);
        g.strokeStyle = "rgba(255,255,255,.9)";
        g.stroke();
        g.fillStyle = "#ffffff";
        g.font = font(800, b.h * 0.36, BODY_FONT);
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(op.text, b.x + b.w / 2, b.y + b.h / 2);
        g.restore();
      } else if (op.kind === "logo" && logo) {
        const b = op.box;
        const sc = Math.min(b.w / logo.naturalWidth, b.h / logo.naturalHeight);
        const lw = logo.naturalWidth * sc,
          lh = logo.naturalHeight * sc;
        const at = { x: b.x + (b.w - lw) / 2, y: b.y + (b.h - lh) / 2, w: lw, h: lh };
        moved(g, sl && !cuts ? slideLogo(lt) : STILL, b.x + b.w / 2, b.y + b.h / 2, () =>
          drawLogo(g, logo, at, treatAt(at)),
        );
      } else if (op.kind === "button") {
        const b = op.box;
        moved(
          g,
          build
            ? clickButton([buildReady + 1, buildReady + 2])
            : cuts
              ? clickButton([1])
              : sl
            ? slideButton(lt)
            : style === "light" && t !== undefined
              ? buttonLight(t)
              : buttonMotion(t),
          b.x + b.w / 2,
          b.y + b.h / 2,
          () => {
            if (op.art && ctaImg) g.drawImage(ctaImg, b.x, b.y, b.w, b.h);
            else {
              g.save();
              g.shadowColor = "rgba(0,0,0,.45)";
              g.shadowBlur = Math.round(b.h * 0.3);
              g.shadowOffsetY = Math.round(b.h * 0.08);
              g.fillStyle = op.color;
              roundRect(g, b, Math.round(b.h * 0.32));
              g.fill();
              g.restore();
              const hi = g.createLinearGradient(0, b.y, 0, b.y + b.h);
              hi.addColorStop(0, "rgba(255,255,255,.28)");
              hi.addColorStop(0.5, "rgba(255,255,255,0)");
              g.fillStyle = hi;
              roundRect(g, b, Math.round(b.h * 0.32));
              g.fill();
            }
            // Подпись кодовой кнопки — вместе с кнопкой.
            for (const lb of ops) if (lb.kind === "text" && onButton(lb)) drawText(g, lb);
            // В кадрах — блик на первом и последнем (лого/CTA), не на каждом: вес.
            if (build || cuts) return;
            if (sl) btnShine(g, b, si === 0 || si === slides.length - 1 ? lt : undefined, [0.85]);
            else btnShine(g, b, t);
          },
        );
        sparkAt.push({ x: b.x + b.w * 0.92, y: b.y + b.h * 0.12 });
      } else if (op.kind === "text" && op.noArt) {
        if (!onButton(op)) drawText(g, op);
      } else if (op.kind === "text" && artLine(op)) {
        const a = artLine(op)!;
        // Шире колонки (крайний случай) — ужимаем строку целиком.
        const fit = Math.min(1, op.maxW / a.width);
        let x =
          op.align === "center"
            ? op.x - (a.width * fit) / 2
            : op.align === "right"
              ? op.x - a.width * fit
              : op.x;
        const x0 = x;
        moved(g, lm(op), x0 + (a.width * fit) / 2, op.y, () =>
          a.words.forEach((p, i) => {
            const pw = p.w * a.ks[i] * fit;
            const ph = p.h * a.ks[i] * fit;
            // Базовая линия общая: низ основных букв — на op.y + половина высоты букв.
            // Знак — по середине букв строки (середина его краски на op.y).
            const py = a.sign[i] ? op.y - ((p.cap[0] + p.cap[1]) / 2) * ph : a.cap ? op.y + (a.cap * fit) / 2 - p.cap[1] * ph : op.y - ph / 2;
            const px = x;
            moved(g, wm(op, i), px + pw / 2, op.y, () =>
              g.drawImage(p.img, px, py, pw, ph),
            );
            x += pw + a.gap * fit;
          }),
        );
        if (op.color === o.accent)
          sparkAt.push(
            { x: x0 - op.size * 0.1, y: op.y - op.size * 0.35 },
            { x: x - op.size * 0.2, y: op.y + op.size * 0.3 },
          );
      } else if (op.kind === "text") {
        g.font = op.font;
        const tw = Math.min(op.maxW, g.measureText(op.text).width);
        const cx =
          op.align === "center" ? op.x : op.align === "right" ? op.x - tw / 2 : op.x + tw / 2;
        moved(g, lm(op), cx, op.y, () => moved(g, wm(op, 0), cx, op.y, () => drawText(g, op)));
      }
    }
    // Искры: у оффера и кнопки, по очереди после появления (в кадрах — нет: вес).
    if (t !== undefined && !sl && !build && !pick) {
      const r = Math.max(6, Math.min(w, h) * 0.2);
      sparkAt.slice(0, 4).forEach((p, i) => {
        const c = btnIn + 0.6 + i * 0.55;
        const ph = (t - c) / 0.45;
        if (ph > 0 && ph < 1)
          spark(g, p.x, p.y, r * (0.6 + 0.4 * Math.sin(Math.PI * ph)), Math.sin(Math.PI * ph));
      });
    }
  };
  const timing = (style: BannerMotion) =>
    style === "build"
      ? // Первый и последний кадр — весь баннер.
        { loop: buildLoop, start: buildLoop - 1.25 }
      : style === "cuts" && slides.length > 1
        ? { loop: slides.length * CUT_S, start: 0 }
        : style === "slides" && slides.length > 1
      ? { loop: slides.length * SLIDE_S, start: slideWordAt[0].ready }
      : { loop: BANNER_LOOP_S, start: BANNER_GIF_START };
  const sprites = (): BannerSprites => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.fillStyle = "#0b0815";
    g.fillRect(0, 0, w, h);
    draw(g, undefined, "full", (op) => op.kind === "plate" || op.kind === "shade");
    const bg = c.toDataURL("image/jpeg", 0.88);
    const items: BannerSprite[] = [];
    for (const op of ops) {
      if (op.kind === "plate" || op.kind === "shade") continue;
      if (onButton(op)) continue; // подпись — внутри кнопки
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, w, h);
      draw(g, undefined, "full", (x) => x === op);
      const bb = alphaBox(g.getImageData(0, 0, w, h).data, w, h);
      if (!bb) continue;
      const pad = 2;
      const x0 = Math.max(0, bb.x - pad), y0 = Math.max(0, bb.y - pad);
      const cw = Math.min(w, bb.x + bb.w + pad) - x0, ch = Math.min(h, bb.y + bb.h + pad) - y0;
      const piece = document.createElement("canvas");
      piece.width = cw;
      piece.height = ch;
      piece.getContext("2d")!.drawImage(c, x0, y0, cw, ch, 0, 0, cw, ch);
      items.push({
        kind:
          op.kind === "piece"
            ? op.role === "button"
              ? "button"
              : op.role === "brand"
                ? "logo"
                : "text"
            : op.kind,
        accent: op.kind === "text" && op.color === o.accent ? true : undefined,
        // WebP с прозрачностью в разы легче; где его нет (Safari) — браузер отдаст PNG.
        src: piece.toDataURL("image/webp", 0.92),
        box: { x: x0 / w, y: y0 / h, w: cw / w, h: ch / h },
      });
    }
    return { w, h, bg, items };
  };
  return { w, h, draw, slides: slides.map((s) => s.name), missing, issues, timing, sprites };
}

/** Рамка непрозрачных пикселей (alpha > 8); пусто — null. */
function alphaBox(d: Uint8ClampedArray, w: number, h: number): Box | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (d[(y * w + x) * 4 + 3] > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/**
 * Белому тексту не хватает контраста с фоном в box: светлые места (90-й процентиль яркости)
 * дают контраст ниже 4.5:1. Фон не прочитать (холст «грязный») — считаем, что не хватает.
 */
function lowContrast(g: CanvasRenderingContext2D, b: Box): boolean {
  const t = g.getTransform();
  const x = Math.max(0, Math.round(t.a * b.x + t.e)), y = Math.max(0, Math.round(t.d * b.y + t.f));
  const w = Math.min(g.canvas.width - x, Math.round(b.w * t.a)), h = Math.min(g.canvas.height - y, Math.round(b.h * t.d));
  if (w < 2 || h < 2) return false;
  try {
    const d = g.getImageData(x, y, w, h).data;
    const lum: number[] = [];
    const lin = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    for (let i = 0; i < d.length; i += 16) lum.push(0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]));
    lum.sort((p, q) => p - q);
    const hi = lum[Math.floor(lum.length * 0.9)] ?? 0;
    return 1.05 / (hi + 0.05) < 4.5;
  } catch {
    return true;
  }
}

function drawText(g: CanvasRenderingContext2D, op: TextOp) {
  g.font = op.font;
  g.textAlign = op.align;
  g.textBaseline = "middle";
  g.save();
  // Дисклеймер (#ffffffd9) часто ложится на персонажа или яркий фон. Не хватает контраста
  // белого текста к фону под строкой (< 4.5:1 по светлым местам) — тёмная плашка под строку.
  const disclaimer = op.color === "#ffffffd9";
  if (disclaimer) {
    const tw = Math.min(op.maxW, g.measureText(op.text).width);
    const x0 = op.align === "center" ? op.x - tw / 2 : op.align === "right" ? op.x - tw : op.x;
    const padX = op.size * 0.55, padY = op.size * 0.32;
    const box = { x: x0 - padX, y: op.y - op.size * 0.62 - padY, w: tw + padX * 2, h: op.size * 1.24 + padY * 2 };
    if (lowContrast(g, box)) {
      g.fillStyle = "rgba(8,6,18,.72)";
      g.beginPath();
      g.roundRect(box.x, box.y, box.w, box.h, box.h / 2);
      g.fill();
    }
  }
  g.shadowColor = "rgba(0,0,0,.6)";
  g.shadowBlur = disclaimer ? Math.round(op.size * 0.3) : op.noArt ? 0 : op.color === "#ffffff" || op.color === "#0b0815" ? Math.round(op.size * 0.35) : 0;
  g.fillStyle = op.color;
  g.fillText(op.text, op.x, op.y, op.maxW);
  g.restore();
}

/** Собирает баннер w×h из подложки и текстов. Возвращает JPEG data URL. */
export async function renderBanner(
  w: number,
  h: number,
  kind: LayerKind,
  plateSrc: string,
  o: LayerSource["opts"],
): Promise<string> {
  return (await renderChecked(w, h, kind, plateSrc, o)).url;
}

/** Как renderBanner, плюс ошибки проверки раскладки — по ним пересборка выбирает вариант. */
export async function renderChecked(
  w: number,
  h: number,
  kind: LayerKind,
  plateSrc: string,
  o: LayerSource["opts"],
): Promise<{ url: string; issues: string[] }> {
  const b = await prepareBanner(w, h, kind, plateSrc, o);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  b.draw(c.getContext("2d")!);
  return { url: c.toDataURL("image/jpeg", 0.9), issues: b.issues };
}

/**
 * С какой секунды цикла начинается GIF: всё уже на месте, гаснуть ещё не начало.
 * GIF с ограниченными повторами останавливается на последнем кадре — он тоже полный.
 */
export const BANNER_GIF_START = BANNER_LOOP_S - 0.35;

/** Кадры анимации (RGBA) за один цикл, начиная с BANNER_GIF_START. */
export function bannerFrames(
  b: PreparedBanner,
  fps: number,
  style: BannerMotion = "full",
): Uint8ClampedArray[] {
  const c = document.createElement("canvas");
  c.width = b.w;
  c.height = b.h;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  const { loop, start } = b.timing(style);
  const n = Math.round(loop * fps);
  return Array.from({ length: n }, (_, i) => {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
    b.draw(g, (start + (i / n) * loop) % loop, style);
    return g.getImageData(0, 0, b.w, b.h).data;
  });
}

/** Подложка «cover», сдвинутая вправо / вниз; открывшийся край — её же зеркало. */
function drawShifted(g: CanvasRenderingContext2D, img: HTMLImageElement, b: Box, d: { x: number; y: number }) {
  const s = Math.max(b.w / img.naturalWidth, b.h / img.naturalHeight);
  const iw = img.naturalWidth * s, ih = img.naturalHeight * s;
  const x = b.x + (b.w - iw) / 2 + d.x, y = b.y + (b.h - ih) / 2 + d.y;
  g.save();
  g.imageSmoothingQuality = "high";
  g.drawImage(img, x, y, iw, ih);
  if (x > b.x || y > b.y) {
    g.save();
    g.translate(x > b.x ? x : 0, y > b.y ? y : 0);
    g.scale(x > b.x ? -1 : 1, y > b.y ? -1 : 1);
    g.beginPath();
    // Зеркалим только открывшуюся полосу (пиксель внахлёст — без шва).
    if (x > b.x) g.rect(-1, b.y, x - b.x + 1, b.h);
    else g.rect(b.x, -1, b.w, y - b.y + 1);
    g.clip();
    g.drawImage(img, x > b.x ? 0 : x, y > b.y ? 0 : y, iw, ih);
    g.restore();
  }
  g.restore();
}

/** Картинка «cover» в рамку; fx — куда смещён кадр по горизонтали (0 — левый край, 0.5 — центр). */
function drawCover(g: CanvasRenderingContext2D, img: HTMLImageElement, b: Box, fx: number) {
  const s = Math.max(b.w / img.naturalWidth, b.h / img.naturalHeight);
  const sw = b.w / s,
    sh = b.h / s;
  const sx = Math.max(0, Math.min(img.naturalWidth - sw, img.naturalWidth * fx - sw / 2));
  const sy = (img.naturalHeight - sh) / 2;
  g.drawImage(img, sx, sy, sw, sh, b.x, b.y, b.w, b.h);
}

function roundRect(g: CanvasRenderingContext2D, b: Box, r: number) {
  g.beginPath();
  g.roundRect(b.x, b.y, b.w, b.h, r);
}
