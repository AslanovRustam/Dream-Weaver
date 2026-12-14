// Набор текста слоёных баннеров (bannerLayers): чистка прочитанных с мастера текстов и
// афиша — крупное число, заголовок, условия — самым крупным кеглем под свободное место.
// Без DOM: проверяется в scripts/banner-layers-check.mts.
//
// Правила:
//  • каждая строка подгоняется к ширине сама — длинное условие не мельчит число и заголовок;
//  • главное число оффера — самая крупная строка, заголовок крупнее условий;
//  • не влезло — сжимаем оффер, потом убираем условия, потом заголовок; пусто не бывает.
import type { BannerTexts, Measure } from "./bannerLayers";

/**
 * Смысловые куски строки — переносим только между ними, чтобы не рвать логику оффера:
 * «+» / «и» идут вместе со следующим («+ 500 фриспинов» целиком на новую строку),
 * предлог — со своим числом («до 50 000 ₽»), число — со своим словом («500 фриспинов»).
 */
export function wrapUnits(text: string): string[][] {
  // «50 000», «1 000 000» — одно слово: разряды не разносим по строкам.
  const words = text
    .replace(/(\d)\s(?=\d{3}\b)/g, "$1\u00a0")
    .split(/[ \t\n]+/)
    .filter(Boolean);
  const isSep = (w: string) => /^(\+|&|и|і|та|and|y|e|und|et|ve)$/i.test(w);
  const isPrep = (w: string) => /^(до|от|на|за|по|из|up|to|of|bis|до\.)$/i.test(w);
  const isNum = (w: string) => /\d/.test(w);
  const units: string[][] = [];
  let cur: string[] = [];
  words.forEach((w, i) => {
    cur.push(w);
    const next = words[i + 1];
    const glue =
      next !== undefined &&
      // Разделитель условий — в конце строки, не в начале.
      // Тире «Динамо — Чорноморець» — в конце строки, не в начале следующей.
      (next === "·" || /^[—–-]$/.test(next) || isSep(w) || isPrep(w) || (isNum(w) && !isNum(next) && !isSep(next) && !isPrep(next)));
    if (!glue) {
      units.push(cur);
      cur = [];
    }
  });
  if (cur.length) units.push(cur);
  return units;
}

/** «+200% до 50 000 ₽ и 500 фриспинов» → «+200% до 50K ₽ + 500 FS». */
export function compactOffer(t: string): string {
  return (
    t
      .replace(/(\d)[\s  .,]?000[\s  .,]?000\b/g, "$1M")
      .replace(/(\d+)[\s  .,]000\b/g, "$1K")
      .replace(/\s(и|і|та|and)\s/gi, " + ")
      // \w в JS — только латиница: окончания кириллицей ловим явно («фриспинов» целиком).
      .replace(/фри\s?спин[а-яёії]*|free\s?spins?|фриспін[а-яёії]*/gi, "FS")
      .replace(/фрибет[а-яёії]*/gi, "FB")
      .replace(/\s+/g, " ")
      .trim()
  );
}

/** Оффер → строки афиши: число крупно (акцентом), слова к нему — строкой мельче. */
export function offerRows(offer: string): { text: string; rel: number; accent: boolean }[] {
  const parts = offer
    .split(/\s(?:\+|и|і|та|and|y|e|und|et|ve)\s(?=[+\d])/i)
    .map((p) => p.trim())
    .filter(Boolean);
  const rows: { text: string; rel: number; accent: boolean }[] = [];
  parts.forEach((p, i) => {
    if (i) rows.push({ text: "+", rel: 0.45, accent: true });
    // Валюта, K/M и FS — вместе с числом: «€500», «50K ₽», «500 FS»; одинокий «₽» строкой — обрыв.
    const mm =
      /^(\D*?)\s*([+\-]?[€$£₽₴₸₺]?\s?\d(?:[\d.,]|\s(?=\d{3}(?!\d)))*\s?%?(?:[KMКМ](?!\p{L}))?(?:\s?(?:[€$£₽₴₸₺]|zł|FS|FB)(?![\p{L}\d]))?|x\d[\d.]*)\s*(.*)$/iu.exec(
        p,
      );
    if (!mm) {
      rows.push({ text: p.toUpperCase(), rel: 0.5, accent: false });
      return;
    }
    const [, pre, num, post] = mm;
    if (pre.trim()) rows.push({ text: pre.trim().toUpperCase(), rel: 0.36, accent: false });
    rows.push({ text: num.trim(), rel: 1, accent: true });
    if (post.trim()) rows.push({ text: post.trim().toUpperCase(), rel: 0.38, accent: false });
  });
  return rows;
}

