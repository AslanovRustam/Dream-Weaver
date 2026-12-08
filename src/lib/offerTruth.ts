// Обещания на креативе — только из ТЗ. Модель любит «дополнить» баннер: «200 FREE SPINS»,
// «BONUS ON FIRST DEPOSIT», «INSTANT PAYOUTS» — для казино это претензии и отказ модерации.
// Здесь: что обещает надпись (числа и условия), чего из этого нет в ТЗ, и правило для моделей.

import { humanizeOffer } from "./offerText";

type Claim = { key: string; label: string };

const CUR =
  "(?:[$€£₽₴₸₺₼₹]|zł|r\\$|usd|eur|rub|uah|kzt|try|pln|brl|inr|gbp|руб[а-я]*|грн|тенге|евро|євро|доллар[а-я]*)";
const NUM = "\\d{1,3}(?:[ \\u00a0\\u202f.,]\\d{3})+(?!\\d)|\\d+(?:[.,]\\d{1,2})?";
const MULT = "k|к|тыс\\.?|тис\\.?|m|млн";

/** «50 000», «50.000», «50K» → 50000; «1.5» → 1.5. */
function value(raw: string, mult = ""): string {
  const t = raw.replace(/[   ]/g, "");
  const n = /^\d{1,3}(?:[.,]\d{3})+$/.test(t) ? Number(t.replace(/[.,]/g, "")) : Number(t.replace(",", "."));
  const m = /^(?:k|к|тыс|тис)/i.test(mult) ? 1e3 : /^(?:m|м)/i.test(mult) ? 1e6 : 1;
  return String(Math.round(n * m * 100) / 100);
}

/** Условия и выгоды: how — как узнать в надписи (и в ТЗ), also — что ещё в ТЗ их оправдывает. */
const TOPICS: { id: string; how: RegExp; also?: RegExp }[] = [
  {
    id: "no deposit",
    how: /no[- ]deposit|без депозит|бездеп|ohne einzahlung|sin dep[oó]sito|sem dep[oó]sito|senza deposito|sans d[eé]p[oô]t|bez depozytu/i,
  },
  { id: "deposit", how: /deposit|dep[oó]sito|депоз|einzahl|d[eé]p[oô]t|depozyt|пополнен|поповнен|yat[ıi]r[ıi]m/i },
  {
    id: "free spins",
    how: /free ?spins?|фри ?спин|фрі ?спін|(?<![a-zа-яё])(?:fs|фс)(?![a-zа-яё])|freispiel|giros? gratis|rodadas gr[aá]tis|giri gratis|tours gratuits|darmow\S* spin|bedava d[oö]n/i,
  },
  { id: "free bet", how: /free ?bets?|фри ?бет|фрі ?бет|gratiswette|apuestas? gratis|apostas? gr[aá]tis/i },
  { id: "cashback", how: /cash ?back|к[еэ]ш ?б[еэ]к/i },
  { id: "no wager", how: /no[- ]wager|wager[- ]free|без (?:вейджер|отыгрыш|відіграш)|ohne umsatz/i },
  {
    id: "instant payouts",
    how: /(?:instant|fast|quick)\w* (?:pay ?outs?|withdrawals?)|(?:мгновенн|быстр|миттєв|швидк)\S* (?:выплат|вывод|виплат|вивод|виведен)|sofort\S*auszahl/i,
  },
  { id: "guaranteed", how: /guarante|гарант|garant/i },
  { id: "risk-free", how: /risk[- ]free|без риска|без ризик/i },
  { id: "24/7", how: /24 ?\/ ?7/ },
  { id: "new players only", how: /new (?:players|customers) only|только (?:для )?новы|тільки (?:для )?нови/i },
  { id: "promo code", how: /promo ?code|промо ?код/i },
  {
    id: "limited time",
    how: /limited[- ]time|today only|only today|last chance|hurry up|только сегодня|тільки сьогодні|последний шанс|останній шанс|ограниченн\S* (?:врем|предлож)/i,
  },
  { id: "licensed", how: /licen[sc]ed|лиценз|ліценз/i },
  {
    id: "bonus",
    how: /bonus|b[oô]nus|бонус|(?<![a-z])bonos?(?![a-z])/i,
    also: /\d\s*%|free ?spin|фри ?спин|фрі ?спін|free ?bet|фри ?бет|фрі ?бет|cash ?back|к[еэ]ш ?б[еэ]к|подар|gift|reward|наград|нагород|приз|prize/i,
  },
];

