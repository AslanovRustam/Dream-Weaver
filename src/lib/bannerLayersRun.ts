// Пакетный ресайз: тонкие форматы (bannerLayers) — подложка без текста от мастера
// (одна генерация на «полосы» и одна на «башни») + текст и кнопка кодом.

import { accentFromPalette, paletteFromImage } from "./imagePalette";
import {
  cleanTexts,
  compactOffer,
  gifKind,
  layerKind,
  offerRows,
  plateForm,
  PLATES,
  renderBanner,
  type ArtBlock,
  type BannerTexts,
  type Box01,
  type DecorName,
  type TextSlots,
  type LayerKind,
  type LayerSource,
} from "./bannerLayers";
import { slotsFromPixels } from "./textSlots";
import { logoPiece, stripLogo } from "./logoCanvas";
import type { LogoLayer } from "./logoLayer";
import { cutMaster, hintsFromSlots } from "./masterCut";
import { briefFacts, exactFromBrief, readTextsLine, unsupported } from "./offerTruth";
import { sheetTokens, type ArtPiece, type ArtRole } from "./textArt";
import { apiFetch } from "./api-client";
import { extractMasterDetails, generateImage, type GeneratePayload } from "./imageGen";

/** Как generate-image называет подложку каждой формы (plate). */
const PLATE_PARAM: Record<LayerKind, NonNullable<GeneratePayload["plate"]>> = {
  strip: "wide",
  tower: "tall",
  square: "square",
  landscape: "landscape",
  portrait: "portrait",
};

