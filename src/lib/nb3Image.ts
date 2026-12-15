// Тест: мастер-баннер сразу в Google Nano Banana 3 со слоями (IMAGE_PROVIDER=nb3).
// Только сервер, только локальная разработка — на проде не включать.
//
// Как устроено:
//   - тот же промпт пресета, что ушёл бы в OpenAI, плюс просьба отдать баннер
//     слоями: фон, каждый персонаж, «VS», каждый текст, кнопка, «18+»;
//   - Gemini API v1beta/interactions (Api-Revision 2026-05-20): слои приходят
//     в steps[] по порядку, во весь холст, первый — непрозрачный фон;
//   - слои пишутся в public/_dev_comp/nb3/<время>/layer-N.png (+ prompt.txt),
//     в ответ — их склейка JPEG в форме OpenAI, чтобы роут работал как обычно;
//   - ответ идёт 2–6 минут, при перегрузке Google отвечает 503 — повторяем.
//
// Включается: GEMINI_API_KEY (aistudio.google.com/api-keys) и IMAGE_PROVIDER=nb3.

import https from "node:https";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

export const NB3_MODEL = "gemini-nano-banana-3";
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions";
/** $ за 1M токенов вывода (картинка и «размышления») — по тарифу Google на момент теста. */
const USD_PER_M_OUTPUT = 30;

export const nb3Primary = () =>
  process.env.NODE_ENV !== "production" &&
  process.env.IMAGE_PROVIDER?.trim().toLowerCase() === "nb3" &&
  !!process.env.GEMINI_API_KEY?.trim();

/** NB3 рисует сдержанно, «стоково» — для рекламы гемблинга нужен напор, как у gpt-image. */
const PUNCH =
  "ART DIRECTION — push it: maximal advertising punch like top iGaming display ads, not a restrained stock photo. " +
  "Vivid saturated colour, dramatic rim and back light, glow, sparks, motion streaks, deep contrast; the hero big, dynamic and close to camera; " +
  "headline and offer as dimensional 3D lettering with bevel, metallic shine and glow. " +
  "OFFER: its figure (amount, %, multiplier, e.g. «500 ₴») is the single biggest accent-coloured element of the offer, the rest of the offer line smaller. " +
  "If the brief has an age mark (18+ / 21+), show it small next to the button.";

const LAYERS =
  "OUTPUT AS LAYERS. First output: the ONE finished banner, fully composed by the layout rules above (text never covers the character's face). " +
  "Then cut that same banner into separate full-canvas layers, one element per layer, back to front: " +
  "the background scene only (no characters, no text, no logos, no buttons); " +
  "each main character or key object on its own transparent layer; " +
  "a VS mark, if there is one, on its own layer; " +
  "each text block on its own layer — logo, headline, offer line, any other line separately, never two in one layer; " +
  "every text line (headline, offer) is plain dimensional lettering straight on the scene, set on ONE single row, with clear spaces between words — " +
  "NO plaque, ribbon, banner bar or box behind any text except the button; " +
  "the button together with its label; the age mark (18+ / 21+) alone. " +
  "Every layer except the finished banner and the background is a transparent PNG, and each element keeps EXACTLY the position and size " +
  "it has in the finished banner, so stacking the layers reproduces it. Never redraw an element bigger, smaller or elsewhere.";

const RATIOS: [string, number][] = [
  ["9:16", 9 / 16],
  ["2:3", 2 / 3],
  ["3:4", 3 / 4],
  ["4:5", 4 / 5],
  ["1:1", 1],
  ["5:4", 5 / 4],
  ["4:3", 4 / 3],
  ["3:2", 3 / 2],
  ["16:9", 16 / 9],
  ["21:9", 21 / 9],
];
const ratioFor = (size: string) => {
  const m = /^(\d+)x(\d+)$/.exec(size);
  const r = Math.log(m ? +m[1] / +m[2] : 1);
  return RATIOS.reduce((b, c) => (Math.abs(Math.log(c[1]) - r) < Math.abs(Math.log(b[1]) - r) ? c : b))[0];
};

function post(body: string, key: string): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      ENDPOINT,
      {
        method: "POST",
        headers: {
          "x-goog-api-key": key,
          "Content-Type": "application/json",
          "Api-Revision": "2026-05-20",
          "Content-Length": Buffer.byteLength(body),
        },
        timeout: 900_000,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") }));
      },
    );
    req.on("error", reject);
    req.on("timeout", () => req.destroy(new Error("nb3 timeout")));
    req.end(body);
  });
}

