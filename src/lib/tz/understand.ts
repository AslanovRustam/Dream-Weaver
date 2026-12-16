// Движок ТЗ, шаг 2 — понять задачу целиком, а не разложить по полям.
//
// Сильная модель (gpt-5.5, видит картинки) читает ТЗ как арт-директор и
// аккаунт-менеджер сразу: что за кампания, для кого, какой оффер (дословно),
// какие тексты обязательны, что на референсах и зачем они приложены, какие
// креативы и форматы нужны, какой шаблон из каталога подходит каждому, что
// сделать нельзя и какие допущения пришлось принять. Отдельно — список
// требований: по нему потом проверяется готовый результат.
//
// Серверный модуль.
import { OFFER_RULE } from "@/lib/offerText";
import { isGenericBrand, quotedIn, TEXTS_FREE_ANSWER, unsupported } from "@/lib/offerTruth";
import { BANNER_SIZE_GROUPS } from "@/lib/bannerSizes";
import type { TzBundle } from "./ingest";
import { TZ_PLANS, type TzPlanSpec, type TzProduct } from "./plans";
import { llmJson, type LlmPart } from "@/lib/llm";

/** Модель понимания ТЗ: gpt-5.5 или claude-opus-5-5 (провайдер — по названию, lib/llm). */
export const TZ_MODEL = process.env.TZ_MODEL || "gpt-5.5";
/** Глубина мышления Claude для понимания ТЗ. */
const TZ_EFFORT = (process.env.TZ_EFFORT as "low" | "medium" | "high" | undefined) || "medium";

export const TZ_RATIOS = ["1:1", "3:2", "2:3", "16:9", "9:16", "4:3", "3:4", "4:5", "5:4"] as const;

export type TzRequirement = {
  id: string;
  /** По-русски, проверяемо: «На баннере текст „+150% к депозиту“». */
  text: string;
  kind: "text" | "offer" | "visual" | "legal" | "brand" | "format" | "other";
  /** Для текстов — точная строка, которая должна быть на креативе. */
  exact?: string;
};

export type TzBanner = {
  name: string;
  aspect: (typeof TZ_RATIOS)[number];
  headline: string;
  cta: string;
  /** Подзаголовок / оффер второй строкой, если ТЗ его просит. */
  sub: string;
  /** Что на баннере — по-русски, конкретно: герой, сцена, объекты, свет. */
  visual: string;
  presetId: string;
  presetWhy: string;
  /** Второй по силе шаблон с заметно другим видом — для варианта Б. */
  altPresetId?: string;
  altWhy?: string;
  /** Картинка-референс главного визуала (игра, слот, персонаж) — уходит в генерацию картинкой. */
  mainRefId: string | null;
  requirementIds: string[];
};

export type TzJob = {
  summary: string;
  language: string;
  geo: string;
  audience: string;
  brand: { name: string; site: string; colors: string[] };
  offer: string;
  legal: string[];
  /** Условия и обещания из ТЗ сверх оффера — на баннере обязательны. Нет у старых заданий. */
  conditions?: string[];
  /** ТЗ разрешило придумать тексты самим. */
  textsFree?: boolean;
  style: { direction: string; palette: string[]; mood: string };
  images: { id: string; role: "style" | "main" | "brand" | "character" | "layout" | "irrelevant"; note: string }[];
  links: { url: string; role: "brand" | "game" | "reference" | "competitor" | "other"; note: string }[];
  banners: TzBanner[];
  /** Группы размеров для ресайзов (id из каталога размеров). */
  sizeGroups: string[];
  /** Точные размеры из ТЗ (px) — ресайзы мастера. */
  sizes: { w: number; h: number; label: string }[];
  requirements: TzRequirement[];
  cannot: string[];
  assumptions: string[];
  /** Вопросы по критичным пробелам ТЗ — задать до запуска (0–2). */
  questions: TzQuestion[];
  /** Для какого инструмента понято задание. */
  product: TzProduct;
  /** Решения, своё у каждого инструмента (см. src/lib/tz/plans). */
  plan: Record<string, unknown>;
};

export type TemplateInfo = { id: string; name: string; description: string };