/** Тексты баннера — из брифа мастера; если там пусто — прочитанные с самой картинки. */
/** Разметка мастера (/api/read-layout): надписи с ролями и рамками, лица. */
type MasterRead = {
  texts: { text: string; role: string; box: [number, number, number, number] }[];
  faces: [number, number, number, number][];
};
const readCache = new Map<string, Promise<MasterRead | null>>();
function masterRead(ctx: LayeredCtx): Promise<MasterRead | null> {
  const key = ctxKey(ctx);
  let p = readCache.get(key);
  if (!p) {
    p = apiFetch("/api/read-layout", { method: "POST", json: { image: ctx.master } })
      .then((r) => (r.ok ? (r.json() as Promise<MasterRead>) : null))
      .catch(() => null);
    readCache.set(key, p);
  }
  return p;
}
const b01 = ([x, y, w, h]: [number, number, number, number]) => ({ x, y, w, h });
/** Общая рамка нескольких надписей одной роли. */
function union(boxes: [number, number, number, number][]) {
  if (!boxes.length) return undefined;
  const x0 = Math.min(...boxes.map((b) => b[0]));
  const y0 = Math.min(...boxes.map((b) => b[1]));
  const x1 = Math.max(...boxes.map((b) => b[0] + b[2]));
  const y1 = Math.max(...boxes.map((b) => b[1] + b[3]));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
/** Места надписей по разметке: заголовок, оффер, кнопка, бренд, ряд преимуществ, лица. */
function slotsFromRead(r: MasterRead): TextSlots {
  const of = (role: string) => r.texts.filter((t) => t.role === role).map((t) => t.box);
  const feats = of("feature");
  const rowLike = feats.length >= 2 && feats.every((b) => b[1] > 0.6);
  return {
    blocks: [],
    head: union(of("headline")),
    headRows: r.texts
      .filter((t) => t.role === "headline")
      .sort((a, b) => a.box[1] - b.box[1])
      // Многострочная запись («SLOT\nTOURNAMENT») — строками, рамка делится поровну.
      .flatMap((t) => {
        const ls = t.text.split(/\n+/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
        const [x, y, w, h] = t.box;
        return ls.map((text, i) => ({ text, box: { x, y: y + (h * i) / ls.length, w, h: h / ls.length } }));
      }),
    offer: union(of("offer")),
    btn: union(of("button")),
    brand: union(of("brand")),
    row: rowLike ? union(feats) : undefined,
    faces: r.faces.map(b01),
  };
}
/** Тексты из разметки: роли уже расставлены моделью. Бриф (точное написание) — в приоритете. */
function textsFromRead(base: GeneratePayload, r: MasterRead): BannerTexts {
  const join = (role: string) => r.texts.filter((t) => t.role === role).map((t) => t.text.replace(/\s+/g, " ").trim()).join(" ");
  const feats = r.texts.filter((t) => t.role === "feature");
  const rowLike = feats.length >= 2 && feats.every((t) => t.box[1] > 0.6);
  const t: BannerTexts = {
    headline: (base.banner_text || base.slot_name || base.event_text || join("headline")).trim(),
    offer: (base.bonus_text || base.subheadline_text || join("offer")).trim(),
    cta: (base.button_text || join("button") || "Play").trim(),
    brand: (base.brand_name || join("brand")).trim(),
    // 18+ ставит код (модель его не просим): есть в брифе или на мастере.
    age: /\b(18|21)\s*\+/.test(base.prompt ?? "") || r.texts.some((x) => x.role === "legal" && /18\s*\+/.test(x.text)),
    row: rowLike ? feats.sort((a, b) => a.box[0] - b.box[0]).map((x) => x.text) : undefined,
    sideL: rowLike ? undefined : feats.filter((x) => x.box[0] + x.box[2] / 2 < 0.5).map((x) => x.text),
    sideR: rowLike ? undefined : feats.filter((x) => x.box[0] + x.box[2] / 2 >= 0.5).map((x) => x.text),
  };
  const norm = (s: string) => s.toUpperCase().replace(/[^\p{L}\p{N}]/gu, "");
  if (t.offer && norm(t.offer) === norm(t.headline)) t.offer = "";
  // Логотип мастера = бренд + слоган: слоган — отдельной строкой под брендом. Название
  // знаем из брифа — остальное в блоке бренда и есть слоган.
  const lockup = join("brand");
  if (base.brand_name && lockup) {
    const tag = lockup.replace(new RegExp(base.brand_name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), "").replace(/^[\s\-–—|•·:]+|[\s\-–—|•·:]+$/g, "");
    if (tag && tag.length <= 40 && norm(tag) !== norm(t.brand ?? "")) {
      t.tagline = tag;
      // Слоган уже в бренде — из заголовка его убираем («PLAY BIGGER APPARAT…» → «APPARAT…»).
      const head = t.headline.replace(new RegExp(`^\\s*${tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*`, "i"), "").trim();
      if (head) t.headline = head;
    }
  }
  return cleanTexts({ ...t, layout: slotsFromRead(r) });
}

/** Доп-строки с мастера, обещающие то, чего нет в задании, на ресайзы не переносим. Заголовок и оффер — как на принятом мастере. */
function honest(t: BannerTexts, base: GeneratePayload): BannerTexts {
  const facts = briefFacts(base);
  const ok = (s: string) => !unsupported(s, facts).length;
  const list = (xs?: string[]) => xs?.filter(ok);
  return {
    ...t,
    note: t.note && ok(t.note) ? t.note : undefined,
    sub: t.sub && ok(t.sub) ? t.sub : "",
    tagline: t.tagline && ok(t.tagline) ? t.tagline : undefined,
    row: list(t.row),
    sideL: list(t.sideL),
    sideR: list(t.sideR),
  };
}

/**
 * Тексты ТЗ («ТЕКСТЫ ИЗ ТЗ…»), которых нет ни в заголовке, ни в оффере, — условия: сроки, депозит,
 * 18+. На мастере они мелкие, при перенаборе терялись — несём подписью (note).
 */
function withConditions(t0: BannerTexts, base: GeneratePayload): BannerTexts {
  const items = readTextsLine(briefFacts(base));
  if (!items?.length) return t0;
  // Заголовок, оффер и кнопка — дословно как в ТЗ, а не как их прочитали с мастера.
  const t = {
    ...t0,
    headline: exactFromBrief(t0.headline, items),
    offer: exactFromBrief(t0.offer, items),
    cta: exactFromBrief(t0.cta, items),
  };
  const words = (x: string): string[] => compactOffer(x).toUpperCase().match(/[\p{L}\d]+/gu) ?? [];
  const main = [t.headline, t.offer, t.cta, t.brand ?? "", t.sub ?? ""].join(" ");
  const cyr = (x: string) => /[а-яёіїєґ]/i.test(x);
  const has = new Set(words(main));
  const rest = items.filter((x) => {
    const ws = words(x);
    // Другой язык, чем на баннере, — это исходник перевода, а не потерянный текст.
    if (!ws.length || (/\p{L}/u.test(x) && cyr(x) !== cyr(main))) return false;
    return ws.filter((w) => has.has(w)).length < ws.length * 0.6;
  });
  // Строка, целиком вошедшая в другую («T&Cs apply. Min odds 1.50» и «18+ | T&Cs apply. Min odds 1.50»), —
  // один раз: юр. строку ТЗ дают и списком текстов, и требованием.
  const uniq = [...new Set(rest)];
  const inOther = (x: string) => {
    const ws = words(x);
    return uniq.some((y) => y !== x && words(y).length > ws.length && ws.every((w) => words(y).includes(w)));
  };
  const keep = uniq.filter((x) => !inOther(x));
  return keep.length ? { ...t, note: keep.join(" · ") } : t;
}

async function bannerTexts(base: GeneratePayload, master: string, read?: MasterRead | null): Promise<BannerTexts> {
  if (read?.texts.length) return textsFromRead(base, read);
  const t: BannerTexts = {
    // Заголовок: текст баннера, иначе название слота (на мастере оно и есть главная надпись).
    headline: (base.banner_text || base.slot_name || base.event_text || "").trim(),
    offer: (base.bonus_text || base.subheadline_text || "").trim(),
    cta: (base.button_text || "").trim(),
    // Доп-текст — подзаголовок, если оффер уже взят из bonus_text.
    sub: base.bonus_text ? (base.subheadline_text || "").trim() : "",
  };
  // Всё нужное есть в брифе — картинку не читаем. Не хватает заголовка или оффера
  // (поле пустое, текст придумала модель) — недостающее берём с самого мастера:
  // раньше хватало одного оффера, и заголовок «Gate of Olympus» пропадал.
  // Мастер читаем всегда: кроме недостающих заголовка/оффера с него берутся списки
  // преимуществ по бокам и 18+ (пересборка мастера в «Слоях»).
  const md = await extractMasterDetails(master).catch(() => null);
  const items = (md?.banner_texts ?? []).map((b) =>
    typeof b === "string" ? { text: b, position: "" } : b,
  );
  const btn = items.find((b) => b.position.startsWith("button"));
  const age = items.some((b) => /18\s*\+/.test(b.text));
  const legal = (s: string) => /18\s*\+|play\s*responsibl|ответственн/i.test(s);
  const side = (p: string) =>
    items
      .filter((b) => b !== btn && b.position.endsWith(p) && !b.position.startsWith("button") && !legal(b.text))
      .map((b) => b.text.trim().replace(/\s+/g, " "))
      .filter((x) => x && x.length <= 40 && !/\d/.test(x));
  const rest = items
    .filter((b) => b !== btn)
    .map((b) => b.text.trim())
    .filter(Boolean);
  // Оффер — только строка с числом. Раньше без числа брали «вторую надпись» — и ею
  // оказывался тот же заголовок: на баннере он выходил дважды.
  const offer = rest.find((x) => /\d/.test(x)) ?? "";
  const headline = rest.find((x) => x !== offer) ?? "";
  // Доп-текст — следующая надпись мастера (условия, «только для новых» и т.п.).
  const sub = rest.find((x) => x !== offer && x !== headline) ?? "";
  const out = dedupeTexts({
    headline: t.headline || headline,
    offer: t.offer || offer,
    sub: t.sub || sub,
    cta: t.cta || btn?.text.trim() || "Play",
  }, rest.filter((x) => !legal(x)));
  // В боковые списки не попадают уже занятые надписи.
  const used = new Set([out.headline, out.offer, out.sub, out.cta].map((x) => (x || "").toUpperCase()));
  const free = (xs: string[]) => xs.filter((x) => !used.has(x.toUpperCase())).slice(0, 4);
  const brand = (base.brand_name || "").trim();
  const norm = (s: string) => s.toUpperCase().replace(/[^\p{L}\p{N}]/gu, "");
  // Тот же текст в заголовке и оффере — один раз.
  if (out.offer && norm(out.offer) === norm(out.headline)) out.offer = "";
  return cleanTexts({ ...out, sideL: free(side("-left")), sideR: free(side("-right")), age, brand });
}

/** Число/процент строки — «+150%», «500», «50 000» — чтобы узнавать один оффер в разных записях. */
const figure = (s: string) => (s.match(/\d[\d\s.,]*%?/g) ?? []).map((x) => x.replace(/[\s.,]/g, "")).join("|");

/**
 * Заголовок не должен повторять оффер: «+150% на первый депозит» в поле «Текст на баннере»
 * и «+150%» с картинки давали на баннере две «+150%». Заголовок с тем же числом — это и
 * есть оффер (берём более полную запись), а заголовком становится надпись без чисел.
 */
function dedupeTexts(t: BannerTexts, masterRest: string[]): BannerTexts {
  const fh = figure(t.headline);
  if (!fh || fh !== figure(t.offer)) return t;
  const offer = t.headline.length > t.offer.length ? t.headline : t.offer;
  const headline = masterRest.find((x) => !/\d/.test(x) && x !== t.sub) ?? "";
  return { ...t, headline, offer, sub: t.sub === headline ? "" : t.sub };
}

/**
 * Надписи-ассеты: модель рисует слова баннера одним листом в стиле мастера.
 * Порядок важен (лист — до 14 слов): заголовок, строки афиши оффера, сам оффер
 * и его сжатый вид — их берут узкие полосы. Пусто/ошибка — рисуем шрифтом.
 */
async function textArt(texts: BannerTexts, master: string): Promise<ArtPiece[]> {
  const lines: { text: string; role?: ArtRole }[] = [{ text: texts.headline, role: "light" }];
  for (const r of offerRows(texts.offer))
    lines.push({ text: r.text, role: r.accent ? "accent" : "light" });
  lines.push({ text: texts.offer }, { text: compactOffer(texts.offer) });
  // Доп-текст — последним: лист ограничен, недостающие слова кадр нарисует шрифтом.
  if (texts.sub) lines.push({ text: texts.sub, role: "light" });
  if (texts.note) lines.push({ text: texts.note, role: "light" });
  // 10 слов + кнопка: на 1536 px строки со свечением ещё не слипаются (14 — уже да).
  const tokens = sheetTokens(
    lines.filter((l) => l.text.trim()),
    10,
  );
  // Кнопка — последней строкой листа, целиком (плашка с надписью).
  if (texts.cta.trim()) tokens.push({ text: texts.cta.trim().toUpperCase(), role: "button" });
  if (!tokens.length) return [];
  try {
    const res = await apiFetch("/api/generate-text-art", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tokens, style_image: master }),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { pieces?: (ArtPiece & { ok: boolean })[] };
    return (data.pieces ?? []).filter((p) => p.ok);
  } catch {
    return [];
  }
}

const artCache = new Map<string, ArtPiece[]>();

export type LayeredCtx = {
  master: string;
  base: GeneratePayload;
  /** Кэш подложек на эпоху мастера: повтор тайла не тратит генерацию. */
  plates: Map<string, string>;
  epoch: number;
  /** Карточка в Истории: туда сохраняются слои, оттуда берутся готовые. */
  cardId?: string;
  /** Сохранённые в карточке слои (картинки — data:), один запрос на карточку. */
  saved?: () => Promise<SavedLayers | null>;
  /** Перегенерация тайла: подложку рисуем заново, сохранённую не берём (тексты и надписи — берём). */
  freshPlates?: boolean;
  /** Логотип, снятый с мастера (withLogo); null — логотипа нет. */
  logo?: { src: string; box?: LogoLayer["box"]; treat?: LogoLayer["treat"] } | null;
  /** Проверять готовый размер по картинке (OCR: дубли, пропажи, наложения). По умолчанию — да. */
  proof?: boolean;
};

/** Слои, сохранённые в карточке Истории (GET /api/history/[cardId]/layers). */
export type SavedLayers = {
  texts?: BannerTexts;
  accent?: string;
  art?: (ArtPiece & { src: string })[];
  hero?: { src: string; w: number; h: number };
  bg?: Record<string, string>;
  plates?: Record<string, string>;
  logo?: LogoLayer & { src: string };
  /** Разбивка мастера на слои (NB3): статус, мастер GPT и слои. */
  split?: SplitData;
  /** Надписи столбиком для узких небоскрёбов (NB3, в стиле мастера). */
  lettering?: Lettering;
};

type Lettering = { status: "running" | "done" | "failed"; at?: number; text?: string; src?: string; w?: number; h?: number };

/**
 * Логотип мастера отдельно от мастера: знак — из файла (форма или карточка), мастер —
 * с родными пикселями под ним. Дальше всё (тексты, чистая копия, вырезки, подложки)
 * работает с мастером без логотипа, а знак ставится тем же файлом.
 */
const bareCache = new Map<string, Promise<string>>();
async function withLogo(ctx: LayeredCtx): Promise<LayeredCtx> {
  if (ctx.logo !== undefined) return ctx;
  const saved = ctx.base.brand_logo && ctx.base.logo_layer ? null : (await savedOf(ctx))?.logo;
  const src = saved?.src ?? ctx.base.brand_logo ?? "";
  const layer = saved ?? ctx.base.logo_layer ?? null;
  if (!src) return { ...ctx, logo: null };
  let master = ctx.master;
  if (layer) {
    const key = ctxKey(ctx);
    let p = bareCache.get(key);
    if (!p) {
      p = stripLogo(ctx.master, layer);
      bareCache.set(key, p);
    }
    master = await p;
  }
  return {
    ...ctx,
    master,
    base: { ...ctx.base, brand_logo: src, logo_layer: null },
    logo: { src, box: layer?.box, treat: layer?.treat },
  };
}

// Сохранение слоёв в карточку — по очереди: сервер дописывает манифест (чтение → запись),
// параллельные запросы затёрли бы друг друга.
let persistChain: Promise<unknown> = Promise.resolve();
function persist(ctx: LayeredCtx, part: Record<string, unknown>) {
  if (!ctx.cardId) return;
  const id = ctx.cardId;
  persistChain = persistChain
    .then(() => apiFetch(`/api/history/${id}/layers`, { method: "POST", json: part }))
    .catch(() => undefined);
}
const savedOf = (ctx: LayeredCtx) =>
  ctx.saved ? ctx.saved().catch(() => null) : Promise.resolve(null);
const ctxKey = (ctx: LayeredCtx) => `${ctx.epoch}|${ctx.master.length}|${ctx.master.slice(-48)}`;

/** Есть ли среди размеров собираемые слоями. */
export const isLayered = (s: { w: number; h: number }) => layerKind(s.w, s.h) !== null;

const textsCache = new Map<
  string,
  Promise<{ texts: BannerTexts; accent: string; art: ArtPiece[] }>
>();

/** Тексты, акцент и надписи-ассеты мастера — один раз на мастер (лист — генерация). */
function masterArt(ctx: LayeredCtx) {
  const key = ctxKey(ctx);
  let p = textsCache.get(key);
  if (!p) {
    p = (async () => {
      const saved = await savedOf(ctx);
      if (saved?.texts && saved.art?.length)
        return {
          // Карточки, собранные раньше, хранят оффер с повторами.
          texts: withConditions(honest(cleanTexts(saved.texts), ctx.base), ctx.base),
          accent: saved.accent ?? "#f5b324",
          art: saved.art.map(({ src, ...p }) => ({ ...p, src })),
        };
      const [texts, accent] = await Promise.all([
        masterRead(ctx)
          .then((r) => bannerTexts(ctx.base, ctx.master, r))
          .then((t) => withConditions(honest(t, ctx.base), ctx.base)),
        paletteFromImage(ctx.master)
          .then(accentFromPalette)
          .catch(() => "#f5b324"),
      ]);
      let art = artCache.get(key);
      if (!art) {
        art = await textArt(texts, ctx.master);
        // Пустой лист (не разрезался, сбой) не запоминаем — следующая сборка попробует снова.
        if (art.length) {
          artCache.set(key, art);
          persist(ctx, {
            texts,
            accent,
            art: art.map((a) => ({ text: a.text, role: a.role, w: a.w, h: a.h, image: a.src })),
          });
        } else textsCache.delete(key);
      }
      return { texts, accent, art };
    })();
    p.catch(() => textsCache.delete(key));
    textsCache.set(key, p);
  }
  return p;
}

/** Подложка формы — одна генерация на форму и мастер (кэш в ctx.plates). */
async function plateFor(kind: LayerKind, ctx: LayeredCtx): Promise<string> {
  const key = `${ctx.epoch}|plate|${kind}`;
  const cached = ctx.plates.get(key);
  if (cached) return cached;
  const fromCard = ctx.freshPlates ? undefined : (await savedOf(ctx))?.plates?.[kind];
  if (fromCard) {
    ctx.plates.set(key, fromCard);
    return fromCard;
  }
  const p = PLATES[kind];
  const res = await generateImage({
    ...ctx.base,
    aspect_ratio: p.ratio,
    source_image: ctx.master,
    target_w: p.w,
    target_h: p.h,
    plate: PLATE_PARAM[kind],
    // Подложка — без текста и чужих картинок: только мастер.
    ad_texts_enabled: false,
    banner_text_enabled: false,
    button_text_enabled: false,
    bonus_enabled: false,
    brand_logo: "",
    slot_logo: "",
    slot_screenshot: "",
    side_a_logo: "",
    side_b_logo: "",
    reference_image: "",
    master_details: undefined,
    group_id: undefined,
    skip_history_attach: true,
  });
  ctx.plates.set(key, res.image);
  if (res.image.startsWith("data:")) persist(ctx, { plates: { [kind]: res.image } });
  return res.image;
}

/**
 * Лица на подложке — граница текста и кнопки (разметка центовая, без кредитов); помнит карточка.
 * Не ответила — раскладка считает, что герой там, где просили подложку.
 */
const facesCache = new Map<string, Promise<Box01[]>>();
async function plateFaces(form: LayerKind, plate: string, ctx: LayeredCtx, texts: BannerTexts): Promise<Box01[] | undefined> {
  // Полоса режется по левой трети подложки — лица ей не нужны.
  if (form === "strip") return undefined;
  const known = ctx.freshPlates ? undefined : texts.plateHeads?.[form];
  if (known) return known;
  const key = `${plate.length}|${plate.slice(-48)}`;
  let p = facesCache.get(key);
  if (!p) {
    p = apiFetch("/api/read-layout", { method: "POST", json: { image: plate, mode: "heads" } })
      .then(async (r) => {
        if (!r.ok) throw new Error("read-layout");
        return ((await r.json()) as MasterRead).faces.map(b01);
      })
      .then((faces) => {
        // Лица живут в тех же текстах карточки: копим по формам.
        texts.plateHeads = { ...texts.plateHeads, [form]: faces };
        persist(ctx, { texts });
        return faces;
      });
    p.catch(() => facesCache.delete(key));
    facesCache.set(key, p);
  }
  return p.catch(() => undefined);
}

/** Фон без персонажа — горизонтальный или вертикальный, один на ориентацию и мастер. */
async function bgFor(orient: "wide" | "tall", ctx: LayeredCtx): Promise<string> {
  const key = `${ctx.epoch}|bg|${orient}`;
  const cached = ctx.plates.get(key);
  if (cached) return cached;
  const fromCard = (await savedOf(ctx))?.bg?.[orient];
  if (fromCard) {
    ctx.plates.set(key, fromCard);
    return fromCard;
  }
  const p =
    orient === "wide" ? { w: 1536, h: 1024, ratio: "3:2" } : { w: 1024, h: 1536, ratio: "2:3" };
  const res = await generateImage({
    ...ctx.base,
    aspect_ratio: p.ratio,
    source_image: ctx.master,
    target_w: p.w,
    target_h: p.h,
    plate: orient === "wide" ? "bgwide" : "bgtall",
    ad_texts_enabled: false,
    banner_text_enabled: false,
    button_text_enabled: false,
    bonus_enabled: false,
    brand_logo: "",
    slot_logo: "",
    slot_screenshot: "",
    side_a_logo: "",
    side_b_logo: "",
    reference_image: "",
    master_details: undefined,
    group_id: undefined,
    skip_history_attach: true,
  });
  ctx.plates.set(key, res.image);
  if (res.image.startsWith("data:")) persist(ctx, { bg: { [orient]: res.image } });
  return res.image;
}

/** Обрезка прозрачных полей вырезки — раскладке нужна рамка самого персонажа. */
async function trimAlpha(src: string): Promise<{ src: string; w: number; h: number }> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const { data, width: W, height: H } = g.getImageData(0, 0, c.width, c.height);
  let x0 = W,
    y0 = H,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (data[(y * W + x) * 4 + 3] > 12) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) throw new Error("Пустая вырезка");
  const out = document.createElement("canvas");
  out.width = x1 - x0 + 1;
  out.height = y1 - y0 + 1;
  out.getContext("2d")!.drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return { src: out.toDataURL("image/png"), w: out.width, h: out.height };
}

