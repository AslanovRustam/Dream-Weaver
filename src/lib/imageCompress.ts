// Сжатие картинок в браузере — перед тем как картинка попадёт в черновик или
// уедет генератору.
//
// Генератор отдаёт баннер 1792px и под два мегабайта: на экране это незаметно,
// а в письме означает долгую загрузку на мобильном интернете. Письмо шириной
// 600, картинку показываем в 1200 (ретина), остальное — лишние байты.
//
// Жмём на клиенте, а не на сервере: картинка уже здесь, отправлять её туда и
// обратно ради уменьшения — тратить тот же трафик, который экономим.

export type CompressResult = {
  dataUrl: string;
  width: number;
  height: number;
  bytes: number;
  /** Вес до сжатия — чтобы показать человеку, что произошло. */
  bytesBefore: number;
  /** Сжатие не понадобилось: картинка и так в рамках. */
  skipped: boolean;
};

function bytesOfDataUrl(dataUrl: string): number {
  const b64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const pad = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.round((b64.length * 3) / 4) - pad);
}

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image load failed"));
    img.src = src;
  });
}

function draw(img: HTMLImageElement, width: number, background: string): HTMLCanvasElement {
  const scale = Math.min(1, width / img.naturalWidth);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const ctx = canvas.getContext("2d");
  if (ctx) {
    // JPEG не умеет прозрачность, а письмо — тем более: за ней окажется
    // чёрный прямоугольник. Подкладываем цвет полотна письма.
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  }
  return canvas;
}

/**
 * Перерисовать SVG в PNG.
 *
 * Логотип в режиме «референс» уходит генератору входной картинкой, а он
 * принимает только растр — SVG он отвергает, и генерация падает с невнятной
 * ошибкой про формат. Рисуем в канвасе с прозрачным фоном: логотип потом
 * ложится и на баннер, и в письмо, а белая подложка там была бы лишней.
 */
export async function rasterizeSvg(dataUrl: string, width = 512): Promise<string> {
  if (!dataUrl.startsWith("data:image/svg")) return dataUrl;
  const img = await load(dataUrl);
  const scale = width / Math.max(1, img.naturalWidth);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return dataUrl;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  try {
    return canvas.toDataURL("image/png");
  } catch {
    return dataUrl;
  }
}

/**
 * Уменьшить PNG до заданной стороны, сохранив прозрачность.
 *
 * Для иконок, которые встраиваются в файл плейбла: JPEG им не подходит —
 * у символа слота прозрачный фон, — а исходник с генератора весит в разы
 * больше, чем нужно ячейке в 46 пикселей.
 */
export async function shrinkPng(dataUrl: string, maxSide: number): Promise<string> {
  const img = await load(dataUrl);
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  if (scale >= 1) return dataUrl;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return dataUrl;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  try {
    return canvas.toDataURL("image/png");
  } catch {
    return dataUrl;
  }
}

/**
 * Ужать картинку до целевого веса.
 *
 * Сначала уменьшаем до нужной ширины, потом понижаем качество JPEG, и только
 * если этого не хватило — уменьшаем ещё. Порядок важен: резкость теряется
 * заметнее, чем качество сжатия, поэтому размер трогаем последним.
 *
 * Если уложиться не удалось (бывает на шумных фотографиях), возвращаем лучшее
 * из полученного: картинка всё равно легче исходной, а решение показывать её
 * или менять — за человеком.
 */
export async function compressImage(
  dataUrl: string,
  opts: { maxWidth: number; maxBytes: number; background: string },
): Promise<CompressResult> {
  const bytesBefore = bytesOfDataUrl(dataUrl);
  const img = await load(dataUrl);

  if (bytesBefore <= opts.maxBytes && img.naturalWidth <= opts.maxWidth) {
    return {
      dataUrl,
      width: img.naturalWidth,
      height: img.naturalHeight,
      bytes: bytesBefore,
      bytesBefore,
      skipped: true,
    };
  }

  let best: CompressResult | null = null;
  for (const width of [opts.maxWidth, Math.round(opts.maxWidth * 0.75), Math.round(opts.maxWidth * 0.5)]) {
    const canvas = draw(img, width, opts.background);
    for (const quality of [0.82, 0.72, 0.62, 0.52]) {
      const out = canvas.toDataURL("image/jpeg", quality);
      const bytes = bytesOfDataUrl(out);
      const candidate: CompressResult = {
        dataUrl: out,
        width: canvas.width,
        height: canvas.height,
        bytes,
        bytesBefore,
        skipped: false,
      };
      if (!best || bytes < best.bytes) best = candidate;
      if (bytes <= opts.maxBytes) return candidate;
    }
  }

  return best ?? { dataUrl, width: img.naturalWidth, height: img.naturalHeight, bytes: bytesBefore, bytesBefore, skipped: true };
}

/** Сторона подготовленного логотипа: хватает мастеру 1792 и печати в 4K-форматах. */
const LOGO_SIDE = 1024;
/** Логотип лежит в localStorage вместе с остальным — больше ~600 КБ туда не кладём. */
const LOGO_MAX_BYTES = 600 * 1024;