export type TzQuestion = {
  id: string;
  /** По-русски, коротко: «В ТЗ нет оффера — что написать на креативе?» */
  text: string;
  field: "offer" | "language" | "brand" | "cta" | "other";
  /** 2–3 готовых ответа по-русски. */
  options: string[];
  /** Можно ли ответить своим текстом. */
  custom: boolean;
};

const SIZE_GROUPS = BANNER_SIZE_GROUPS.map((g) => `${g.id} — ${g.title}${g.subtitle ? ` (${g.subtitle})` : ""}`).join("\n");

const SYSTEM = (templates: TemplateInfo[], spec: TzPlanSpec) =>
  [
    "You are the lead art director AND account manager of a top iGaming / betting creative studio. You receive a client brief (ТЗ) in any form: a chat message, a document, links, reference images. Understand the TASK, not form fields.",
    "Read EVERYTHING: the text, every opened link (its role: operator/brand site, game example, style reference, competitor), every image (what it shows and WHY the client attached it).",
    `The creatives are made by this tool: ${spec.tool}. Plan everything for THIS tool.`,
    "Then produce a production job:",
    "- summary: what the client wants, 1–3 sentences, Russian.",
    "- language: ISO code of the language the creatives must be written in (from the brief / geo; default the brief's language). geo, audience: short, Russian.",
    "- brand: operator name (a proper name only; \"\" when the brief names none — never «онлайн-казино»), site, brand colours as hex if visible on images/site.",
    `- offer: the offer VERBATIM as the client wrote it (numbers, currency, free spins, conditions). ${OFFER_RULE}`,
    "- conditions: every promise or condition for the player that the brief states besides the offer itself (deposit requirement, free spins, cashback, wagering, guarantees, deadlines, payout speed, promo code, 'new players only'…) — each a short line in the creatives' language, wording and numbers from the brief. They MUST appear on the creatives. Skip those the brief says not to show. [] if none.",
    "- textsFree: true ONLY if the brief (or CLARIFICATIONS) explicitly lets us write the texts ourselves («предложите тексты», «тексты придумайте сами», «на ваше усмотрение», \"come up with the copy\"). A brief that simply has no texts is NOT a permission → false.",
    "- legal: required legal lines (18+, T&C, responsible gaming) verbatim if given.",
    "- style: concrete art direction (direction, 2–4 hex palette, mood) — from references when present, else from the theme.",
    "- images: for EACH image id: role — style (look to follow), main (the main visual/game/slot to show), brand (logo), character, layout (composition to copy), irrelevant; note in Russian what it shows.",
    "- links: for each link — role and a Russian note.",
    spec.banners ? "- banners: the distinct CREATIVES. Several SIZES of the same creative are NOT separate banners: that is ONE banner (master, in the most important / largest format) + resizes listed in sizes. Separate entries only when texts or visuals differ, or the brief explicitly asks for variants / A-B. Nothing specified → ONE banner 16:9. Each: name (Russian), aspect (one of " + TZ_RATIOS.join(", ") + "), headline / sub / cta in the creatives' language: TEXTS COME ONLY FROM THE BRIEF — verbatim (translated only if the brief asks for another language); headline may be the offer itself; a text the brief does not give is \"\" . Only when textsFree is true write the missing ones yourself (headline ≤ 40 chars, cta ≤ 20), still without promises or figures the brief lacks. src: {headline, sub, cta} — for each the exact quote from the brief it was taken from (in the brief's language) or the image id where it is printed; \"\" if you wrote it, visual (Russian, concrete: hero, scene, objects, light; people and characters ONLY if the brief or its images ask for them), presetId — the BEST template from the catalog below for this banner, presetWhy (Russian, one sentence), altPresetId — the second-best template with a clearly DIFFERENT look (another layout or style, not a near-duplicate), altWhy (Russian, one sentence), mainRefId (image id with role main to put into the banner, else null), requirementIds." : "- banners: [] (this tool does not make banners); sizes: []; sizeGroups: [].",
    spec.banners ? "- sizes: every exact pixel size the brief asks for, as {w,h,label} (label: platform, Russian). sizeGroups: resize groups for the platforms the brief mentions (ids below; none mentioned and no sizes → social-posts, stories, web-horizontal)." : "",
    spec.planInstructions ? `- plan: ${spec.planInstructions}\n  plan shape: ${spec.planShape}` : "- plan: {}",
    "- links: an operator / casino / bookmaker site is role brand.",
    "- requirements: a CHECKLIST of everything the finished creatives must satisfy — required texts, offer, mandatory visual elements, legal, brand, formats. Concrete and checkable, Russian, ids r1, r2…",
    "  exact: ONLY for text that must literally appear on the creative — the string EXACTLY as it must be printed, in the creatives' language (e.g. the localized offer numbers «100% … 5 000 000 so‘m», the CTA, «18+»). Empty for everything else (language, style, formats, brand colours).",
    "- cannot: what we cannot do as written (video, animation timing, exact fonts, licensed characters…), Russian.",
    "- assumptions: what the brief does not say and you decided (Russian), so the client sees it.",
    "- questions: 0–2 questions ONLY for critical gaps that would make the creatives wrong or useless if guessed: a promo brief with no offer at all, an unclear target language/geo, contradicting requirements. NOT for style, colours, sizes or anything you can decide well yourself. Each {id, text (Russian, short), field: offer|language|brand|cta|other, options (2–3 short Russian answers; for a missing offer include one like «Без оффера — только бренд»; do not ask about missing headline or button texts — we ask that ourselves), custom (true if a typed answer makes sense)}. The CLARIFICATIONS block, when present, already answers earlier questions — then ask nothing again.",
    "Never invent an offer, brand, numbers or creative texts the brief does not contain.",
    "",
    spec.banners && templates.length ? "TEMPLATE CATALOG (id — name: description):\n" + templates.map((t) => `${t.id} — ${t.name}: ${t.description}`).join("\n") + "\n" : "",
    spec.banners ? "RESIZE GROUPS:\n" + SIZE_GROUPS + "\n" : "",
    "Return STRICT JSON with exactly these keys: summary, language, geo, audience, brand{name,site,colors}, offer, conditions[], textsFree, legal[], style{direction,palette,mood}, images[{id,role,note}], links[{url,role,note}], banners[{name,aspect,headline,sub,cta,src{headline,sub,cta},visual,presetId,presetWhy,altPresetId,altWhy,mainRefId,requirementIds}], sizes[{w,h,label}], sizeGroups[], requirements[{id,text,kind,exact}], cannot[], assumptions[], questions[], plan.",
  ]
    .filter(Boolean)
    .join("\n");

