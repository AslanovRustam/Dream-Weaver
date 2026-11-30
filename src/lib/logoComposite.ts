// Логотип из файла → на готовую картинку (сервер, sharp). Место, размер и подачу
// считает logoLayer.ts; здесь только пиксели: знак ложится как есть, без перерисовки.
import sharp from "sharp";

import {
  inkBox,
  logoSize,
  logoSlots,
  logoTreat,
  placeLogo,
  plateBox,
  plateRadius,
  PLATE_FILL,
  SHADOW_FILL,
  shadowBlur,
  type Frac,
  type LogoLayer,
  type LogoSlot,
} from "@/lib/logoLayer";
import { decodeDataUrl } from "@/lib/ftp/storage";

/** Сторона картинки для поиска места: мелкий текст и иконки на ней ещё видны. */
const SIDE = 480;
const toUrl = (b: Buffer, mime = "image/jpeg") => `data:${mime};base64,${b.toString("base64")}`;
const bytes = (dataUrl: string) => decodeDataUrl(dataUrl).buffer;
const px = (f: Frac, W: number, H: number) => {
  const left = Math.max(0, Math.round(f.x * W));
  const top = Math.max(0, Math.round(f.y * H));
  return {
    left,
    top,
    width: Math.max(1, Math.min(W - left, Math.round(f.w * W))),
    height: Math.max(1, Math.min(H - top, Math.round(f.h * H))),
  };
};

/**
 * Ставит знак на баннер. targets — размеры, под которые картинку потом обрежут и уменьшат:
 * знак крупнее для мелкого формата и не ближе к краю, чем его обрежет самый узкий.
 */
export async function composeLogo(
  image: string,
  logo: string,
  o: {
    targets?: { w: number; h: number }[];
    /** Выбор места зрением (logoSpot.ts) из чистых кандидатов; null — первое из чистых. */
    choose?: (image: Buffer, slots: LogoSlot[]) => Promise<LogoSlot | null>;
  } = {},
): Promise<{ image: string; layer: LogoLayer; noise: number }> {
  const base = sharp(bytes(image)).flatten({ background: "#000" });
  const { data: full, info } = await base.removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height;
  const raw = () => sharp(full, { raw: { width: W, height: H, channels: 3 } });
  const logoBuf = await sharp(bytes(logo)).ensureAlpha().png().toBuffer();
  const lm = await sharp(logoBuf).metadata();
  const aspect = Math.max(0.2, Math.min(12, (lm.width ?? 1) / Math.max(1, lm.height ?? 1)));

  const targets = o.targets ?? [];
  const least = [...targets].sort((a, b) => a.w * a.h - b.w * b.h)[0];
  const tw = least?.w || W, th = least?.h || H;
  const s = logoSize(tw, th, aspect);
  const margin = { x: 0.06, y: 0.045 };
  for (const t of targets) {
    const k = t.w / t.h / (W / H);
    if (k < 1) margin.x = Math.max(margin.x, (1 - k) / 2 + 0.04);
    else margin.y = Math.max(margin.y, (1 - 1 / k) / 2 + 0.04);
  }
  const size = { w: s.w / tw, h: 0 };
  // Пропорции знака держим по пикселям картинки: её кадр может отличаться от target.
  size.h = (size.w * W) / aspect / H;

  const sw = W >= H ? SIDE : Math.max(48, Math.round((SIDE * W) / H));
  const sh = W >= H ? Math.max(48, Math.round((SIDE * H) / W)) : SIDE;
  const small = await raw().resize(sw, sh, { fit: "fill" }).ensureAlpha().raw().toBuffer();
  const slots = logoSlots(small, sw, sh, size, { margin });
  // Зрение не ответило — первое из чистых мест: знак помельче, но не на заголовке.
  const seen = slots.length > 1 && o.choose ? await o.choose(await raw().jpeg({ quality: 90 }).toBuffer(), slots) : null;
  const chosen = seen ?? slots[0];
  const { box, noise } = chosen ?? placeLogo(small, sw, sh, size, { margin });

  const lb = px(box, W, H);
  const mark = await sharp(logoBuf).resize(lb.width, lb.height, { fit: "fill" }).png().toBuffer();
  const markRaw = await sharp(mark).ensureAlpha().raw().toBuffer();
  const under = await raw().extract(lb).ensureAlpha().raw().toBuffer();
  const treat = logoTreat(markRaw, under, noise);

  const ink = inkBox(box, treat, W, H);
  const ib = px(ink, W, H);
  const patch = await raw().extract(ib).jpeg({ quality: 95, chromaSubsampling: "4:4:4" }).toBuffer();

  const layers: sharp.OverlayOptions[] = [];
  if (treat.kind === "plate") {
    const pb = plateBox(box, W, H);
    const x = pb.x * W, y = pb.y * H, w = pb.w * W, h = pb.h * H;
    const r = plateRadius(w, h);
    layers.push({
      input: Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${PLATE_FILL[treat.tone]}"/></svg>`,
      ),
      left: 0,
      top: 0,
    });
  } else if (treat.kind === "shadow") {
    const m = shadowBlur(lb.height) * 3;
    const tone = treat.tone === "dark" ? 0 : 255;
    const alpha = await sharp(mark).ensureAlpha().extractChannel(3).raw().toBuffer();
    const sw2 = lb.width + 2 * m, sh2 = lb.height + 2 * m;
    const k = parseFloat(SHADOW_FILL[treat.tone].split(",")[3]);
    const big = Buffer.alloc(sw2 * sh2);
    for (let yy = 0; yy < lb.height; yy++)
      for (let xx = 0; xx < lb.width; xx++)
        big[(yy + m) * sw2 + xx + m] = Math.round(alpha[yy * lb.width + xx] * k);
    const blurred = await sharp(big, { raw: { width: sw2, height: sh2, channels: 1 } })
      .blur(Math.max(0.5, shadowBlur(lb.height) / 1.4))
      .extractChannel(0)
      .raw()
      .toBuffer();
    const rgba = Buffer.alloc(sw2 * sh2 * 4);
    for (let i = 0; i < blurred.length; i++) {
      rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = tone;
      rgba[i * 4 + 3] = blurred[i];
    }
    // Тень может выходить за кадр — sharp такого не принимает, режем.
    const sx = Math.max(0, m - lb.left), sy = Math.max(0, m - lb.top);
    const left = Math.max(0, lb.left - m), top = Math.max(0, lb.top - m);
    const cw = Math.min(sw2 - sx, W - left), ch = Math.min(sh2 - sy, H - top);
    const shadow = await sharp(rgba, { raw: { width: sw2, height: sh2, channels: 4 } })
      .extract({ left: sx, top: sy, width: cw, height: ch })
      .png()
      .toBuffer();
    layers.push({ input: shadow, left, top });
  }
  layers.push({ input: mark, left: lb.left, top: lb.top });
  const out = await raw().composite(layers).jpeg({ quality: 93, chromaSubsampling: "4:4:4" }).toBuffer();
  return {
    image: toUrl(out),
    layer: {
      box: { x: lb.left / W, y: lb.top / H, w: lb.width / W, h: lb.height / H },
      treat,
      patch: toUrl(patch),
      patchBox: { x: ib.left / W, y: ib.top / H, w: ib.width / W, h: ib.height / H },
    },
    noise,
  };
}