const PCT = () => new RegExp(`(${NUM})\\s*%`, "g");
const MONEY = () =>
  new RegExp(`(${CUR})?\\s?(?<![\\d.,])(${NUM})\\s?(${MULT})?(?![a-zа-яё\\d])(?!\\s*[%+:/])(?:\\s?(${CUR})(?![a-zа-яё]))?`, "gi");
const SPINS = () =>
  new RegExp(
    `(${NUM})\\s*(?:fs|фс|free ?spins?|фри ?спин\\S*|фрі ?спін\\S*|freispiele|giros|rodadas|giri|tours|spins?|спин\\S*)(?![a-zа-яё])`,
    "gi",
  );
const TIMES = () => new RegExp(`(?<![a-zа-яё])[xх×]\\s?(${NUM})(?![a-zа-яё\\d])`, "gi");

/** Цвета (#f5b324) — не числа оффера. */
const plain = (s: string) => s.replace(/#[0-9a-f]{6}\b/gi, " ");

/** Что обещает текст. 18+/21+, мелкие числа без единиц (777, счёт, номер на форме) — не обещания. */
export function claimsIn(text: string): Claim[] {
  const out: Claim[] = [];
  const add = (key: string, label: string) => {
    if (!out.some((c) => c.key === key)) out.push({ key, label: label.trim() });
  };
  const t = plain(text).replace(/24 ?\/ ?7/g, " ");
  for (const m of t.matchAll(PCT())) add(`%${value(m[1])}`, m[0]);
  for (const m of t.matchAll(MONEY())) {
    const v = value(m[2], m[3]);
    const year = /^(?:19|20)\d\d$/.test(m[2]);
    if (m[1] || m[4] || (Number(v) >= 1000 && !year)) add(`#${v}`, m[0]);
  }
  for (const m of t.matchAll(SPINS())) add(`#${value(m[1])}`, m[0]);
  for (const m of t.matchAll(TIMES())) add(`#${value(m[1])}`, m[0]);
  for (const topic of TOPICS) {
    const m = topic.how.exec(text);
    if (m) add(topic.id, m[0]);
  }
  return out;
}

/** Все числа ТЗ, в любой записи. */
function numbers(facts: string): { pct: Set<string>; any: Set<string> } {
  const pct = new Set<string>();
  const any = new Set<string>();
  const re = new RegExp(`(${NUM})\\s*(%|(?:${MULT})(?![a-zа-яё]))?`, "gi");
  for (const m of plain(facts).matchAll(re)) (m[2] === "%" ? pct : any).add(value(m[1], m[2] === "%" ? "" : m[2]));
  return { pct, any };
}

/** Обещания надписи, которых нет в ТЗ. Пустое ТЗ — сверять не с чем. */
export function unsupported(text: string, facts: string): string[] {
  if (!facts.trim()) return [];
  const n = numbers(facts);
  return claimsIn(text)
    .filter((c) => {
      if (c.key[0] === "%") return !n.pct.has(c.key.slice(1));
      if (c.key[0] === "#") return !n.any.has(c.key.slice(1));
      const topic = TOPICS.find((x) => x.id === c.key)!;
      return !topic.how.test(facts) && !topic.also?.test(facts);
    })
    .map((c) => c.label);
}

/** Надписи креатива с обещаниями не из ТЗ (целиком, без повторов). */
export const extraClaims = (texts: string[], facts: string): string[] => [
  ...new Set(texts.map((t) => t.replace(/\s+/g, " ").trim()).filter((t) => t && unsupported(t, facts).length)),
];

// ---------------------------------------------------------------- ТЗ как текст

/** «Убрать лишнее» в описании для перерисовки: сам перечень — не ТЗ, в сверку не идёт. */
export const dropNote = (claims: string[]): string =>
  claims.length
    ? `Убери с баннера надписи, которых нет в задании, и ничего не ставь взамен: [[нет в ТЗ: ${claims.join(" | ")}]]`
    : "";
const withoutDropNote = (s: string) => s.replace(/\[\[нет в ТЗ:[\s\S]*?\]\]/g, " ");

/** Форма баннера → всё, что задал человек. */
export function briefFacts(form: object | null | undefined): string {
  if (!form) return "";
  const f = form as Record<string, unknown>;
  const on = (flag: string) => f[flag] !== false;
  const keys = [
    "prompt",
    "subject",
    "slot_name",
    "event_text",
    "event_name",
    "match_datetime",
    "location",
    "brand_name",
    "template_options",
    ...(on("banner_text_enabled") ? ["banner_text"] : []),
    ...(on("button_text_enabled") ? ["button_text"] : []),
    ...(on("subheadline_enabled") ? ["subheadline_text"] : []),
    ...(on("bonus_enabled") ? ["bonus_text"] : []),
  ];
  return withoutDropNote(
    keys
      .map((k) => (typeof f[k] === "string" ? (f[k] as string) : ""))
      .filter(Boolean)
      .join("\n"),
  ).trim();
}

/** Понятое ТЗ → текст для сверки (без предположений движка). */
export function tzFacts(job: {
  summary: string;
  offer: string;
  legal: string[];
  requirements: { text: string; exact?: string }[];
  banners: { headline?: string; sub?: string; cta?: string }[];
  conditions?: string[];
}): string {
  return [
    job.summary,
    job.offer,
    ...(job.conditions ?? []),
    ...(job.legal ?? []),
    ...(job.requirements ?? []).flatMap((r) => [r.text, r.exact ?? ""]),
    ...(job.banners ?? []).flatMap((b) => [b.headline ?? "", b.sub ?? "", b.cta ?? ""]),
  ]
    .filter(Boolean)
    .join("\n");
}

// ---------------------------------------------------------------- тексты — только из ТЗ

const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Разрешение придумать тексты, данное ответом на вопрос (само ТЗ читает модель). */
export const TEXTS_FREE_ANSWER = "Придумайте тексты сами";

/** Есть ли такая цитата в ТЗ: слово в слово или почти (модель правит пробелы и окончания). */
export function quotedIn(quote: string, brief: string): boolean {
  const q = words(quote);
  if (!q.length) return false;
  const w = words(brief);
  if (` ${w.join(" ")} `.includes(` ${q.join(" ")} `)) return true;
  const set = new Set(w);
  return q.length >= 3 && q.filter((x) => set.has(x)).length / q.length >= 0.75;
}

/** Все тексты, которые ТЗ даёт этому баннеру: заголовок, оффер, условия, кнопка, обязательные строки. */
export function tzTexts(
  job: {
    language?: string;
    offer?: string;
    conditions?: string[];
    requirements?: { id: string; kind: string; exact?: string }[];
  },
  banner: { headline?: string; sub?: string; cta?: string; requirementIds?: string[] },
): string[] {
  const lang = job.language || "ru";
  const out: string[] = [];
  const flat = (x: string) => words(x).join(" ");
  const add = (raw: string | undefined) => {
    const t = humanizeOffer((raw ?? "").replace(/[«»\n]+/g, " ").replace(/\s+/g, " ").trim(), lang).slice(0, 160);
    const f = flat(t);
    if (f && !out.some((x) => ` ${flat(x)} `.includes(` ${f} `))) out.push(t);
  };
  add(banner.headline);
  add(banner.sub);
  const ids = banner.requirementIds?.length ? banner.requirementIds : null;
  const reqs = (job.requirements ?? []).filter((r) => r.exact && (!ids || ids.includes(r.id)));
  for (const r of reqs.filter((x) => x.kind === "offer")) add(r.exact);
  // Оффер ТЗ — если его числа ещё не названы (заголовком или переведённой строкой).
  if (job.offer) {
    const said = new Set(claimsIn(out.join("\n")).map((c) => c.key));
    const own = claimsIn(job.offer).map((c) => c.key);
    if (!own.length || own.some((k) => !said.has(k))) add(job.offer);
  }
  for (const c of job.conditions ?? []) add(c);
  for (const r of reqs.filter((x) => x.kind === "text" || x.kind === "legal")) add(r.exact);
  add(banner.cta);
  return out;
}

const TEXTS_HEAD = "ТЕКСТЫ ИЗ ТЗ (на баннере — все, других не добавлять)";
/** Строка в описание баннера: её видит и человек, и правило в конце промпта. */
export const textsLine = (texts: string[]): string =>
  `${TEXTS_HEAD}: ${texts.length ? texts.map((t) => `«${t}»`).join(" · ") : "нет"}`;
/** null — строки нет (форма заполнена руками). */
export function readTextsLine(facts: string): string[] | null {
  const i = facts.indexOf(TEXTS_HEAD);
  if (i < 0) return null;
  const line = facts.slice(i + TEXTS_HEAD.length).split("\n")[0];
  return [...line.matchAll(/«([^»]+)»/g)].map((m) => m[1]);
}

/** Слова строки для сверки с ТЗ: регистр, знаки и разделители тысяч не важны («50,000» = «50 000»). */
const tzWords = (s: string): string[] =>
  s
    .replace(/(\d)[\s  .,](?=\d{3}(?!\d))/g, "$1")
    .toLowerCase()
    .match(/[\p{L}\p{N}%]+/gu) ?? [];

/**
 * Надпись, прочитанная с мастера, — дословно как в ТЗ. Модель пишет «₦50 000» вместо «₦50,000»
 * и приклеивает к офферу соседний бейдж («… Min odds 1.50»): берём строку ТЗ, если её слова все
 * есть в прочитанном и она покрывает его больше чем наполовину (числа — те же). Нет такой —
 * прочитанное как есть.
 */
export function exactFromBrief(read: string, items: string[]): string {
  const r = tzWords(read);
  if (!r.length) return read;
  const have = new Set(r);
  const nums = (ws: string[]) => ws.filter((w) => /\d/.test(w));
  let best = "";
  for (const it of items) {
    const ws = tzWords(it);
    if (!ws.length || !ws.every((w) => have.has(w)) || ws.length * 2 <= r.length) continue;
    // Число строки ТЗ — первое число прочитанного: «100%» оффера, а не «1.50» из бейджа.
    if (nums(ws).length && nums(ws)[0] !== nums(r)[0]) continue;
    if (ws.length > tzWords(best).length) best = it;
  }
  return best || read;
}

/** Латиница, похожая на кириллицу (модели путают «Фрiспiни» и «Фріспіни»), — к кириллице. */
const LOOKALIKE: Record<string, string> = { a: "а", e: "е", i: "і", o: "о", p: "р", c: "с", x: "х", y: "у", k: "к", m: "м", t: "т", h: "н", b: "в" };
const unglyph = (w: string) => (/[а-яёіїєґ]/.test(w) ? w.replace(/[aeiopcxykmthb]/g, (ch) => LOOKALIKE[ch]) : w);

/** Фриспины одним словом: «FS», «ФС», «фриспинов», «фріспінів», «free spins» — одно и то же (оффер разворачивает FS, баннер пишет как в ТЗ). */
function spins(words: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (/^(?:fs|фс|freespins?|фриспин(?:а|ов|ы)?|фріспін(?:и|ів)?)$/.test(w)) out.push("fs");
    else if (w === "free" && /^spins?$/.test(words[i + 1] ?? "")) {
      out.push("fs");
      i++;
    } else out.push(w);
  }
  return out;
}