function bundlePrompt(b: TzBundle): string {
  const links = b.links.length
    ? "\n\nLINKS (opened by us):\n" +
      b.links
        .map((l) =>
          l.ok
            ? `- ${l.url} [${l.kind}] «${l.name}»${l.title ? ` title: «${l.title}»` : ""}${l.description ? ` description: «${l.description}»` : ""}${l.text ? `\n  page text: ${l.text.slice(0, 1500)}` : ""}`
            : `- ${l.url} — could not open (${l.error ?? "error"})`,
        )
        .join("\n")
    : "";
  const imgs = b.images.length ? `\n\nIMAGES: ${b.images.map((i) => `${i.id} (${i.from})`).join(", ")} — attached below in this order.` : "";
  return `BRIEF (ТЗ):\n"""${b.text || "(no text — only images/links)"}"""${links}${imgs}`;
}

const s = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const arr = <T,>(v: unknown, f: (x: unknown) => T | null, max = 20): T[] =>
  Array.isArray(v) ? v.map(f).filter((x): x is T => x !== null).slice(0, max) : [];
const hex = (v: unknown) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim() : null);

export function normalizeJob(
  j: Record<string, unknown>,
  b: TzBundle,
  templates: TemplateInfo[],
  product: TzProduct = "banner",
): TzJob {
  const spec = TZ_PLANS[product];
  const ids = new Set(templates.map((t) => t.id));
  const imgIds = new Set(b.images.map((i) => i.id));
  const groups = new Set(BANNER_SIZE_GROUPS.map((g) => g.id));
  const o = (x: unknown) => (x && typeof x === "object" ? (x as Record<string, unknown>) : {});
  const brand = o(j.brand);
  const style = o(j.style);
  const requirements = arr<TzRequirement>(j.requirements, (x) => {
    const r = o(x);
    const text = s(r.text, 240);
    if (!text) return null;
    const kinds = ["text", "offer", "visual", "legal", "brand", "format", "other"];
    return { id: s(r.id, 8) || "r", text, kind: (kinds.includes(String(r.kind)) ? r.kind : "other") as TzRequirement["kind"], exact: s(r.exact, 160) || undefined };
  }, 30).map((r, i, all) => ({
    ...r,
    // id модели — на них ссылаются баннеры; кривые или повторные — по порядку.
    id: /^r\d+$/.test(r.id) && all.findIndex((x) => x.id === r.id) === i ? r.id : `r${i + 1}`,
  }));
  // Тексты — из ТЗ: у каждого цитата-источник, и она должна там быть. Придумывать можно,
  // только если ТЗ разрешило, и без обещаний, которых в нём нет.
  const briefText = [b.text, ...b.links.map((l) => l.text ?? "")].join("\n");
  const textsFree = j.textsFree === true || b.text.includes(TEXTS_FREE_ANSWER);
  const fromBrief = (text: string, src: unknown) => {
    const quote = s(src, 300);
    if (!text || quotedIn(text, briefText) || imgIds.has(quote) || (quote && quotedIn(quote, briefText))) return text;
    return textsFree && !unsupported(text, briefText).length ? text : "";
  };
  let banners = arr<TzBanner>(j.banners, (x) => {
    const r = o(x);
    const src = o(r.src);
    const aspect = (TZ_RATIOS as readonly string[]).includes(String(r.aspect)) ? (r.aspect as TzBanner["aspect"]) : "16:9";
    const presetId = ids.has(String(r.presetId)) ? String(r.presetId) : templates[0]?.id ?? "preset1";
    const ref = String(r.mainRefId ?? "");
    return {
      name: s(r.name, 80) || "Баннер",
      aspect,
      headline: fromBrief(s(r.headline, 60), src.headline),
      sub: fromBrief(s(r.sub, 80), src.sub),
      cta: fromBrief(s(r.cta, 28), src.cta),
      visual: s(r.visual, 900),
      presetId,
      presetWhy: s(r.presetWhy, 240),
      altPresetId: ids.has(String(r.altPresetId)) && String(r.altPresetId) !== presetId ? String(r.altPresetId) : undefined,
      altWhy: s(r.altWhy, 240) || undefined,
      mainRefId: imgIds.has(ref) ? ref : null,
      requirementIds: arr(r.requirementIds, (y) => (typeof y === "string" ? y : null)),
    };
  }, 8);
  if (!spec.banners) banners = [];
  else if (!banners.length)
    banners = [{ name: "Баннер", aspect: "16:9", headline: "", sub: "", cta: "", visual: "", presetId: templates[0]?.id ?? "preset1", presetWhy: "", mainRefId: null, requirementIds: [] }];
  // Текстов в ТЗ нет и придумывать не разрешили — просим их у клиента (один раз).
  const textQuestion = (): TzQuestion[] => {
    const animates = product === "gif" && o(j.plan).source === "attached";
    if (!spec.banners || animates || textsFree || b.text.includes("CLARIFICATIONS (")) return [];
    const noHead = !s(j.offer, 200) && banners.some((x) => !x.headline);
    const noCta = banners.some((x) => !x.cta);
    if (!noHead && !noCta) return [];
    const what = noHead && noCta ? "текстов для баннера" : noHead ? "заголовка для баннера" : "текста кнопки";
    return [
      {
        id: "q",
        text: `В ТЗ нет ${what} — что написать?`,
        field: noHead ? "other" : "cta",
        options: [TEXTS_FREE_ANSWER, noHead && noCta ? "Без текстов" : noHead ? "Без заголовка" : "Без кнопки"],
        custom: true,
      },
    ];
  };
  const roles = ["style", "main", "brand", "character", "layout", "irrelevant"];
  const linkRoles = ["brand", "game", "reference", "competitor", "other"];
  return {
    summary: s(j.summary, 600),
    language: s(j.language, 8) || "ru",
    geo: s(j.geo, 80),
    audience: s(j.audience, 160),
    brand: { name: isGenericBrand(s(brand.name, 60)) ? "" : s(brand.name, 60), site: s(brand.site, 200), colors: arr(brand.colors, hex, 4) },
    offer: s(j.offer, 200),
    legal: arr(j.legal, (x) => s(x, 200) || null, 5),
    conditions: arr(j.conditions, (x) => s(x, 120) || null, 6),
    textsFree,
    style: { direction: s(style.direction, 600), palette: arr(style.palette, hex, 4), mood: s(style.mood, 120) },
    images: arr(j.images, (x) => {
      const r = o(x);
      const id = String(r.id ?? "");
      if (!imgIds.has(id)) return null;
      return { id, role: (roles.includes(String(r.role)) ? r.role : "style") as TzJob["images"][number]["role"], note: s(r.note, 200) };
    }, 8),
    links: arr(j.links, (x) => {
      const r = o(x);
      const url = s(r.url, 300);
      if (!url) return null;
      return { url, role: (linkRoles.includes(String(r.role)) ? r.role : "other") as TzJob["links"][number]["role"], note: s(r.note, 200) };
    }, 8),
    banners,
    sizes: arr(j.sizes, (x) => {
      const r = o(x);
      const w = Math.round(Number(r.w)), h = Math.round(Number(r.h));
      return w >= 50 && h >= 50 && w <= 4000 && h <= 4000 ? { w, h, label: s(r.label, 60) } : null;
    }, 20),
    sizeGroups: arr(j.sizeGroups, (x) => (typeof x === "string" && groups.has(x) ? x : null), 6),
    requirements,
    cannot: arr(j.cannot, (x) => s(x, 240) || null, 10),
    assumptions: arr(j.assumptions, (x) => s(x, 240) || null, 10),
    questions: arr<TzQuestion>(j.questions, (x) => {
      const q = o(x);
      const text = s(q.text, 200);
      const fields = ["offer", "language", "brand", "cta", "other"];
      if (!text) return null;
      return {
        id: s(q.id, 12) || "q",
        text,
        field: (fields.includes(String(q.field)) ? q.field : "other") as TzQuestion["field"],
        options: arr(q.options, (y) => s(y, 80) || null, 3),
        custom: q.custom !== false,
      };
    }, 2).concat(textQuestion()).map((q, i) => ({ ...q, id: `q${i + 1}` })),
    product,
    plan: (() => {
      const raw = o(j.plan);
      try {
        return spec.normalize ? spec.normalize(raw, briefText) : raw;
      } catch {
        return {};
      }
    })(),
  };
}

