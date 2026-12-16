// Первый экран лендинга из баннера — раскладка под каждую форму экрана, как у ресайзов:
// широкий (десктоп), 4:5 (планшет) и 9:16 (телефон).
//
// Форма мастера — сам мастер по слоям. Остальные, по убыванию качества:
//   1) подложка формы и надписи уже есть (делали ресайзы/GIF) — движок раскладки баннеров;
//   2) подложка есть, надписей листом нет — вырезки мастера колонкой на этой подложке;
//   3) подложки нет — вырезки колонкой, фон из чистой копии мастера (без генераций).
import { prepareBanner, type BannerSprites, type Box01, type LayerKind, type LayerSource } from "./bannerLayers";
import { softenHeroCuts } from "./heroEdge";
import { idbGet, idbSet } from "./idbStore";

export type LandingForm = "wide" | "tablet" | "phone";
export type LandingFormSprites = BannerSprites & {
  /** Что должно быть видно на любом экране: надписи, лого, кнопка, лица (доли кадра). */
  safe: Box01;
  /** Фон формы собран из мастера, без своей подложки — можно дорисовать. */
  draft?: boolean;
};
export type LandingForms = Partial<Record<LandingForm, LandingFormSprites>>;

/** Слои формы, которые уже есть (или только что нарисованы): подложка, тексты, надписи. */
export type FormLayers = {
  plate: string;
  texts: LayerSource["opts"]["texts"];
  accent: string;
  art: NonNullable<LayerSource["opts"]["art"]>;
  logoSrc?: string;
  faces?: Box01[];
};
export type MainLayers = { w: number; h: number; kind: LayerKind; plate: string; opts: LayerSource["opts"] };

const FORM: Record<LandingForm, { w: number; h: number; kind: "landscape" | "portrait" }> = {
  wide: { w: 1920, h: 1080, kind: "landscape" },
  tablet: { w: 1080, h: 1350, kind: "portrait" },
  phone: { w: 1080, h: 1920, kind: "portrait" },
};

/** Какая форма экрана — у самого мастера. */
export const mainForm = (w: number, h: number): LandingForm => {
  const r = w / h;
  return r >= 1.2 ? "wide" : r <= 0.68 ? "phone" : "tablet";
};

const load = (src: string) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => no(new Error("Не удалось загрузить слой"));
    img.src = src;
  });
const union = (bs: Box01[]): Box01 => {
  const x = Math.min(...bs.map((b) => b.x)), y = Math.min(...bs.map((b) => b.y));
  return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y };
};

type Piece = { box: Box01; role: string };

/**
 * Вырезки мастера — колонкой в зоне. Рамки вырезок перекрываются (у надписей общие свечения и
 * подчёркивания), поэтому соседние едут одним блоком, как стояли у мастера; блоки — друг под
 * другом в порядке мастера, блок с кнопкой — последним.
 */