/**
 * Логотип к работе: на баннер его ставит код из этого файла, поэтому здесь —
 * PNG с прозрачностью, до 1024 px, без пустых полей по краям. SVG рисуется
 * сразу в этом размере (у SVG нет «своего» разрешения).
 *
 * Ровный белый или чёрный фон снимаем, только если он весь снаружи знака: если
 * внутри букв остался тот же цвет, непонятно, фон это или часть логотипа, —
 * такой файл оставляем как есть.
 */
export async function prepareLogo(src: string): Promise<string> {
  const img = await load(src);
  const isSvg = src.startsWith("data:image/svg");
  const nw = img.naturalWidth || LOGO_SIDE;
  const nh = img.naturalHeight || LOGO_SIDE;
  const k = isSvg ? LOGO_SIDE / Math.max(nw, nh) : Math.min(1, (LOGO_SIDE * 1.5) / Math.max(nw, nh));
  const w = Math.max(1, Math.round(nw * k));
  const h = Math.max(1, Math.round(nh * k));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) return src;
  g.imageSmoothingQuality = "high";
  g.drawImage(img, 0, 0, w, h);
  let id: ImageData;
  try {
    id = g.getImageData(0, 0, w, h);
  } catch {
    return src;
  }
  if (dropFlatBackground(id.data, w, h)) g.putImageData(id, 0, 0);
  const box = contentBox(id.data, w, h);
  if (!box) return src;
  const fit = (side: number) => {
    const s = Math.min(1, side / Math.max(box.w, box.h));
    const out = document.createElement("canvas");
    out.width = Math.max(1, Math.round(box.w * s));
    out.height = Math.max(1, Math.round(box.h * s));
    const og = out.getContext("2d");
    if (!og) return src;
    og.imageSmoothingQuality = "high";
    og.drawImage(c, box.x, box.y, box.w, box.h, 0, 0, out.width, out.height);
    return out.toDataURL("image/png");
  };
  let out = fit(LOGO_SIDE);
  for (const side of [768, 512]) {
    if (bytesOfDataUrl(out) <= LOGO_MAX_BYTES) break;
    out = fit(side);
  }
  return out;
}

/** Рамка непрозрачных пикселей; у непрозрачного файла — без ровных полей по краям. */
export function contentBox(
  d: Uint8ClampedArray,
  w: number,
  h: number,
): { x: number; y: number; w: number; h: number } | null {
  let opaque = true;
  for (let i = 3; i < d.length && opaque; i += 4) if (d[i] < 250) opaque = false;
  const [r0, g0, b0] = [d[0], d[1], d[2]];
  const empty = (i: number) =>
    opaque
      ? Math.abs(d[i] - r0) + Math.abs(d[i + 1] - g0) + Math.abs(d[i + 2] - b0) < 24
      : d[i + 3] < 12;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (!empty((y * w + x) * 4)) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return null;
  // Непрозрачному оставляем воздух: он станет плашкой, знак не должен упираться в край.
  const pad = opaque ? Math.round(Math.max(x1 - x0, y1 - y0) * 0.06) : 0;
  x0 = Math.max(0, x0 - pad);
  y0 = Math.max(0, y0 - pad);
  x1 = Math.min(w - 1, x1 + pad);
  y1 = Math.min(h - 1, y1 + pad);
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Снимает ровный белый/чёрный фон снаружи знака. false — фон не тронут. */
export function dropFlatBackground(d: Uint8ClampedArray, w: number, h: number): boolean {
  for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return false;
  const n = w * h;
  const white = (i: number) => Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) >= 244;
  const black = (i: number) => Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) <= 11;
  const border: number[] = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) border.push(y * w, y * w + w - 1);
  const isBg = border.filter(white).length >= border.length * 0.995
    ? white
    : border.filter(black).length >= border.length * 0.995
      ? black
      : null;
  if (!isBg) return false;
  const out = new Uint8Array(n);
  const stack = border.filter((i) => isBg(i));
  for (const i of stack) out[i] = 1;
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
      if (j >= 0 && j < n && !out[j] && isBg(j)) {
        out[j] = 1;
        stack.push(j);
      }
  }
  // Тот же цвет внутри знака (просвет буквы или её заливка) — не угадываем.
  let inner = 0;
  for (let i = 0; i < n; i++) if (!out[i] && isBg(i)) inner++;
  if (inner > n * 0.0015) return false;
  const near = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (!out[i]) continue;
    const x = i % w, y = (i / w) | 0;
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const X = x + dx, Y = y + dy;
        if (X >= 0 && Y >= 0 && X < w && Y < h) near[Y * w + X] = 1;
      }
  }
  // Край знака сглажен с фоном — снимаем фон и с него, иначе останется ореол.
  for (let i = 0; i < n; i++) {
    const p = i * 4;
    if (out[i]) {
      d[p + 3] = 0;
      continue;
    }
    if (!near[i]) continue;
    const a = isBg === white
      ? 1 - Math.min(d[p], d[p + 1], d[p + 2]) / 255
      : Math.max(d[p], d[p + 1], d[p + 2]) / 255;
    // Тёмное на белом (и светлое на чёрном) — почти непрозрачно; бледная кромка — фон.
    if (a <= 0.02) {
      d[p + 3] = 0;
      continue;
    }
    if (a > 0.85) continue;
    const bg = isBg === white ? 255 : 0;
    for (let c = 0; c < 3; c++) d[p + c] = Math.max(0, Math.min(255, (d[p + c] - bg * (1 - a)) / a));
    d[p + 3] = Math.round(a * 255);
  }
  return true;
}