/** Язык пояснений (summary, «почему», вопросы, заметки) — язык интерфейса; тексты креативов от него не зависят. */
const EXPLAIN_LANG: Record<string, string> = { en: "English", uk: "Ukrainian" };
export const explainIn = (prompt: string, uiLang?: string) =>
  uiLang && EXPLAIN_LANG[uiLang] ? prompt.replace(/\bRussian\b(?! words)/g, EXPLAIN_LANG[uiLang]) : prompt;

export async function understandTz(
  b: TzBundle,
  templates: TemplateInfo[],
  _apiKey: string,
  product: TzProduct = "banner",
  model: string = TZ_MODEL,
  uiLang?: string,
): Promise<{ job: TzJob; usage: unknown; model: string; ms: number }> {
  const spec = TZ_PLANS[product];
  const parts: LlmPart[] = [{ type: "text", text: bundlePrompt(b) }];
  for (const im of b.images) parts.push({ type: "image", url: im.src, detail: "high" });
  const r = await llmJson({ model, system: explainIn(SYSTEM(templates, spec), uiLang), parts, effort: TZ_EFFORT, maxTokens: 32_000, timeoutMs: 170_000 });
  // usage — в форме OpenAI с готовой ценой: lib/usage.extractUsage возьмёт cost как есть.
  return { job: normalizeJob(r.json, b, templates, product), usage: { usage: r.usage }, model: r.model, ms: r.ms };
}