export function stackPieces(
  pieces: Piece[],
  src: { w: number; h: number },
  dst: { w: number; h: number },
  zone: { x: number; y: number; w: number; h: number },
): Piece[] {
  const px = pieces.map((p) => ({ x: p.box.x * src.w, y: p.box.y * src.h, w: p.box.w * src.w, h: p.box.h * src.h }));
  const near = Math.max(src.w, src.h) * 0.02;
  // Связные блоки: рамки касаются или почти касаются.
  const group = pieces.map((_, i) => i);
  const root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i])));
  // Ряд преимуществ под кнопкой — отдельным блоком, последним.
  const btn = pieces.findIndex((p) => p.role === "button");
  const foot = pieces.map((p, i) => p.role === "feature" && btn >= 0 && px[i].y + px[i].h / 2 > px[btn].y + px[btn].h);
  px.forEach((p, i) =>
    px.slice(0, i).forEach((q, j) => {
      if (foot[i] !== foot[j]) return;
      if (foot[i]) return void (group[root(i)] = root(j));
      const dx = Math.max(p.x - (q.x + q.w), q.x - (p.x + p.w));
      const dy = Math.max(p.y - (q.y + q.h), q.y - (p.y + p.h));
      if (dx < near && dy < near) group[root(i)] = root(j);
    }),
  );
  const rows = [...new Set(pieces.map((_, i) => root(i)))].map((g) => {
    const idx = pieces.flatMap((_, i) => (root(i) === g ? [i] : []));
    const only = idx.length === 1 ? pieces[idx[0]].role : "";
    return { idx, only, foot: foot[idx[0]], btn: idx.some((i) => pieces[i].role === "button"), ...union(idx.map((i) => px[i])) };
  });
  rows.sort((p, q) => Number(p.foot) - Number(q.foot) || Number(p.btn) - Number(q.btn) || p.y - q.y);
  const solo = (r: (typeof rows)[number]) => r.only === "brand" || r.only === "button";
  const text = rows.filter((r) => !solo(r) && !r.foot);
  const k0 = zone.w / Math.max(1, ...text.map((r) => r.w));
  const scale = rows.map((r) =>
    r.only === "brand"
      ? Math.min((zone.w * 0.5) / r.w, (dst.h * 0.075) / r.h)
      : r.only === "button"
        ? Math.min((zone.w * 0.72) / r.w, (dst.h * 0.1) / r.h)
        : // Короткий блок чуть крупнее, но не больше соседей в полтора раза.
          Math.min(zone.w / r.w, k0 * 1.35),
  );
  const gap = dst.h * 0.016;
  const total = rows.reduce((s, r, i) => s + r.h * scale[i], 0) + gap * Math.max(0, rows.length - 1);
  const fit = Math.min(1, zone.h / total);
  const out = pieces.map((p) => ({ ...p }));
  let y = zone.y + Math.max(0, (zone.h - total * fit) / 2);
  rows.forEach((r, i) => {
    const k = scale[i] * fit;
    const x = zone.x + (zone.w - r.w * k) / 2;
    for (const j of r.idx) {
      const b = pieces[j].box;
      out[j].box = {
        x: (x + (b.x * src.w - r.x) * k) / dst.w,
        y: (y + (b.y * src.h - r.y) * k) / dst.h,
        w: (b.w * src.w * k) / dst.w,
        h: (b.h * src.h * k) / dst.h,
      };
    }
    y += r.h * k + gap * fit;
  });
  return out;
}

/** Подложка формы во весь кадр + лёгкое затемнение под колонкой надписей. */
async function platePage(src: string, w: number, h: number, side: "top" | "left"): Promise<string> {
  const img = await load(src);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  const k = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const iw = img.naturalWidth * k, ih = img.naturalHeight * k;
  // Портретная подложка: герой внизу — режем сверху; горизонтальная: герой справа.
  g.drawImage(img, side === "left" ? w - iw : (w - iw) / 2, h - ih, iw, ih);
  shade(g, w, h, side);
  return c.toDataURL("image/jpeg", 0.88);
}

