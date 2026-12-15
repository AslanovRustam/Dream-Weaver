// Разметка баннера для пересборки по слоям: каждая надпись — с ролью и рамкой, плюс рамки
// лиц персонажей (людей, маскотов, животных). Лица — жёсткое правило раскладки: на них
// не кладётся ни текст, ни кнопка, ни декор.
//
// mode: "heads" — только рамки голов, по сетке (подложка без надписей).
// mode: "proof" — проверка готового ресайза: все строки текста как написаны + наложения.
//   Response: { lines: string[], overlap, clipped, unreadable: string[], face }.
// Body: { image: data:image/… | https://… }
// Response: { texts: {text, role, box:[x,y,w,h]}[], faces: [x,y,w,h][] } — доли кадра 0..1.
// Кредиты не списываются (центы); лимит — на пользователя.
import { authErrorResponse, requireUser } from "@/lib/auth-server";
import { findHeads } from "@/lib/headGrid";
import { assertImageDataUrl, rateLimitResponse, rejectLargeBody } from "@/lib/request-guard";
import { safeFetchImage } from "@/lib/safe-fetch";
import { extractUsage, recordUsage } from "@/lib/usage";

export const runtime = "nodejs";
export const maxDuration = 60;

const MODEL = "gpt-5.4-mini";
const ROLES = ["headline", "offer", "button", "feature", "brand", "legal", "other"] as const;

const SYSTEM = [
  "You analyse the layout of an advertising banner image.",
  "1) List EVERY piece of readable text, one entry per visual block (a multi-line headline is ONE entry; an offer like '350 € + 250 free spins' spread over lines is ONE entry).",
  "   role: headline (main title) | offer (bonus / money / percent / free spins) | button (call-to-action label on a button) | feature (short benefit items, often with icons, in a list or row) | brand (brand / casino name, logo wordmark) | legal (18+, play responsibly, terms) | other (speech bubbles, labels inside the scene).",
  "   A logo lockup (emblem / crown / icon + wordmark + the slogan or tagline set right under or beside it) is ONE brand entry: text = wordmark then slogan, box = the WHOLE lockup including the emblem. A slogan inside the lockup is brand, never headline.",
  "   A small kicker line set right above or below the main title (e.g. 'APPARAT' over 'SLOT TOURNAMENT') is part of that headline entry.",
  "   box: the tight bounding box of that text block as [x, y, width, height] in FRACTIONS of the image (0..1, origin top-left). For a button, the box of the WHOLE button shape.",
  "2) faces: the bounding box of EVERY face or head of a character — people, mascots, cartoon characters, animals, dragons, gods — [x, y, width, height] in fractions, from the top of the hair/crown/horns to the chin.",
  'Return strict JSON: {"texts": [{"text": string, "role": string, "box": [number, number, number, number]}], "faces": [[number, number, number, number]]}.',
].join("\n");

type Box = [number, number, number, number];
const PROOF = [
  "You proofread a finished advertising banner before it is published.",
  "1) lines: transcribe EVERY line of visible text exactly as written, top to bottom, one entry per printed line (a two-line offer gives two entries). Include tiny text (18+, disclaimers) and the button label. Do not merge, fix or deduplicate: if the same words are printed twice, list them twice.",
  "2) overlap: true if any two pieces of text are drawn on top of each other (letters cross or collide), otherwise false.",
  "3) clipped: true if any text is cut off by the banner edge or hidden behind a character, otherwise false.",
  "4) unreadable: the lines (as in 1) that a viewer could not read at this exact pixel size — letters too tiny, or letters that blend into the background behind them (weak contrast). Empty array if everything reads easily. Judge the image at its real size, do not zoom.",
  "5) face: true if any text, button or logo is drawn over a character's face, otherwise false.",
  'Return strict JSON: {"lines": string[], "overlap": boolean, "clipped": boolean, "unreadable": string[], "face": boolean}.',
].join("\n");

const clampBox = (b: unknown): Box | null => {
  if (!Array.isArray(b) || b.length !== 4) return null;
  const [x, y, w, h] = b.map(Number);
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return null;
  const cx = Math.min(1, Math.max(0, x));
  const cy = Math.min(1, Math.max(0, y));
  return [cx, cy, Math.min(1 - cx, w), Math.min(1 - cy, h)];
};