const heroCache = new Map<string, Promise<{ src: string; w: number; h: number }>>();
/** Персонаж мастера на прозрачном фоне — та же поза и кадрирование; один на мастер. */
function heroFor(ctx: LayeredCtx) {
  const key = ctxKey(ctx);
  let p = heroCache.get(key);
  if (!p) {
    p = (async () => {
      const fromCard = (await savedOf(ctx))?.hero;
      if (fromCard) return fromCard;
      const res = await apiFetch("/api/generate-character", {
        method: "POST",
        json: {
          prompt: "The main character / key object of this advertising banner.",
          reference_image: ctx.master,
          keep_pose: true,
        },
      });
      const data = (await res.json()) as { imageUrl?: string; error?: string };
      if (!res.ok || !data.imageUrl) throw new Error(data.error || "Не удалось отделить персонажа");
      const hero = await trimAlpha(data.imageUrl);
      persist(ctx, { hero: { image: hero.src, w: hero.w, h: hero.h } });
      return hero;
    })();
    p.catch(() => heroCache.delete(key));
    heroCache.set(key, p);
  }
  return p;
}

/**
 * Слои GIF: фон без персонажа + персонаж отдельно (код ставит его с учётом текста) +
 * надписи. Персонажа отделить не вышло — подложка формы с персонажем внутри.
 */
