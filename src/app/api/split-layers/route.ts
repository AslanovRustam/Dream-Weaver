// Разбивка мастера баннера на слои (NB3) — основа мастера «по слоям» и ресайзов без генераций.
//
// POST { cardId, image: data:image/… (мастер GPT) }
//   Запускает разбивку после ответа (after()): 2–6 минут. Слои — на FTP, в карточку
//   (form_snapshot.banner_layers.split) — ссылки, рамки элементов и статус. Ответ сразу:
//   { status: "running" | "done" | "off" }. Повторный вызов, пока идёт, новую не запускает.
//   Прогресс клиент читает через GET /api/history/$cardId/layers (поле split).
// PUT { cardId, image: data:image/… (мастер, собранный из слоёв) }
//   Мастер, который увидел пользователь, — в карточку вместо мастера GPT (тот остаётся в split.master).
//
// Кредиты не списываются: стоимость пишется в расход (generations, feature "banner-split").
import { after } from "next/server";
import sharp from "sharp";

import { authErrorResponse, getUserClient, requireUser } from "@/lib/auth-server";
import { decodeDataUrl, uploadLayerAsset } from "@/lib/ftp/storage";
import { nb3SplitLayers, nb3SplitOn } from "@/lib/nb3Image";
import { assertImageDataUrl, rateLimitResponse, rejectLargeBody } from "@/lib/request-guard";
import { getAdminClient } from "@/lib/supabase/admin";
import { recordUsage } from "@/lib/usage";

export const runtime = "nodejs";
// Разбивка идёт в after() этого же вызова.
export const maxDuration = 800;

/** Рамка элемента — доли холста [x, y, w, h]. */
type Box = [number, number, number, number];
export type SplitLayer = { url: string; box: Box; opaque: boolean };
export type SplitRecord = {
  status: "running" | "done" | "failed";
  at: number;
  /** Мастер GPT, который разбирали (слои совпадают с ним по месту). */
  master?: string;
  /** Размер холста слоёв (пропорции мастера). */
  w?: number;
  h?: number;
  layers?: SplitLayer[];
};

/** Сколько ждать зависшую разбивку, прежде чем разрешить новую. */
const STALE_MS = 15 * 60_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Body = { cardId?: string; image?: string };

async function readBody(request: Request): Promise<Body | Response> {
  const big = rejectLargeBody(request, 25 * 1024 * 1024);
  if (big) return big;
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body.cardId || !UUID.test(body.cardId)) return Response.json({ error: "cardId required" }, { status: 400 });
  const bad = assertImageDataUrl("image", body.image);
  if (bad) return bad;
  return body;
}

async function ownCard(accessToken: string, cardId: string) {
  const { data } = await getUserClient(accessToken)
    .from("generation_cards")
    .select("id, form_snapshot")
    .eq("id", cardId)
    .maybeSingle();
  return data as { id: string; form_snapshot: Record<string, unknown> | null } | null;
}

/** Запись split в карточку — по свежему снимку, чтобы не затереть соседние записи слоёв. */
async function saveSplit(cardId: string, userId: string, split: SplitRecord) {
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
    .update({ form_snapshot: { ...snap, banner_layers: { ...prev, split } } })
    .eq("id", cardId)
    .eq("user_id", userId);
}

/** Рамка непрозрачной части слоя (альфа > 40), с полем в 4 px. null — слой пустой. */
async function alphaBox(png: Buffer): Promise<{ left: number; top: number; width: number; height: number; W: number; H: number } | null> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width;
  const H = info.height;
  const C = info.channels;
  let x0 = W;
  let y0 = H;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (data[(y * W + x) * C + 3] > 40) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return null;
  const pad = 4;
  const left = Math.max(0, x0 - pad);
  const top = Math.max(0, y0 - pad);
  return { left, top, width: Math.min(W - 1, x1 + pad) - left + 1, height: Math.min(H - 1, y1 + pad) - top + 1, W, H };
}