export async function POST(request: Request) {
  let user: Awaited<ReturnType<typeof requireUser>>;
  try {
    user = await requireUser(request);
  } catch (err) {
    return authErrorResponse(err);
  }
  const big = rejectLargeBody(request, 12 * 1024 * 1024);
  if (big) return big;
  let body: { image?: string; mode?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  // Проверка ресайзов идёт по каждому размеру пакета — свой лимит, щедрее.
  const proof = body.mode === "proof";
  const rl = proof
    ? await rateLimitResponse("banner-proof", user.id, 90, 60_000)
    : await rateLimitResponse("read-layout", user.id, 20, 60_000);
  if (rl) return rl;
  let image = (body.image ?? "").trim();
  if (/^https?:\/\//.test(image)) {
    try {
      const { buffer, mime } = await safeFetchImage(image);
      image = `data:${mime};base64,${buffer.toString("base64")}`;
    } catch {
      return Response.json({ error: "Не удалось загрузить баннер" }, { status: 400 });
    }
  }
  const bad = assertImageDataUrl("image", image);
  if (bad) return bad;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return Response.json({ error: "OPENAI_API_KEY not configured" }, { status: 500 });

  // Только головы героев на подложке без надписей — по сетке: точнее рамок «на глаз».
  if (body.mode === "heads") {
    const faces = await findHeads(Buffer.from(image.slice(image.indexOf(",") + 1), "base64"), apiKey, user.id);
    if (!faces) return Response.json({ error: "Разметка недоступна" }, { status: 502 });
    return Response.json({ texts: [], faces });
  }

  if (proof) {
    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: MODEL,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: PROOF },
            { role: "user", content: [{ type: "image_url", image_url: { url: image, detail: "high" } }] },
          ],
        }),
        signal: AbortSignal.timeout(40_000),
      });
      const data = await res.json();
      if (!res.ok) return Response.json({ error: "Проверка недоступна" }, { status: 502 });
      await recordUsage(user.id, { model: MODEL, feature: "banner-proof", type: "llm", ...extractUsage(data, MODEL) });
      const parsed = JSON.parse(data.choices?.[0]?.message?.content || "{}") as {
        lines?: unknown[];
        overlap?: unknown;
        clipped?: unknown;
        unreadable?: unknown;
        face?: unknown;
      };
      const strs = (x: unknown) =>
        (Array.isArray(x) ? x : []).map((l) => String(l ?? "").trim().slice(0, 160)).filter(Boolean).slice(0, 40);
      return Response.json({
        lines: strs(parsed.lines),
        overlap: parsed.overlap === true,
        clipped: parsed.clipped === true,
        unreadable: strs(parsed.unreadable),
        face: parsed.face === true,
      });
    } catch {
      return Response.json({ error: "Проверка недоступна" }, { status: 502 });
    }
  }

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: MODEL,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: [{ type: "image_url", image_url: { url: image, detail: "high" } }] },
        ],
      }),
      signal: AbortSignal.timeout(50_000),
    });
    const data = await res.json();
    if (!res.ok) return Response.json({ error: "Разметка недоступна" }, { status: 502 });
    await recordUsage(user.id, { model: MODEL, feature: "read-layout", type: "llm", ...extractUsage(data, MODEL) });
    const parsed = JSON.parse(data.choices?.[0]?.message?.content || "{}") as {
      texts?: { text?: unknown; role?: unknown; box?: unknown }[];
      faces?: unknown[];
    };
    const texts = (parsed.texts ?? [])
      .map((t) => ({
        text: String(t.text ?? "").trim().slice(0, 120),
        role: (ROLES as readonly string[]).includes(String(t.role)) ? String(t.role) : "other",
        box: clampBox(t.box),
      }))
      .filter((t) => t.text && t.box);
    const faces = (parsed.faces ?? []).map(clampBox).filter((b): b is Box => !!b);
    return Response.json({ texts, faces });
  } catch {
    return Response.json({ error: "Разметка недоступна" }, { status: 502 });
  }
}