export async function gifLayersFor(
  size: { w: number; h: number },
  ctx0: LayeredCtx,
): Promise<LayerSource> {
  const ctx = await withLogo(ctx0);
  const kind = gifKind(size.w, size.h);
  // Сначала дешёвое (фон ≈ 1.6 кр.), потом дорогое (персонаж и надписи — по 23):
  // упадёт фон — дорогие генерации не запускаются и не списываются.
  const bg = await bgFor(size.w >= size.h ? "wide" : "tall", ctx);
  const hero = await heroFor(ctx).catch(() => null);
  if (!hero) return layersFor(size, ctx);
  const { texts, accent, art } = await masterArt(ctx);
  return {
    kind,
    plate: bg,
    opts: {
      texts,
      accent,
      logoSrc: ctx.logo?.src,
      heroSrc: hero.src,
      art: art.filter((p) => p.role !== "button"),
      cta: art.find((p) => p.role === "button") ?? null,
    },
  };
}

/** Чистая копия мастера: та же композиция, персонаж и реквизит — без текста и кнопок. */
async function cleanFor(ratio: string, ctx: LayeredCtx): Promise<string> {
  const key = `${ctx.epoch}|plate|clean`;
  const cached = ctx.plates.get(key);
  if (cached) return cached;
  const fromCard = (await savedOf(ctx))?.plates?.clean;
  if (fromCard) {
    ctx.plates.set(key, fromCard);
    return fromCard;
  }
  const image = await cleanCopy(ctx.master, ctx.base, ratio);
  ctx.plates.set(key, image);
  if (image.startsWith("data:")) persist(ctx, { plates: { clean: image } });
  return image;
}

/** Генерация чистой копии (ластик по мастеру) — одна попытка, без кэша. */
export async function cleanCopy(master: string, base: GeneratePayload, ratio: string): Promise<string> {
  const ctx = { master, base };
  const [rw, rh] = ratio.split(":").map(Number);
  const r = rw && rh ? rw / rh : 1;
  const long = 1536;
  const res = await generateImage({
    ...ctx.base,
    aspect_ratio: ratio,
    source_image: ctx.master,
    target_w: Math.round(r >= 1 ? long : long * r),
    target_h: Math.round(r >= 1 ? long / r : long),
    plate: "clean",
    ad_texts_enabled: false,
    banner_text_enabled: false,
    button_text_enabled: false,
    bonus_enabled: false,
    brand_logo: "",
    slot_logo: "",
    slot_screenshot: "",
    side_a_logo: "",
    side_b_logo: "",
    reference_image: "",
    master_details: undefined,
    group_id: undefined,
    skip_history_attach: true,
  });
  return res.image;
}

/**
 * Где у мастера были надписи и кнопка: сравниваем мастер с его чистой копией на сетке
 * 96×96 — там, где они сильно расходятся, модель стёрла текст. Пятна собираем в рамки;
 * верхняя — заголовок, самая крупная из остальных — оффер, вытянутая низкая под ним —
 * кнопка (её место — по надписи, даже если саму плашку модель не стёрла).
 */
async function textSlots(master: string, plate: string): Promise<TextSlots | null> {
  try {
    const N = 96;
    const px = async (src: string) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = c.height = N;
      const g = c.getContext("2d", { willReadFrequently: true })!;
      g.drawImage(img, 0, 0, N, N);
      return g.getImageData(0, 0, N, N).data;
    };
    const [a, b] = await Promise.all([px(master), px(plate)]);
    return slotsFromPixels(a, b, N);
  } catch {
    return null;
  }
}

const decorCache = new Map<string, Promise<Partial<Record<DecorName, string>>>>();
/**
 * Декор в стиле мастера одним листом (лавровая ветвь, корона, искра) — один на мастер.
 * Хранится в карточке рядом с подложками (plates.laurel / crown / sparkle). Не вышло —
 * пусто, баннер собирается без декора.
 */
function decorFor(ctx: LayeredCtx) {
  const key = ctxKey(ctx);
  let p = decorCache.get(key);
  if (!p) {
    p = (async () => {
      const saved = (await savedOf(ctx))?.plates ?? {};
      if (saved.laurel || saved.crown || saved.sparkle)
        return { laurel: saved.laurel, crown: saved.crown, sparkle: saved.sparkle };
      const res = await apiFetch("/api/generate-text-art", {
        method: "POST",
        json: { kind: "decor", style_image: ctx.master },
      });
      if (!res.ok) return {};
      const data = (await res.json()) as { pieces?: { text: string; src: string; ok: boolean }[] };
      const out: Partial<Record<DecorName, string>> = {};
      for (const pc of data.pieces ?? [])
        if (pc.ok && (pc.text === "laurel" || pc.text === "crown" || pc.text === "sparkle")) out[pc.text] = pc.src;
      if (Object.keys(out).length) persist(ctx, { plates: out });
      return out;
    })();
    p.catch(() => decorCache.delete(key));
    decorCache.set(key, p);
  }
  return p.catch(() => ({}));
}

/** Тексты и акцент мастера без листа надписей (лист — платная генерация, вырезкам не нужен). */
async function masterTexts(ctx: LayeredCtx): Promise<{ texts: BannerTexts; accent: string }> {
  const saved = await savedOf(ctx);
  if (saved?.texts) return { texts: cleanTexts(saved.texts), accent: saved.accent ?? "#f5b324" };
  const [texts, accent] = await Promise.all([
    masterRead(ctx).then((r) => bannerTexts(ctx.base, ctx.master, r)),
    paletteFromImage(ctx.master)
      .then(accentFromPalette)
      .catch(() => "#f5b324"),
  ]);
  return { texts, accent };
}

/**
 * Сам мастер, пересобранный по слоям (раздел «Слои»): подложка — мастер, где под надписями
 * его чистая копия; надписи, лого и кнопка — вырезки из мастера на своих местах (masterCut).
 * Вырезать не вышло — прежний путь: надписи модели по местам надписей мастера.
 */
export async function masterLayers(
  size: { w: number; h: number },
  ratio: string,
  ctx0: LayeredCtx,
): Promise<LayerSource> {
  const ctx = await withLogo(ctx0);
  const [plate, { texts, accent }] = await Promise.all([cleanFor(ratio, ctx), masterTexts(ctx)]);
  // Места: из разметки мастера (сохранена в тексты карточки); нет — по разнице с чистой копией
  // (лица всё равно берём из разметки, если она есть).
  const read = texts.layout ? null : await masterRead(ctx);
  const diff = texts.layout ? null : await textSlots(ctx.master, plate);
  const slots: TextSlots | null =
    texts.layout ?? (diff || read ? { blocks: [], ...(diff ?? {}), faces: read ? read.faces.map(b01) : diff?.faces } : null);
  // Главный путь: надписи, лого и кнопка — вырезки из самого мастера на своих местах
  // (тот же шрифт, то же лого, ничего не съезжает и не дублируется). Не вышло — перенабор.
  const cutBy = (p: string) =>
    cutMaster(ctx.master, p, size.w, size.h, hintsFromSlots(slots), slots?.faces ?? []).catch(() => null);
  const cut = await cutBy(plate);
  const L = ctx.logo;
  if (cut) {
    // Логотип — из файла на своём месте, поверх вырезок.
    if (L?.box && L.treat)
      cut.pieces.push({ ...(await logoPiece(L.src, L.box, L.treat, size.w, size.h)), role: "brand", text: "" });
    return {
      kind: gifKind(size.w, size.h),
      plate: cut.plate,
      opts: {
        texts,
        accent,
        split: true,
        slots,
        pieces: cut.pieces.map(({ box, role }) => ({ box, role })),
        pieceSrc: cut.pieces.map((p) => p.src),
      },
    };
  }
  const [{ art }, decorSrc] = await Promise.all([masterArt(ctx), decorFor(ctx)]);
  return {
    kind: gifKind(size.w, size.h),
    plate,
    opts: {
      texts,
      accent,
      split: true,
      slots,
      decorSrc,
      logoSrc: L?.src,
      logoBox: L?.box,
      art: art.filter((p) => p.role !== "button"),
      cta: art.find((p) => p.role === "button") ?? null,
    },
  };
}

// ── Слои NB3 (/api/split-layers): мастер GPT, разобранный на фон, персонажей, блоки
// надписей и кнопку. Из них — и мастер, который видит пользователь, и все ресайзы:
// без подложек и листа надписей. Нет разбивки (старые карточки, выключено) — прежний путь.

type SplitBox = [number, number, number, number];
export type SplitData = {
  status: "running" | "done" | "failed";
  at?: number;
  w?: number;
  h?: number;
  master?: string;
  layers?: { box: SplitBox; opaque: boolean; src: string }[];
};
type SplitParts = {
  bg: string;
  /** Ширина / высота фона (= мастера). */
  aspect: number;
  hero?: { src: string; w: number; h: number };
  /** Слои надписей (без лого, 18+, кнопки) — сверху вниз; в блоки их собирает splitSource по текстам. */
  lines: { src: string; box: SplitBox; text: string }[];
  /** Размер холста разбивки — для склейки соседних слоёв в один блок. */
  W: number;
  H: number;
  button: ArtPiece | null;
};

const loadImg = (src: string) =>
  new Promise<HTMLImageElement>((ok, fail) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => fail(new Error("Не загрузилась картинка слоя"));
    i.src = src;
  });

