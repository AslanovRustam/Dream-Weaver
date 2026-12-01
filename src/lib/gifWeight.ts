// Лимит веса GIF: из ТЗ («до 200 КБ», «не тяжелее 0,5 МБ», свой на размер) или из поля
// перед сборкой. Поле главнее ТЗ, ТЗ главнее лимита сети; у Google выше его 150 КБ нельзя.
// Чистые функции — проверяется в node (scripts/banner-gif-check.mts).

export type GifWeight = {
  /** Общий лимит, КБ; null — по сети. */
  maxKb: number | null;
  /** Свой лимит на размер «WxH», КБ. */
  bySize: Record<string, number>;
};

export const GIF_KB_MIN = 10;
export const GIF_KB_MAX = 20_480;

const sane = (kb: number) => {
  const v = Math.floor(kb);
  return Number.isFinite(v) && v >= GIF_KB_MIN && v <= GIF_KB_MAX ? v : null;
};

// \b не знает кириллицу — границы слов сами.
const END = String.raw`(?![\p{L}\p{N}])`;
const MB = `(?:мб|мегабайт[а-я]*|мбайт[а-я]*|mi?b|megabytes?)${END}`;
const KBU = `(?:кб|килобайт[а-я]*|кбайт[а-я]*|ki?b|kilobytes?|кило)${END}`;
const BYTE = `(?:байт[а-я]*|bytes?)${END}`;
// «150 000 байт» — с пробелами-разрядами, «0,5 МБ» — с дробью.
const NUM = String.raw`(\d{1,3}(?:[ \u00a0]\d{3})+|\d+(?:[.,]\d+)?)`;
const WEIGHT_RE = new RegExp(String.raw`(?<![\d\p{L}.,])${NUM}\s*(?:(${MB})|(${KBU})|(${BYTE}))`, "giu");
/** «вес до 150», «weight 150k» — единица не названа, но речь о весе: КБ. */
const BARE_RE = new RegExp(
  String.raw`(?:вес[а-я]*|weight|file size)[^\d;\n×x%]{0,24}?(?<![\d\p{L}.,])(\d{2,4})\s*(?:[кk]${END})?(?![\d.,]*\s*(?:[%×xх*€$₽]|\p{L}|\d))`,
  "giu",
);
const SIZE_RE = /(?<!\d)(\d{2,4})\s*[x×хX*]\s*(\d{2,4})(?!\d)/gu;

/** Число и единица → КБ. */
function toKb(num: string, mb: boolean, byte: boolean): number | null {
  const v = Number(num.replace(/[ \u00a0]/g, "").replace(",", "."));
  return sane(mb ? v * 1024 : byte ? v / 1024 : v);
}

/** Лимит из поля или короткой фразы: «200», «до 200 КБ», «0,5 МБ», 200 → КБ; мусор — null. */
export function parseKb(v: unknown): number | null {
  if (typeof v === "number") return sane(v);
  if (typeof v !== "string") return null;
  const m = [...v.matchAll(WEIGHT_RE)].pop();
  if (m) return toKb(m[1], !!m[2], !!m[4]);
  const bare = v.match(/^\D*?(\d{2,5})\s*[кk]?\s*$/iu);
  return bare ? sane(Number(bare[1])) : null;
}

/** Кусок ТЗ про другие файлы — его вес к GIF не относится. */
const OTHER = /видео|ролик|video|mp4|webm|html5?|playable|плейбл|jpe?g|png|webp|статик|статич|static|лендинг|landing|письм|email|логотип|logo|архив|zip|звук|аудио|mp3|вложен/iu;
const GIF = /gif|гиф|анимац|анимир|animat/iu;
/** «не менее 30 КБ» — не лимит сверху. */
const LOWER = /(не менее|не меньше|не легче|минимум|at least|min\.?)\s*$/iu;

type Hit = { kb: number; sizes: string[] };

