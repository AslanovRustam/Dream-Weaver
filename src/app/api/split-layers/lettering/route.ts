// Надписи столбиком для узких небоскрёбов (120×600, 160×600) — NB3 в стиле мастера.
//
// POST { cardId, lines: string[] } — строки надписи сверху вниз (короткие, сжатый оффер).
//   Одна генерация на карточку и текст: готово — { status: "done" }, идёт — "running",
//   иначе запускает после ответа (after(), ~2 мин) и отвечает "running"; "off" — NB3 выключен.
//   Результат — в карточку (form_snapshot.banner_layers.lettering), клиент читает его через
//   GET /api/history/$cardId/layers (поле lettering).
//
// Кредиты не списываются: стоимость пишется в расход (feature "banner-lettering").
import { after } from "next/server";
import sharp from "sharp";

import { authErrorResponse, getUserClient, requireUser } from "@/lib/auth-server";
import { uploadLayerAsset } from "@/lib/ftp/storage";
import { nb3Lettering, nb3SplitOn } from "@/lib/nb3Image";
import { rateLimitResponse, rejectLargeBody } from "@/lib/request-guard";
import { safeFetchImage } from "@/lib/safe-fetch";
import { getAdminClient } from "@/lib/supabase/admin";
import { recordUsage } from "@/lib/usage";

export const runtime = "nodejs";
export const maxDuration = 800;

export type LetteringRecord = {
  status: "running" | "done" | "failed";
  at: number;
  /** Строки, по которым рисовали: другие строки — новая генерация. */
  text: string;
  url?: string;
  w?: number;
  h?: number;
};

const STALE_MS = 10 * 60_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function saveLettering(cardId: string, userId: string, lettering: LetteringRecord) {
  const admin = getAdminClient();
  const { data } = await admin
    .from("generation_cards")
    .select("form_snapshot")
    .eq("id", cardId)
    .eq("user_id", userId)
    .maybeSingle();
  const snap = ((data as { form_snapshot: Record<string, unknown> | null } | null)?.form_snapshot ?? {}) as Record<string, unknown>;
  const prev = (snap.banner_layers ?? {}) as Record<string, unknown>;
  await admin
    .from("generation_cards")
    .update({ form_snapshot: { ...snap, banner_layers: { ...prev, lettering } } })
    .eq("id", cardId)
    .eq("user_id", userId);
}

async function runLettering(cardId: string, userId: string, master: string, lines: string[], text: string) {
  const at = Date.now();
  try {
    const { buffer, mime } = await safeFetchImage(master);
    const res = await nb3Lettering({ mime, b64: buffer.toString("base64") }, lines);
    if (!res) {
      await saveLettering(cardId, userId, { status: "failed", at, text });
      return;
    }
    void recordUsage(userId, {
      model: res.model,
      feature: "banner-lettering",
      type: "image",
      costUsd: res.costUsd,
      meta: { card_id: cardId, source: "google" },
    });
    // Только надпись: прозрачные поля обрезаем (trim по альфе), не крупнее 1200 px.
    const cut = await sharp(res.png)
      .trim({ threshold: 10 })
      .resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer({ resolveWithObject: true });
    const { url } = await uploadLayerAsset(cut.data, "png");
    await saveLettering(cardId, userId, { status: "done", at, text, url, w: cut.info.width, h: cut.info.height });
  } catch (e) {
    console.error("[lettering] failed", e);
    await saveLettering(cardId, userId, { status: "failed", at, text }).catch(() => undefined);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const rl = await rateLimitResponse("split-lettering", user.id, 6, 60_000);
    if (rl) return rl;
    const big = rejectLargeBody(request, 64 * 1024);
    if (big) return big;
    let body: { cardId?: string; lines?: unknown };
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "Invalid JSON" }, { status: 400 });
    }
    const lines = (Array.isArray(body.lines) ? body.lines : [])
      .map((l) => String(l ?? "").trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 10);
    if (!body.cardId || !UUID.test(body.cardId) || !lines.length) return Response.json({ error: "cardId and lines required" }, { status: 400 });
    if (!nb3SplitOn()) return Response.json({ status: "off" });
    const { data } = await getUserClient(user.accessToken)
      .from("generation_cards")
      .select("id, form_snapshot")
      .eq("id", body.cardId)
      .maybeSingle();
    const card = data as { id: string; form_snapshot: Record<string, unknown> | null } | null;
    if (!card) return Response.json({ error: "Card not found" }, { status: 404 });
    const layers = (card.form_snapshot?.banner_layers ?? {}) as {
      split?: { status?: string; master?: string };
      lettering?: LetteringRecord;
    };
    // Стиль — с мастера GPT, разобранного на слои: без разбивки этот путь не нужен.
    const master = layers.split?.status === "done" ? layers.split.master : undefined;
    if (!master) return Response.json({ status: "off" });
    const text = lines.join("\n");
    const prev = layers.lettering;
    if (prev?.text === text) {
      if (prev.status === "done") return Response.json({ status: "done" });
      if (prev.status === "running" && Date.now() - prev.at < STALE_MS) return Response.json({ status: "running" });
      // Не вышло — повторно не платим за тот же текст.
      if (prev.status === "failed") return Response.json({ status: "failed" });
    }
    await saveLettering(card.id, user.id, { status: "running", at: Date.now(), text });
    after(() => runLettering(card.id, user.id, master, lines, text));
    return Response.json({ status: "running" }, { status: 202 });
  } catch (err) {
    return authErrorResponse(err);
  }
}