/** Готовые разбивки по карточкам: слои карточки в памяти могли быть прочитаны до неё. */
const splitDone = new Map<string, SplitData>();

/** У карточки есть готовая разбивка (или идёт) — все ресайзы собираются из слоёв, без генераций. */
export async function splitReady(cardId?: string, saved?: () => Promise<SavedLayers | null>): Promise<boolean> {
  if (!cardId) return false;
  if (splitDone.has(cardId)) return true;
  const s = saved ? (await saved().catch(() => null))?.split : null;
  return s?.status === "done" || s?.status === "running";
}

/** Разбивка карточки как есть сейчас (без кэша слоёв — для ожидания). */
async function fetchSplit(cardId: string): Promise<SplitData | null> {
  const r = await apiFetch(`/api/history/${cardId}/layers`);
  if (!r.ok) return null;
  const j = (await r.json()) as { layers: { split?: SplitData } | null };
  const s = j.layers?.split ?? null;
  if (s?.status === "done") splitDone.set(cardId, s);
  return s;
}

/**
 * Запустить разбивку мастера и дождаться её. null — выключена на сервере, не вышла
 * или не дождались (12 минут). onWait — пока ждём (для прогресса в интерфейсе).
 */
export async function awaitSplit(
  ctx: LayeredCtx,
  cancelled: () => boolean = () => false,
  onWait?: () => void,
): Promise<SplitData | null> {
  if (!ctx.cardId) return null;
  const id = ctx.cardId;
  let cur = await fetchSplit(id).catch(() => null);
  if (cur?.status === "done") return cur;
  if (!cur || cur.status === "failed") {
    const r = await apiFetch("/api/split-layers", { method: "POST", json: { cardId: id, image: ctx.master } }).catch(() => null);
    if (!r?.ok) return null;
    const s = ((await r.json()) as { status: string }).status;
    if (s === "off") return null;
  }
  onWait?.();
  const until = Date.now() + 12 * 60_000;
  while (Date.now() < until) {
    if (cancelled()) return null;
    await new Promise((res) => setTimeout(res, 8_000));
    cur = await fetchSplit(id).catch(() => cur);
    if (cur?.status === "done") return cur;
    if (cur?.status === "failed") return null;
  }
  return null;
}

// ── Надписи столбиком для узких небоскрёбов (/api/split-layers/lettering): NB3 рисует
// заголовок и оффер в стиле мастера колонкой. Одна генерация на карточку и текст.

/** Узкий небоскрёб: надпись мастера там мельчает до полоски, нужна своя (столбиком). */
export const narrowTower = (s: { w: number; h: number }) => gifKind(s.w, s.h) === "tower" && s.w <= 200;

const letteringRuns = new Map<string, Promise<Lettering | null>>();

/**
 * Запустить надпись столбиком (если ещё нет) и дождаться её, не дольше 8 минут.
 * null — выключено, не вышло или не дождались: тогда небоскрёб — афиша шрифтом.
 */
function awaitLettering(ctx: LayeredCtx, t: { headline: string; offer: string }): Promise<Lettering | null> {
  const id = ctx.cardId;
  if (!id) return Promise.resolve(null);
  const lines = towerLines(t);
  const text = lines.join("\n");
  const key = `${id}|${text}`;
  let p = letteringRuns.get(key);
  if (!p) {
    p = (async () => {
      const read = async () => {
        const r = await apiFetch(`/api/history/${id}/layers`).catch(() => null);
        if (!r?.ok) return null;
        const l = ((await r.json()) as { layers: { lettering?: Lettering } | null }).layers?.lettering ?? null;
        return l?.text === text ? l : null;
      };
      const ready = (l: Lettering | null) => (l?.status === "done" && l.src && l.w && l.h ? l : null);
      let cur = await read();
      if (ready(cur)) return cur;
      if (cur?.status !== "running") {
        const r = await apiFetch("/api/split-layers/lettering", { method: "POST", json: { cardId: id, lines } }).catch(() => null);
        if (!r?.ok) return null;
        const st = ((await r.json()) as { status: string }).status;
        if (st === "off" || st === "failed") return null;
      }
      const until = Date.now() + 8 * 60_000;
      while (Date.now() < until) {
        await new Promise((res) => setTimeout(res, 8_000));
        cur = await read().catch(() => cur);
        if (ready(cur)) return cur;
        if (cur?.status === "failed") return null;
      }
      return null;
    })();
    letteringRuns.set(key, p);
    // Неудача не кэшируется навсегда: следующий прогон спросит сервер заново (он сам не повторит платную).
    p.then((l) => !l && letteringRuns.delete(key));
  }
  return p;
}

/**
 * Строки надписи узкого небоскрёба: короткие, чтобы каждая на всю ширину колонки была крупной.
 * Заголовок — по слову в строке; оффер сжат («50K ₽», «100 FS»): число отдельной строкой,
 * предлог — к следующему числу («ДО 50K ₽»), «+» — к числу («+100 FS»).
 */
export function towerLines(t: { headline: string; offer: string }): string[] {
  const out: string[] = [];
  const head = t.headline.trim().toUpperCase().split(/\s+/).filter(Boolean);
  out.push(...(head.length > 1 ? head : head.length ? [head.join(" ")] : []));
  const unit = /^([€$£₽₴₸₺%]|zł|FS|FB|[KMКМ])$/iu;
  compactOffer(t.offer.trim())
    .toUpperCase()
    .replace(/[.!]+$/u, "")
    .split(/\s\+\s/)
    .forEach((part, pi) => {
      let pre = pi ? "+" : "";
      let cur = "";
      for (const tok of part.split(/\s+/).filter(Boolean)) {
        if (/\d/.test(tok)) {
          if (cur) out.push(cur);
          cur = pre === "+" ? `+${tok.replace(/^\+/, "")}` : pre ? `${pre} ${tok}` : tok;
          pre = "";
        } else if (cur && unit.test(tok)) cur += ` ${tok}`;
        else if (tok.length <= 3 && !cur) pre = pre ? `${pre} ${tok}` : tok;
        else if (tok.length <= 3) {
          out.push(cur);
          cur = "";
          pre = tok;
        } else {
          if (cur) out.push(cur);
          cur = "";
          out.push(pre ? `${pre} ${tok}` : tok);
          pre = "";
        }
      }
      if (cur) out.push(cur);
      else if (pre) out.push(pre);
    });
  return out;
}

/** Тексты узкого небоскрёба: заголовок отдельно, без точки в конце оффера. */
function narrowTexts(t1: BannerTexts): BannerTexts {
  const t2 = headFromOffer(t1);
  return { ...t2, offer: t2.offer.replace(/[.!\s]+$/u, ""), layout: undefined };
}

/** Начать надпись столбиком заранее (пакет с небоскрёбами): пока собираются другие размеры. */
export async function startLettering(ctx0: LayeredCtx): Promise<void> {
  const ctx = await withLogo(ctx0);
  const known = (ctx.cardId && splitDone.get(ctx.cardId)) || (await savedOf(ctx))?.split;
  if (known?.status !== "done" || !known.master) return;
  const { texts } = await masterTexts({ ...ctx, master: known.master });
  const t = narrowTexts(withConditions(honest(texts, ctx.base), ctx.base));
  void awaitLettering(ctx, t);
}

/** Слой целиком на холсте разбивки: картинка + рамка в пикселях холста W×H. */
async function layerCanvas(l: { src: string; box: SplitBox }, W: number, H: number) {
  const img = await loadImg(l.src);
  return { img, x: l.box[0] * W, y: l.box[1] * H, w: l.box[2] * W, h: l.box[3] * H };
}

/** Слой на сером поле, не крупнее 768 px — для чтения разметки (прозрачность модель видит плохо). */
async function onGray(src: string): Promise<string> {
  const img = await loadImg(src);
  const k = Math.min(1, 768 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.naturalWidth * k));
  c.height = Math.max(1, Math.round(img.naturalHeight * k));
  const g = c.getContext("2d")!;
  g.fillStyle = "#808080";
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.9);
}

/**
 * Кнопка — пиксели мастера GPT (его надпись и цвет). NB3 ставит кнопку не на то место, поэтому
 * ищем её на мастере: цвет плашки — из слоя NB3, зона — вокруг надписи кнопки по разметке мастера.
 * Не нашли — кнопка слоя NB3 как есть.
 */
