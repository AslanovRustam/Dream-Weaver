"use client";

import { briefFacts } from "@/lib/offerTruth";
import type { SavedTz } from "@/app/api/history/[cardId]/tz/route";
// /history/$cardId — full-page card detail.
//
// Replaces the old modal dialog with a real route so we get a back-able
// URL, deep links from /admin and shared screenshots, and the full
// viewport for the hero image. Layout mirrors Sora's per-prompt page:
//   • Sticky top bar with name (inline rename), action buttons.
//   • Hero strip with the master image at its natural aspect ratio,
//     capped at ~70vh so it fits even on portrait masters.
//   • Below: resizes grouped in an aspect-respecting grid (masonry-ish
//     via CSS columns) so a 9:16 tile looks tall and a 16:9 tile looks
//     wide, no uniform square forcing.
import { useEffect, useState } from "react";
import { Clapperboard, Download, Heart, Loader2, Pencil, Trash2, Wand2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useParams } from "next/navigation";
import { toast } from "sonner";

import { AppHeader } from "@/components/AppHeader";
import { ComplianceCheck } from "@/components/compliance/ComplianceCheck";
import { BackButton } from "@/components/BackButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, apiJson, ApiError } from "@/lib/api-client";
import { translate, useT } from "@/lib/i18n";

type GenerationItem = {
  id: string;
  is_master: boolean;
  image_url: string | null;
  width: number | null;
  height: number | null;
  upload_status: string | null;
  created_at: string;
};

type CardDetail = {
  id: string;
  name: string;
  preset_id: string;
  form_snapshot: Record<string, unknown>;
  is_favorite: boolean;
  created_at: string;
  last_activity_at: string;
  expires_at: string;
  deleted_at: string | null;
  master: GenerationItem | null;
  resizes: GenerationItem[];
};

const PRESET_IDS = new Set(["preset1", "preset2", "preset3", "preset4"]);

