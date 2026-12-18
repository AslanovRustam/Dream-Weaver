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
  renderChecked,
  type ArtBlock,
  type BannerTexts,
  type Box01,
  type DecorName,
  type TextSlots,
  type LayerKind,
  type LayerSource,
} from "./bannerLayers";
import type { FormLayers } from "./landingForms";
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
    p = readLayout(ctx.master);
    readCache.set(key, p);
    // Неудачу не запоминаем: следующий размер прочитает снова.
    void p.then((r) => { if (!r) readCache.delete(key); });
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
/**
 * Заголовок без оффера: модель читает с мастера заголовок вместе с оффером («100% на депозит
 * до 5 000 000 + 50 FS»). В GIF заголовок стоит, а оффер выезжает шагами — оффер был бы дважды.
 * Оффер внутри заголовка отрезаем: остаётся начало («100% на депозит»), нет начала — заголовка нет.
 */
export function headWithoutOffer<T extends { headline: string; offer: string }>(t: T): T {
  const head = t.headline.trim();
  const offer = t.offer.trim();
  if (!head || !offer) return t;
  const want = numbersOf(offer).filter((n) => n.replace(/\D/g, "").length >= 2);
  if (!want.length) return t;
  const got = new Set(numbersOf(head));
  // Условия из брифа (вейджер, срок) дописаны к офферу и в заголовке их нет — хватает
  // главного числа и большинства остальных.
  if (!got.has(want[0]) || want.filter((n) => got.has(n)).length * 2 < want.length) return t;
  // Откуда в заголовке начинается оффер: с самого оффера, иначе с его первого числа.
  // Сравниваем без разницы в пробелах и апострофах: с мастера «5 000 000» приходит
  // с неразрывными пробелами и «so‘mgacha», в оффере — обычные. Замены символ в символ —
  // позиции совпадают с исходным заголовком.
  const norm = (x: string) => x.toLowerCase().replace(/[\s\u00a0\u202f]/gu, " ").replace(/[‘’ʼ`´]/gu, "'");
  const low = norm(head);
  let at = low.indexOf(norm(offer));
  if (at < 0) {
    const first = /\d[\d\s\u00a0\u202f.,]*\d|\d/u.exec(norm(offer))?.[0].trim() ?? "";
    at = first ? low.indexOf(first) : -1;
  }
  if (at < 0) return t;
  const rest = head.slice(0, at).replace(/[\s,;:–—-]+$/u, "").trim();
  return { ...t, headline: /[\p{L}\d]{2,}/u.test(rest) ? rest : "" };
}

export async function gifLayersFor(
  size: { w: number; h: number },
  ctx0: LayeredCtx,
): Promise<LayerSource> {
  const L = await gifLayersRaw(size, ctx0);
  return { ...L, opts: { ...L.opts, texts: headWithoutOffer(L.opts.texts) } };
}

async function gifLayersRaw(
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
        ...(L?.box && L.treat ? { logoPiece: cut.pieces.length - 1 } : {}),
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
  /** k — высота самой низкой строки надписи в слое к высоте слоя (по OCR; слой в две строки ≈ 0,45). */
  lines: { src: string; box: SplitBox; text: string; k?: number }[];
  /** Все слои поверх фона по порядку, как стояли у NB3 (без бренда), — мастер своей пропорции. */
  asIs: { src: string; box: SplitBox; role: string; anchored?: boolean; mbox?: number[]; nb?: SplitBox; crop?: boolean }[];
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

/**
 * Слой надписи в несколько строк → по слою на строку. Строки — полосы непрозрачных рядов,
 * разделённые прозрачным промежутком (мелкие промежутки внутри строки — точки «Й», «Ё» —
 * не в счёт); каждая полоса не ниже четверти самой высокой. Текст делится по словам
 * пропорционально длине строк. Одна строка — слой как был.
 */
async function splitRows(l: { src: string; box: SplitBox; text: string }): Promise<{ src: string; box: SplitBox; text: string }[]> {
  const img = await loadImg(l.src);
  const W = img.naturalWidth, H = img.naturalHeight;
  if (W < 8 || H < 16) return [l];
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, W, H).data;
  const ink = new Array<number>(H).fill(0);
  for (let y = 0; y < H; y++) {
    let n = 0;
    for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 60) n++;
    ink[y] = n;
  }
  const on = ink.map((n) => n > W * 0.004);
  let bands: [number, number][] = [];
  for (let y = 0; y < H; y++) {
    if (!on[y]) continue;
    const y0 = y;
    while (y < H && on[y]) y++;
    bands.push([y0, y]);
  }
  // Промежутки меньше 6% высоты — внутри строки: склеиваем.
  bands = bands.reduce<[number, number][]>((a, b) => {
    const last = a[a.length - 1];
    if (last && b[0] - last[1] < H * 0.06) last[1] = b[1];
    else a.push([...b]);
    return a;
  }, []);
  const tall = Math.max(...bands.map((b) => b[1] - b[0]));
  bands = bands.filter((b) => b[1] - b[0] >= tall * 0.25);
  if (bands.length < 2) return [l];
  const parts = bands.map(([y0, y1]) => {
    let x0 = W, x1 = -1;
    for (let y = y0; y < y1; y++)
      for (let x = 0; x < W; x++)
        if (d[(y * W + x) * 4 + 3] > 60) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
        }
    const m = 3;
    const ya = Math.max(0, y0 - m), yb = Math.min(H, y1 + m), xa = Math.max(0, x0 - m), xb = Math.min(W, x1 + 1 + m);
    const cc = document.createElement("canvas");
    cc.width = xb - xa;
    cc.height = yb - ya;
    cc.getContext("2d")!.drawImage(img, xa, ya, cc.width, cc.height, 0, 0, cc.width, cc.height);
    const box: SplitBox = [l.box[0] + (xa / W) * l.box[2], l.box[1] + (ya / H) * l.box[3], (cc.width / W) * l.box[2], (cc.height / H) * l.box[3]];
    return { src: cc.toDataURL("image/png"), box, chars: cc.width / Math.max(1, y1 - y0) };
  });
  // Слова — по строкам пропорционально их «длине в буквах» (ширина / высота строки).
  const words = l.text.split(/\s+/).filter(Boolean);
  const total = parts.reduce((a, q) => a + q.chars, 0);
  const lens = words.map((x) => x.length + 1);
  const all = lens.reduce((a, b) => a + b, 0);
  let wi = 0, acc = 0, need = 0;
  return parts.map((q, i) => {
    need += (q.chars / total) * all;
    const mine: string[] = [];
    while (wi < words.length && (i === parts.length - 1 || acc + lens[wi] / 2 <= need)) {
      acc += lens[wi];
      mine.push(words[wi++]);
    }
    return { src: q.src, box: q.box, text: mine.join(" ") };
  });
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

/**
 * Кнопка внутри слоя персонажа: NB3 не отделил плашку кнопки мастера и оставил её на предмете
 * (кнопка на лампе, на сундуке). Так в сборке две кнопки — наша и эта. Плашку находим вокруг
 * надписи кнопки (label — доли слоя) по её цвету и вырезаем из слоя; сама вырезка годится
 * кнопкой, если отдельного слоя кнопки нет. null — плашку не нашли.
 */
async function cutInnerButton(
  src: string,
  label: SplitBox,
): Promise<{ src: string; piece: { src: string; box: SplitBox } } | null> {
  const img = await loadImg(src);
  const W = img.naturalWidth, H = img.naturalHeight;
  const lx = Math.round(label[0] * W), ly = Math.round(label[1] * H);
  const lw = Math.round(label[2] * W), lh = Math.round(label[3] * H);
  if (lw < 6 || lh < 4) return null;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, W, H).data;
  const at = (x: number, y: number) => (Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))) * 4;
  // Цвет плашки — средний по непрозрачным точкам полосы вокруг надписи (буквы внутри рамки не берём).
  let r = 0, gg = 0, b = 0, n = 0;
  const pad = Math.max(2, Math.round(lh * 0.35));
  for (let y = ly - pad; y < ly + lh + pad; y += 2)
    for (let x = lx - pad; x < lx + lw + pad; x += 2) {
      if (x >= lx && x < lx + lw && y >= ly && y < ly + lh) continue;
      const i = at(x, y);
      if (d[i + 3] < 200) continue;
      r += d[i];
      gg += d[i + 1];
      b += d[i + 2];
      n++;
    }
  if (n < 8) return null;
  [r, gg, b] = [r / n, gg / n, b / n];
  const like = (x: number, y: number) => {
    const i = at(x, y);
    return d[i + 3] > 160 && Math.abs(d[i] - r) + Math.abs(d[i + 1] - gg) + Math.abs(d[i + 2] - b) < 120;
  };
  // Расширяем рамку надписи, пока край — плашка (больше половины точек её цвета); не дальше
  // разумного для кнопки, чтобы не съесть предмет того же цвета (золото на золоте).
  let x0 = lx, x1 = lx + lw, y0 = ly, y1 = ly + lh;
  const colOk = (x: number) => {
    let k = 0;
    for (let y = y0; y < y1; y++) if (like(x, y)) k++;
    return k > (y1 - y0) * 0.5;
  };
  const rowOk = (y: number) => {
    let k = 0;
    for (let x = x0; x < x1; x++) if (like(x, y)) k++;
    return k > (x1 - x0) * 0.5;
  };
  const maxX = Math.round(lw * 0.45), maxY = Math.round(lh * 0.8);
  while (x0 > 0 && lx - x0 < maxX && colOk(x0 - 1)) x0--;
  while (x1 < W && x1 - (lx + lw) < maxX && colOk(x1)) x1++;
  while (y0 > 0 && ly - y0 < maxY && rowOk(y0 - 1)) y0--;
  while (y1 < H && y1 - (ly + lh) < maxY && rowOk(y1)) y1++;
  // Плашка не нашлась (надпись прямо на предмете) — берём рамку надписи с запасом.
  if (x1 - x0 < lw * 1.05 && y1 - y0 < lh * 1.2) {
    x0 = lx - Math.round(lw * 0.15);
    x1 = lx + lw + Math.round(lw * 0.15);
    y0 = ly - Math.round(lh * 0.45);
    y1 = ly + lh + Math.round(lh * 0.45);
  }
  // Запас на обводку и тень плашки.
  const m = Math.max(2, Math.round((y1 - y0) * 0.1));
  x0 = Math.max(0, x0 - m);
  y0 = Math.max(0, y0 - m);
  x1 = Math.min(W, x1 + m);
  y1 = Math.min(H, y1 + m);
  const pw = x1 - x0, ph = y1 - y0;
  const pc = document.createElement("canvas");
  pc.width = pw;
  pc.height = ph;
  pc.getContext("2d")!.drawImage(img, x0, y0, pw, ph, 0, 0, pw, ph);
  g.clearRect(x0, y0, pw, ph);
  return {
    src: c.toDataURL("image/png"),
    piece: { src: pc.toDataURL("image/png"), box: [x0 / W, y0 / H, pw / W, ph / H] },
  };
}

const partsCache = new Map<string, Promise<SplitParts | null>>();

/**
 * Разметка картинки с повтором: на лимите (429) и сбое сервера ждём и пробуем снова. Слой, который
 * так и не прочитан, нельзя считать «не надписью» — он уехал бы в героя (кнопка внутри персонажа).
 */
async function readLayout(image: string): Promise<MasterRead | null> {
  for (let i = 0; i < 4; i++) {
    const r = await apiFetch("/api/read-layout", { method: "POST", json: { image } }).catch(() => null);
    if (r?.ok) return (await r.json().catch(() => null)) as MasterRead | null;
    if (r && r.status !== 429 && r.status < 500) return null;
    const after = Number(r?.headers.get("retry-after")) || 0;
    await new Promise((ok) => setTimeout(ok, Math.max(after * 1000, 2500 * 2 ** i)));
  }
  return null;
}

/** Роли слоёв по разметке мастера GPT: фон, персонажи (одной картинкой), блоки надписей, кнопка. */
function splitParts(split: SplitData, ctx: LayeredCtx): Promise<SplitParts | null> {
  const key = `${ctx.cardId}|${split.at}`;
  let p = partsCache.get(key);
  if (!p) {
    p = (async () => {
      const layers = [...(split.layers ?? [])];
      const opaque = layers.filter((l) => l.opaque);
      // Два непрозрачных подряд — первый готовый баннер, второй чистый фон.
      const bgLayer = opaque.length > 1 ? opaque[1] : opaque[0];
      if (!bgLayer || !split.master) return null;
      const read = await readLayout(split.master);
      if (!read) throw new Error("разметка мастера не прочитана");
      const bgImg = await loadImg(bgLayer.src);
      const W = bgImg.naturalWidth;
      const H = bgImg.naturalHeight;
      const objects: { src: string; box: SplitBox }[] = [];
      let button: { src: string; box: SplitBox; text: string } | null = null;
      // NB3 рисует элементы не на тех местах и не того размера, что в мастере, — роль слоя
      // узнаём по его содержимому: каждый слой читаем отдельно (разметка, центы).
      const reads = await Promise.all(layers.map(async (l) => (l.opaque ? null : readLayout(await onGray(l.src)))));
      // Хоть один слой не прочитан — разбивку не используем (не кэшируется, следующий размер попробует снова).
      if (layers.some((l, i) => !l.opaque && !reads[i])) throw new Error("слои разбивки не прочитаны");
      // Кнопка, слипшаяся с персонажем или предметом: надпись кнопки — малая часть большого слоя.
      // Вырезаем её из слоя (иначе в сборке две кнопки и проверка отдаёт мастер GPT).
      // Слой самой кнопки с завитками по бокам: надпись — малая доля слоя, но слой широкий и других
      // надписей на нём нет. Это кнопка, а не предмет (иначе она уезжает в героя второй кнопкой).
      const buttonLayer = new Set<number>();
      // Надпись кнопки: роль из разметки или тот же текст, что у кнопки в ТЗ (роль модель путает).
      const cta = (ctx.base.button_text ?? "").trim();
      const isCta = (t: { text: string; role: string }) => t.role === "button" || (!!cta && similar(t.text, cta) >= 0.7);
      let inner: { src: string; box: SplitBox } | null = null;
      for (let i = 0; i < layers.length; i++) {
        const l = layers[i];
        const rd = reads[i];
        if (l.opaque || !rd) continue;
        const all = rd.texts.filter((t) => t.text.trim());
        const btn = all.find(isCta);
        if (!btn) continue;
        const cover = all.filter((t) => t.role !== "other" || isCta(t)).reduce((s, t) => s + t.box[2] * t.box[3], 0);
        if (all.every(isCta) && !(rd.faces ?? []).length && (l.box[2] * W) / Math.max(1, l.box[3] * H) >= 2) {
          buttonLayer.add(i);
          continue;
        }
        if (cover >= 0.15) continue;
        const cut = await cutInnerButton(l.src, btn.box).catch(() => null);
        if (!cut) continue;
        layers[i] = { ...l, src: cut.src };
        reads[i] = { ...rd, texts: rd.texts.filter((t) => t !== btn) };
        const pb = cut.piece.box;
        inner ??= {
          src: cut.piece.src,
          box: [l.box[0] + pb[0] * l.box[2], l.box[1] + pb[1] * l.box[3], pb[2] * l.box[2], pb[3] * l.box[3]],
        };
        console.warn("[splitParts] кнопка была внутри слоя персонажа — вырезана");
      }
      const lines: SplitParts["lines"] = [];
      const asIs: SplitParts["asIs"] = [];
      // Название бренда карточки: слой с ним — логотип модели (разметка не всегда зовёт его brand).
      const brandName = (
        (await masterTexts({ ...ctx, master: split.master }).catch(() => null))?.texts.brand ??
        (await savedOf(ctx))?.texts?.brand ??
        ""
      ).trim();
      layers.forEach((l, i) => {
        if (l.opaque) return;
        const area = l.box[2] * l.box[3];
        const texts = (reads[i]?.texts ?? [])
          .filter((t) => t.text.trim() && (t.role !== "other" || buttonLayer.has(i)))
          .map((t) => (buttonLayer.has(i) ? { ...t, role: "button" } : t));
        // Доля слоя под надписями: у персонажа с надписью на майке она мала.
        const cover = texts.reduce((s, t) => s + t.box[2] * t.box[3], 0);
        const big =
          texts.length && (cover >= 0.15 || buttonLayer.has(i))
            ? [...texts].sort((x, y) => y.box[2] * y.box[3] - x.box[2] * x.box[3])[0]
            : null;
        // NB3 рисует слои не на тех местах и не того размера — ставим каждый туда, где его
        // элемент на мастере GPT: надпись — по рамкам тех же слов, персонажа — по лицу.
        // Логотип, нарисованный моделью, не ставим нигде (файла лого нет — лого нет).
        const isBrand = !!brandName && texts.some((t) => similar(t.text, brandName) >= 0.6);
        const al = isBrand ? "brand" : alignToMaster(l.box, texts, reads[i]?.faces ?? [], read, !!big);
        if (al !== "brand")
          asIs.push({ src: l.src, box: al?.box ?? l.box, role: big ? big.role : "object", anchored: !!al, mbox: al?.full ? al.mbox : undefined, nb: l.box });
        if (big) {
          const main = big;
          const text = [...texts]
            .sort((x, y) => x.box[1] - y.box[1] || x.box[0] - y.box[0])
            .map((t) => t.text)
            .join(" ");
          if (main.role === "button") {
            if (!button) button = { src: l.src, box: l.box, text };
          } else if (main.role !== "legal") {
            // Строки, слитые в один слой (косые, без прозрачного зазора), на строки не режутся —
            // реальная высота строки берётся из разметки слоя.
            const k = Math.min(1, ...texts.filter((t) => t.role !== "button").map((t) => t.box[3] * 1.15));
            lines.push({ src: l.src, box: l.box, text, k });
          }
          // 18+ и юр. строка — наши; лого и прочие надписи отсеет сверка с текстами.
          return;
        }
        // Искры, блики, мелочь — не персонажи.
        if (area >= 0.003) objects.push(l);
      });
      lines.sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0]);
      // Слой в несколько строк («до 50 000 ₽ / и 100 фриспинов») — режем на строки: варианты
      // блоков (столбиком, в линию, одной строкой) и правило читаемости работают по строкам.
      const rowsOf = await Promise.all(lines.map((l) => splitRows(l).catch(() => [l])));
      lines.splice(0, lines.length, ...rowsOf.flat());
      // Место каждого слоя на мастере уточняем по пикселям (рамки OCR грубые).
      {
        const mImg = await loadImg(split.master);
        for (const a of asIs) {
          const prior = !!a.anchored && a.role !== "object" && a.box[2] * a.box[3] < 0.03;
          // Два старта: по словам/лицу мастера и по рамке NB3 (разметка от прогона к прогону разная).
          const fs = await Promise.all(
            [a.box, ...(a.nb && a.anchored && !prior ? [a.nb] : [])].map((g) => fitOnMaster(a.src, g, mImg, prior).catch(() => null)),
          );
          const f = fs.reduce<(typeof fs)[number]>((x, y) => (y && (!x || y.cost < x.cost) ? y : x), null);
          if (f) a.box = f.box;
          // Надпись NB3 не совпала с мастером по цвету (другой цвет, кегль) — берём её с самого
          // мастера: вырезка по рамке тех же слов (вместе с плашкой под ней).
          // …или место по пикселям не там, где те же слова по разметке мастера (мелкая белая строка
          // липнет к белым буквам заголовка).
          const off = (b: SplitBox, m: number[]) => {
            const cx = b[0] + b[2] / 2, cy = b[1] + b[3] / 2;
            const kw = b[2] / m[2];
            return Math.abs(cx - (m[0] + m[2] / 2)) > m[2] * 0.65 || Math.abs(cy - (m[1] + m[3] / 2)) > m[3] * 0.8 || kw < 0.7 || kw > 1.45;
          };
          if (a.role !== "object" && a.role !== "button" && a.mbox && (!f || f.diff > 45 || off(f.box, a.mbox))) {
            const b = a.mbox, px = b[2] * 0.04, py = b[3] * 0.06;
            const box: SplitBox = [Math.max(0, b[0] - px), Math.max(0, b[1] - py), Math.min(1, b[2] + px * 2), Math.min(1, b[3] + py * 2)];
            const c = document.createElement("canvas");
            const mw = mImg.naturalWidth, mh = mImg.naturalHeight;
            c.width = Math.max(1, Math.round(box[2] * mw));
            c.height = Math.max(1, Math.round(box[3] * mh));
            c.getContext("2d")!.drawImage(mImg, box[0] * mw, box[1] * mh, c.width, c.height, 0, 0, c.width, c.height);
            a.src = c.toDataURL("image/png");
            a.box = box;
            a.crop = true;
          }
        }
        // Вырезки с мастера — поверх всего: на мастере такая строка лежит на плашке (слой NB3).
        asIs.sort((x, y) => Number(!!x.crop) - Number(!!y.crop));
      }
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
      const btn =
        (button as { src: string; box: SplitBox; text: string } | null) ??
        (inner ? { ...(inner as { src: string; box: SplitBox }), text: ctx.base.button_text || "" } : null);
      return {
        bg: bgLayer.src,
        aspect: W / H,
        asIs,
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
/**
 * Уточнение места слоя на мастере по пикселям: перебор масштаба (×0,55…×1,6 от оценки) и
 * сдвига (±25% кадра) на уменьшенном мастере; цена — средняя разница цвета в непрозрачных
 * точках слоя. Слой NB3 перерисован с мастера, поэтому совпадает с ним почти по цвету.
 */
async function fitOnMaster(src: string, guess: SplitBox, master: HTMLImageElement, prior = false): Promise<{ box: SplitBox; diff: number; cost: number }> {
  // Грубо на 128 px (шаг ~8 px мастера), затем точно на 384 px рядом с найденным.
  const coarse = await fitPass(src, guess, master, prior, 128, [0.55, 1.6], 14, 0.25);
  const fine = await fitPass(src, coarse.box, master, false, 384, [0.95, 1.05], 5, 0.016);
  return { box: fine.box, diff: coarse.diff, cost: coarse.cost };
}

async function fitPass(
  src: string,
  guess: SplitBox,
  master: HTMLImageElement,
  prior: boolean,
  M: number,
  [k0, k1]: [number, number],
  steps: number,
  range: number,
): Promise<{ box: SplitBox; diff: number; cost: number }> {
  const Mw = M, Mh = Math.max(16, Math.round((M * master.naturalHeight) / master.naturalWidth));
  const mc = document.createElement("canvas");
  mc.width = Mw;
  mc.height = Mh;
  const mg = mc.getContext("2d", { willReadFrequently: true })!;
  mg.drawImage(master, 0, 0, Mw, Mh);
  const md = mg.getImageData(0, 0, Mw, Mh).data;
  const img = await loadImg(src);
  let best = { cost: Infinity, box: guess, diff: Infinity };
  for (let si = 0; si < steps; si++) {
    const k = k0 * Math.pow(k1 / k0, si / (steps - 1));
    const lw = Math.round(guess[2] * k * Mw), lh = Math.round(guess[3] * k * Mh);
    if (lw < 4 || lh < 4 || lw > Mw * 1.6 || lh > Mh * 1.6) continue;
    const lc = document.createElement("canvas");
    lc.width = lw;
    lc.height = lh;
    const lg = lc.getContext("2d", { willReadFrequently: true })!;
    lg.drawImage(img, 0, 0, lw, lh);
    const ld = lg.getImageData(0, 0, lw, lh).data;
    const pts: number[] = [];
    for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) if (ld[(y * lw + x) * 4 + 3] > 160) pts.push(x, y);
    const n = pts.length / 2;
    if (n < 12) continue;
    const step = Math.max(1, Math.floor(n / 400));
    let lum = 0;
    for (let j = 0; j < n; j++) {
      const li = (pts[j * 2 + 1] * lw + pts[j * 2]) * 4;
      lum += (ld[li] + ld[li + 1] + ld[li + 2]) / 3;
    }
    lum /= n;
    const ring: number[] = [];
    const op = (x: number, y: number) => x >= 0 && y >= 0 && x < lw && y < lh && ld[(y * lw + x) * 4 + 3] > 160;
    for (let y = -1; y <= lh; y++)
      for (let x = -1; x <= lw; x++)
        if (!op(x, y) && (op(x - 1, y) || op(x + 1, y) || op(x, y - 1) || op(x, y + 1))) ring.push(x, y);
    const rn0 = ring.length / 2;
    const rstep = Math.max(1, Math.floor(rn0 / 300));
    // Центр — как у оценки при этом масштабе.
    const cx0 = (guess[0] + guess[2] / 2) * Mw - lw / 2, cy0 = (guess[1] + guess[3] / 2) * Mh - lh / 2;
    const R = Math.max(2, Math.round(M * range));
    for (let dy = -R; dy <= R; dy++)
      for (let dx = -R; dx <= R; dx++) {
        const ox = Math.round(cx0 + dx), oy = Math.round(cy0 + dy);
        let c = 0, m = 0;
        for (let j = 0; j < n; j += step) {
          const x = pts[j * 2] + ox, y = pts[j * 2 + 1] + oy;
          m++;
          if (x < 0 || y < 0 || x >= Mw || y >= Mh) {
            c += 255;
            continue;
          }
          const li = (pts[j * 2 + 1] * lw + pts[j * 2]) * 4, mi = (y * Mw + x) * 4;
          c += (Math.abs(ld[li] - md[mi]) + Math.abs(ld[li + 1] - md[mi + 1]) + Math.abs(ld[li + 2] - md[mi + 2])) / 3;
          if (m > 40 && c / m - 40 > best.cost + 40) break;
        }
        // Кромка: прозрачные точки вплотную к буквам. На верном месте фон вокруг букв другой
        // яркости (белые буквы на белом рукаве совпали бы по цвету, но кромки там нет).
        let rc = 0, rn = 0;
        for (let j = 0; j < rn0; j += rstep) {
          const x = ring[j * 2] + ox, y = ring[j * 2 + 1] + oy;
          if (x < 0 || y < 0 || x >= Mw || y >= Mh) continue;
          const mi = (y * Mw + x) * 4;
          rc += Math.abs((md[mi] + md[mi + 1] + md[mi + 2]) / 3 - lum);
          rn++;
        }
        // Мелкая надпись с местом по словам мастера: цвет у NB3 бывает другой («на первую
        // ставку» тёмным по плашке у мастера) — держим её у этого места.
        const cost = c / Math.max(1, m) - 0.5 * Math.min(80, rc / Math.max(1, rn)) + (prior ? (60 * Math.hypot(dx, dy)) / R + 20 * Math.abs(Math.log(k)) : 0);
        if (cost < best.cost) best = { cost, box: [ox / Mw, oy / Mh, lw / Mw, lh / Mh], diff: c / Math.max(1, m) };
      }
  }
  return { box: best.box, diff: best.diff, cost: best.cost };
}

/**
 * Где слой NB3 стоит на мастере GPT. Надпись: рамка её слов в слое → рамка тех же слов на
 * мастере (общий масштаб по ширине и высоте, центр в центр). Персонаж: самое крупное лицо в
 * слое → самое крупное лицо мастера. "brand" — слой с логотипом модели; null — не нашли пары.
 */
function alignToMaster(
  lb: SplitBox,
  texts: MasterRead["texts"],
  faces: MasterRead["faces"],
  master: MasterRead,
  isText: boolean,
): { box: SplitBox | null; mbox?: number[]; full?: boolean } | "brand" | null {
  const map = (ib: number[], tb: number[], byW: boolean): SplitBox | null => {
    const sw = tb[2] / (ib[2] * lb[2]), sh = tb[3] / (ib[3] * lb[3]);
    const sc = byW ? Math.sqrt(sw * sh) : sh;
    if (!isFinite(sc) || sc <= 0) return null;
    const w = lb[2] * sc, h = lb[3] * sc;
    return [tb[0] + tb[2] / 2 - (ib[0] + ib[2] / 2) * w, tb[1] + tb[3] / 2 - (ib[1] + ib[3] / 2) * h, w, h];
  };
  const union = (bs: number[][]) => {
    const x0 = Math.min(...bs.map((b) => b[0])), y0 = Math.min(...bs.map((b) => b[1]));
    const x1 = Math.max(...bs.map((b) => b[0] + b[2])), y1 = Math.max(...bs.map((b) => b[1] + b[3]));
    return [x0, y0, x1 - x0, y1 - y0];
  };
  if (isText) {
    const pairs = texts
      .map((t) => {
        const m = master.texts
          .map((x) => ({ x, s: similar(t.text, x.text) }))
          .sort((a, b) => b.s - a.s)[0];
        return m && m.s >= 0.6 ? { t, m: m.x } : null;
      })
      .filter((x): x is NonNullable<typeof x> => !!x);
    if (pairs.some((p) => p.m.role === "brand" || p.t.role === "brand")) return "brand";
    if (!pairs.length) return null;
    // Одна и та же надпись мастера на две строки слоя — рамку берём один раз.
    const ms = [...new Set(pairs.map((p) => p.m))];
    const mbox = union(ms.map((m) => m.box));
    const box = map(union(pairs.map((p) => p.t.box)), mbox, true);
    return { box, mbox, full: pairs.length === texts.length };
  }
  const big = (fs: MasterRead["faces"]) => [...fs].sort((a, b) => b[2] * b[3] - a[2] * a[3])[0];
  const lf = faces.length ? big(faces) : null, mf = master.faces.length ? big(master.faces) : null;
  const box = lf && mf ? map(lf, mf, true) : null;
  return box ? { box } : null;
}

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

/**
 * Те же строки в одну линию — для полос (728×90, 970×90, 468×60): самая крупная строка
 * (обычно число «200%») как есть, строки до и после неё — столбиками по бокам высотой с неё.
 * Столбиком, как на мастере, оффер в полосе мельчает до нечитаемого.
 */
const rowCache = new Map<string, Promise<{ src: string; w: number; h: number }>>();
function rowLines(run: SplitParts["lines"], W: number, H: number) {
  const key = run.map((l) => l.src.length + ":" + l.src.slice(-24)).join("|");
  let p = rowCache.get(key);
  if (!p) {
    p = (async () => {
      const L = await Promise.all(run.map((l) => layerCanvas(l, W, H)));
      const bi = L.reduce((b, l, i) => (l.h > L[b].h ? i : b), 0);
      const big = L[bi];
      const bh = big.h;
      const gap = Math.round(bh * 0.12);
      const lg = Math.round(bh * 0.04);
      // Столбик строк высотой с крупную: общий масштаб, чтобы сумма высот совпала.
      const col = (ls: typeof L) => {
        if (!ls.length) return null;
        const sum = ls.reduce((a, l) => a + l.h, 0) + lg * (ls.length - 1);
        // Не крупнее, чем на мастере ×1,25: «на первую ставку» не перерастает «Фрибет 500».
        const k = Math.min(1.25, (bh - lg * (ls.length - 1)) / (sum - lg * (ls.length - 1)));
        const hh = ls.reduce((a, l) => a + l.h * k, 0) + lg * (ls.length - 1);
        return { ls, k, w: Math.max(...ls.map((l) => l.w * k)), y0: (bh - hh) / 2 };
      };
      const left = col(L.slice(0, bi));
      const right = col(L.slice(bi + 1));
      const cw = (left ? left.w + gap : 0) + big.w + (right ? gap + right.w : 0);
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(cw));
      c.height = Math.max(1, Math.round(bh));
      const g = c.getContext("2d")!;
      const drawCol = (cl: NonNullable<ReturnType<typeof col>>, x0: number, alignRight: boolean) => {
        let y = cl.y0;
        for (const l of cl.ls) {
          const lw = l.w * cl.k, lh = l.h * cl.k;
          g.drawImage(l.img, alignRight ? x0 + cl.w - lw : x0, y, lw, lh);
          y += lh + lg;
        }
      };
      let x = 0;
      if (left) {
        drawCol(left, 0, true);
        x = left.w + gap;
      }
      g.drawImage(big.img, x, 0, big.w, bh);
      if (right) drawCol(right, x + big.w + gap, false);
      return { src: c.toDataURL("image/png"), w: c.width, h: c.height };
    })();
    rowCache.set(key, p);
  }
  return p;
}

/**
 * Оффер одной строкой — запасной вариант мелких полос (468×60, 320×50): все строки в ряд,
 * число чуть крупнее остальных (×1/0.72), по центру высоты. Буквы строк крупнее, чем в «двух
 * этажах» рядом с числом; по форме места движок его не выбирает — только по читаемости.
 */
const lineCache = new Map<string, Promise<{ src: string; w: number; h: number }>>();
const LINE_K = 0.72;
/** Высоты строк «одной строкой» к крупной: не больше 0,72 и не крупнее ×1,6 от мастера
 *  («на первую ставку» не перерастает «Фрибет 500»). */
const lineKs = (hs: number[]) => {
  const bi = hs.reduce((b, x, i) => (x > hs[b] ? i : b), 0);
  return hs.map((x, i) => (i === bi ? 1 : Math.min(LINE_K, (1.6 * x) / hs[bi])));
};
function lineLines(run: SplitParts["lines"], W: number, H: number) {
  const key = run.map((l) => l.src.length + ":" + l.src.slice(-24)).join("|");
  let p = lineCache.get(key);
  if (!p) {
    p = (async () => {
      const L = await Promise.all(run.map((l) => layerCanvas(l, W, H)));
      const H0 = 200;
      const hs = lineKs(run.map((l) => l.box[3])).map((k) => H0 * k);
      const ws = L.map((l, i) => (l.w * hs[i]) / l.h);
      const gap = Math.round(H0 * 0.1);
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(ws.reduce((a, b) => a + b, 0) + gap * (L.length - 1)));
      c.height = H0;
      const g = c.getContext("2d")!;
      let x = 0;
      L.forEach((l, i) => {
        g.drawImage(l.img, x, (H0 - hs[i]) / 2, ws[i], hs[i]);
        x += ws[i] + gap;
      });
      return { src: c.toDataURL("image/png"), w: c.width, h: c.height };
    })();
    lineCache.set(key, p);
  }
  return p;
}

/**
 * Блок из подряд идущих слоёв: как стояли, столбиком, в одну линию (число и строки рядом)
 * и одной строкой (для мелких полос). minK — высота самой мелкой строки к высоте варианта.
 */
async function blockVariants(run: SplitParts["lines"], W: number, H: number) {
  const hs = run.map((l) => l.box[3] * H);
  // Высота букв самой низкой строки внутри слоя (слой может нести две строки).
  const ks0 = run.map((l) => l.k ?? 1);
  const lk = Math.min(...ks0);
  const ws = run.map((l) => l.box[2] * W);
  const y0 = Math.min(...run.map((l) => l.box[1])), y1 = Math.max(...run.map((l) => l.box[1] + l.box[3]));
  const joined = { ...(await joinLines(run, W, H)), minK: Math.min(...hs.map((x, i) => x * ks0[i])) / ((y1 - y0) * H) };
  if (run.length < 2) return [joined];
  const cw = Math.max(...ws);
  const ks = ws.map((x) => Math.min(cw / x, 1.6));
  const stacked = await stackLines(run, W, H);
  const stackMin = Math.min(...hs.map((x, i) => x * ks[i] * ks0[i])) * (stacked.w / cw) / stacked.h;
  const bi = hs.reduce((b, x, i) => (x > hs[b] ? i : b), 0);
  // В одну линию: столбики по бокам высотой с крупную строку — мельче всего строка самого высокого столбика.
  const colMin = (a: number[]) => (a.length ? Math.min(...a) * Math.min(1.25 / hs[bi], 1 / a.reduce((s, x) => s + x, 0)) : 1);
  const rowMin = Math.min(colMin(hs.slice(0, bi)), colMin(hs.slice(bi + 1))) * 0.92 * lk;
  return [
    joined,
    { ...stacked, minK: stackMin },
    { ...(await rowLines(run, W, H)), minK: rowMin },
    { ...(await lineLines(run, W, H)), minK: Math.min(...lineKs(hs).map((k, i) => k * ks0[i])), line: true },
  ];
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
  // Размер самого мастера: слои ровно на свои места, как их нарисовала модель, — перекомпоновка
  // здесь только портила мастер (герой мельче и в угол, условия отрывались от плашки).
  // Только крупные (сам мастер, 1080×1080): на мелких той же пропорции надписи мастера нечитаемы.
  if (sp.asIs.length && Math.min(size.w, size.h) >= 600 && Math.abs(size.w / size.h - sp.aspect) / sp.aspect < 0.03) {
    const { texts, accent } = await masterTexts(split.master ? { ...ctx, master: split.master } : ctx);
    return {
      kind,
      plate: sp.bg,
      opts: {
        texts,
        accent,
        pieces: sp.asIs.map((p) => ({ box: b01(p.box), role: p.role === "object" ? "decor" : p.role })),
        pieceSrc: sp.asIs.map((p) => p.src),
      },
    };
  }
  // Тексты — с мастера GPT, который разбит на слои: на экране уже наша пересборка, и читать
  // её — значит повторять за движком его же перенос («+100 ФРИСПИНОВ» вместо «и 100 фриспинов»).
  const { texts: t0, accent } = await masterTexts(split.master ? { ...ctx, master: split.master } : ctx);
  // Заголовок, прочитанный в начало оффера, — отдельным блоком: по правилам он уходит первым
  // (мелкие полосы), а внутри блока оффера его не убрать.
  // Заголовок, прочитанный вместе с оффером («100% на депозит 5 000 000 + 50 FS»), — без оффера:
  // иначе блок заголовка с мастера несёт весь оффер, а рядом оффер ещё раз шрифтом.
  const t1 = headWithoutOffer(headFromOffer(withConditions(honest(t0, ctx.base), ctx.base)));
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
  const { url, issues: local } = await renderChecked(size.w, size.h, src.kind, src.plate, src.opts);
  if (cancelled()) return null;
  // Проверка мастера из слоёв против мастера GPT: считаем только то, чего у GPT не было
  // (дубль, пропавшее число, наложение, надпись не на месте). Хуже GPT — показываем мастер GPT.
  if (ctx.proof !== false) {
    const t = (await masterTexts(split.master ? { ...ctx, master: split.master } : ctx)).texts;
    const [mine, theirs] = await Promise.all([proofBanner(url, t), proofBanner(ctx0.master, t)]);
    const kindOf = (x: string) => (/^плохо читается/.test(x) ? "плохо читается" : x);
    const had = new Set(theirs.map(kindOf));
    const worse = [...local, ...mine.filter((x) => !had.has(kindOf(x)))];
    if (worse.length) {
      console.warn(`[layeredMaster] мастер из слоёв хуже мастера GPT — показываем GPT: ${worse.join("; ")}`);
      return null;
    }
  } else if (local.length) {
    console.warn(`[layeredMaster] ошибки раскладки — показываем мастер GPT: ${local.join("; ")}`);
    return null;
  }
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
 * Слои формы для первого экрана лендинга: подложка, тексты и надписи, которые уже есть у
 * карточки или в этой сессии. generate — нарисовать подложку, если её нет (одна генерация);
 * лист надписей (дорогой) не рисуем никогда. null — подложки нет и рисовать не просили.
 */
export async function landingLayers(
  form: "landscape" | "portrait",
  ctx0: LayeredCtx,
  generate = false,
): Promise<FormLayers | null> {
  const ctx = await withLogo(ctx0);
  const saved = await savedOf(ctx);
  const ready = ctx.plates.get(`${ctx.epoch}|plate|${form}`) ?? saved?.plates?.[form];
  if (!ready && !generate) return null;
  const plate = ready ?? (await plateFor(form, ctx));
  const { texts, accent } = await masterTexts(ctx);
  const art: ArtPiece[] = saved?.art?.length ? saved.art : (artCache.get(ctxKey(ctx)) ?? []);
  const faces = art.length ? await plateFaces(form, plate, ctx, texts) : undefined;
  return {
    plate,
    texts: withConditions(honest(texts, ctx.base), ctx.base),
    accent,
    art,
    logoSrc: ctx.logo?.src,
    faces,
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
  // «50K», «5M», «5 млн» — то же число, что «50 000» и «5 000 000» (движок сокращает оффер на мелких).
  return (t.replace(/(\d)[\s\u00a0](?=\d{3}\b)/g, "$1").match(/\d+(?:[.,]\d+)?(?:\s?(?:млн|[KkКкMmМм])(?![\p{L}]))?/gu) ?? [])
    .map((n) => n.replace(/\s/g, "").replace(",", "."))
    .map((n) =>
      /[KkКк]$/.test(n)
        ? String(Math.round(parseFloat(n) * 1000))
        : /(?:млн|[MmМм])$/.test(n)
          ? String(Math.round(parseFloat(n) * 1_000_000))
          : n,
    )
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
  const j = (await r.json().catch(() => null)) as
    | { lines?: string[]; overlap?: boolean; clipped?: boolean; unreadable?: string[]; face?: boolean }
    | null;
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
  if (j.face) issues.push("надпись на лице");
  // Нечитаемо — только главное (заголовок, оффер, кнопка): мелкое условие и 18+ мелкие по замыслу.
  const main = new Set([t.headline, t.offer, t.cta].flatMap((x) => (x ?? "").toUpperCase().match(/[\p{L}\d]{3,}/gu) ?? []));
  for (const l of j.unreadable ?? [])
    if ((l.toUpperCase().match(/[\p{L}\d]{3,}/gu) ?? []).some((x) => main.has(x))) issues.push(`плохо читается «${l.slice(0, 40)}»`);
  return [...new Set(issues)];
}

/** Тяжесть замечаний: пропажа и дубль текста, наложение, обрезка — хуже, чем «плохо читается». */
function weight(issues: string[]): number {
  return issues.reduce((a, x) => a + (/^(плохо читается|мелко)/.test(x) ? 1 : 2), 0);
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
    let first: { url: string; issues: string[] };
    try {
      first = await renderChecked(s.w, s.h, layers.kind, layers.plate, layers.opts);
    } catch (e) {
      onTile(s, { error: e instanceof Error ? e.message : "Не удалось собрать баннер" });
      continue;
    }
    const dataUrl = first.url;
    // Слои остаются у тайла — из них GIF собирает анимацию по элементам.
    const L = layers;
    // Запасная сборка шрифтом (без рисованных блоков) — бесплатно, только если блоки были.
    const fontAlt = async () => {
      if (!L.opts.blocks?.length) return null;
      const alt: LayerSource = { ...L, opts: { ...L.opts, blocks: [] } };
      const r = await renderChecked(s.w, s.h, alt.kind, alt.plate, alt.opts).catch(() => null);
      return r ? { dataUrl: r.url, layers: alt, local: r.issues } : null;
    };
    if (ctx.proof === false) {
      // Без проверки моделью — хотя бы своя: ошибки раскладки → шрифтом, если там их меньше.
      const alt = first.issues.length ? await fontAlt() : null;
      const pick = alt && alt.local.length < first.issues.length ? alt : { dataUrl, layers: L, local: first.issues };
      onTile(s, { dataUrl: pick.dataUrl, layers: pick.layers, warning: pick.local.join("; ") || undefined });
      continue;
    }
    checks.push(
      (async () => {
        const proofOf = async (c: { dataUrl: string; layers: LayerSource; local: string[] }) => ({
          ...c,
          issues: [...c.local, ...(await proofBanner(c.dataUrl, c.layers.opts.texts))],
        });
        let best = await proofOf({ dataUrl, layers: L, local: first.issues });
        // Есть замечания (своей проверки или модели) и были рисованные блоки — сборка шрифтом, берём лучшую.
        if (best.issues.length) {
          const alt = await fontAlt();
          if (alt) {
            const a = await proofOf(alt);
            if (weight(a.issues) < weight(best.issues)) best = a;
          }
        }
        if (best.issues.length) console.warn(`[proof] ${s.w}x${s.h}: ${best.issues.join("; ")}`);
        onTile(s, { dataUrl: best.dataUrl, layers: best.layers, warning: best.issues.join("; ") || undefined });
      })().catch(() => onTile(s, { dataUrl, layers: L })),
    );
  }
  await Promise.all(checks);
}
