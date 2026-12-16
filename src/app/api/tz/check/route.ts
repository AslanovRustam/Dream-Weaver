// POST /api/tz/check — проверка готового креатива по списку требований ТЗ.
// Body: { image: data URL | https, requirements: [{id, text, exact?}], facts?: string, size?: {w, h} }
// Response: { results: [{id, ok, note}], faceCovered: boolean, extra: string[], cutOff?: boolean }
// size — это ресайз мастера: модель ещё смотрит, не обрезаны ли надписи краем (cutOff).
// extra — обещания с картинки (числа, условия), которых нет в ТЗ (facts): lib/offerTruth.
// Модель смотрит на картинку и по каждому пункту отвечает «выполнено / нет» с
// причиной; тексты сверяются с точной строкой. Кредиты не списываются.
import { authErrorResponse, requireUser } from "@/lib/auth-server";
import { assertImageDataUrl, rateLimitResponse, rejectLargeBody } from "@/lib/request-guard";
import { safeFetchImage } from "@/lib/safe-fetch";
import { extractUsage, recordUsage } from "@/lib/usage";
import { llmJson } from "@/lib/llm";
import { extraClaims, seenExactly } from "@/lib/offerTruth";
import { tzCheckSystem } from "@/lib/tz/checkPrompt";
import { explainIn } from "@/lib/tz/understand";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Модель проверки: gpt-5.4-mini или claude-haiku-5-5 (провайдер — по названию, lib/llm). */
const MODEL = process.env.TZ_CHECK_MODEL || "gpt-5.4-mini";

export async function POST(request: Request) {
  let user: Awaited<ReturnType<typeof requireUser>>;
  try {
    user = await requireUser(request);
  } catch (err) {
    return authErrorResponse(err);
  }
  const rl = await rateLimitResponse("tz-check", user.id, 30, 60_000);
  if (rl) return rl;
  const big = rejectLargeBody(request, 14 * 1024 * 1024);
  if (big) return big;
  let body: { image?: string; requirements?: unknown; facts?: unknown; uiLang?: unknown; size?: { w?: unknown; h?: unknown } };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  let image = String(body.image ?? "");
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
  if (!image.startsWith("data:image/")) return Response.json({ error: "image required" }, { status: 400 });
  const reqs = (Array.isArray(body.requirements) ? body.requirements : [])
    .map((r) => r as Record<string, unknown>)
    .filter((r) => typeof r?.id === "string" && typeof r?.text === "string")
    .slice(0, 30)
    .map((r) => ({
      id: String(r.id).slice(0, 8),
      text: String(r.text).slice(0, 240),
      exact: typeof r.exact === "string" ? r.exact.slice(0, 160) : undefined,
      alt: typeof r.alt === "string" ? r.alt.slice(0, 160) : undefined,
    }));
  const facts = typeof body.facts === "string" ? body.facts.slice(0, 8000) : "";
  const sw = Number(body.size?.w);
  const sh = Number(body.size?.h);
  const size = sw > 0 && sh > 0 && sw <= 4096 && sh <= 4096 ? { w: Math.round(sw), h: Math.round(sh) } : null;
  if (!reqs.length && !facts) return Response.json({ results: [], faceCovered: false, extra: [] });
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return Response.json({ error: "OPENAI_API_KEY not configured" }, { status: 500 });
  try {
    const r = await llmJson({
      model: MODEL,
      system: explainIn(tzCheckSystem(size), typeof body.uiLang === "string" ? body.uiLang : undefined),
      parts: [
        { type: "text", text: "CHECKLIST:\n" + reqs.map((q) => `${q.id}: ${q.text}${q.exact ? ` [exact text: «${q.exact}»${q.alt ? `; on this small size the shortened «${q.alt}» is also fine` : ""}]` : ""}`).join("\n") },
        { type: "image", url: image, detail: "high" },
      ],
      effort: "low",
      maxTokens: 8_000,
      timeoutMs: 50_000,
    });
    await recordUsage(user.id, { model: r.model, feature: "tz-check", type: "llm", ...extractUsage({ usage: r.usage }, MODEL) });
    const j = r.json as {
      results?: { id?: unknown; ok?: unknown; note?: unknown }[];
      faceCovered?: unknown;
      texts?: unknown;
      cutOff?: unknown;
    };
    const known = new Set(reqs.map((r) => r.id));
    const results = (j.results ?? [])
      .filter((r) => known.has(String(r.id)))
      .map((r) => ({ id: String(r.id), ok: r.ok === true, note: String(r.note ?? "").slice(0, 200) }));
    const texts = (Array.isArray(j.texts) ? j.texts : []).filter((t): t is string => typeof t === "string").map((t) => t.slice(0, 160));
    // Модель сказала «нет текста», но сама его выписала — верим выписанному: ложное «не по ТЗ»
    // стоит пользователю перегенерации («Фріспіни» крупно на баннере, а пункт не прошёл).
    for (const r of results) {
      const q = reqs.find((x) => x.id === r.id);
      const seen = q?.exact && seenExactly(q.exact, texts) ? q.exact : q?.alt && seenExactly(q.alt, texts) ? q.alt : "";
      if (!r.ok && seen) {
        r.ok = true;
        r.note = `Текст «${seen}» на баннере есть.`;
      }
    }
    return Response.json({
      results,
      faceCovered: j.faceCovered === true,
      extra: extraClaims(texts, facts).slice(0, 6),
      ...(size ? { cutOff: j.cutOff === true } : {}),
    });
  } catch {
    return Response.json({ error: "Проверка недоступна" }, { status: 502 });
  }
}