async function buttonFrom(
  master: HTMLImageElement,
  layer: { src: string; box: SplitBox },
  label: SplitBox | null,
  text: string,
): Promise<ArtPiece | null> {
  const nb3 = await loadImg(layer.src);
  const asIs = (): ArtPiece => ({ text, role: "button", src: layer.src, w: nb3.naturalWidth, h: nb3.naturalHeight });
  // Цвет плашки: средний по насыщенным непрозрачным пикселям слоя (без белых букв).
  const lc = document.createElement("canvas");
  lc.width = nb3.naturalWidth;
  lc.height = nb3.naturalHeight;
  const lg = lc.getContext("2d", { willReadFrequently: true })!;
  lg.drawImage(nb3, 0, 0);
  const ld = lg.getImageData(0, 0, lc.width, lc.height).data;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < ld.length; i += 16)
    if (ld[i + 3] > 200 && Math.max(ld[i], ld[i + 1], ld[i + 2]) - Math.min(ld[i], ld[i + 1], ld[i + 2]) > 40) {
      r += ld[i];
      g += ld[i + 1];
      b += ld[i + 2];
      n++;
    }
  if (!n) return asIs();
  [r, g, b] = [r / n, g / n, b / n];
  const mw = master.naturalWidth;
  const mh = master.naturalHeight;
  const z = label ?? layer.box;
  const zx = Math.max(0, Math.round((z[0] - z[2] * 0.6) * mw));
  const zy = Math.max(0, Math.round((z[1] - z[3] * 1.5) * mh));
  const zw = Math.min(mw - zx, Math.round(z[2] * 2.2 * mw));
  const zh = Math.min(mh - zy, Math.round(z[3] * 4 * mh));
  if (zw < 8 || zh < 8) return asIs();
  const mc = document.createElement("canvas");
  mc.width = zw;
  mc.height = zh;
  const mg = mc.getContext("2d", { willReadFrequently: true })!;
  mg.drawImage(master, zx, zy, zw, zh, 0, 0, zw, zh);
  const md = mg.getImageData(0, 0, zw, zh).data;
  const col = new Array(zw).fill(0);
  const row = new Array(zh).fill(0);
  for (let y = 0; y < zh; y++)
    for (let x = 0; x < zw; x++) {
      const i = (y * zw + x) * 4;
      if (Math.abs(md[i] - r) + Math.abs(md[i + 1] - g) + Math.abs(md[i + 2] - b) < 110) {
        col[x]++;
        row[y]++;
      }
    }
  const span = (a: number[], min: number) => {
    const s0 = a.findIndex((v) => v > min);
    const e0 = a.length - 1 - [...a].reverse().findIndex((v) => v > min);
    return s0 < 0 ? null : [s0, e0];
  };
  const xs = span(col, Math.max(...row) * 0.35);
  const ys = span(row, Math.max(...col) * 0.35);
  if (!xs || !ys) return asIs();
  const w = xs[1] - xs[0] + 1;
  const h = ys[1] - ys[0] + 1;
  // Плашка должна быть не меньше надписи и кнопкой по форме (шире, чем высота).
  if (w < 16 || h < 8 || w < h * 1.5 || (label && w < label[2] * mw * 0.9)) return asIs();
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const cg = c.getContext("2d")!;
  const rad = Math.round(h * 0.32);
  cg.beginPath();
  cg.roundRect(0, 0, w, h, rad);
  cg.clip();
  cg.drawImage(master, zx + xs[0], zy + ys[0], w, h, 0, 0, w, h);
  return { text, role: "button", src: c.toDataURL("image/png"), w, h };
}

const partsCache = new Map<string, Promise<SplitParts | null>>();

/** Роли слоёв по разметке мастера GPT: фон, персонажи (одной картинкой), блоки надписей, кнопка. */
function splitParts(split: SplitData, ctx: LayeredCtx): Promise<SplitParts | null> {
  const key = `${ctx.cardId}|${split.at}`;
  let p = partsCache.get(key);
  if (!p) {
    p = (async () => {
      const layers = split.layers ?? [];
      const opaque = layers.filter((l) => l.opaque);
      // Два непрозрачных подряд — первый готовый баннер, второй чистый фон.
      const bgLayer = opaque.length > 1 ? opaque[1] : opaque[0];
      if (!bgLayer || !split.master) return null;
      const read = await apiFetch("/api/read-layout", { method: "POST", json: { image: split.master } })
        .then((r) => (r.ok ? (r.json() as Promise<MasterRead>) : null))
        .catch(() => null);
      if (!read) return null;
      const bgImg = await loadImg(bgLayer.src);
      const W = bgImg.naturalWidth;
      const H = bgImg.naturalHeight;
      const objects: { src: string; box: SplitBox }[] = [];
      let button: { src: string; box: SplitBox; text: string } | null = null;
      // NB3 рисует элементы не на тех местах и не того размера, что в мастере, — роль слоя
      // узнаём по его содержимому: каждый слой читаем отдельно (разметка, центы).
      const reads = await Promise.all(
        layers.map(async (l) =>
          l.opaque
            ? null
            : apiFetch("/api/read-layout", { method: "POST", json: { image: await onGray(l.src) } })
                .then((r) => (r.ok ? (r.json() as Promise<MasterRead>) : null))
                .catch(() => null),
        ),
      );
      const lines: SplitParts["lines"] = [];
      layers.forEach((l, i) => {
        if (l.opaque) return;
        const area = l.box[2] * l.box[3];
        const texts = (reads[i]?.texts ?? []).filter((t) => t.text.trim() && t.role !== "other");
        // Доля слоя под надписями: у персонажа с надписью на майке она мала.
        const cover = texts.reduce((s, t) => s + t.box[2] * t.box[3], 0);
        if (texts.length && cover >= 0.15) {
          const main = [...texts].sort((x, y) => y.box[2] * y.box[3] - x.box[2] * x.box[3])[0];
          const text = [...texts]
            .sort((x, y) => x.box[1] - y.box[1] || x.box[0] - y.box[0])
            .map((t) => t.text)
            .join(" ");
          if (main.role === "button") {
            if (!button) button = { src: l.src, box: l.box, text };
          } else if (main.role !== "legal") lines.push({ src: l.src, box: l.box, text });
          // 18+ и юр. строка — наши; лого и прочие надписи отсеет сверка с текстами.
          return;
        }
        // Искры, блики, мелочь — не персонажи.
        if (area >= 0.003) objects.push(l);
      });
      lines.sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0]);
      // Персонажи и предметы (пара игроков, VS) — одной картинкой, как стояли в мастере.
      let hero: SplitParts["hero"];
      if (objects.length) {
        const x0 = Math.min(...objects.map((o) => o.box[0]));
        const y0 = Math.min(...objects.map((o) => o.box[1]));
        const x1 = Math.max(...objects.map((o) => o.box[0] + o.box[2]));
        const y1 = Math.max(...objects.map((o) => o.box[1] + o.box[3]));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round((x1 - x0) * W));
        c.height = Math.max(1, Math.round((y1 - y0) * H));
        const g = c.getContext("2d")!;
        for (const o of objects) {
          const L = await layerCanvas(o, W, H);
          g.drawImage(L.img, L.x - x0 * W, L.y - y0 * H, L.w, L.h);
        }
        hero = { src: c.toDataURL("image/png"), w: c.width, h: c.height };
        persist(ctx, { hero: { image: hero.src, w: hero.w, h: hero.h } });
      }
      const masterImg = await loadImg(split.master);
      const btn = button as { src: string; box: SplitBox; text: string } | null;
      return {
        bg: bgLayer.src,
        aspect: W / H,
        hero,
        lines,
        W,
        H,
        button: btn
          ? await buttonFrom(
              masterImg,
              btn,
              read.texts.find((t) => t.role === "button")?.box ?? null,
              btn.text || ctx.base.button_text || "",
            ).catch(() => null)
          : null,
      };
    })();
    p.catch(() => partsCache.delete(key));
    partsCache.set(key, p);
  }
  return p.catch(() => null);
}

/** Фон формы из фона разбивки — кадр нужной пропорции; центр по высоте чуть выше середины. */
async function splitPlate(form: LayerKind, sp: SplitParts, ctx: LayeredCtx): Promise<string> {
  const P = PLATES[form];
  const want = P.w / P.h;
  // Кадр обрезает больше чем ~60% фона — фон этой формы дорисовываем (одна генерация на ориентацию).
  const keep = Math.min(want / sp.aspect, sp.aspect / want);
  const src = keep < 0.4 ? await bgFor(want >= 1 ? "wide" : "tall", ctx).catch(() => sp.bg) : sp.bg;
  const img = await loadImg(src);
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const s = Math.min(iw / P.w, ih / P.h);
  const cw = P.w * s;
  const ch = P.h * s;
  const cy = form === "strip" ? 0.42 : form === "landscape" ? 0.45 : 0.5;
  const top = Math.max(0, Math.min(ih - ch, ih * cy - ch / 2));
  const c = document.createElement("canvas");
  c.width = P.w;
  c.height = P.h;
  c.getContext("2d")!.drawImage(img, (iw - cw) / 2, top, cw, ch, 0, 0, P.w, P.h);
  return c.toDataURL("image/jpeg", 0.9);
}

/** Похожесть строк (буквы и цифры, без регистра) 0..1 — по расстоянию Левенштейна. */
function similar(a: string, b: string): number {
  const n = (x: string) => x.toUpperCase().replace(/[^\p{L}\d]/gu, "");
  const x = n(a);
  const y = n(b);
  if (!x.length || !y.length) return 0;
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++)
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    prev = cur;
  }
  return 1 - prev[y.length] / Math.max(x.length, y.length);
}