/**
 * Лимиты веса из текста ТЗ. Несколько разных весов — те, что стоят при размерах,
 * действуют на эти размеры. Вес повторён позже (уточнение, правка) — верен последний.
 */
export function parseGifWeight(text: string): GifWeight {
  const hits: Hit[] = [];
  let row: string[] = [];
  // Таблица размеров: размер в начале строки, вес дальше; заголовок строки выше — про что она.
  for (const line of String(text ?? "").split(/[\n;]|\.(?=\s|$)/u)) {
    row = [];
    let seen: "gif" | "other" | "" = "";
    for (const part of line.split(/,(?=\s)/u)) {
      // Внутри строки тема держится, пока её не сменит другая: «GIF до 150 КБ, видео до 5 МБ».
      if (GIF.test(part)) seen = "gif";
      else if (OTHER.test(part)) seen = "other";
      const marks = [
        ...[...part.matchAll(SIZE_RE)].map((m) => ({ i: m.index, size: `${Number(m[1])}x${Number(m[2])}`, kb: null as number | null, len: 0 })),
        ...[...part.matchAll(WEIGHT_RE)].map((m) => ({ i: m.index, size: "", kb: toKb(m[1], !!m[2], !!m[4]), len: m[0].length })),
      ].sort((a, b) => a.i - b.i);
      if (!marks.some((m) => !m.size))
        for (const m of part.matchAll(BARE_RE)) marks.push({ i: m.index + m[0].length, size: "", kb: sane(Number(m[1])), len: 0 });
      let after: Hit | null = null;
      for (const m of marks) {
        if (m.size) {
          // «до 100 КБ для 300×250» — размер после веса.
          if (after && !after.sizes.length && /(для|на|у|for|:|\(|—|-)\s*$/iu.test(part.slice(0, m.i))) after.sizes.push(m.size);
          else {
            row.push(m.size);
            after = null;
          }
          continue;
        }
        if (m.kb === null || seen === "other" || LOWER.test(part.slice(0, m.i))) continue;
        after = { kb: m.kb, sizes: row };
        hits.push(after);
        row = [];
      }
    }
  }
  if (new Set(hits.map((h) => h.kb)).size <= 1) return { maxKb: hits[0]?.kb ?? null, bySize: {} };
  const bySize: Record<string, number> = {};
  let maxKb: number | null = null;
  for (const h of hits) {
    if (h.sizes.length) for (const s of h.sizes) bySize[s] = h.kb;
    else maxKb = h.kb;
  }
  return { maxKb, bySize };
}

/** Лимит для размера: поле → свой на размер → общий; null — по сети. */
export function limitFor(size: string, w: GifWeight | undefined, fieldKb: number | null): number | null {
  return fieldKb ?? w?.bySize[size] ?? w?.maxKb ?? null;
}

export const kbLabel = (kb: number) =>
  kb >= 1024 && kb % 512 === 0 ? `${String(kb / 1024).replace(".", ",")} МБ` : `${kb} КБ`;

/** Слова, без которых правка «сделай до 100 КБ» — только про вес, и баннер трогать незачем. */
const FILLER =
  /(?<!\p{L})(?:вес[а-я]*|лимит[а-я]*|gif|гиф[а-я]*|файл[а-я]*|сдела[а-я]*|пусть|нужно|надо|чтобы|был[аио]?|будет|до|не|более|больше|тяжелее|максимум|уменьш[а-я]*|сожм[а-я]*|сжать|ужать|влез[а-я]*|в|на|под|и|каждый|все|weight|max|maximum|under|up|to|limit|make|it|each|file|size)(?!\p{L})/giu;
export function isWeightOnly(text: string): boolean {
  if (!parseGifWeight(text).maxKb) return false;
  return !/[\p{L}\p{N}]/u.test(text.replace(WEIGHT_RE, " ").replace(BARE_RE, " ").replace(FILLER, " "));
}
