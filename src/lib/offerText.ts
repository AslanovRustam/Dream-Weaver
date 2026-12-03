// Оффер из ТЗ — по-человечески: «222fs+50.000rub» → «222 фриспина + 50 000 ₽».
//
// В ТЗ пишут сокращениями: fs/фс — фриспины, rub/руб — рубли, 50.000 — пятьдесят
// тысяч. В креатив это должно попасть как читает игрок: знак валюты, слово
// «фриспины» с правильным окончанием на языке креативов, тысячи через пробел.
// Делается детерминированно (модели тоже просим, но не полагаемся).

/** Коды и сокращения валют → знак. */
const CURRENCY: [RegExp, string][] = [
  [/(?:rub|rur|руб(?:лей|ля|ль)?\.?|р\.)/i, "₽"],
  [/(?:uah|грн\.?|гривен|гривень)/i, "₴"],
  [/(?:eur|euro|евро)/i, "€"],
  [/(?:usd|dollars?|долл(?:аров|ара)?\.?)/i, "$"],
  [/(?:kzt|тенге|тг)/i, "₸"],
  [/(?:try|tl|лир)/i, "₺"],
  [/(?:pln|zl|zł)/i, "zł"],
  [/(?:byn|бел\.?\s?руб\.?)/i, "Br"],
  [/(?:azn|манат)/i, "₼"],
  [/(?:uzs|сум)/i, "сум"],
];

/** «фриспин» с окончанием по числу — для языков, где это важно. */
function spins(n: number, lang: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  const one = m10 === 1 && m100 !== 11;
  const few = m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14);
  switch (lang) {
    case "ru":
      return one ? "фриспин" : few ? "фриспина" : "фриспинов";
    case "uk":
      return one ? "фриспін" : few ? "фриспіни" : "фриспінів";
    case "en":
      return n === 1 ? "free spin" : "free spins";
    case "es":
      return n === 1 ? "giro gratis" : "giros gratis";
    case "de":
      return "Freispiele";
    case "pt":
      return "rodadas grátis";
    case "it":
      return "giri gratis";
    case "fr":
      return "tours gratuits";
    case "pl":
      return "darmowych spinów";
    case "tr":
      return "bedava dönüş";
    default:
      return "FS";
  }
}

/** Разделитель тысяч, как пишут на языке креатива: 50,000 — en; 50.000 — de/es/pt/it/tr/id; иначе неразрывный пробел. */
export function thousandsSep(lang: string): string {
  const l = lang.toLowerCase().slice(0, 2);
  if (l === "en") return ",";
  if (["de", "es", "pt", "it", "tr", "id"].includes(l)) return ".";
  return " ";
}

/**
 * Тысячи — разделителем языка креатива: 50.000 / 50,000 / 50000 → 50 000 (ru) или 50,000 (en).
 * Дроби вроде 1.85 не трогаем. Раньше всё шло через пробел — и «₦50,000» из английского ТЗ
 * на баннере становилось «₦50 000», хотя тексты просили не менять.
 */
function thousands(s: string, lang: string): string {
  const sep = thousandsSep(lang);
  const group = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  return s
    .replace(/(?<![\d.,])(\d{1,3})(?:[.,\s ](\d{3}))+(?![\d.,]\d)/g, (m) => group(m.replace(/[.,\s ]/g, "")))
    .replace(/(?<![\d.,])(\d{5,})(?![\d.,]\d)/g, (m) => group(m));
}

export function humanizeOffer(text: string, lang = "ru"): string {
  if (!text) return text;
  let s = text;
  // Число и валюта/фриспины слитно или через пробел: 222fs, 50.000rub, 100 FS.
  s = thousands(s, lang);
  s = s.replace(/(\d[\d ,.]*)\s*(fs|фс|free\s?spins?|фриспин(?:ов|а)?)(?![a-zа-яё])/gi, (_m, n: string) => {
    const num = Number(n.replace(/[ ,.]/g, ""));
    return `${n} ${spins(num, lang)}`;
  });
  for (const [re, sign] of CURRENCY) {
    s = s.replace(new RegExp(`(\\d[\\d\\u00a0,.]*)\\s*${re.source}(?![a-zа-яё])`, "gi"), `$1 ${sign}`);
  }
  // «+» слитно между частями оффера («фриспина+50 000») — с пробелами; «+200%», «до +50%» не трогаем.
  s = s.replace(/([^\s+])\+(?=[^\s%])/g, "$1 + ");
  return s.replace(/[ \t]{2,}/g, " ").trim();
}

/** Единица выигрыша в плейбле: fs → FS, rub → ₽ и т. п.; остальное как есть. */
export function humanizeUnit(unit: string): string {
  const u = unit.trim();
  if (/^(fs|фс|free\s?spins?|фриспин(?:ов|а)?)$/i.test(u)) return "FS";
  for (const [re, sign] of CURRENCY) if (new RegExp(`^${re.source}$`, "i").test(u)) return sign;
  return u;
}

/** Правило для подсказок моделям — пишут сразу как надо. */
export const OFFER_RULE =
  "Expand brief shorthand the way a player reads it: fs/фс = free spins (write the word in the creative's language, e.g. «фриспинов»), rub/руб = ₽, uah/грн = ₴, eur = €, usd = $, kzt = ₸; thousands separated the way the creative's language writes them (Russian/Ukrainian: 50 000; English: 50,000; German/Spanish/Portuguese: 50.000), and a number quoted in the brief in that form stays as written; spaces around + between offer parts.";