/**
 * Мелкая полоса (468×60, 320×100, 320×50): главное — читаемый оффер. Не влезает читаемо —
 * убираем по очереди дисклеймер, лого, кнопку (правило пользователя, 08.12.2026).
 */
export const isMicroStrip = (s: { w: number; h: number }) => s.h <= 100 && s.w <= 468 && s.w / s.h >= 3;
/** Читаемый кегль оффера на мелкой полосе, px. */
export const MICRO_READ_PX = 10;

/** Главная часть оффера — до первого «+ / и»: «+200% до 50K ₽». */
export function mainPart(t: string): string {
  const c = compactOffer(t);
  return c.split(/\s\+\s/)[0].trim();
}

/** Подпись оффера одной строкой: «50 000 ₽» → «50 000 ₽» без повторов и обрывков. */
const FIG = /[+\-]?\d(?:[\d.,]|\s(?=\d{3}\b))*\s?%?/g;
const figKey = (x: string) => x.replace(/[\s.,+]/g, "");

/**
 * Оффер с мастера бывает склеен из нескольких надписей: «150% UP TO 500 EUR 150% bonus on
 * first deposit 500 maximum bonus available». Повтор числа — это уже другая запись того же
 * оффера: главное — до повтора, остаток без чисел — мелкая подпись (note).
 */
export function splitOffer(offer: string): { main: string; note: string } {
  const s = offer.replace(/\s+/g, " ").trim();
  const seen = new Set<string>();
  for (const m of s.matchAll(FIG)) {
    const at = m.index;
    const key = figKey(m[0]);
    const before = s.slice(0, at).trim();
    // «100 + 100 FS», «100 и 100» — две части оффера, а не повтор.
    const joined = /(?:\+|&|\b(?:and|y|e|und|et|ve|x|up to|to|bis)|(?:^|\s)(?:и|і|та|до))$/i.test(before) || m[0].startsWith("+");
    if (seen.has(key) && !joined) {
      const main = before.replace(/[\s,;·|–—-]+$/, "");
      const note =
        s
          .slice(at)
          .split(FIG)
          .map((x) => x.replace(/^[\s.,;:·|–—-]+|[\s.,;:·|–—-]+$/g, ""))
          .find((x) => x.length <= 34 && x.split(" ").length >= 2) ?? "";
      return { main, note };
    }
    seen.add(key);
  }
  return { main: s, note: "" };
}

/** Тексты без повторов — и только что прочитанные, и сохранённые в карточке раньше. */
export function cleanTexts<T extends BannerTexts>(t: T): T {
  let offer = t.offer ?? "";
  const headline = (t.headline ?? "").replace(/\s+/g, " ").trim();
  // Заголовок внутри оффера («Welcome bonus 150%» под заголовком «Welcome bonus»).
  if (headline && /\d/.test(offer) && !/\d/.test(headline)) {
    const i = offer.toUpperCase().indexOf(headline.toUpperCase());
    if (i === 0) offer = offer.slice(headline.length).replace(/^[\s:–—-]+/, "");
  }
  const { main, note } = splitOffer(offer);
  return { ...t, headline, offer: main, note: t.note || note || undefined };
}

// ---------------------------------------------------------------- афиша

export type PosterRow = { text: string; size: number; accent: boolean; gap: number };
export type PosterText = { headline: string; offer: string; note?: string };

type Cls = "head" | "num" | "word" | "note";
type Item = { text: string; cls: Cls; accent: boolean; join?: boolean };

/** Высота строки в кеглях: у надписей-ассетов буквы выше, чем у шрифта. */
export const LINE = 1.1;

/** Кегль, при котором строка займёт ровно maxW (ширина растёт линейно). */
export const fontSizer =
  (m: Measure, fontAt: (size: number) => string) =>
  (text: string, maxW: number): number => {
    const w = m(text, fontAt(100));
    if (w <= 0) return 0;
    // Ширина шрифта с хинтингом не совсем линейна — запас процент.
    return ((maxW * 100) / w) * 0.99;
  };