function shade(g: CanvasRenderingContext2D, w: number, h: number, side: "top" | "left") {
  const grad = side === "top" ? g.createLinearGradient(0, 0, 0, h * 0.55) : g.createLinearGradient(0, 0, w * 0.55, 0);
  grad.addColorStop(0, "rgba(8,6,16,.62)");
  grad.addColorStop(0.65, "rgba(8,6,16,.38)");
  grad.addColorStop(1, "rgba(8,6,16,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
}

/**
 * Вертикальный фон без генерации: герой — окно чистой копии мастера в стороне от надписей,
 * снизу кадра; выше — та же сцена размытой, стык растушёван.
 */
async function pageFromMaster(main: MainLayers, w: number, h: number): Promise<{ src: string; faces: Box01[]; heroTop: number }> {
  const img = await load(main.plate);
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.fillStyle = "#0b0815";
  g.fillRect(0, 0, w, h);
  const cover = Math.max(w / iw, h / ih) * 1.15;
  g.filter = "blur(36px) brightness(.55) saturate(1.2)";
  g.drawImage(img, (w - iw * cover) / 2, (h - ih * cover) / 2, iw * cover, ih * cover);
  g.filter = "none";
  // Окно героя: высота картинки целиком, ширина — под кадр.
  const faces = main.opts.slots?.faces ?? main.opts.plateFaces ?? [];
  const texts = (main.opts.pieces ?? []).filter((p) => p.role !== "button").map((p) => p.box);
  const t = texts.length ? union(texts) : null;
  const column = !!t && t.w < 0.6 && Math.abs(t.x + t.w / 2 - 0.5) > 0.05;
  // Надписи по центру, герои по краям (бойцы, перчатки): окно пониже и пошире — видны оба края.
  const split = !!t && !column && !faces.length && iw / ih > 1.2;
  const hh = Math.round(h * (split ? Math.max(0.44, (w * ih) / iw / h) : h / w > 1.5 ? 0.58 : 0.62));
  const ww = Math.min(iw, ih * (w / hh));
  const cx = faces.length
    ? union(faces).x + union(faces).w / 2
    : t && t.w < 0.6
      ? // Надписи колонкой сбоку — герой в другой половине.
        t.x + t.w / 2 < 0.45 ? (t.x + t.w + 1) / 2 : t.x + t.w / 2 > 0.55 ? t.x / 2 : 0.5
      : 0.5;
  const sx = Math.max(0, Math.min(iw - ww, cx * iw - ww / 2));
  const layer = document.createElement("canvas");
  layer.width = w;
  layer.height = hh;
  const lg = layer.getContext("2d")!;
  lg.imageSmoothingQuality = "high";
  const sh = ww / (w / hh);
  lg.drawImage(img, sx, ih - sh, ww, sh, 0, 0, w, hh);
  // Колонка надписей попала в окно — её край уводим в тень: на чистой копии там бывают остатки.
  if (t && column) {
    const left = t.x + t.w / 2 < 0.5;
    const edge = (((left ? t.x + t.w : t.x) * iw - sx) / ww) * w;
    if (left ? edge > 0 : edge < w) {
      const v = left ? lg.createLinearGradient(0, 0, edge, 0) : lg.createLinearGradient(w, 0, edge, 0);
      v.addColorStop(0, "rgba(8,6,16,.94)");
      v.addColorStop(0.55, "rgba(8,6,16,.8)");
      v.addColorStop(1, "rgba(8,6,16,0)");
      lg.fillStyle = v;
      lg.fillRect(left ? 0 : edge, 0, left ? edge : w - edge, hh);
    }
  }
  const m = lg.createLinearGradient(0, 0, 0, hh);
  m.addColorStop(0, "rgba(0,0,0,0)");
  m.addColorStop(0.3, "rgba(0,0,0,1)");
  lg.globalCompositeOperation = "destination-in";
  lg.fillStyle = m;
  lg.fillRect(0, 0, w, hh);
  g.drawImage(layer, 0, h - hh);
  shade(g, w, h, "top");
  const at = (f: Box01): Box01 => ({
    x: (f.x * iw - sx) / ww,
    y: (h - hh + ((f.y * ih - (ih - sh)) / sh) * hh) / h,
    w: (f.w * iw) / ww,
    h: (((f.h * ih) / sh) * hh) / h,
  });
  return { src: c.toDataURL("image/jpeg", 0.88), faces: faces.map(at), heroTop: (h - hh) / h };
}

async function slice(
  w: number,
  h: number,
  kind: LayerKind,
  plate: string,
  opts: LayerSource["opts"],
  faces: Box01[],
  draft?: boolean,
): Promise<LandingFormSprites> {
  const s = (await prepareBanner(w, h, kind, plate, opts)).sprites();
  const boxes = [...s.items.map((i) => i.box), ...faces];
  return { ...s, safe: boxes.length ? union(boxes) : { x: 0, y: 0, w: 1, h: 1 }, draft };
}

/**
 * Все формы первого экрана. layersOf — готовые слои формы (null — подложки ещё нет);
 * сам он ничего платного не запускает, если его не попросили.
 */
export async function buildLandingForms(
  main: MainLayers,
  layersOf: (kind: "landscape" | "portrait") => Promise<FormLayers | null>,
): Promise<LandingForms> {
  const own = mainForm(main.w, main.h);
  const out: LandingForms = {};
  // Сам мастер — крупнее, чем баннер: надписи не мылятся на большом экране.
  const up = Math.max(1, 1920 / Math.max(main.w, main.h));
  const mainFaces = main.opts.slots?.faces ?? main.opts.plateFaces ?? [];
  out[own] = await slice(Math.round(main.w * up), Math.round(main.h * up), main.kind, main.plate, main.opts, mainFaces);

  const cache = new Map<string, Promise<FormLayers | null>>();
  const get = (k: "landscape" | "portrait") => {
    let p = cache.get(k);
    if (!p) cache.set(k, (p = layersOf(k).catch(() => null)));
    return p;
  };
  for (const form of ["wide", "tablet", "phone"] as const) {
    if (form === own) continue;
    const { w, h, kind } = FORM[form];
    const L = await get(kind);
    const pieces = main.opts.pieces;
    const portrait = kind === "portrait";
    // Вырезок нет (не вырезались), зато есть лист надписей мастера — им и набираем.
    const art = L?.art.length ? L.art : pieces?.length ? [] : [...(main.opts.art ?? []), ...(main.opts.cta ? [main.opts.cta] : [])];
    if (art.length && (L || portrait)) {
      const page = L ? { src: L.plate, faces: L.faces } : await pageFromMaster(main, w, h);
      out[form] = await slice(
        w,
        h,
        kind,
        page.src,
        {
          texts: L?.texts ?? main.opts.texts,
          accent: L?.accent ?? main.opts.accent,
          logoSrc: L ? L.logoSrc : main.opts.logoSrc,
          plateFaces: page.faces,
          art: art.filter((p) => p.role !== "button"),
          cta: art.find((p) => p.role === "button") ?? null,
        },
        [],
        !L,
      );
      continue;
    }
    // Без своей подложки широкий экран из вертикального мастера не соберёшь — покажем мастер целиком.
    if (!pieces?.length || (!L && !portrait)) continue;
    const page = L ? null : await pageFromMaster(main, w, h);
    const plate = page ? page.src : await platePage(L!.plate, w, h, portrait ? "top" : "left");
    // Колонка доходит до героя и чуть заходит на растушёванный стык — без пустоты между ними.
    const bottom = page ? page.heroTop + (1 - page.heroTop) * 0.12 : form === "phone" ? 0.48 : 0.44;
    const zone = portrait
      ? { x: w * 0.06, y: h * 0.045, w: w * 0.88, h: h * (bottom - 0.045) }
      : { x: w * 0.06, y: h * 0.1, w: w * 0.4, h: h * 0.78 };
    out[form] = await slice(
      w,
      h,
      kind,
      plate,
      { ...main.opts, pieces: stackPieces(pieces, main, { w, h }, zone) },
      [],
      !L,
    );
  }
  return out;
}

/** Надписи баннера одним блоком для шапки игрового лендинга (колесо, слот): название, заголовок,
 *  оффер и преимущества — вырезки мастера колонкой, как в первом экране «Лендинга из слоёв».
 *  Кнопки нет (у лендинга своя, живая); логотип — отдельно (brand), в шапку страницы. */
export type Lockup = { src: string; brand?: string };

/** Прозрачные поля — прочь: картинка по краю букв. */
function trimmed(c: HTMLCanvasElement): HTMLCanvasElement {
  const g = c.getContext("2d")!;
  const { data } = g.getImageData(0, 0, c.width, c.height);
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++)
    for (let x = 0; x < c.width; x++)
      if (data[(y * c.width + x) * 4 + 3] > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return c;
  const pad = 4;
  x0 = Math.max(0, x0 - pad);
  y0 = Math.max(0, y0 - pad);
  const out = document.createElement("canvas");
  out.width = Math.min(c.width, x1 + pad + 1) - x0;
  out.height = Math.min(c.height, y1 + pad + 1) - y0;
  out.getContext("2d")!.drawImage(c, -x0, -y0);
  return out;
}

/**
 * Шапка из листа надписей (баннер без вырезок мастера — так собирается большинство): та же
 * раскладка баннера колонкой в вертикальном кадре, из неё — только надписи, без фона, кнопки,
 * персонажа и лого. Буквы те же, что на баннере и его ресайзах.
 */
async function lockupFromArt(main: MainLayers): Promise<Lockup | null> {
  if (!main.opts.art?.length) return null;
  const W = 900, H = 1200;
  const b = await prepareBanner(W, H, "portrait", main.plate, {
    ...main.opts,
    texts: { ...main.opts.texts, cta: "", note: "" },
    cta: null,
    heroSrc: undefined,
    logoSrc: undefined,
    logoBox: undefined,
    split: false,
    slots: undefined,
  });
  const items = b.sprites().items.filter((it) => it.kind === "text");
  if (!items.length) return null;
  const imgs = await Promise.all(items.map((it) => load(it.src)));
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  items.forEach((it, i) => g.drawImage(imgs[i], it.box.x * W, it.box.y * H, it.box.w * W, it.box.h * H));
  return { src: trimmed(c).toDataURL("image/webp", 0.92), brand: main.opts.logoSrc };
}

export async function buildLockup(main: MainLayers): Promise<Lockup | null> {
  const ps = main.opts.pieces;
  const srcs = main.opts.pieceSrc;
  if (!ps?.length || !srcs?.length) return lockupFromArt(main);
  // Логотип: отмечен при нарезке; в старых данных — последняя вырезка бренда (лого кладут
  // последним), а единственная — тоже он.
  const brands = ps.flatMap((p, i) => (p.role === "brand" && srcs[i] ? [i] : []));
  const logo = main.opts.logoPiece ?? brands[brands.length - 1] ?? -1;
  const idx = ps.flatMap((p, i) => (p.role !== "button" && i !== logo && srcs[i] ? [i] : []));
  if (!idx.length) return null;
  // Ширина блока — по самой широкой надписи мастера: без растяжения букв.
  const W = Math.round(Math.min(1000, Math.max(420, ...idx.map((i) => ps[i].box.w * main.w))));
  const H = Math.round(W * 1.6);
  const placed = stackPieces(idx.map((i) => ps[i]), main, { w: W, h: H }, { x: 0, y: 0, w: W, h: H });
  const imgs = await Promise.all(idx.map((i) => load(srcs[i])));
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  placed.forEach((p, j) => g.drawImage(imgs[j], p.box.x * W, p.box.y * H, p.box.w * W, p.box.h * H));
  let brand: string | undefined;
  if (logo >= 0 && srcs[logo]) {
    const im = await load(srcs[logo]);
    const bc = document.createElement("canvas");
    bc.width = im.naturalWidth;
    bc.height = im.naturalHeight;
    bc.getContext("2d")!.drawImage(im, 0, 0);
    brand = trimmed(bc).toDataURL("image/webp", 0.92);
  }
  return { src: trimmed(c).toDataURL("image/webp", 0.92), brand };
}

/** Блок надписей баннера по дороге в конструктор механики (IndexedDB: в localStorage не влезет). */
const LOCKUP_KEY = "dw:landingLockup";

export async function saveLockup(forUrl: string, main: MainLayers | null): Promise<void> {
  const l = main ? await buildLockup(main).catch(() => null) : null;
  // Слои баннера для визуала лендинга: персонаж вырезан отдельно (heroSrc) — значит, подложка
  // раскладки уже фон без него. Лендинг ставит фон фоном, а персонажа — своим слоем по своей
  // раскладке, без генераций (как ресайзы баннера). Без вырезки в подложке сидит персонаж — не берём.
  const hero = main?.opts.heroSrc ? await heroForLanding(main.opts.heroSrc).catch(() => main.opts.heroSrc) : undefined;
  const bg = hero ? main!.plate : undefined;
  await idbSet(LOCKUP_KEY, l || hero ? { forUrl, src: l?.src ?? "", brand: l?.brand, bg, hero } : null);
}

/**
 * Вырезка персонажа для лендинга — как на баннере: где рука или плечо упирались в край мастера,
 * ровный срез скруглён по контуру (короткий) или погашен к краю (длинный). Иначе посреди экрана
 * лендинга виден прямой обрез.
 */
export async function heroForLanding(src: string): Promise<string> {
  const img = await load(src);
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g || !c.width || !c.height) return src;
  g.drawImage(img, 0, 0);
  const id = g.getImageData(0, 0, c.width, c.height);
  if (!softenHeroCuts(id.data, c.width, c.height)) return src;
  g.putImageData(id, 0, 0);
  return c.toDataURL("image/webp", 0.92);
}

/** Фон без персонажа и вырезка персонажа из слоёв этого баннера (что есть). */
export async function lockupAssets(forUrl: string): Promise<{ bg?: string; hero?: string }> {
  const l = forUrl ? await idbGet<{ forUrl: string; bg?: string; hero?: string }>(LOCKUP_KEY) : undefined;
  return l && l.forUrl === forUrl ? { bg: l.bg || undefined, hero: l.hero || undefined } : {};
}

/** Поля look для лендинга из этого баннера: блок надписей и лого, или пусто (прежний блок прочь). */
export async function lockupLook(forUrl: string): Promise<{ lockup?: string; lockupBrand?: string; lockupOff: false }> {
  const l = forUrl ? await idbGet<Lockup & { forUrl: string }>(LOCKUP_KEY) : undefined;
  const ok = !!l && l.forUrl === forUrl && !!l.src;
  return { lockup: ok ? l!.src : undefined, lockupBrand: ok ? l!.brand : undefined, lockupOff: false };
}
