// Надписи-ассеты для баннеров, собираемых слоями (bannerLayers).
//
// Шрифт кодом проигрывает типографике, которую рисует модель. Поэтому слова баннера
// (заголовок, числа и слова оффера) модель рисует ОДНИМ листом в стиле мастера —
// объёмные, с фаской и бликами, на прозрачном фоне, по одному слову в строке.
// Сервер режет лист на слова и сверяет написание по картинке; код потом собирает
// из слов строки любой длины и переносит их как обычный текст. Слово, которое не
// прошло сверку, рисуется шрифтом — вся его строка, чтобы не смешивать стили.

/** button — кнопка целиком (плашка с надписью), рисуется последней строкой листа. */
export type ArtRole = "light" | "accent" | "button";
export type ArtToken = { text: string; role: ArtRole };
export type ArtPiece = { text: string; src: string; w: number; h: number; role?: ArtRole };

/** Ключ слова: верхний регистр, разряды через неразрывный пробел («50 000» — одно слово). */
export const artKey = (t: string) =>
  t
    .toUpperCase()
    .replace(/(\d)[\s ](?=\d{3}\b)/g, "$1 ")
    .trim();

/** Строка → слова-ассеты (тем же правилом, что перенос в bannerLayers). */
export const artWords = (line: string) =>
  artKey(line)
    .split(/[ \t\n]+/)
    .filter(Boolean);

/** Слова листа: заголовок светлым, числа акцентом, остальное — светлым. Без повторов, не больше max. */
export function sheetTokens(lines: { text: string; role?: ArtRole }[], max = 14): ArtToken[] {
  const out: ArtToken[] = [];
  const seen = new Set<string>();
  for (const l of lines)
    for (const w of artWords(l.text)) {
      if (seen.has(w) || out.length >= max) continue;
      seen.add(w);
      out.push({ text: w, role: l.role ?? (/\d|^\+$|%/.test(w) ? "accent" : "light") });
    }
  return out;
}

/**
 * Полосы строк листа по «плотности» альфы по высоте: rows[y] — сколько непрозрачных
 * пикселей в строке y. Возвращает n полос [y0, y1) или null, если не удаётся
 * разделить ровно на n (тогда лист не используем).
 */
export function bandsFromAlpha(rows: number[], n: number, minInk = 2): [number, number][] | null {
  const runs: [number, number][] = [];
  let start = -1;
  rows.forEach((v, y) => {
    if (v >= minInk && start < 0) start = y;
    if (v < minInk && start >= 0) {
      runs.push([start, y]);
      start = -1;
    }
  });
  if (start >= 0) runs.push([start, rows.length]);
  // Крошки (блик, край тени) — к ближайшей настоящей полосе, а не в мусор: иначе тень обрежется.
  const real = runs.filter(([a, b]) => b - a >= 6).map(([a, b]) => [a, b] as [number, number]);
  for (const [a, b] of runs.filter(([a, b]) => b - a < 6)) {
    let near = -1;
    let dist = Infinity;
    real.forEach(([ra, rb], i) => {
      const d = a >= rb ? a - rb : ra - b;
      if (d < dist) [dist, near] = [d, i];
    });
    if (near >= 0) real[near] = [Math.min(real[near][0], a), Math.max(real[near][1], b)];
  }
  // Свечение склеило соседние строки — режем по самым глубоким провалам плотности внутри
  // полосы (между словами там единицы–десятки пикселей против сотен в буквах).
  while (real.length < n) {
    let cut = -1;
    let at = -1;
    let ratio = 1;
    // Глубокий провал (≤ 12% пика) — режем где угодно; мельче (≤ 30%) — только в полосе,
    // которая явно выше остальных (две строки слиплись), а не внутри одного слова.
    const hs = real.map(([a, b]) => b - a).sort((x, y) => x - y);
    const med = hs[Math.floor(hs.length / 2)] || 1;
    real.forEach(([a, b], i) => {
      let peak = 0;
      for (let y = a; y < b; y++) peak = Math.max(peak, rows[y]);
      const limit = b - a >= med * 1.6 ? 0.3 : 0.12;
      for (let y = a + 20; y < b - 20; y++) {
        const r = rows[y] / Math.max(1, peak);
        if (r <= limit && r < ratio && rows[y] <= rows[y - 1] && rows[y] <= rows[y + 1]) [ratio, cut, at] = [r, i, y];
      }
    });
    if (cut < 0) return null;
    const [a, b] = real[cut];
    real.splice(cut, 1, [a, at], [at, b]);
  }
  // Лишние разрывы (тень отделилась от слова) — склеиваем самые узкие промежутки.
  while (real.length > n) {
    let best = 0;
    let gap = Infinity;
    for (let i = 0; i < real.length - 1; i++) {
      const g = real[i + 1][0] - real[i][1];
      if (g < gap) [gap, best] = [g, i];
    }
    real.splice(best, 2, [real[best][0], real[best + 1][1]]);
  }
  return real;
}

/** Сравнение слова с прочитанным: регистр, пробелы и похожие латиница/кириллица не важны. */
export function sameWord(a: string, b: string): boolean {
  const lat: Record<string, string> = { A: "А", B: "В", C: "С", E: "Е", H: "Н", K: "К", M: "М", O: "О", P: "Р", T: "Т", X: "Х", Y: "У" };
  const n = (s: string) =>
    s
      .toUpperCase()
      .replace(/[\s '"«»]/g, "")
      .replace(/Ё/g, "Е")
      .replace(/[ABCEHKMOPTXY]/g, (c) => lat[c] ?? c);
  return n(a) === n(b);
}

/**
 * Огрызки соседних строк листа: рамка слова с запасом захватывает верх или низ букв соседа —
 * на баннере это чёрточки под надписью. Стираем отдельные пятна, которые лежат у самого
 * верхнего или нижнего края рамки; само слово, точки и надстрочные знаки (Й, Ё, %) внутри
 * неё и края не касаются. Возвращает true, если что-то стёрто.
 */
export function dropCrumbs(d: Uint8ClampedArray | Uint8Array, w: number, h: number): boolean {
  const seen = new Uint8Array(w * h);
  const touch = Math.max(3, Math.round(h * 0.02));
  const spots: { px: number[]; y0: number; y1: number }[] = [];
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || !d[s * 4 + 3]) continue;
    seen[s] = 1;
    const px = [s];
    let y0 = h;
    let y1 = 0;
    for (let i = 0; i < px.length; i++) {
      const p = px[i];
      const x = p % w;
      const y = (p - x) / w;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++)
        for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) {
          const q = yy * w + xx;
          if (!seen[q] && d[q * 4 + 3]) {
            seen[q] = 1;
            px.push(q);
          }
        }
    }
    spots.push({ px, y0, y1 });
  }
  const main = Math.max(0, ...spots.map((s) => s.px.length));
  let hit = false;
  for (const s of spots) {
    if (s.px.length > main * 0.1 || s.y1 - s.y0 > h * 0.2) continue;
    if (s.y0 > touch && s.y1 < h - 1 - touch) continue;
    for (const p of s.px) d[p * 4 + 3] = 0;
    hit = true;
  }
  return hit;
}