/** Мастер без логотипа: на место знака возвращаем пиксели, которые под ним были. */
export async function removeLogo(image: string, layer: Pick<LogoLayer, "patch" | "patchBox">): Promise<string> {
  const buf = await sharp(bytes(image)).flatten({ background: "#000" }).toBuffer();
  const { width: W = 1, height: H = 1 } = await sharp(buf).metadata();
  const b = px(layer.patchBox, W, H);
  const patch = await sharp(bytes(layer.patch)).resize(b.width, b.height, { fit: "fill" }).toBuffer();
  const out = await sharp(buf).composite([{ input: patch, left: b.left, top: b.top }]).jpeg({ quality: 93 }).toBuffer();
  return toUrl(out);
}

/** До трёх главных цветов знака (hex) — гамма для промпта: сам файл модель не видит. */
export async function logoColors(logo: string): Promise<string[]> {
  const { data } = await sharp(bytes(logo))
    .ensureAlpha()
    .resize(48, 48, { fit: "inside" })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const bins = new Map<string, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 160) continue;
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    // Белый, чёрный и серый фирменной гаммой не считаем.
    if (Math.max(r, g, b) - Math.min(r, g, b) < 40) continue;
    const key = [r, g, b].map((v) => v >> 5).join();
    const e = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    e.n++;
    e.r += r;
    e.g += g;
    e.b += b;
    bins.set(key, e);
  }
  return [...bins.values()]
    .sort((a, b) => b.n - a.n)
    .slice(0, 3)
    .filter((e) => e.n > 8)
    .map((e) => "#" + [e.r, e.g, e.b].map((v) => Math.round(v / e.n).toString(16).padStart(2, "0")).join(""));
}
