// Сайты казино и букмекеров закрываются по стране посетителя: вместо сайта —
// страница «Players from your country are not allowed». Часто с ответом 200,
// так что по коду её не отличить — смотрим на текст.
//
// guessGeo — страна оффера из ТЗ («GEO: PL», «Гео — Бразилия»): через прокси
// этой страны сайт видно так, как его видит целевой игрок (с местными акциями).
//
// Без зависимостей от node. В JS \b не видит кириллицу — для неё границы слова
// через (?<!\p{L}) / (?!\p{L}) и флаг u.

/** Тексты блок-страниц по стране / региону. Проверяем только короткие страницы:
 *  у живого сайта такие слова бывают в правилах и подвале. */
const BLOCK_RE = [
  /\bnot (?:allowed|permitted|available|accepted) (?:to (?:visit|access|play|use|register)|in your (?:country|region|location|jurisdiction|area)|from your (?:country|region|location))/i,
  /\b(?:players|users|visitors|customers) from [^.\n]{1,60}\b(?:are|is) not (?:allowed|accepted|permitted|able)/i,
  /\b(?:unavailable|not available|restricted|blocked|prohibited) (?:in|from|for) your (?:country|region|location|jurisdiction|area)/i,
  /\byour (?:country|region|location|ip(?: address)?|jurisdiction) (?:is|has been) (?:not supported|restricted|blocked|not allowed|prohibited)/i,
  /\b(?:we|this (?:site|website|service)) (?:do(?:es)? not|cannot|can't) (?:accept|serve|operate in|offer (?:our )?services? (?:in|to))\b[^.\n]{0,40}(?:country|region|jurisdiction|players|customers)/i,
  /\bgeo[- ]?(?:block|restrict)/i,
  /\b(?:access|service) (?:denied|restricted|unavailable)\b[^.\n]{0,80}(?:country|region|location|jurisdiction)/i,
  /недоступ\p{L}*\s+(?:в|для|из)\s+ваше\p{L}*\s+(?:стран|регион)/iu,
  /недоступн\p{L}*\s+(?:у|для|з)\s+ваш\p{L}*\s+(?:країн|регіон)/iu,
  /(?:стран|регион|країн|регіон)\p{L}*\s[^.\n]{0,40}(?:запрещ|ограничен|заблокир|заборон|обмежен|заблоков)/iu,
  /доступ\p{L}*\s+(?:к\s+сайту\s+|до\s+сайту\s+)?(?:запрещ|ограничен|заблокир|заборон|обмежен)/iu,
];

/** Текст похож на страницу блокировки по стране. */
export function looksGeoBlocked(text: string, title = ""): boolean {
  const t = text.replace(/\s+/g, " ").trim();
  if (title && BLOCK_RE.some((re) => re.test(title))) return true;
  // Живой сайт — длинный; блок-страница — пара фраз.
  if (t.length > 1800) return false;
  return BLOCK_RE.some((re) => re.test(t));
}

/** Видимый текст HTML — грубо, для проверки на блок. */
export function htmlText(html: string): { text: string; title: string } {
  const title = (/<title[^>]*>([^<]{1,300})<\/title>/i.exec(html)?.[1] ?? "").trim();
  const text = html
    .replace(/<(script|style|noscript|svg|template|head)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return { text, title };
}

// Страна → ISO-код. Основы слов — чтобы ловить падежи («Польши», «в Польщі»).
const COUNTRIES: [string, RegExp][] = [
  ["pl", /польш|польщ|poland|polsk/iu],
  ["de", /германи|німеччин|germany|deutschland/iu],
  ["at", /австри[ия]|австрі[яї]|austria/iu],
  ["ch", /швейцар|switzerland/iu],
  ["nl", /нидерланд|голланд|нідерланд|netherlands|holland/iu],
  ["be", /бельги|бельгі|belgium/iu],
  ["es", /испани|іспані|spain|españa/iu],
  ["pt", /португал|portugal/iu],
  ["it", /итали|італі|italy|italia/iu],
  ["fr", /франци|франці|france/iu],
  ["gr", /греци|греці|greece/iu],
  ["tr", /турци|туреччин|turkey|türkiye|turkiye/iu],
  ["ro", /румыни|румуні|romania/iu],
  ["bg", /болгари|болгарі|bulgaria/iu],
  ["hu", /венгри|угорщин|hungary/iu],
  ["cz", /чехи[ия]|чехі[яї]|czech/iu],
  ["sk", /словаки|словаччин|slovakia/iu],
  ["fi", /финлянд|фінлянд|finland/iu],
  ["no", /норвеги|норвегі|norway/iu],
  ["se", /швеци|швеці|sweden/iu],
  ["dk", /(?<!\p{L})дани[ияю](?!\p{L})|данії|denmark/iu],
  ["ie", /ирланди|ірланді|ireland/iu],
  ["gb", /великобритан|(?<!\p{L})англи[ия](?!\p{L})|англії|united kingdom|(?<!\p{L})(?:england|britain)(?!\p{L})/iu],
  ["us", /(?<!\p{L})(?:сша|usa)(?!\p{L})|united states|америк/iu],
  ["ca", /канад|canada/iu],
  ["mx", /мексик|mexico|méxico/iu],
  ["br", /бразили|бразилі|brazil|brasil/iu],
  ["ar", /аргентин|argentina/iu],
  ["cl", /(?<!\p{L})(?:чили|чилі|chile)(?!\p{L})/iu],
  ["pe", /(?<!\p{L})(?:перу|peru)(?!\p{L})/iu],
  ["co", /колумби|колумбі|colombia/iu],
  ["au", /австрали|австралі|australia/iu],
  ["nz", /новая зеланди|нова зеланді|new zealand/iu],
  ["in", /(?<!\p{L})(?:инди[ияю]|інді[яїю]|india)(?!\p{L})/iu],
  ["bd", /бангладеш|bangladesh/iu],
  ["pk", /пакистан|pakistan/iu],
  ["kz", /казахстан|kazakhstan/iu],
  ["uz", /узбекистан|uzbekistan/iu],
  ["kg", /киргиз|кыргыз|kyrgyz/iu],
  ["az", /азербайджан|azerbaijan/iu],
  ["ge", /(?<!\p{L})(?:грузи[ияю]|грузії|georgia)(?!\p{L})/iu],
  ["am", /армени|вірмені|armenia/iu],
  ["md", /молдов|moldova/iu],
  ["ua", /украин|україн|ukraine/iu],
  ["by", /беларус|білорус|belarus/iu],
  ["ru", /росси[ияю]|росі[яїю]|russia/iu],
  ["jp", /япони|японі|japan/iu],
  ["kr", /(?<!\p{L})коре[яиюї]|korea/iu],
  ["ph", /филиппин|філіппін|philippines/iu],
  ["th", /таиланд|тайланд|таїланд|thailand/iu],
  ["vn", /вьетнам|в['’]єтнам|vietnam/iu],
  ["id", /индонези|індонезі|indonesia/iu],
  ["my", /малайзи|малайзі|malaysia/iu],
  ["ng", /нигери|нігері|nigeria/iu],
  ["ke", /(?<!\p{L})(?:кени[ияю]|кені[яїю]|kenya)(?!\p{L})/iu],
  ["za", /(?<!\p{L})юар(?!\p{L})|южн\p{L}* африк|південн\p{L}* африк|south africa/iu],
  ["eg", /египет|египт|єгипет|єгипт|egypt/iu],
  ["ma", /марокко|morocco/iu],
];
const CODES = new Set(COUNTRIES.map(([c]) => c));
CODES.add("uk"); // UK → gb

/** Домены, которые выглядят как страна, но используются как общие. */
const GENERIC_TLD = new Set(["co", "io", "me", "tv", "ai", "cc", "gg", "ws", "to", "fm", "am", "in", "my", "id"]);

const norm = (c: string) => (c.toLowerCase() === "uk" ? "gb" : c.toLowerCase());

/** Страна оффера из ТЗ: «GEO: PL», «гео — Бразилия», «страна: Канада»; иначе по
 *  домену ссылки (.pl, .br). null — не понять. */
export function guessGeo(text: string, urls: string[] = []): string | null {
  const re = /(?<!\p{L})(?:geo|гео|страна|страны|країна|країни|country|countries|market|рынок|ринок)(?!\p{L})\s*[:=\-–—]?\s*([^\n]{1,60})/giu;
  for (const m of text.matchAll(re)) {
    const tail = m[1];
    // Названия стран — первыми: «GEO: in Poland» не должно стать Индией.
    let best: { code: string; at: number } | null = null;
    for (const [code, rx] of COUNTRIES) {
      const hit = rx.exec(tail);
      if (hit && (!best || hit.index < best.at)) best = { code, at: hit.index };
    }
    if (best) return best.code;
    const upper = /(?<!\p{L})([A-Z]{2})(?!\p{L})/u.exec(tail);
    if (upper && CODES.has(upper[1].toLowerCase())) return norm(upper[1]);
    const lower = /^\s*([a-z]{2})(?![a-z])/i.exec(tail);
    if (lower && CODES.has(lower[1].toLowerCase())) return norm(lower[1]);
  }
  for (const u of urls) {
    try {
      const tld = new URL(u).hostname.split(".").pop()!.toLowerCase();
      if (CODES.has(tld) && !GENERIC_TLD.has(tld)) return norm(tld);
    } catch {
      /* не адрес */
    }
  }
  return null;
}