/** Куски строки → ровно n строк поровну по ширине; null — столько строк не выйдет. */
function balance(text: string, n: number, widthOf: (s: string) => number): string[] | null {
  const u = wrapUnits(text).map((x) => x.join(" "));
  if (n > u.length) return null;
  let best: { lines: string[]; w: number } | null = null;
  const go = (at: number, left: number, acc: string[]) => {
    if (left === 1) {
      const lines = [...acc, u.slice(at).join(" ")];
      const w = Math.max(...lines.map(widthOf));
      if (!best || w < best.w) best = { lines, w };
      return;
    }
    for (let i = at + 1; i <= u.length - left + 1; i++) go(i, left - 1, [...acc, u.slice(at, i).join(" ")]);
  };
  if (u.length > 12) {
    // Длинный текст — жадно: перебор не нужен.
    const all = u.map(widthOf).reduce((a, b) => a + b, 0);
    const lines: string[] = [];
    let cur = "";
    for (const x of u) {
      const t = cur ? `${cur} ${x}` : x;
      if (cur && lines.length < n - 1 && widthOf(t) > all / n) {
        lines.push(cur);
        cur = x;
      } else cur = t;
    }
    if (cur) lines.push(cur);
    return lines;
  }
  go(0, n, []);
  return (best as { lines: string[] } | null)?.lines ?? null;
}

/** Строки оффера: «+» перед следующим числом — в той же строке, слова — отдельной. */
function offerItems(offer: string): Item[] {
  const out: Item[] = [];
  let plus = false;
  for (const r of offerRows(offer)) {
    if (r.text === "+") {
      plus = true;
      continue;
    }
    const text = plus && !r.text.startsWith("+") ? `+ ${r.text}` : r.text;
    plus = false;
    // Крупным — только первое число оффера. Следующее («+ 100 фриспинов») — одной строкой
    // акцентом помельче: два одинаковых гиганта спорят, и не ясно, что главное.
    const prev = out[out.length - 1];
    if (prev?.join) {
      prev.text = `${prev.text} ${text}`;
      delete prev.join;
      continue;
    }
    if (r.rel === 1 && out.some((i) => i.cls === "num")) {
      out.push({ text, cls: "word", accent: true, join: true });
      continue;
    }
    out.push({ text, cls: r.rel === 1 ? "num" : r.rel >= 0.5 ? "head" : "word", accent: r.accent });
  }
  for (const i of out) delete i.join;
  return out;
}

/**
 * Афиша в колонку colW × zoneH: перебираем сжатие текста, число строк заголовка и пропорции,
 * берём раскладку с самой большой площадью букв. null — только если текста нет вовсе.
 */