type Step = { type?: string; content?: { type?: string; data?: string }[] };
type Reply = { steps?: Step[]; usage?: { total_output_tokens?: number; total_thought_tokens?: number } };

export type Nb3Text = { text: string; costUsd: number; model: string; mime: "image/jpeg"; dir: string };

/** Мастер в NB3 слоями. null — режим выключен или Google не отдал картинку. */
export async function nb3PrimaryText(opts: { prompt: string; size: string; refs?: string[] }): Promise<Nb3Text | null> {
  if (!nb3Primary()) return null;
  const key = process.env.GEMINI_API_KEY!.trim();
  const images = (opts.refs ?? [])
    .map((u) => /^data:(image\/[a-z+]+);base64,(.+)$/.exec(u))
    .filter((m): m is RegExpExecArray => !!m)
    .slice(0, 6)
    .map((m) => ({ type: "image", mime_type: m[1], data: m[2] }));
  const prompt = `${opts.prompt}\n\n${PUNCH}\n\n${LAYERS}`;
  const body = JSON.stringify({
    model: NB3_MODEL,
    input: [...images, { type: "text", text: prompt }],
    response_format: { type: "image", mime_type: "image/png", aspect_ratio: ratioFor(opts.size), image_size: "2K" },
  });
  const imagesOf = (r: Reply | null) =>
    (r?.steps ?? [])
      .filter((s) => s.type === "model_output")
      .flatMap((s) => s.content ?? [])
      .filter((c) => c.type === "image" && c.data)
      .map((c) => Buffer.from(c.data!, "base64"));
  let reply: Reply | null = null;
  let layers: Buffer[] = [];
  // Слои модель отдаёт не всегда: бывает одна картинка без слоёв — тогда ещё раз (не больше 2 таких).
  let flatOnly = 0;
  for (let i = 0; i < 4 && layers.length < 3; i++) {
    if (i) await new Promise((r) => setTimeout(r, flatOnly ? 5_000 : 60_000));
    const t0 = Date.now();
    const r = await post(body, key).catch((e: Error) => ({ status: 0, text: e.message }));
    console.log(`[nb3] try ${i + 1}: ${r.status} in ${Math.round((Date.now() - t0) / 1000)}s`);
    if (r.status === 200) {
      const got = JSON.parse(r.text) as Reply;
      const imgs = imagesOf(got);
      if (imgs.length > layers.length) [reply, layers] = [got, imgs];
      if (imgs.length < 3 && ++flatOnly >= 2) break;
      if (imgs.length < 3) console.log(`[nb3] only ${imgs.length} image(s), no layers — retry`);
    } else if (r.status !== 503 && r.status !== 0) {
      console.error("[nb3] error", r.status, r.text.slice(0, 400));
      return null;
    }
  }
  if (!layers.length) return null;

  const dir = path.join(process.cwd(), "public", "_dev_comp", "nb3", new Date().toISOString().replace(/[:.]/g, "-"));
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, "prompt.txt"), prompt);
  await Promise.all(layers.map((b, i) => fs.writeFile(path.join(dir, `layer-${i}.png`), b)));
  // Если модель отдала два непрозрачных слоя подряд — первый из них готовый собранный баннер,
  // второй чистый фон, дальше элементы (по размеру и месту они с баннером не совпадают).
  // Тогда мастер — готовый баннер, без наложения.
  const opaque = await Promise.all(layers.map(async (b) => (await sharp(b).stats()).isOpaque));
  const ready = opaque.length > 1 && opaque[0] && opaque[1];
  const flat = ready
    ? await sharp(layers[0]).jpeg({ quality: 90 }).toBuffer()
    : await sharp(layers[0])
        .composite(layers.slice(1).map((input) => ({ input })))
        .flatten({ background: "#000" })
        .jpeg({ quality: 90 })
        .toBuffer();
  if (ready) console.log("[nb3] layer-0 is the finished banner, layer-1 the clean background");
  await fs.writeFile(path.join(dir, "flat.jpg"), flat);
  console.log(`[nb3] ${layers.length} layers → ${path.relative(process.cwd(), dir)}`);

  const u = reply?.usage;
  const costUsd = (((u?.total_output_tokens ?? 0) + (u?.total_thought_tokens ?? 0)) * USD_PER_M_OUTPUT) / 1e6;
  return {
    text: JSON.stringify({ data: [{ b64_json: flat.toString("base64") }] }),
    costUsd,
    model: NB3_MODEL,
    mime: "image/jpeg",
    dir,
  };
}