async function runSplit(cardId: string, userId: string, image: string) {
  const at = Date.now();
  try {
    const { buffer, format } = decodeDataUrl(image);
    const meta = await sharp(buffer).metadata();
    const size = `${meta.width ?? 1024}x${meta.height ?? 1024}`;
    const master = (await uploadLayerAsset(buffer, format)).url;
    const res = await nb3SplitLayers({ mime: format === "png" ? "image/png" : "image/jpeg", b64: buffer.toString("base64") }, size);
    if (!res) {
      await saveSplit(cardId, userId, { status: "failed", at, master });
      return;
    }
    void recordUsage(userId, {
      model: res.model,
      feature: "banner-split",
      type: "image",
      costUsd: res.costUsd,
      meta: { card_id: cardId, layers: res.layers.length, source: "google" },
    });
    const layers: SplitLayer[] = [];
    let W = 0;
    let H = 0;
    // Загрузки на FTP — по одной: соединение FTP-клиента одно.
    for (const png of res.layers) {
      const { isOpaque } = await sharp(png).stats();
      if (isOpaque) {
        const m = await sharp(png).metadata();
        W ||= m.width ?? 0;
        H ||= m.height ?? 0;
        const jpg = await sharp(png).jpeg({ quality: 88 }).toBuffer();
        layers.push({ url: (await uploadLayerAsset(jpg, "jpg")).url, box: [0, 0, 1, 1], opaque: true });
        continue;
      }
      const b = await alphaBox(png);
      if (!b) continue;
      W ||= b.W;
      H ||= b.H;
      const cut = await sharp(png)
        .extract({ left: b.left, top: b.top, width: b.width, height: b.height })
        .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
        .png()
        .toBuffer();
      layers.push({
        url: (await uploadLayerAsset(cut, "png")).url,
        box: [b.left / b.W, b.top / b.H, b.width / b.W, b.height / b.H],
        opaque: false,
      });
    }
    await saveSplit(cardId, userId, { status: layers.length >= 2 ? "done" : "failed", at, master, w: W, h: H, layers });
  } catch (e) {
    console.error("[split-layers] failed", e);
    await saveSplit(cardId, userId, { status: "failed", at }).catch(() => undefined);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const rl = await rateLimitResponse("split-layers", user.id, 12, 60_000);
    if (rl) return rl;
    const body = await readBody(request);
    if (body instanceof Response) return body;
    if (!nb3SplitOn()) return Response.json({ status: "off" });
    const card = await ownCard(user.accessToken, body.cardId!);
    if (!card) return Response.json({ error: "Card not found" }, { status: 404 });
    const prev = (card.form_snapshot?.banner_layers as { split?: SplitRecord } | undefined)?.split;
    if (prev?.status === "done") return Response.json({ status: "done" });
    if (prev?.status === "running" && Date.now() - prev.at < STALE_MS) return Response.json({ status: "running" });
    await saveSplit(card.id, user.id, { status: "running", at: Date.now() });
    after(() => runSplit(card.id, user.id, body.image!));
    return Response.json({ status: "running" }, { status: 202 });
  } catch (err) {
    return authErrorResponse(err);
  }
}

export async function PUT(request: Request) {
  try {
    const user = await requireUser(request);
    const rl = await rateLimitResponse("split-layers-put", user.id, 20, 60_000);
    if (rl) return rl;
    const body = await readBody(request);
    if (body instanceof Response) return body;
    const card = await ownCard(user.accessToken, body.cardId!);
    if (!card) return Response.json({ error: "Card not found" }, { status: 404 });
    const { buffer, format } = decodeDataUrl(body.image!);
    const { url } = await uploadLayerAsset(buffer, format);
    // Мастер карточки — строка generations с is_master; владение проверено выше (RLS).
    const { error } = await getAdminClient()
      .from("generations")
      .update({ image_url: url, upload_status: "success" })
      .eq("card_id", card.id)
      .eq("user_id", user.id)
      .eq("is_master", true);
    if (error) return Response.json({ error: error.message }, { status: 500 });
    return Response.json({ ok: true, url });
  } catch (err) {
    return authErrorResponse(err);
  }
}
