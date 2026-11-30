// Отбор слоёв, вырезанных из мастера (masterCut). Единица — «слово»: пятно разницы мастера с
// чистой копией (буквы слова, иконка, кнопка). Среди них бывает и реклама, и сцена (лого на
// кепке, надпись на фургоне, огонь у буквы). Модель видит каждую единицу в контексте — кусок
// мастера вокруг неё с рамкой — и называет роль накладного элемента рекламы или «scene».
// Координат модель не возвращает: пиксели режет сам masterCut по своим пятнам.
//
// Body: { image: data:image/… (весь баннер), crops: data:image/…[] (единица в контексте, в рамке) }
// Response: { items: { n, role }[] } — role ∈ ROLES или "scene".
// Кредиты не списываются (центы); лимит — на пользователя.
import { authErrorResponse, requireUser } from "@/lib/auth-server";
import { assertImageDataUrl, rateLimitResponse, rejectLargeBody } from "@/lib/request-guard";
import { extractUsage, recordUsage } from "@/lib/usage";

export const runtime = "nodejs";
export const maxDuration = 90;

const MODEL = process.env.CLASSIFY_LAYERS_MODEL || "gpt-5.4-mini";
const ROLES = ["headline", "offer", "feature", "brand", "badge", "button", "legal"] as const;
const MAX = 48;
const ON_SCENE =
  /\b(printed on|(on|in|inside) the (phone|app|device|mobile|smartphone|tablet|laptop|monitor|tv)( (screen|display|header|interface|ui))?|on the (screen|display)|app (ui|interface|header|tab)|(on|of) the ([a-z]+ )?(cap|hat|shirt|t-shirt|jacket|hoodie|clothing|sleeve|van|vehicle|truck|car|bus|gift box|box|package|machine|slot machine|sign|flag|belt|glove|chip|coin|card))\b/i;

const SYSTEM = [
  "You decide which parts of an advertising banner are the designer's OVERLAY layer (to be animated separately) and which belong to the picture (scene).",
  "The FIRST image is the whole banner, for context only — it is not an item. Then each item is given as the text 'Item N:' followed by a close-up of the banner with that ONE item outlined by a cyan box.",
  "OVERLAY = graphic design placed ON TOP of the picture by the ad designer: the ad's brand logo / wordmark (emblem or name), an offer badge or sticker text, a headline word or line, an offer / bonus amount, a feature item (its icon or its caption; a thin divider line of a feature row is also feature), a call-to-action button or its label, a legal line (small print).",
  "A phone, tablet or app screen shown in the picture is SCENE with all its contents (app header, tabs, icons, game tiles, its buttons such as Download / Play inside the screen).",
  "SCENE = everything that is part of the photographed / rendered picture: character, face, hands, paws, clothes, props, gift box, bow, chips, coins, cards, gloves, fire, smoke, glow, light rays, sparkles, edges of objects, background — AND any text, logo or emblem printed ON an object of the scene (cap, shirt, jacket, gift box, vehicle, flag or banner hanging in the scene, slot machine, jackpot sign, phone screen / app interface, game tiles), even if it shows the brand name.",
  "Judge what is INSIDE the cyan box. If it is mostly a scene object with a little overlay at its edge, answer scene.",
  "For every item first say in a few words WHAT the outlined thing is and WHAT it is drawn on ('on'): e.g. 'logo printed on the character cap', 'brand name on the van side', 'crown emblem on the gift box', 'headline letters over the background', 'button label on the CTA pill'. Anything printed on a cap, clothing, box, vehicle, sign, machine or screen is scene.",
  "Then answer its role: headline | offer | feature | brand | badge | button | legal, or scene.",
  'Return strict JSON: {"items": [{"n": number, "on": string, "role": string}]} with one entry per item.',
].join("\n");

export async function POST(request: Request) {
  let user: Awaited<ReturnType<typeof requireUser>>;
  try {
    user = await requireUser(request);
  } catch (err) {
    return authErrorResponse(err);
  }
  const rl = await rateLimitResponse("classify-layers", user.id, 20, 60_000);
  if (rl) return rl;
  const big = rejectLargeBody(request, 16 * 1024 * 1024);
  if (big) return big;
  let body: { image?: string; crops?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const image = (body.image ?? "").trim();
  const crops = Array.isArray(body.crops) ? body.crops.map((c) => String(c).trim()).slice(0, MAX) : [];
  if (!crops.length) return Response.json({ error: "Нет кандидатов" }, { status: 400 });
  const bad = assertImageDataUrl("image", image) ?? crops.map((c) => assertImageDataUrl("crops", c)).find(Boolean);
  if (bad) return bad;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return Response.json({ error: "OPENAI_API_KEY not configured" }, { status: 500 });

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: MODEL,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM },
          {
            role: "user",
            content: [
              { type: "text", text: `Whole banner (context only, NOT an item). Then ${crops.length} items follow, each preceded by its number.` },
              { type: "image_url", image_url: { url: image, detail: "high" } },
              // Номер — текстом перед каждой картинкой: иначе модель считает баннер первым пунктом.
              ...crops.flatMap((url, i) => [
                { type: "text", text: `Item ${i + 1}:` },
                { type: "image_url", image_url: { url, detail: "high" } },
              ]),
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(80_000),
    });
    const data = await res.json();
    if (!res.ok) return Response.json({ error: "Отбор слоёв недоступен" }, { status: 502 });
    await recordUsage(user.id, { model: MODEL, feature: "classify-layers", type: "llm", ...extractUsage(data, MODEL) });
    const parsed = JSON.parse(data.choices?.[0]?.message?.content || "{}") as {
      items?: { n?: unknown; on?: unknown; role?: unknown }[];
    };
    const items = (parsed.items ?? [])
      .map((it) => {
        const r = String(it.role ?? "").toLowerCase();
        // Модель сама написала, что это на экране/предмете сцены, — значит сцена, какую бы роль ни дала.
        if (ON_SCENE.test(String(it.on ?? ""))) return { n: Number(it.n), on: String(it.on ?? "").slice(0, 160), role: "scene" };
        return { n: Number(it.n), on: String(it.on ?? "").slice(0, 160), role: (ROLES as readonly string[]).includes(r) ? r : "scene" };
      })
      .filter((it) => Number.isInteger(it.n) && it.n >= 1 && it.n <= crops.length);
    return Response.json({ items });
  } catch {
    return Response.json({ error: "Отбор слоёв недоступен" }, { status: 502 });
  }
}