// ── Разбивка мастера на слои (раздел «Баннеры»): мастер рисует GPT, NB3 раскладывает
// готовый мастер на слои — фон, персонажи, блоки надписей, кнопка. Работает и на проде:
// нужен только GEMINI_API_KEY; выключить — NB3_SPLIT=off. Ответ идёт 2–6 минут.

export const nb3SplitOn = () =>
  !!process.env.GEMINI_API_KEY?.trim() && process.env.NB3_SPLIT?.trim().toLowerCase() !== "off";

const SPLIT =
  "The attached image is a FINISHED advertising banner. Do NOT redesign, restyle, re-letter, move or resize anything in it. " +
  "Cut it into separate full-canvas layers of exactly the same size, one element per layer, back to front: " +
  "1) the background scene only — characters, objects, texts, logo, button and badges removed and the scene behind them repainted naturally; " +
  "2) each main character or key object on its own transparent layer (with the parts hidden behind texts completed); " +
  "3) a VS mark, if any, alone; " +
  "4) each text block on its own transparent layer — logo / brand name, headline, offer, any other line — never two blocks in one layer; " +
  "5) the button together with its label; 6) the age mark (18+ / 21+) alone, if any. " +
  "Every element must be a pixel copy of the attached banner, at EXACTLY the same position, size, colour and lettering, " +
  "so stacking the layers reproduces the attached banner. Never redraw an element bigger, smaller, elsewhere or in another style.";

/**
 * Разобрать готовый мастер на слои в NB3. null — выключено, Google не ответил или отдал
 * картинку без слоёв (меньше трёх). При перегрузке (503) — повтор через минуту.
 */
export async function nb3SplitLayers(
  master: { mime: string; b64: string },
  size: string,
): Promise<{ layers: Buffer[]; costUsd: number; model: string } | null> {
  if (!nb3SplitOn()) return null;
  const key = process.env.GEMINI_API_KEY!.trim();
  const body = JSON.stringify({
    model: NB3_MODEL,
    input: [{ type: "image", mime_type: master.mime, data: master.b64 }, { type: "text", text: SPLIT }],
    response_format: { type: "image", mime_type: "image/png", aspect_ratio: ratioFor(size), image_size: "2K" },
  });
  let best: Buffer[] = [];
  let costUsd = 0;
  for (let i = 0; i < 4 && best.length < 3; i++) {
    if (i) await new Promise((r) => setTimeout(r, best.length ? 5_000 : 60_000));
    const t0 = Date.now();
    const r = await post(body, key).catch((e: Error) => ({ status: 0, text: e.message }));
    console.log(`[nb3split] try ${i + 1}: ${r.status} in ${Math.round((Date.now() - t0) / 1000)}s`);
    if (r.status === 200) {
      const reply = JSON.parse(r.text) as Reply;
      const u = reply.usage;
      costUsd += (((u?.total_output_tokens ?? 0) + (u?.total_thought_tokens ?? 0)) * USD_PER_M_OUTPUT) / 1e6;
      const layers = (reply.steps ?? [])
        .filter((s) => s.type === "model_output")
        .flatMap((s) => s.content ?? [])
        .filter((c) => c.type === "image" && c.data)
        .map((c) => Buffer.from(c.data!, "base64"));
      if (layers.length > best.length) best = layers;
      // Картинка без слоёв — ещё одна попытка, третий раз не платим.
      if (layers.length < 3 && best.length && i >= 1) break;
    } else if (r.status !== 503 && r.status !== 0) {
      console.error("[nb3split] error", r.status, r.text.slice(0, 400));
      return null;
    }
  }
  if (best.length < 3) return null;
  // Локально — копия слоёв на диск, чтобы смотреть глазами.
  if (process.env.NODE_ENV !== "production") {
    const dir = path.join(process.cwd(), "public", "_dev_comp", "nb3", new Date().toISOString().replace(/[:.]/g, "-") + "-split");
    await fs.mkdir(dir, { recursive: true }).catch(() => undefined);
    await Promise.all(best.map((b, j) => fs.writeFile(path.join(dir, `layer-${j}.png`), b))).catch(() => undefined);
  }
  return { layers: best, costUsd, model: NB3_MODEL };
}

