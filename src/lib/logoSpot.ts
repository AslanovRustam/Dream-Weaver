// Место под логотип: взгляд дизайнера (сервер). Чистые места находит код по пикселям
// (logoLayer.ts: без букв, кнопок и контуров), рамки с номерами кладутся на копию баннера,
// а зрение говорит, где логотип уместнее. Координат у модели не просим: они съезжают.
import sharp from "sharp";

import type { LogoSlot } from "@/lib/logoLayer";
import { extractUsage, recordUsage } from "@/lib/usage";

const MODEL = "gpt-5.4-mini";
const COLORS = ["#00e5ff", "#ff2bd6", "#b6ff00", "#ffb300", "#ff3b30", "#7c4dff", "#00ff95", "#ffffff"];
const INSIDE = ["free", "touch", "object", "text"] as const;
export type SlotVerdict = { n: number; inside: (typeof INSIDE)[number]; score: number };

const SYSTEM = [
  "You are an art director placing a brand logo on a finished advertising banner that has no logo yet.",
  "You get the banner twice: clean, and with numbered candidate frames. Each frame shows the exact area the logo will cover.",
  "For EVERY frame decide:",
  "- inside: what the frame area covers on the CLEAN banner. 'free' = only background (blurred scenery, gradient, smoke, glow, bokeh); 'touch' = background, but text, a button, an icon or the hero starts right at the frame border or slightly enters it; 'object' = it covers a hero, character, face, hat, product, game machine, badge or another key object; 'text' = it covers letters, numbers, a button or an icon row.",
  "- score 0..10: how good the place is for a logo. High: top of the banner, lined up with the headline block or centred over it, the logo reads first and has air on all sides; a top corner is a solid second choice. Low: squeezed between text and a button or between text and icons, at the bottom among small print, floating in the middle without relation to the text block, crossing an object's outline.",
  'Return strict JSON: {"frames": [{"n": number, "inside": "free"|"touch"|"object"|"text", "score": number}]}.',
].join("\n");

// Номер рамки — отрезками, а не шрифтом: в контейнере шрифтов может не быть.
const SEG = ["abcdef", "bc", "abged", "abgcd", "fgbc", "afgcd", "afgedc", "abc", "abcdefg", "abcdfg"];
const LINES: Record<string, [number, number, number, number]> = {
  a: [0, 0, 1, 0],
  b: [1, 0, 1, 1],
  c: [1, 1, 1, 2],
  d: [0, 2, 1, 2],
  e: [0, 1, 0, 2],
  f: [0, 0, 0, 1],
  g: [0, 1, 1, 1],
};
export const digit = (n: number, x: number, y: number, s: number) =>
  [...SEG[n]]
    .map((k) => {
      const [x0, y0, x1, y1] = LINES[k];
      return `<line x1="${x + x0 * s}" y1="${y + y0 * s}" x2="${x + x1 * s}" y2="${y + y1 * s}" stroke="#000" stroke-width="${s * 0.34}" stroke-linecap="round"/>`;
    })
    .join("");

/** Копия баннера с пронумерованными рамками. */
export async function slotSheet(image: Buffer, slots: LogoSlot[]): Promise<{ clean: Buffer; marked: Buffer }> {
  const { data, info } = await sharp(image)
    .resize(1024, 1024, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 88 })
    .toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height;
  const s = Math.max(6, Math.round(Math.min(W, H) * 0.014));
  const marks = slots.map(({ frame: f }, i) => {
    const x = f.x * W, y = f.y * H;
    const rect = (color: string, sw: number) =>
      `<rect x="${x}" y="${y}" width="${f.w * W}" height="${f.h * H}" fill="none" stroke="${color}" stroke-width="${sw}"/>`;
    return (
      rect("#000", 5) +
      rect(COLORS[i], 3) +
      `<rect x="${x}" y="${y}" width="${s * 2.2}" height="${s * 3.2}" fill="${COLORS[i]}" stroke="#000"/>` +
      digit(i + 1, x + s * 0.6, y + s * 0.6, s)
    );
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${marks.join("")}</svg>`;
  const marked = await sharp(data)
    .composite([{ input: Buffer.from(svg), left: 0, top: 0 }])
    .jpeg({ quality: 88 })
    .toBuffer();
  return { clean: data, marked };
}

/** Отзыв зрения о каждом месте; null — не ответило (тогда место выбирает код). */
export async function judgeSlots(
  image: Buffer,
  slots: LogoSlot[],
  apiKey: string,
  userId: string | null,
): Promise<SlotVerdict[] | null> {
  if (!apiKey) return null;
  try {
    const { clean, marked } = await slotSheet(image, slots);
    const pic = (b: Buffer) => ({
      type: "image_url",
      image_url: { url: `data:image/jpeg;base64,${b.toString("base64")}`, detail: "high" },
    });
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: MODEL,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: [{ type: "text", text: `Frames: 1..${slots.length}.` }, pic(clean), pic(marked)] },
        ],
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const data = await res.json();
    if (!res.ok) return null;
    if (userId)
      await recordUsage(userId, { model: MODEL, feature: "logo-spot", type: "llm", ...extractUsage(data, MODEL) });
    const parsed = JSON.parse(data.choices?.[0]?.message?.content || "{}") as {
      frames?: { n?: unknown; inside?: unknown; score?: unknown }[];
    };
    const out = (parsed.frames ?? [])
      .map((f) => ({ n: Number(f.n), inside: f.inside as SlotVerdict["inside"], score: Number(f.score) }))
      .filter((f) => slots[f.n - 1] && Number.isFinite(f.score) && INSIDE.includes(f.inside));
    return out.length ? out : null;
  } catch {
    return null;
  }
}

/** Лучшее место: оценка зрения минус то, что лежит в рамке, шум пикселей и уменьшение знака. */
export function bestSlot(slots: LogoSlot[], verdicts: SlotVerdict[]): LogoSlot | null {
  const cost = { free: 0, touch: 2, object: 7, text: 15 };
  let best: { slot: LogoSlot; val: number } | null = null;
  for (const v of verdicts) {
    const slot = slots[v.n - 1];
    // Нижняя половина — место кнопки и мелкого текста: туда, только если сверху плохо.
    const low = slot.box.y + slot.box.h / 2 > 0.5 ? 5 : 0;
    // «Впритык» зрение путает, пиксели — нет: на ровном месте замечание не в счёт.
    const inside = v.inside === "touch" ? Math.min(cost.touch, slot.noise / 25) : cost[v.inside];
    // Порядок кандидатов — мнение кода: решает при близких оценках.
    const val = v.score - inside - low - (v.n - 1) * 0.4 - (1 - slot.k) * 8 - slot.noise / 30;
    if (!best || val > best.val) best = { slot, val };
  }
  return best?.slot ?? null;
}