/**
 * Точный текст ТЗ есть среди надписей, которые проверяющая модель сама прочитала с баннера.
 * Модель иногда отвечает «текста нет», хотя выписала его же («Фріспіни» крупно наверху):
 * такой пункт засчитываем. Порядок слов важен, регистр, знаки и похожие буквы — нет.
 */
export function seenExactly(exact: string, texts: string[]): boolean {
  const want = spins(tzWords(exact).map(unglyph));
  if (!want.length) return false;
  const have = spins(tzWords(texts.join(" \n ")).map(unglyph));
  for (let i = 0; i + want.length <= have.length; i++)
    if (want.every((w, j) => have[i + j] === w)) return true;
  return false;
}

/** Фразы задания с обещаниями и условиями — их баннер обязан показать. */
export function statedClaims(facts: string): string[] {
  const out: string[] = [];
  for (const part of plain(facts).split(/\n|;|(?<=[.!?…])\s+/)) {
    const t = part.replace(/\s+/g, " ").trim();
    if (!t || !claimsIn(t).length || /(?:^|[^а-яё])(?:не (?:пис|пиш|указ|упомин|использ|став|добав|показ)|без (?:слов|упомин)|нельзя|запрещ)|\b(?:do not|don't|never|no mention)\b/i.test(t)) continue;
    const short = t.length <= 160 ? t : t.slice(0, 160).replace(/\s\S*$/, "…");
    if (!out.includes(short)) out.push(short);
  }
  return out.slice(0, 6);
}

/** Описание арт-директора: предложения с числами не из ТЗ выбрасываем — иначе они станут «ТЗ». */
export function dropInventedFigures(text: string, facts: string): string {
  const kept = text.split(/(?<=[.!?…])\s+/).filter((s) => !unsupported(s, facts).some((c) => /\d/.test(c)));
  return kept.join(" ") || text;
}

// ---------------------------------------------------------------- правила для моделей

export const TRUTH_RULE =
  "Never invent promises: no figures, percentages, amounts, free spins, cashback, deposit or wagering conditions, promo codes, deadlines, guarantees, payout speed or licence claims that the brief does not state. If the brief gives no offer, keep the texts generic (mood, game, action).";

/** Люди в кадре — только из описания (баннер по ТЗ). */
export const PEOPLE_RULE =
  "PEOPLE AND CHARACTERS: only those the brief describes (below or above), exactly as described. Add NO other person, presenter, model, dealer or player — even if the template, its layout or its sample shows one; give that place to the brief's own hero or objects.";

/** «Онлайн-казино», «букмекер» — не название бренда. */
export const isGenericBrand = (name: string): boolean =>
  /^(?:(?:an?\s+)?(?:онлайн|online|интернет)?[\s-]*(?:казино|casino|букмекер\S*|bookmaker|sportsbook|слот\S*|slots?|бренд|brand|оператор|operator|generic\b.*)|не указан\S*|нет|none|unknown|n\/a|—|-)$/i.test(name.trim());

/** Бренд баннера по ТЗ: сохранённый в форме логотип годится, только если это тот же бренд. */
export function brandForTz(
  tz: { name: string; logo?: string },
  saved: { name: string; logo: string },
): { name: string; logo: string } {
  const key = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const same = !!key(tz.name) && key(tz.name) === key(saved.name);
  return { name: tz.name.trim(), logo: tz.logo || (same ? saved.logo : "") };
}

/** Правило последней строкой промпта мастера: что из обещаний разрешено именно этому баннеру. */
export function truthBlock(facts: string, adTexts = true): string {
  const said = claimsIn(facts);
  const isFigure = (c: Claim) => c.key[0] === "%" || c.key[0] === "#";
  const figures = said.filter(isFigure).map((c) => `"${c.label}"`);
  const topics = said.filter((c) => !isFigure(c)).map((c) => c.key);
  const banned = TOPICS.filter((t) => !topics.includes(t.id) && !t.also?.test(facts)).map((t) => t.id);
  const texts = readTextsLine(facts);
  const stated = adTexts && !texts ? statedClaims(facts) : [];
  const q = (xs: string[]) => xs.map((t) => `"${t}"`).join("; ");
  const must = texts?.length
    ? `TEXTS FROM THE BRIEF — render EVERY one of them, each once, and NO other advertising text: ${q(texts)}. Keep the wording; translate only if the required output language differs. Hierarchy: headline and offer large, conditions and legal lines smaller but readable, the call to action on the button.`
    : texts
      ? "The brief gives NO advertising texts: render no headline, slogan, offer or button."
      : stated.length
        ? `STATED IN THE BRIEF, so it MUST be on the banner — the offer large, its conditions (deposit, free spins, cashback, guarantees, deadlines, promo code) as a smaller readable line — unless the brief says not to show it: ${q(stated)}. Take the facts, not the instructions around them; say each once.`
        : "";
  return [
    "===== OFFER TRUTH (PRIORITY 0 — overrides the style, template and marketing-copy instructions above) =====",
    "This is regulated gambling advertising: the banner may promise ONLY what the brief states, and it must show what the brief states.",
    ...(must ? [must] : []),
    figures.length
      ? `Figures from the brief — the only offer figures allowed, each at most once: ${figures.join(", ")}. No other percentages, amounts, multipliers, winner counts or jackpot sums.`
      : "The brief states NO offer figures: render no percentages, amounts, free-spin counts, multipliers, winner counts or jackpot sums.",
    `Not in the brief, so do not write about: ${banned.join(", ")}.`,
    "Sample offers, NUMBERS, feature lines and badges in the style description are placeholders — never copy or imitate them. If a text slot of the layout has no text from the brief, leave the slot out: fewer words are better than an invented promise. No conditions, explanations or slogans beyond the brief.",
    "Numerals that are part of game props (777 on reels, card ranks, dice, jersey numbers) are fine.",
  ].join("\n");
}