/** Соседние слои надписей одной картинкой — как стояли на холсте разбивки. */
const runCache = new Map<string, Promise<{ src: string; w: number; h: number }>>();
function joinLines(run: SplitParts["lines"], W: number, H: number) {
  const key = run.map((l) => l.src.length + ":" + l.src.slice(-24)).join("|");
  let p = runCache.get(key);
  if (!p) {
    p = (async () => {
      if (run.length === 1) {
        const i = await loadImg(run[0].src);
        return { src: run[0].src, w: i.naturalWidth, h: i.naturalHeight };
      }
      const x0 = Math.min(...run.map((l) => l.box[0]));
      const y0 = Math.min(...run.map((l) => l.box[1]));
      const x1 = Math.max(...run.map((l) => l.box[0] + l.box[2]));
      const y1 = Math.max(...run.map((l) => l.box[1] + l.box[3]));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round((x1 - x0) * W));
      c.height = Math.max(1, Math.round((y1 - y0) * H));
      const g = c.getContext("2d")!;
      for (const l of run) {
        const L = await layerCanvas(l, W, H);
        g.drawImage(L.img, L.x - x0 * W, L.y - y0 * H, L.w, L.h);
      }
      return { src: c.toDataURL("image/png"), w: c.width, h: c.height };
    })();
    runCache.set(key, p);
  }
  return p;
}

/**
 * Те же строки столбиком: каждая — на всю ширину самой широкой (мелкие подтягиваем не больше
 * чем в 1,6 раза), по центру. Для узких колонок (небоскрёбы, портреты): широкий блок там
 * мельчал до полосы сверху, а под ним оставалась пустота до героя.
 */
const stackCache = new Map<string, Promise<{ src: string; w: number; h: number }>>();
function stackLines(run: SplitParts["lines"], W: number, H: number) {
  const key = run.map((l) => l.src.length + ":" + l.src.slice(-24)).join("|");
  let p = stackCache.get(key);
  if (!p) {
    p = (async () => {
      const L = await Promise.all(run.map((l) => layerCanvas(l, W, H)));
      const cw = Math.max(...L.map((l) => l.w));
      const k = L.map((l) => Math.min(cw / l.w, 1.6));
      const gap = Math.round(cw * 0.02);
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(cw));
      c.height = Math.max(1, Math.round(L.reduce((a, l, i) => a + l.h * k[i], 0) + gap * (L.length - 1)));
      const g = c.getContext("2d")!;
      let y = 0;
      L.forEach((l, i) => {
        const lw = l.w * k[i], lh = l.h * k[i];
        g.drawImage(l.img, (cw - lw) / 2, y, lw, lh);
        y += lh + gap;
      });
      return { src: c.toDataURL("image/png"), w: c.width, h: c.height };
    })();
    stackCache.set(key, p);
  }
  return p;
}

/** Блок из подряд идущих слоёв: как стояли и (если строк несколько) столбиком. */
async function blockVariants(run: SplitParts["lines"], W: number, H: number) {
  const vs = [await joinLines(run, W, H)];
  if (run.length > 1) vs.push(await stackLines(run, W, H));
  return vs;
}

/**
 * Блоки заголовка и оффера из слоёв надписей. NB3 режет надпись как хочет («Приветственный
 * бонус» | «200%» | «до 50 000 ₽…»), а модель читает её с опечатками («матчу», «€»). Поэтому
 * ищем подряд идущие слои, чей текст похож на заголовок целиком и на начало оффера (хвост —
 * условия, шрифтом), склеиваем их в блок и даём ему слова баннера: движок ставит блок вместо
 * строк только при точном совпадении слов. Цифры должны совпасть.
 */
async function blocksFromLines(sp: SplitParts, t: BannerTexts): Promise<{ blocks: ArtBlock[]; covered: string }> {
  const L = sp.lines;
  const digits = (x: string) => x.replace(/\D/g, "");
  const runs: { a: number; b: number; text: string }[] = [];
  for (let a = 0; a < L.length; a++)
    for (let b = a; b < Math.min(L.length, a + 4); b++)
      runs.push({ a, b, text: L.slice(a, b + 1).map((l) => l.text).join(" ") });
  const head = t.headline?.trim()
    ? runs
        .map((r) => ({ ...r, c: t.headline.trim(), s: similar(r.text, t.headline) }))
        .filter((r) => r.s >= 0.6 && (!digits(r.text) || digits(r.text) === digits(r.c)))
        .sort((x, y) => y.s - x.s)[0]
    : undefined;
  const words = (t.offer ?? "").trim().split(/\s+/).filter(Boolean);
  const offer = runs
    .filter((r) => !head || r.b < head.a || r.a > head.b)
    .flatMap((r) => {
      const n = r.text.trim().split(/\s+/).length;
      return [n, n - 1, n + 1]
        .filter((k) => k >= 1 && k <= words.length)
        .map((k) => ({ ...r, c: words.slice(0, k).join(" "), k }))
        .filter((x) => !digits(x.text) || digits(x.text) === digits(x.c))
        .map((x) => ({ ...x, s: similar(x.text, x.c) }));
    })
    .filter((x) => x.s >= 0.6)
    // Длиннее (больше оффера блоком) и похожее — лучше.
    .sort((x, y) => y.k - x.k || y.s - x.s)[0];
  const out: ArtBlock[] = [];
  const covered = [head?.text, head?.c, offer?.text, offer?.c].filter(Boolean).join(" ");
  if (head) out.push({ text: head.c, role: "headline", variants: await blockVariants(L.slice(head.a, head.b + 1), sp.W, sp.H) });
  if (offer) out.push({ text: offer.c, role: "offer", variants: await blockVariants(L.slice(offer.a, offer.b + 1), sp.W, sp.H) });
  return { blocks: out, covered };
}

/** Доп-строки, которые уже нарисованы внутри блоков («+100 фриспинов» в блоке оффера), — убрать. */
function withoutCovered(t: BannerTexts, covered: string): BannerTexts {
  if (!covered) return t;
  const ws = (x: string) => x.toUpperCase().match(/[\p{L}\d]+/gu) ?? [];
  const have = new Set(ws(covered));
  const dup = (x?: string) => {
    const w = ws(x ?? "");
    return w.length > 0 && w.filter((v) => have.has(v)).length >= w.length * 0.6;
  };
  return {
    ...t,
    sub: dup(t.sub) ? "" : t.sub,
    tagline: dup(t.tagline) ? undefined : t.tagline,
    row: t.row?.filter((x) => !dup(x)),
  };
}

/** Слои размера из разбивки; null — разбивки у карточки нет. Ждёт, если разбивка ещё идёт. */
async function splitSource(size: { w: number; h: number }, ctx: LayeredCtx, plate?: string): Promise<LayerSource | null> {
  const known = (ctx.cardId && splitDone.get(ctx.cardId)) || (await savedOf(ctx))?.split;
  if (!known) return null;
  const split = known.status === "done" ? known : known.status === "running" ? await awaitSplit(ctx) : null;
  if (!split) return null;
  const sp = await splitParts(split, ctx);
  if (!sp) return null;
  const kind = gifKind(size.w, size.h);
  // Тексты — с мастера GPT, который разбит на слои: на экране уже наша пересборка, и читать
  // её — значит повторять за движком его же перенос («+100 ФРИСПИНОВ» вместо «и 100 фриспинов»).
  const { texts: t0, accent } = await masterTexts(split.master ? { ...ctx, master: split.master } : ctx);
  const t1 = withConditions(honest(t0, ctx.base), ctx.base);
  // Узкий небоскрёб (120×600, 160×600): надпись-картинка там не крупнее ширины колонки и
  // мельчает до полоски сверху. Шрифтом движок ставит оффер афишей — числа крупно, слова
  // строками, по центру зоны над героем (правило с прода) — поэтому здесь блоков нет.
  const narrow = narrowTower(size);
  // Надпись столбиком от NB3 (в стиле мастера) — заголовок и оффер одним блоком; нет — афиша шрифтом.
  const nt = narrow ? narrowTexts(t1) : null;
  const lt = nt ? await awaitLettering(ctx, nt) : null;
  if (nt && lt?.src && lt.w && lt.h)
    return {
      kind,
      plate: plate ?? (await splitPlate(plateForm(kind), sp, ctx)),
      opts: {
        texts: { ...nt, headline: "" },
        accent,
        logoSrc: ctx.logo?.src,
        heroSrc: sp.hero?.src,
        blocks: [{ text: nt.offer, role: "offer", variants: [{ src: lt.src, w: lt.w, h: lt.h }] }],
        art: [],
        cta: sp.button,
      },
    };
  const { blocks, covered } = narrow ? { blocks: [], covered: "" } : await blocksFromLines(sp, t1);
  // Разметку мастера (где стоял оффер в квадрате) небоскрёбу не переносим: оффер ужимался до её доли ширины.
  const texts = nt ?? withoutCovered(t1, covered);
  return {
    kind,
    plate: plate ?? (await splitPlate(plateForm(kind), sp, ctx)),
    opts: {
      texts,
      accent,
      logoSrc: ctx.logo?.src,
      heroSrc: sp.hero?.src,
      blocks,
      art: [],
      cta: sp.button,
    },
  };
}