export function poster(
  m: Measure,
  fontAt: (size: number) => string,
  t: PosterText,
  colW: number,
  zoneH: number,
  minPx: number,
  /** Длинные (4+ слова) строки оффера — только в две строки: колонка рядом с кнопкой. */
  splitLong: boolean | number = false,
  /** Потолок строк оффера к числу (доля); по умолчанию — по форме колонки. */
  wordK?: number,
): { rows: PosterRow[]; height: number } | null {
  const fit = fontSizer(m, fontAt);
  const widthOf = (s: string) => m(s, fontAt(100));
  const headline = t.headline.trim().toUpperCase();
  const offer = t.offer.trim();
  // Юр. строка — обычным регистром: капсом она кричит громче оффера.
  const note = (t.note ?? "").trim();
  const variants: { h: string; o: string; n: string; k: number }[] = [];
  const add = (h: string, o: string, n: string, k: number) => {
    if ((h || o) && !variants.some((v) => v.h === h && v.o === o && v.n === n)) variants.push({ h, o, n, k });
  };
  // Условие из ТЗ обязательно: влезает читаемо — раскладка с ним главнее более крупных букв.
  if (note) {
    add(headline, offer, note, 3);
    add(headline, compactOffer(offer), note, 2.8);
  }
  add(headline, offer, "", 1);
  add(headline, compactOffer(offer), "", 0.94);
  // Половина оффера с заголовком — хуже, чем весь оффер без заголовка.
  add(headline, mainPart(offer), "", 0.5);
  add("", offer, "", 0.55);
  // Оффер целиком (сжатый) главнее заголовка: без «+100 FS» баннер обещает меньше, чем ТЗ.
  add("", compactOffer(offer), "", 0.58);
  add("", mainPart(offer), "", 0.35);
  add(headline, "", "", 0.2);

  let best: { rows: PosterRow[]; height: number; score: number; full: number } | null = null;
  // Оффер дословно (как в ТЗ) главнее сжатого («300K ₸ + 100 FS»), сжатый — главнее половины
  // оффера, как бы крупно та ни вышла: сокращаем, только когда дословно не влезает читаемо.
  const tier = (o: string) => (!offer ? 2 : o === offer ? 2 : o && o === compactOffer(offer) ? 1 : 0);
  for (const min of [minPx, Math.min(minPx, 8), 7, 5])
    for (const v of variants) {
      if (best && min !== minPx) break;
      const items = offerItems(v.o);
      const hasNum = items.some((i) => i.cls === "num");
      const words = v.h.split(" ").filter(Boolean).length;
      for (let nh = v.h ? 1 : 0; nh <= (v.h ? Math.min(6, words) : 0); nh++) {
        const hl = nh ? balance(v.h, nh, widthOf) : [];
        if (!hl) continue;
        // Число — с какого числа слов строку оффера обязательно бить: узкая башня (120×600) бьёт
        // всё от двух слов и может в три строки — так буквы крупнее.
        const narrow = typeof splitLong === "number";
        for (const [nw, nl] of v.n ? [[1, 1], [2, 1], [1, 2], [2, 2], [1, 3], [2, 3]] : narrow ? [[2, 0], [3, 0]] : [[1, 0], [2, 0]])
          for (const rh of [0.85, 0.66, 0.5]) {
            const list: Item[] = hl.map((text) => ({ text, cls: "head", accent: false }));
            let dead = false;
            const minWords = typeof splitLong === "number" ? splitLong : 4;
            const long = (it: Item) => it.cls !== "num" && it.text.split(" ").filter(Boolean).length >= minWords;
            if (splitLong && nw === 1 && items.some(long)) continue;
            for (const it of items) {
              if (it.cls === "num" || nw === 1 || (splitLong && !long(it))) list.push(it);
              else {
                const ls = balance(it.text, Math.min(nw, it.text.split(" ").filter(Boolean).length), widthOf);
                if (ls) ls.forEach((text) => list.push({ ...it, text }));
                else list.push(it);
              }
            }
            if (nw >= 2 && !narrow && !items.some((i) => i.cls !== "num")) dead = true;
            if (dead) continue;
            if (v.n) {
              const ls = balance(v.n, nl, widthOf);
              if (!ls) continue;
              ls.forEach((text) => list.push({ text, cls: "note", accent: false }));
            }
            // Кегль класса — по самой длинной его строке.
            const lim = (c: Cls) => Math.min(Infinity, ...list.filter((i) => i.cls === c).map((i) => fit(i.text, colW)));
            const L = { head: lim("head"), num: lim("num"), word: lim("word"), note: lim("note") };
            const rel = { head: hasNum ? rh : 1, num: 1, word: 0.52, note: 0.22 };
            const sizeAt = (k: number): Record<Cls, number> => {
              const num = Math.min(L.num, k);
              const head = Math.min(L.head, k * rel.head, hasNum ? num * 0.92 : Infinity);
              const word = Math.min(L.word, k * rel.word, hasNum ? num * (wordK ?? (narrow ? 0.75 : splitLong && zoneH > 150 ? 0.46 : 0.62)) : Infinity);
              const top = hasNum ? num : head;
              // Условия — мельче слов оффера: иначе «18+ | T&Cs» читается раньше «Welcome Bonus».
              const below = list.some((i) => i.cls === "word") ? word * 0.7 : Infinity;
              return { num, head, word, note: Math.min(L.note, k * rel.note, top * 0.24, below) };
            };
            const build = (k: number) => {
              const z = sizeAt(k);
              const rows: PosterRow[] = [];
              let height = 0;
              list.forEach((it, i) => {
                // Юр. строка мельче оффера, но не мельче читаемого минимума.
                const size = it.cls === "note" ? Math.max(z.note, Math.min(L.note, Math.max(7, min * 0.85))) : z[it.cls];
                const prev = list[i - 1];
                const gap = !prev ? 0 : prev.cls === "head" && it.cls !== "head" ? size * 0.14 + z.head * 0.1 : it.cls === "note" && prev.cls !== "note" ? size * 0.5 : 0;
                rows.push({ text: it.text, size, accent: it.accent, gap });
                height += gap + size * LINE;
              });
              return { rows, height };
            };
            const ok = (b: { rows: PosterRow[]; height: number }) => b.height <= zoneH;
            let lo = min, hi = Math.min(colW, zoneH);
            if (!ok(build(lo))) continue;
            for (let i = 0; i < 18; i++) {
              const mid = (lo + hi) / 2;
              if (ok(build(mid))) lo = mid;
              else hi = mid;
            }
            const b = build(lo);
            const noteMin = min * 0.85;
            if (b.rows.some((r, i) => r.size < (list[i].cls === "note" ? noteMin : min))) continue;
            const w = { num: 1.35, head: 1, word: 0.8, note: 0.4 };
            const ink = b.rows.reduce((s, r, i) => s + w[list[i].cls] * r.size * Math.min(colW, m(r.text, fontAt(r.size))), 0);
            // Одна тонкая строка заголовка во всю ширину читается хуже двух крупных.
            const score = v.k * Math.sqrt(ink * Math.max(...b.rows.map((r) => r.size)));
            const full = tier(v.o);
            if (!best || full > best.full || (full === best.full && score > best.score)) best = { ...b, score, full };
          }
      }
    }
  if (best) return { rows: best.rows, height: best.height };
  // Совсем тесно: главное одной строкой, какой бы мелкой она ни вышла.
  const last = (mainPart(offer) || headline).toUpperCase();
  if (!last) return null;
  const size = Math.max(5, Math.min(fit(last, colW), zoneH / LINE));
  return { rows: [{ text: last, size, accent: /\d/.test(last), gap: 0 }], height: size * LINE };
}