/** ТЗ карточки из простого режима: текст, как понято, требования с итогом проверки. */
function CardTz({ tz }: { tz?: SavedTz }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  if (!tz?.job) return null;
  const res = (id: string) => tz.check?.results.find((r) => r.id === id);
  return (
    <section className="mb-6 rounded-lg border bg-muted/10 p-4 text-sm">
      <div className="mb-2 flex items-center justify-between gap-2">
        <Label className="text-xs uppercase tracking-wider text-muted-foreground">{t("history.card.tzTitle")}</Label>
        {tz.text ? (
          <button type="button" onClick={() => setOpen((v) => !v)} className="text-xs text-muted-foreground underline-offset-2 hover:underline">
            {open ? t("history.card.tzHide") : t("history.card.tzShow")}
          </button>
        ) : null}
      </div>
      <p>{tz.job.summary}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        {[tz.job.offer && t("history.card.offer", { v: tz.job.offer }), tz.job.language && t("history.card.language", { v: tz.job.language }), tz.job.geo, tz.job.brand && t("history.card.brand", { v: tz.job.brand })]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {open ? <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap rounded-md bg-background/60 p-3 text-xs">{tz.text}</pre> : null}
      {tz.job.requirements.length ? (
        <ul className="mt-3 flex flex-col gap-1 text-xs">
          {tz.job.requirements.map((r) => {
            const c = res(r.id);
            return (
              <li key={r.id} className="flex items-start gap-1.5">
                <span className={c ? (c.ok ? "text-accent-green" : "text-destructive") : "text-muted-foreground"}>{c ? (c.ok ? "✓" : "✗") : "•"}</span>
                <span>
                  {r.text}
                  {c && !c.ok && c.note ? <span className="text-destructive"> — {c.note}</span> : null}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
      {tz.resizes?.length ? (
        <div className="mt-3 text-xs">
          <div className="text-muted-foreground">
            {t("history.card.tzResizes", { ok: tz.resizes.filter((r) => !r.issues.length).length, n: tz.resizes.length })}
          </div>
          <ul className="mt-1 flex flex-col gap-1">
            {tz.resizes.map((r) => (
              <li key={r.size} className="flex items-start gap-1.5">
                <span className={r.issues.length ? "text-destructive" : "text-accent-green"}>{r.issues.length ? "✗" : "✓"}</span>
                <span>
                  <span className="font-mono">{r.size}</span>
                  {r.issues.length ? <span className="text-destructive"> — {r.issues.join("; ")}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {tz.job.assumptions.length ? (
        <p className="mt-2 text-xs text-muted-foreground">{t("history.card.assumptions", { v: tz.job.assumptions.join("; ") })}</p>
      ) : null}
    </section>
  );
}

export default function HistoryCardPage() {
  const t = useT();
  useEffect(() => {
    document.title = t("history.docTitle");
  }, [t]);

  const router = useRouter();
  const { isAuthenticated, loading: authLoading } = useAuth();

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.push("/login");
    }
  }, [authLoading, isAuthenticated, router]);

  if (authLoading || !isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        {t("history.loading")}
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <AppHeader />
      <CardBody />
    </div>
  );
}

function CardBody() {
  const router = useRouter();
  const t = useT();
  const params = useParams<{ cardId: string }>();
  const cardId = params.cardId;

  const [detail, setDetail] = useState<CardDetail | null>(null);
  const [err, setErr] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    apiJson<{ card: CardDetail }>(`/api/history/${cardId}`)
      .then((r) => {
        if (cancelled) return;
        setDetail(r.card);
        setDraftName(r.card.name);
      })
      .catch((e) => {
        if (!cancelled) setErr(e instanceof ApiError ? e.message : t("history.card.loadFail"));
      });
    return () => {
      cancelled = true;
    };
  }, [cardId]);

  const saveName = async () => {
    if (!detail) return;
    const next = draftName.trim();
    if (!next || next === detail.name) {
      setRenaming(false);
      return;
    }
    try {
      await apiJson(`/api/history/${cardId}`, {
        method: "PATCH",
        json: { name: next },
      });
      setDetail({ ...detail, name: next });
      setRenaming(false);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : t("history.card.renameFail"));
    }
  };

  const toggleFavorite = async () => {
    if (!detail) return;
    try {
      await apiJson(`/api/history/${cardId}`, {
        method: "PATCH",
        json: { is_favorite: !detail.is_favorite },
      });
      setDetail({ ...detail, is_favorite: !detail.is_favorite });
    } catch (e) {
      console.error(e);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await apiJson(`/api/history/${cardId}`, { method: "DELETE" });
      toast(t("history.card.trashed"));
      router.push("/history");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : t("history.card.deleteFail"));
      setBusy(false);
    }
  };

  const restore = async () => {
    setBusy(true);
    try {
      await apiJson(`/api/history/restore`, {
        method: "POST",
        json: { card_id: cardId },
      });
      router.push("/history");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : t("history.card.restoreFail"));
      setBusy(false);
    }
  };

  if (err) {
    return (
      <div className="mx-auto max-w-4xl px-4 pt-4 pb-8 sm:py-8">
        <BackButton href="/history" className="-ml-2 mb-4" />
        <p className="text-sm text-destructive">{err}</p>
        {/сесси|войдите/i.test(err) ? (
          <Link
            href="/login"
            className="mt-3 inline-flex w-full items-center justify-center rounded-lg bg-accent-green px-4 py-2 text-sm font-semibold text-on-accent transition hover:bg-[var(--accent-hover)] sm:w-auto"
          >
            {t("history.card.loginAgain")}
          </Link>
        ) : null}
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="flex h-[60vh] items-center justify-center text-sm text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> {t("history.card.loadingCard")}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1600px] px-4 py-4">
      <div className="sticky top-16 z-20 -mx-4 mb-4 flex flex-wrap items-center gap-2 border-b bg-background/95 px-4 py-3 backdrop-blur">
        <BackButton href="/history" />

        <div className="flex flex-1 items-center gap-2 min-w-[200px]">
          {renaming ? (
            <Input
              autoFocus
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onBlur={saveName}
              onKeyDown={(e) => {
                if (e.key === "Enter") saveName();
                if (e.key === "Escape") {
                  setRenaming(false);
                  setDraftName(detail.name);
                }
              }}
              className="max-w-md"
            />
          ) : (
            <>
              <h1 className="truncate text-lg font-semibold">{detail.name}</h1>
              <button
                type="button"
                onClick={() => setRenaming(true)}
                className="text-muted-foreground hover:text-foreground"
                aria-label={t("history.card.rename")}
              >
                <Pencil className="h-4 w-4" />
              </button>
            </>
          )}
        </div>

        {detail.deleted_at ? (
          <Button size="sm" disabled={busy} onClick={restore}>
            {t("history.card.restore")}
          </Button>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleFavorite}
              className="flex h-8 w-8 items-center justify-center rounded-md border hover:bg-muted"
              aria-label={detail.is_favorite ? t("history.card.unfav") : t("history.card.fav")}
            >
              <Heart
                className={
                  "h-4 w-4 " +
                  (detail.is_favorite ? "fill-accent-green text-accent-green" : "text-muted-foreground")
                }
              />
            </button>
            <Button size="sm" variant="outline" onClick={() => downloadCardZip(cardId)}>
              <Download className="mr-1 h-4 w-4" /> {t("history.card.zip")}
            </Button>
            {detail.master?.image_url ? (
              <Button size="sm" variant="outline" onClick={() => router.push(`/video-ads?card=${cardId}`)}>
                <Clapperboard className="mr-1 h-4 w-4" /> {t("history.card.makeVideo")}
              </Button>
            ) : null}
            <Button
              size="sm"
              onClick={() => {
                router.push(`/banner?card=${cardId}`);
              }}
            >
              <Wand2 className="mr-1 h-4 w-4" /> {t("history.card.useAsBase")}
            </Button>
            <Button size="sm" variant="destructive" disabled={busy} onClick={remove}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>

      <section className="mb-6">
        <Label className="mb-2 block text-xs uppercase tracking-wider text-muted-foreground">
          {t("history.card.source")}
          {detail.master?.width && detail.master?.height
            ? ` · ${detail.master.width}×${detail.master.height}`
            : ""}
        </Label>
        {detail.master?.image_url ? (
          <a
            href={detail.master.image_url}
            target="_blank"
            rel="noreferrer"
            className="block overflow-hidden rounded-lg border bg-muted/20"
          >
            <img
              src={detail.master.image_url}
              alt={detail.name}
              className="mx-auto block max-h-[70vh] w-auto object-contain"
            />
          </a>
        ) : (
          <div className="rounded-lg border border-dashed bg-muted/20 px-6 py-16 text-center text-sm text-muted-foreground">
            {t("history.card.masterNA")}{" "}
            {detail.master?.upload_status === "pending"
              ? t("history.card.uploading")
              : detail.master?.upload_status === "failed"
                ? t("history.card.uploadFailed")
                : t("history.card.noFile")}
          </div>
        )}
      </section>

      {detail.master?.image_url ? (
        <div className="mb-6">
          <ComplianceCheck image={detail.master.image_url} geoHint={(detail.form_snapshot?.tz as SavedTz | undefined)?.job?.geo} facts={briefFacts(detail.form_snapshot)} />
        </div>
      ) : null}

      <CardTz tz={detail.form_snapshot?.tz as SavedTz | undefined} />

      <section>
        <div className="mb-2 flex items-baseline gap-2">
          <Label className="text-xs uppercase tracking-wider text-muted-foreground">
            {t("history.card.resizes", { n: detail.resizes.length })}
          </Label>
          <span className="text-xs text-muted-foreground">
            · {(PRESET_IDS.has(detail.preset_id) ? t(`history.card.${detail.preset_id}`) : detail.preset_id) || t("history.card.noPreset")}
          </span>
        </div>
        {detail.resizes.length === 0 ? (
          <p className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">
            {t("history.card.noResizes")}
          </p>
        ) : (
          <div className="columns-2 gap-3 sm:columns-3 lg:columns-4 xl:columns-5">
            {detail.resizes.map((r) => (
              <ResizeTile key={r.id} item={r} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function ResizeTile({ item }: { item: GenerationItem }) {
  const w = item.width ?? 1;
  const h = item.height ?? 1;
  const t = useT();
  // CSS columns require break-inside: avoid on each child so a tile
  // never gets split between two columns. Margin-bottom adds vertical
  // spacing (gap on `columns` only handles horizontal gutters).
  return (
    <a
      href={item.image_url ?? "#"}
      target="_blank"
      rel="noreferrer"
      className="mb-3 block break-inside-avoid overflow-hidden rounded-md border bg-card transition hover:ring-1 hover:ring-muted-foreground/30"
    >
      {item.image_url ? (
        <div className="bg-muted/20" style={{ aspectRatio: `${w} / ${h}` }}>
          <img src={item.image_url} alt="" loading="lazy" className="h-full w-full object-cover" />
        </div>
      ) : (
        <div
          className="flex items-center justify-center bg-muted/40 text-xs text-muted-foreground"
          style={{ aspectRatio: `${w} / ${h}` }}
        >
          {item.upload_status === "pending"
            ? t("history.card.tileUploading")
            : item.upload_status === "failed"
              ? t("history.card.tileFailed")
              : t("history.card.tileNoFile")}
        </div>
      )}
      <div className="border-t px-2.5 py-1.5 text-xs">
        <span className="font-medium tabular-nums">
          {item.width} × {item.height}
        </span>
      </div>
    </a>
  );
}

async function downloadCardZip(cardId: string) {
  try {
    const res = await apiFetch("/api/history/bulk-zip", {
      method: "POST",
      json: { card_ids: [cardId] },
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(text || `HTTP ${res.status}`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dream-weaver_${new Date().toISOString().slice(0, 10)}.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch (e) {
    toast.error(e instanceof Error ? e.message : translate("history.card.zipFail"));
  }
}