// ── Надписи столбиком для узких небоскрёбов (120×600, 160×600): надпись мастера там не
// крупнее ширины колонки и мельчает до полоски, шрифт — беднее мастера. NB3 перерисовывает
// заголовок и оффер в стиле мастера столбиком: число огромное, слова строками.

const LETTERING =
  "The attached image is an advertising banner. Re-letter its headline and offer for a very NARROW tall skyscraper ad " +
  "(the column is about 1:4, e.g. 160×600 px), in EXACTLY the same lettering style as the banner: the same fonts, weights, colours, " +
  "3D bevel, metallic shine, outline, glow and shadow. The goal is MAXIMUM letter size in a narrow column, so: " +
  "set the rows below one per row, top to bottom, in this order, never joining two rows and never splitting a row; " +
  "scale EVERY row so it spans the FULL width of the stack (a short row gets taller letters — a stacked poster, like justified block lettering); " +
  "the rows with the figure (%, amount) in the accent / gold colour, headline rows in the headline colour; tight spacing between rows. " +
  "Use EXACTLY these characters, spelling and abbreviations (K = thousand, FS = free spins), nothing added, dropped or expanded:\n";

const LETTERING_OUT =
  "\nOutput ONE image: the lettering stack alone on a fully TRANSPARENT background (PNG with alpha) — no scene, no character, " +
  "no button, no logo, no plaque or box behind the text, no age mark.";

/**
 * Заголовок и оффер столбиком в стиле мастера. png — с прозрачным фоном (первая картинка
 * ответа с альфой). null — выключено, Google не ответил или отдал картинку без прозрачности.
 */
export async function nb3Lettering(
  master: { mime: string; b64: string },
  lines: string[],
): Promise<{ png: Buffer; costUsd: number; model: string } | null> {
  if (!nb3SplitOn()) return null;
  const key = process.env.GEMINI_API_KEY!.trim();
  const words = lines.map((l, i) => `ROW ${i + 1}: ${l}`).join("\n");
  const body = JSON.stringify({
    model: NB3_MODEL,
    input: [{ type: "image", mime_type: master.mime, data: master.b64 }, { type: "text", text: LETTERING + words + LETTERING_OUT }],
    response_format: { type: "image", mime_type: "image/png", aspect_ratio: "9:16", image_size: "2K" },
  });
  let costUsd = 0;
  for (let i = 0; i < 3; i++) {
    if (i) await new Promise((r) => setTimeout(r, 30_000));
    const t0 = Date.now();
    const r = await post(body, key).catch((e: Error) => ({ status: 0, text: e.message }));
    console.log(`[nb3lettering] try ${i + 1}: ${r.status} in ${Math.round((Date.now() - t0) / 1000)}s`);
    if (r.status === 200) {
      const reply = JSON.parse(r.text) as Reply;
      const u = reply.usage;
      costUsd += (((u?.total_output_tokens ?? 0) + (u?.total_thought_tokens ?? 0)) * USD_PER_M_OUTPUT) / 1e6;
      const imgs = (reply.steps ?? [])
        .filter((s) => s.type === "model_output")
        .flatMap((s) => s.content ?? [])
        .filter((c) => c.type === "image" && c.data)
        .map((c) => Buffer.from(c.data!, "base64"));
      for (const png of imgs) {
        const { isOpaque } = await sharp(png).stats();
        if (!isOpaque) {
          if (process.env.NODE_ENV !== "production") {
            const dir = path.join(process.cwd(), "public", "_dev_comp", "nb3");
            await fs.mkdir(dir, { recursive: true }).catch(() => undefined);
            await fs.writeFile(path.join(dir, `lettering-${Date.now()}.png`), png).catch(() => undefined);
          }
          return { png, costUsd, model: NB3_MODEL };
        }
      }
      // Без прозрачности вырезать надпись нечем — один повтор, дальше не платим.
      console.log(`[nb3lettering] ${imgs.length} image(s), none transparent`);
      if (i >= 1) break;
    } else if (r.status !== 503 && r.status !== 0) {
      console.error("[nb3lettering] error", r.status, r.text.slice(0, 400));
      return null;
    }
  }
  return null;
}