// ---------------------------------------------------------------- полоса

export type StripLine = { text: string; x: number; y: number; size: number; accent: boolean; body?: boolean };

/** Текст полосы colW × h (x — от левого края колонки): число крупно + строки справа, две строки или одна. */
export function stripText(
  m: Measure,
  fontAt: (size: number) => string,
  t: PosterText,
  colW: number,
  h: number,
  roomy = false,
): StripLine[] {
  const fit = fontSizer(m, fontAt);
  const headline = t.headline.trim().toUpperCase();
  const offer = t.offer.trim();
  // roomy — крупная полоса: места хватает, сокращать слова и бросать заголовок незачем.
  const minPx = roomy ? h * 0.075 : Math.max(7.5, h * 0.11);
  let best: { lines: StripLine[]; score: number; rank: number } | null = null;
  const inkOf = (l: StripLine) => (l.accent ? 1.35 : 1) * l.size * Math.min(colW, m(l.text, fontAt(l.size)));
  /** rank: 2 — оффер дословно, 1 — сжатый, 0 — половина оффера или только заголовок. */
  let rank = 0;
  const take = (lines: StripLine[], k: number, min = minPx) => {
    if (lines.some((l) => l.size < min)) return;
    // Мелкая строка рядом с гигантским числом не читается: считаем и самую крупную, и самую мелкую.
    const z = lines.map((l) => l.size);
    const score = k * Math.sqrt(lines.reduce((s, l) => s + inkOf(l), 0)) * Math.sqrt(Math.min(...z));
    if (!best || rank > best.rank || (rank === best.rank && score > best.score)) best = { lines, score, rank };
  };
  /** Строки друг под другом, слева; кегль каждой — по ширине и потолку. */
  const stack = (rows: { text: string; cap: number; accent: boolean }[], x: number, w: number): StripLine[] => {
    let z = rows.map((r) => Math.min(r.cap, fit(r.text, w)));
    const tot = z.reduce((a, b) => a + b * LINE, 0);
    // Крупная полоса: строка заголовка чуть отделена от оффера.
    const air = roomy && rows.length > 1 && !rows[0].accent ? h * 0.06 : 0;
    const room = h * (roomy ? 1 : 0.86) - air;
    if (tot > room) z = z.map((s) => (s * room) / tot);
    let y = (h - air - z.reduce((a, b) => a + b * LINE, 0)) / 2;
    return rows.map((r, i) => {
      const line = { text: r.text, x, y: y + (z[i] * LINE) / 2, size: z[i], accent: r.accent };
      y += z[i] * LINE + (i === 0 ? air : 0);
      return line;
    });
  };
  const run = (min: number) => {
    const seen = new Set<string>();
    for (const [vo, k] of [[offer, 1], [compactOffer(offer), roomy ? 0.7 : 0.92], [mainPart(offer), roomy ? 0.4 : 0.7]] as const) {
      if (!vo || seen.has(vo)) continue;
      seen.add(vo);
      rank = vo === offer ? 2 : vo === compactOffer(offer) ? 1 : 0;
      const up = vo.toUpperCase();
      for (const head of headline ? [headline, ""] : [""]) {
        const kh = headline && !head ? k * (roomy ? 0.4 : 0.72) : k;
        // Заголовок над оффером.
        if (head) {
          // Оффер главнее: заголовок над ним не крупнее.
          const os = Math.min(h * (roomy ? 0.58 : 0.5), fit(up, colW));
          take(stack([{ text: head, cap: Math.min(h * 0.34, os * 0.95), accent: false }, { text: up, cap: os, accent: true }], 0, colW), kh, min);
          const two = roomy ? balance(up, 2, (s) => m(s, fontAt(100))) : null;
          if (two) {
            const ts = Math.min(h * 0.34, ...two.map((x) => fit(x, colW)));
            take(stack([{ text: head, cap: Math.min(h * 0.3, ts * 0.8), accent: false }, ...two.map((text) => ({ text, cap: ts, accent: true }))], 0, colW), kh, min);
          }
        }
        else {
          take(stack([{ text: up, cap: h * (roomy ? 0.75 : 0.6), accent: true }], 0, colW), kh, min);
          const two = balance(up, 2, (s) => m(s, fontAt(100)));
          if (two) take(stack(two.map((text) => ({ text, cap: h * 0.4, accent: true })), 0, colW), kh, min);
        }
        // Число крупно, справа — заголовок и условие.
        const items = offerItems(vo);
        if (items[0]?.cls === "num") {
          const num = items[0].text;
          const rest = items.slice(1).map((i) => i.text).join(" ");
          const right = [head, rest].filter(Boolean);
          if (!right.length) continue;
          for (let ns = h * 0.62; ns >= h * 0.3; ns -= h * 0.04) {
            const nw = m(num, fontAt(ns));
            const gap = ns * 0.24;
            const w = colW - nw - gap;
            if (w < colW * 0.25) continue;
            const rows = right.map((text, i) => ({ text, cap: Math.min(ns * 0.62, h * (right.length > 1 ? 0.36 : 0.46)), accent: !!rest && i === right.length - 1 && /\d/.test(text) }));
            take([{ text: num, x: 0, y: h / 2, size: ns, accent: true }, ...stack(rows, nw + gap, w)], kh * 1.02, min);
          }
        }
      }
    }
    if (headline) {
      rank = offer ? 0 : 2;
      const k = offer ? 0.25 : 1;
      take(stack([{ text: headline, cap: h * 0.5, accent: false }], 0, colW), k, min);
      for (const n of [2, 3]) {
        const ls = balance(headline, n, (s) => m(s, fontAt(100)));
        if (ls) take(stack(ls.map((text) => ({ text, cap: h * (n === 2 ? 0.38 : 0.28), accent: false })), 0, colW), k, min);
      }
    }
  };
  // Влез только заголовок, а оффер есть — пробуем оффер помельче: без него баннер не обещает
  // того, что в ТЗ («100% Welcome Bonus up to ₦50,000» на 320×50 уступал заголовку из-за 0,2 px).
  const hasOffer = () => !!best && (best as { lines: StripLine[] }).lines.some((l) => l.accent);
  // Влезла только половина оффера («до 300K ₸» без «+ 100 FS») — пробуем целиком мельче, до 6 px.
  const whole = () => !!best && (best as { rank: number }).rank >= 1;
  for (const min of [minPx, 7, 6, 5]) {
    if (best && (!offer || (hasOffer() && (whole() || min < 6)) || min < 6)) break;
    run(min);
  }
  if (best) return (best as { lines: StripLine[] }).lines;
  const last = (mainPart(offer) || headline).toUpperCase();
  if (!last) return [];
  return [{ text: last, x: 0, y: h / 2, size: Math.max(5, Math.min(h * 0.5, fit(last, colW))), accent: true }];
}