/**
 * Мастер из слоев: разбивка мастера GPT → тот же движок, что ресайзы, в размере мастера.
 * Его и видит пользователь (сырой мастер GPT не показываем — ресайзы с ним не совпали бы).
 * Мастер уходит в карточку вместо мастера GPT. null — разбивки нет: показываем мастер GPT.
 */
export async function layeredMaster(
  ctx0: LayeredCtx,
  cancelled: () => boolean = () => false,
  onWait?: () => void,
): Promise<string | null> {
  const ctx = await withLogo(ctx0);
  const split = await awaitSplit(ctx, cancelled, onWait);
  if (!split || cancelled()) return null;
  const sp = await splitParts(split, ctx);
  if (!sp) return null;
  const m = await loadImg(ctx0.master);
  const size = { w: m.naturalWidth, h: m.naturalHeight };
  // Фон мастера — фон разбивки целиком (пропорции те же).
  const src = await splitSource(size, ctx, sp.bg);
  if (!src) return null;
  const url = await renderBanner(size.w, size.h, src.kind, src.plate, src.opts);
  await apiFetch("/api/split-layers", { method: "PUT", json: { cardId: ctx.cardId, image: url } }).catch(() => null);
  return url;
}

/**
 * Слои баннера размера w×h: подложка его формы + тексты и надписи мастера.
 * GIF любого размера собирается из них (статика — только у тонких форматов).
 */
export async function layersFor(
  size: { w: number; h: number },
  ctx0: LayeredCtx,
): Promise<LayerSource> {
  const ctx = await withLogo(ctx0);
  // Есть разбивка мастера на слои — всё из неё: без подложек и листа надписей.
  const fromSplit = await splitSource(size, ctx).catch((e) => {
    console.warn("[layersFor] разбивка не подошла — старый путь", e);
    return null;
  });
  if (fromSplit) return fromSplit;
  const kind = gifKind(size.w, size.h);
  const form = plateForm(kind);
  const [{ texts, accent, art }, plate] = await Promise.all([masterArt(ctx), plateFor(form, ctx)]);
  const faces = await plateFaces(form, plate, ctx, texts);
  return {
    kind,
    plate,
    opts: {
      texts,
      accent,
      plateFaces: faces,
      logoSrc: ctx.logo?.src,
      art: art.filter((p) => p.role !== "button"),
      cta: art.find((p) => p.role === "button") ?? null,
    },
  };
}

/**
 * Заголовок, прочитанный в начало оффера («Приветственный бонус 200% до …» при пустом заголовке),
 * — обратно в заголовок: иначе афиша ставит его строкой слов оффера, и все слова оффера
 * мельчают под эту самую длинную строку. Два слова и больше до первого числа.
 */
function headFromOffer(t: BannerTexts): BannerTexts {
  if (t.headline.trim()) return t;
  const m = /^([^\d+%]+?)\s+(?=[+\d])/u.exec(t.offer.trim());
  if (!m || m[1].trim().split(/\s+/).length < 2) return t;
  return { ...t, headline: m[1].trim(), offer: t.offer.trim().slice(m[0].length) };
}

/** Картинка для проверки: не крупнее 768 px, JPEG — модели хватает, запрос дешевле. */
async function forProof(src: string): Promise<string> {
  const img = await loadImg(src);
  const k = Math.min(1, 768 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.naturalWidth * k));
  c.height = Math.max(1, Math.round(img.naturalHeight * k));
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85);
}

/** Числа строки: «50 000» и «50K» — одно и то же 50000; «18+» не считаем. */
function numbersOf(t: string): string[] {
  return (t.replace(/(\d)[\s\u00a0](?=\d{3}\b)/g, "$1").match(/\d+(?:[.,]\d+)?\s?[KkКк]?/g) ?? [])
    .map((n) => n.replace(/\s/g, "").replace(",", "."))
    .map((n) => (/[KkКк]$/.test(n) ? String(Math.round(parseFloat(n) * 1000)) : n))
    .filter((n) => n !== "18");
}

/**
 * Проверка готового размера по картинке (работает и на проде): модель переписывает все строки
 * баннера, а сверяем мы — число встречается чаще, чем в текстах баннера (дубль «100 фриспинов»),
 * одна строка повторяет другую, пропало число оффера; плюс наложения и обрезка, которые видит
 * модель. Пусто — всё в порядке или проверка недоступна (её отказ не мешает выдаче).
 */
export async function proofBanner(src: string, t: BannerTexts): Promise<string[]> {
  const r = await apiFetch("/api/read-layout", {
    method: "POST",
    body: JSON.stringify({ image: await forProof(src), mode: "proof" }),
  }).catch(() => null);
  if (!r?.ok) return [];
  const j = (await r.json().catch(() => null)) as { lines?: string[]; overlap?: boolean; clipped?: boolean } | null;
  if (!j?.lines) return [];
  const issues: string[] = [];
  const count = (xs: string[]) => xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>());
  const want = count([t.headline, t.offer, t.cta, t.sub ?? "", t.tagline ?? "", ...(t.row ?? [])].flatMap(numbersOf));
  const got = count(j.lines.flatMap(numbersOf));
  for (const [n, k] of got) if (k > Math.max(1, want.get(n) ?? 0)) issues.push(`«${n}» ${k} раза`);
  for (const n of new Set(numbersOf(t.offer))) if (n.replace(/\D/g, "").length >= 2 && !got.has(n)) issues.push(`нет «${n}»`);
  const norm = (x: string) => x.toUpperCase().replace(/[^\p{L}\d]/gu, "");
  const seen = new Set<string>();
  for (const l of j.lines) {
    const k = norm(l);
    if (k.length >= 6 && seen.has(k)) issues.push(`строка «${l}» дважды`);
    seen.add(k);
  }
  if (j.overlap) issues.push("надписи наложились");
  if (j.clipped) issues.push("текст обрезан");
  return [...new Set(issues)];
}

/** Собирает все тонкие размеры; onTile — по готовности каждого. */
export async function runLayered(
  sizes: { w: number; h: number }[],
  ctx: LayeredCtx,
  onTile: (
    s: { w: number; h: number },
    r: { dataUrl: string; layers: LayerSource; warning?: string } | { error: string },
  ) => void,
  cancelled: () => boolean,
): Promise<void> {
  // Проверки по картинке идут параллельно со сборкой следующих размеров.
  const checks: Promise<void>[] = [];
  if (sizes.some(narrowTower)) {
    await startLettering(ctx).catch(() => undefined);
    sizes = [...sizes.filter((s) => !narrowTower(s)), ...sizes.filter(narrowTower)];
  }
  // Подложка формы кэшируется: первая плитка формы её генерирует, остальные берут готовую.
  // Ошибка подложки — у всех плиток этой формы (повторно не пробуем в этом прогоне).
  const failed = new Map<LayerKind, string>();
  for (const s of sizes) {
    if (cancelled()) return;
    const kind = gifKind(s.w, s.h);
    const fail = failed.get(kind);
    if (fail) {
      onTile(s, { error: fail });
      continue;
    }
    let layers: LayerSource;
    try {
      layers = await layersFor(s, ctx);
    } catch (e) {
      const error = e instanceof Error ? e.message : "Не удалось сгенерировать подложку";
      failed.set(kind, error);
      onTile(s, { error });
      continue;
    }
    let dataUrl: string;
    try {
      dataUrl = await renderBanner(s.w, s.h, layers.kind, layers.plate, layers.opts);
    } catch (e) {
      onTile(s, { error: e instanceof Error ? e.message : "Не удалось собрать баннер" });
      continue;
    }
    // Слои остаются у тайла — из них GIF собирает анимацию по элементам.
    if (ctx.proof === false) {
      onTile(s, { dataUrl, layers });
      continue;
    }
    const L = layers;
    checks.push(
      (async () => {
        let best = { dataUrl, layers: L, issues: await proofBanner(dataUrl, L.opts.texts) };
        // Есть замечания и были рисованные блоки — запасная сборка шрифтом, берём лучшую.
        if (best.issues.length && L.opts.blocks?.length) {
          const alt = { ...L, opts: { ...L.opts, blocks: [] } };
          const altUrl = await renderBanner(s.w, s.h, alt.kind, alt.plate, alt.opts).catch(() => null);
          if (altUrl) {
            const altIssues = await proofBanner(altUrl, alt.opts.texts);
            if (altIssues.length < best.issues.length) best = { dataUrl: altUrl, layers: alt, issues: altIssues };
          }
        }
        if (best.issues.length) console.warn(`[proof] ${s.w}x${s.h}: ${best.issues.join("; ")}`);
        onTile(s, { dataUrl: best.dataUrl, layers: best.layers, warning: best.issues.join("; ") || undefined });
      })().catch(() => onTile(s, { dataUrl, layers: L })),
    );
  }
  await Promise.all(checks);
}
