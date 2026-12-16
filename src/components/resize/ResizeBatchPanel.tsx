import { track } from "@/lib/analytics";
// ResizeBatchPanel — a single modal that owns the ENTIRE resize-batch flow
// in three steps. Nothing about the batch is shown on the main screen.
//
//   1. select     — categories + checkboxes, "Сгенерировать пакет" / "Сбросить".
//   2. generating — one overall progress bar + "Сгенерировано X из N баннеров"
//                   + a dynamic ETA. No "Назад"/close while generating.
//   3. result     — "Скачать ZIP" (primary) + "Сгенерировать заново" (secondary)
//                   + a top "Назад" that returns to step 1 to change formats.
//
// Progress and ETA are derived from the REAL per-file batch status coming from
// the generation context (tiles flipping queued→running→done). The ETA is a
// live extrapolation from actual completions:
//     eta ≈ (elapsed / completedCount) × remainingCount
// i.e. the measured average time per finished banner times the number left.
// This is backend-agnostic — it works the same for the dev simulation and for
// real generation because it only measures observed completion times.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ArrowLeft,
  ChevronRight,
  Download,
  Eye,
  Sparkles,
  FileArchive,
  Info,
  Loader2,
  MoreHorizontal,
  RefreshCw,
  Trash2,
} from "lucide-react";
import JSZip from "jszip";
import { toast } from "sonner";

import { BANNER_SIZE_GROUPS, sizeKey, type BannerSize } from "@/lib/bannerSizes";
import { PLAYABLE_ASSET_PRICE_CREDITS, resizeCredits } from "@/lib/credit-estimate";
import { gifKind, layerKind, plateForm, type LayerSource } from "@/lib/bannerLayers";
import { GifDialog } from "./GifDialog";
import { buildGif } from "@/lib/gifRender";
import { WeightField } from "@/components/gif/WeightField";
import { parseKb } from "@/lib/gifWeight";
import { GIF_NETWORKS, GIF_NETWORK_BY_ID, withLimit, type GifNetworkId } from "@/lib/gifNetworks";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ResizeLightbox } from "./ResizeLightbox";
import { checkText, netText } from "@/components/gif/WeightField";
import { useLocale, useT, useTx } from "@/lib/i18n";
import type { BatchTile, GenerationStatus } from "@/lib/generation-context";

export type SelectedSize = BannerSize;

type Props = {
  disabled?: boolean;
  masterRatio?: string;
  /** Starts a batch for the given sizes (parent supplies the master image).
   *  `reuseCache: true` on a retry-failed run — the parent should reuse an
   *  aspect+detail bucket's already-generated source when one exists, so the
   *  retried tile matches its already-succeeded siblings instead of getting a
   *  fresh, uncorrelated composition. */
  onLaunch: (sizes: SelectedSize[], opts?: { reuseCache?: boolean }) => void;
  /** Live batch tiles from the generation context. */
  tiles: BatchTile[];
  /** Live generation status from the context. */
  batchStatus: GenerationStatus;
  /** Re-run generation for a single tile in place. */
  onRegenerateTile?: (id: string) => void | Promise<void>;
  /** Слои для GIF под размер (подложка формы + надписи мастера). */
  gifLayers?: (size: { w: number; h: number }) => Promise<LayerSource>;
  /** Remove a single tile from the batch. */
  onRemoveTile?: (id: string) => void;
  /** Abort the running batch (stops queued/in-flight tiles). */
  onCancel?: () => void;
  /** Rendered before the "Выбрать ресайзы" trigger, inside the SAME row (and
   *  the same mobile sticky-bottom bar) — e.g. a "Сделать лендинг" button. */
  leadingButton?: ReactNode;
  /** layers — все ресайзы собираются слоями: подложка на форму + лист надписей. */
  resizeMode?: "classic" | "layers";
  /** Замечания проверки по ТЗ: id плитки → список (пусто — по ТЗ). */
  tileIssues?: Record<string, string[]>;
};

type Phase = "select" | "generating" | "result";

export function ResizeBatchPanel({
  disabled,
  onLaunch,
  tiles,
  batchStatus,
  onRegenerateTile,
  gifLayers,
  onRemoveTile,
  onCancel,
  leadingButton,
  resizeMode = "classic",
  tileIssues,
}: Props) {
  const tr = useT();
  const tx = useTx();
  const { locale } = useLocale();
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("select");
  const [selected, setSelected] = useState<Map<string, SelectedSize>>(new Map());
  const [remember, setRemember] = useState(false);
  // All categories expanded by default so the user sees every format at once
  // (they can still collapse any group). The two web-banner data groups are
  // shown merged under the "web-banners" display id.
  // All categories expanded by default. The two web-banner data groups are
  // shown merged under the "web-banners" display id.
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => {
    const ids = new Set<string>();
    for (const g of BANNER_SIZE_GROUPS) {
      if (g.id === "web-horizontal" || g.id === "web-vertical") ids.add("web-banners");
      else ids.add(g.id);
    }
    return ids;
  });
  const [zipping, setZipping] = useState(false);
  const [, setTick] = useState(0);
  const startRef = useRef<number | null>(null);
  // Frozen estimate of the TOTAL batch duration. Refreshed only when a tile
  // actually finishes (processed changes) — never on the 1s tick — so the ETA
  // counts DOWN between completions instead of inflating with wall-clock.
  const estTotalMsRef = useRef<number | null>(null);
  const lastProcessedRef = useRef(0);
  // Which finished tile is open in the fullscreen viewer (null = none). Kept
  // separate from the modal so opening it never resets the batch/scroll.
  const [viewTile, setViewTile] = useState<BatchTile | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<BatchTile | null>(null);
  const [gifTile, setGifTile] = useState<BatchTile | null>(null);

  const selectedCount = selected.size;
  const totalAcross = useMemo(() => BANNER_SIZE_GROUPS.reduce((s, g) => s + g.sizes.length, 0), []);
  // Тонкие форматы (728×90, 300×1050…) собираются слоями: плюс один лист надписей,
  // нарисованных моделью (плоская цена). Оценка не должна занижать списание.
  const packageCredits = useMemo(() => {
    if (resizeMode === "layers") {
      if (!selected.size) return 0;
      // Одна подложка на форму (полоса, башня, квадрат, горизонталь, портрет) + лист надписей.
      const kinds = new Set([...selected.values()].map((s) => plateForm(gifKind(s.w, s.h))));
      return resizeCredits(kinds.size) + PLAYABLE_ASSET_PRICE_CREDITS;
    }
    const layered = [...selected.values()].some((s) => layerKind(s.w, s.h) !== null);
    return resizeCredits(selected.size) + (layered ? PLAYABLE_ASSET_PRICE_CREDITS : 0);
  }, [selected, resizeMode]);

  const total = tiles.length;
  const doneCount = tiles.filter((t) => t.status === "done").length;
  const errorCount = tiles.filter((t) => t.status === "error").length;
  const processed = doneCount + errorCount;
  const isRunning = batchStatus === "batch_running";

  useEffect(() => {
    if (isRunning) setPhase("generating");
    else if (total > 0 && processed === total) setPhase((p) => (p === "generating" ? "result" : p));
  }, [isRunning, total, processed]);

  // Reopening a card (e.g. via /banner?card=<id>) restores its already-
  // generated resizes into `tiles` with status:"done" straight away — but
  // `phase`/`selected` here are local UI state that initializes blank on
  // mount and was never derived from `tiles`, so the panel always opened on
  // an empty "select" screen as if no resizes existed yet, even with 2 done
  // tiles sitting in the shared generation context. Seed both, once, the
  // first time done tiles show up: merge their sizes into `selected` (so the
  // checkboxes reflect reality) and jump straight to "result" (so the user
  // sees what's already there instead of being asked to pick again).
  const hydratedFromTilesRef = useRef(false);
  useEffect(() => {
    if (hydratedFromTilesRef.current) return;
    const doneTiles = tiles.filter((t) => t.status === "done");
    if (doneTiles.length === 0) return;
    hydratedFromTilesRef.current = true;
    setSelected((prev) => {
      const next = new Map(prev);
      for (const t of doneTiles) next.set(t.id, t.size);
      return next;
    });
    setPhase((p) => (p === "select" ? "result" : p));
  }, [tiles]);

  useEffect(() => {
    if (phase !== "generating") return;
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [phase]);

  // Refresh the total-duration estimate ONLY when a tile finishes. Extrapolate
  // from the average time per completed tile: estTotal ≈ (elapsed / processed) × total.
  // Between completions this stays frozen, so the ETA below counts down.
  useEffect(() => {
    if (phase !== "generating" || !startRef.current) return;
    if (processed > 0 && processed !== lastProcessedRef.current) {
      lastProcessedRef.current = processed;
      const elapsed = Date.now() - startRef.current;
      estTotalMsRef.current = (elapsed / processed) * total;
    }
  }, [processed, total, phase]);

  // If the batch was wiped mid-run (e.g. a new master), don't get stuck on a
  // stale "generating" screen. On the RESULT screen we deliberately stay put
  // even at zero tiles (the user deleted the last format) and show an explicit
  // empty state instead of silently snapping back to the format picker.
  const effectivePhase: Phase =
    phase === "generating" && total === 0 && !isRunning ? "select" : phase;
  const closable = effectivePhase !== "generating";

  // The select step is large (fills most of the viewport) so the full format
  // catalogue is visible with minimal scrolling. Generation/result stay compact.
  // On phones (<sm) every step is a full-screen sheet; from sm up it's the
  // centred card sized per step.
  const contentSize =
    effectivePhase === "select"
      ? "sm:h-[88vh] sm:max-h-[90vh] sm:w-[90vw] sm:max-w-6xl"
      : "sm:max-h-[85vh] sm:w-full sm:max-w-2xl";
  const mobileFullscreen =
    "max-sm:inset-0 max-sm:left-0 max-sm:top-0 max-sm:h-[100dvh] max-sm:w-screen max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none";

  const toggleSize = (size: BannerSize) => {
    const k = sizeKey(size);
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(k)) next.delete(k);
      else next.set(k, size);
      return next;
    });
  };

  const toggleGroup = (id: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllSizes = (sizes: BannerSize[]) => {
    setSelected((prev) => {
      const next = new Map(prev);
      sizes.forEach((s) => next.set(sizeKey(s), s));
      return next;
    });
  };

  const clearSizes = (sizes: BannerSize[]) => {
    setSelected((prev) => {
      const next = new Map(prev);
      sizes.forEach((s) => next.delete(sizeKey(s)));
      return next;
    });
  };

  const REMEMBER_KEY = "dw_resize_remember";
  const SELECTION_KEY = "dw_resize_selection";
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (localStorage.getItem(REMEMBER_KEY) !== "1") return;
      setRemember(true);
      const raw = localStorage.getItem(SELECTION_KEY);
      if (!raw) return;
      const keys = JSON.parse(raw) as string[];
      const byKey = new Map<string, BannerSize>();
      for (const g of BANNER_SIZE_GROUPS) for (const s of g.sizes) byKey.set(sizeKey(s), s);
      const next = new Map<string, SelectedSize>();
      for (const k of keys) {
        const s = byKey.get(k);
        if (s) next.set(k, s);
      }
      if (next.size) setSelected(next);
    } catch {
      /* ignore */
    }
  }, []);
  useEffect(() => {
    if (typeof window === "undefined" || !remember) return;
    try {
      localStorage.setItem(SELECTION_KEY, JSON.stringify([...selected.keys()]));
    } catch {
      /* ignore */
    }
  }, [remember, selected]);
  const toggleRemember = () =>
    setRemember((r) => {
      const next = !r;
      try {
        localStorage.setItem(REMEMBER_KEY, next ? "1" : "0");
        if (next) localStorage.setItem(SELECTION_KEY, JSON.stringify([...selected.keys()]));
        else localStorage.removeItem(SELECTION_KEY);
      } catch {
        /* ignore */
      }
      return next;
    });

  type DisplaySubgroup = { title: string; sizes: BannerSize[] };
  type DisplayGroup = {
    id: string;
    title: string;
    subtitle?: string;
    sizes: BannerSize[];
    subgroups?: DisplaySubgroup[];
  };
  const displayGroups = useMemo<DisplayGroup[]>(() => {
    const out: DisplayGroup[] = [];
    let webDone = false;
    for (const g of BANNER_SIZE_GROUPS) {
      if (g.id === "web-horizontal" || g.id === "web-vertical") {
        if (webDone) continue;
        const h = BANNER_SIZE_GROUPS.find((x) => x.id === "web-horizontal");
        const v = BANNER_SIZE_GROUPS.find((x) => x.id === "web-vertical");
        const subgroups: DisplaySubgroup[] = [];
        if (h) subgroups.push({ title: tr("banner.resize.horizontal"), sizes: h.sizes });
        if (v) subgroups.push({ title: tr("banner.resize.vertical"), sizes: v.sizes });
        out.push({
          id: "web-banners",
          title: tr("banner.resize.webTitle"),
          subtitle: tr("banner.resize.webSubtitle"),
          sizes: subgroups.flatMap((s) => s.sizes),
          subgroups,
        });
        webDone = true;
      } else {
        out.push({
          id: g.id,
          title: tx(`banner.resize.groups.${g.id}.title`, g.title),
          subtitle: g.subtitle ? tx(`banner.resize.groups.${g.id}.subtitle`, g.subtitle) : g.subtitle,
          sizes: g.sizes,
        });
      }
    }
    return out;
  }, [tr, tx]);

  const renderSize = (s: BannerSize) => {
    const k = sizeKey(s);
    const isOn = selected.has(k);
    return (
      <li key={k}>
        <label
          className={`flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-0.5 transition hover:bg-white/5 max-sm:min-h-11 ${
            isOn ? "bg-accent-green/10" : ""
          }`}
        >
          <input
            type="checkbox"
            checked={isOn}
            onChange={() => toggleSize(s)}
            className="h-3.5 w-3.5 shrink-0 accent-[color:var(--color-accent-green,#9bff58)] max-sm:h-5 max-sm:w-5"
          />
          {s.label ? (
            <span className="flex min-w-0 flex-1 items-baseline gap-1.5">
              <span
                title={s.label}
                className="min-w-0 truncate text-[13px] font-normal text-foreground"
              >
                {s.label}
              </span>
              <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
                {s.w}×{s.h}
              </span>
            </span>
          ) : (
            <span className="flex-1 font-mono text-[13px] tabular-nums text-foreground">
              {s.w}×{s.h}
            </span>
          )}
        </label>
      </li>
    );
  };

  const orderedSelected = (): SelectedSize[] => {
    const ordered: SelectedSize[] = [];
    BANNER_SIZE_GROUPS.forEach((g) =>
      g.sizes.forEach((s) => {
        if (selected.has(sizeKey(s))) ordered.push(s);
      }),
    );
    return ordered;
  };

  const startBatch = () => {
    track("resize_batch_started", { formats: selectedCount });
    const ordered = orderedSelected();
    if (ordered.length === 0 || disabled) return;
    startRef.current = Date.now();
    estTotalMsRef.current = null;
    lastProcessedRef.current = 0;
    setPhase("generating");
    onLaunch(ordered);
  };

  const regenerate = () => {
    const ordered = orderedSelected();
    if (ordered.length === 0) return;
    startRef.current = Date.now();
    estTotalMsRef.current = null;
    lastProcessedRef.current = 0;
    setPhase("generating");
    onLaunch(ordered);
  };

  const retryFailed = () => {
    const failed = tiles.filter((t) => t.status === "error").map((t) => t.size);
    if (failed.length === 0) return;
    startRef.current = Date.now();
    estTotalMsRef.current = null;
    lastProcessedRef.current = 0;
    setPhase("generating");
    onLaunch(failed, { reuseCache: true });
  };

  const backToSelect = () => {
    // Keep the finished tiles in context (harmless — nothing renders them on
    // the main screen); the next run replaces them. Just switch the step so
    // the modal stays open and the current selection is preserved.
    setPhase("select");
  };

  const downloadZip = async () => {
    const ready = tiles.filter((t) => t.status === "done" && t.dataUrl);
    if (ready.length === 0) return;
    setZipping(true);
    try {
      const zip = new JSZip();
      for (const t of ready) {
        const m = (t.dataUrl as string).match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        if (!m) continue;
        const ext = m[1].toLowerCase() === "image/jpeg" ? "jpg" : m[1].split("/")[1] || "png";
        const bin = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
        zip.file(`banner-${t.size.w}x${t.size.h}.${ext}`, bin);
      }
      const blob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(blob);
      const firstHash = (() => {
        const d = ready[0]?.dataUrl ?? "";
        let h = 0;
        for (let i = 0; i < d.length; i += 257) h = ((h << 5) - h + d.charCodeAt(i)) | 0;
        return Math.abs(h).toString(36);
      })();
      const a = document.createElement("a");
      a.href = url;
      a.download = `banners-${ready.length}sz-${firstHash}-${Date.now()}.zip`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        URL.revokeObjectURL(url);
        a.remove();
      }, 5000);
      toast.success(tr("banner.resize.zipDone", { n: ready.length }));
    } catch {
      toast.error(tr("banner.resize.zipFail"));
    } finally {
      setZipping(false);
    }
  };

  // Все GIF пакета под одну сеть — ZIP. Слои (персонаж, фон, надписи) общие на пакет:
  // генерируются один раз на баннер и сохраняются в карточку; сценарий — по плану сети;
  // в архиве ТТ.txt — проверка каждого GIF на требования сети.
  const [gifWeight, setGifWeight] = useState("");
  const downloadGifZip = async (netId: GifNetworkId) => {
    const net = withLimit(GIF_NETWORK_BY_ID.get(netId)!, parseKb(gifWeight));
    const ready = tiles.filter((t) => t.status === "done" && t.dataUrl);
    if (ready.length === 0) return;
    setZipping(true);
    const netLabel = netText(tr, net, locale).label;
    const tid = toast.loading(tr("banner.resize.gifProgress", { net: netLabel, i: 0, n: ready.length }));
    try {
      const zip = new JSZip();
      const report: string[] = [`${tr("banner.resize.gifFor", { net: netLabel })} — ${netText(tr, net, locale).rules}`, ""];
      let fails = 0;
      for (const [i, t] of ready.entries()) {
        const { w, h } = t.size;
        const layers = gifLayers ? await gifLayers({ w, h }).catch(() => t.layers) : t.layers;
        const g = await buildGif({ net, w, h, layers, src: t.dataUrl });
        const name = `banner-${w}x${h}.gif`;
        zip.file(name, g.bytes);
        const ok = g.checks.every((c) => c.ok);
        if (!ok) fails++;
        report.push(`${ok ? "✓" : "✗"} ${name} — ${g.checks.map((c) => (c.ok ? "" : tr("banner.resize.notPrefix")) + checkText(tr, c)).join("; ")}`);
        toast.loading(tr("banner.resize.gifProgress", { net: netLabel, i: i + 1, n: ready.length }), { id: tid });
        // Кодирование — в основном потоке: даём интерфейсу перерисоваться между файлами.
        await new Promise((r) => setTimeout(r, 0));
      }
      zip.file("ТТ.txt", report.join("\n"));
      const blob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `gif-${netId}-${ready.length}sz-${Date.now()}.zip`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        URL.revokeObjectURL(url);
        a.remove();
      }, 5000);
      toast.success(
        fails
          ? tr("banner.resize.gifSomeFail", { fails, n: ready.length, net: netLabel })
          : tr("banner.resize.gifAllOk", { n: ready.length, net: netLabel }),
        { id: tid },
      );
    } catch (e) {
      toast.error(tr("banner.resize.gifFail"), { id: tid, description: e instanceof Error ? e.message : String(e) });
    } finally {
      setZipping(false);
    }
  };

  // Live progress + ETA. Count terminal tiles (done + error), not just done —
  // otherwise an errored bucket never advances the bar, so it stalls (e.g. at
  // 70%) and then the modal jumps straight to the result once everything is
  // terminal, never visually reaching 100%.
  const pct = total > 0 ? Math.round((processed / total) * 100) : 0;
  const remaining = total - processed;
  // Count DOWN from the frozen total estimate: eta = estTotal − elapsed. Never
  // grows between completions (only the tick advances elapsed, shrinking eta).
  const etaSecRounded =
    remaining > 0 && startRef.current && estTotalMsRef.current != null
      ? Math.max(1, Math.round((estTotalMsRef.current - (Date.now() - startRef.current)) / 1000))
      : null;
  const canZip = doneCount >= 1 && !zipping;

  return (
    <div
      data-tour="banner-resizes"
      className="mt-3 flex justify-start gap-2 max-lg:sticky max-lg:bottom-0 max-lg:z-10 max-lg:mt-4"
    >
      {leadingButton}
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        className="flex items-center justify-center gap-2 rounded-lg bg-white px-5 py-2.5 text-sm font-semibold text-on-accent shadow-sm transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-50 max-lg:min-h-12 max-lg:flex-1 max-lg:text-base max-lg:shadow-[0_-8px_24px_rgba(0,0,0,0.5)]"
      >
        {tr("banner.resize.chooseResizes")}
        {selectedCount > 0 ? (
          <span className="rounded-full bg-black/10 px-2 py-0.5 text-xs font-semibold text-on-accent">
            {selectedCount}
          </span>
        ) : null}
        <ChevronRight className="h-4 w-4 text-on-accent/50" />
      </button>

      <Dialog
        open={open}
        onOpenChange={(v) => {
          // Never close the batch modal while the fullscreen viewer or a delete
          // confirmation is open (Escape/click there must only dismiss that
          // layer), or mid-generation.
          if (!v && (viewTile || confirmDelete || gifTile || !closable)) return;
          setOpen(v);
        }}
      >
        <DialogContent
          // No close "✕" anywhere in the resize flow — every step exits via its
          // own "Назад" (select → back to banner, result → back to select).
          // Generating step already hides it (not closable).
          hideClose={!closable || effectivePhase === "select" || effectivePhase === "result"}
          onEscapeKeyDown={(e) => {
            if (viewTile || confirmDelete || gifTile || !closable) {
              e.preventDefault();
              if (confirmDelete) setConfirmDelete(null);
            }
          }}
          onInteractOutside={(e) => {
            if (viewTile || confirmDelete || gifTile || !closable) e.preventDefault();
          }}
          className={`flex ${contentSize} ${mobileFullscreen} flex-col gap-0 rounded-2xl border border-border bg-panel p-0`}
        >
          {effectivePhase === "select" ? (
            <>
              <DialogHeader className="shrink-0 border-b border-border px-5 py-4 max-sm:px-3">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="-mx-2 mb-3 inline-flex min-h-11 w-fit items-center gap-1 rounded-lg px-2 text-sm text-muted-foreground transition hover:bg-white/5 hover:text-foreground"
                >
                  <ArrowLeft className="h-4 w-4" />
                  {tr("banner.common.back")}
                </button>
                <div className="flex items-center justify-between gap-3">
                  <DialogTitle className="ds-h4 text-left">
                    {tr("banner.resize.chooseResize")}
                    {selectedCount > 0 ? (
                      <span className="ml-2 rounded-full bg-accent-green/20 px-2 py-0.5 text-xs font-semibold text-accent-green">
                        {tr("banner.resize.nOf", { n: selectedCount, total: totalAcross })}
                      </span>
                    ) : null}
                  </DialogTitle>
                  <button
                    type="button"
                    title={tr("banner.resize.selectAllHint")}
                    onClick={() =>
                      selectedCount === totalAcross
                        ? setSelected(new Map())
                        : selectAllSizes(BANNER_SIZE_GROUPS.flatMap((g) => g.sizes))
                    }
                    className="shrink-0 inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-accent-green/40 bg-[var(--lime-tint)] px-3 text-xs font-semibold text-accent-green transition hover:bg-accent-green/15"
                  >
                    {selectedCount === totalAcross ? tr("banner.resize.unselectAll") : tr("banner.resize.selectAll")}
                  </button>
                </div>
              </DialogHeader>

              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
                {displayGroups.map((g) => {
                  const isExpanded = expandedGroups.has(g.id);
                  const selectedInGroup = g.sizes.filter((s) => selected.has(sizeKey(s))).length;
                  const allSelected = selectedInGroup === g.sizes.length;
                  return (
                    <div key={g.id} className="rounded-md border border-border/60 bg-background/60">
                      <button
                        type="button"
                        onClick={() => toggleGroup(g.id)}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-white/5"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          {isExpanded ? (
                            <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span className="flex min-w-0 flex-col leading-tight">
                            <span className="truncate font-medium">{g.title}</span>
                            {g.subtitle ? <span className="ds-caption truncate">{g.subtitle}</span> : null}
                          </span>
                          {selectedInGroup > 0 ? (
                            <span className="shrink-0 rounded-full bg-accent-green/20 px-1.5 py-0.5 ds-micro font-semibold text-accent-green">
                              {selectedInGroup}/{g.sizes.length}
                            </span>
                          ) : null}
                        </span>
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (allSelected) clearSizes(g.sizes);
                            else selectAllSizes(g.sizes);
                          }}
                          onKeyDown={(e) => {
                            if (e.key !== "Enter" && e.key !== " ") return;
                            e.preventDefault();
                            e.stopPropagation();
                            if (allSelected) clearSizes(g.sizes);
                            else selectAllSizes(g.sizes);
                          }}
                          className="shrink-0 rounded px-2 py-0.5 text-sm text-muted-foreground hover:bg-white/10"
                        >
                          {allSelected ? tr("banner.resize.unselectAllLower") : tr("banner.resize.selectAllLower")}
                        </span>
                      </button>
                      {isExpanded ? (
                        g.subgroups ? (
                          <div className="space-y-2.5 px-3 pb-3 pt-3">
                            {g.subgroups.map((sg) => (
                              <div key={sg.title}>
                                <p className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                                  {sg.title}
                                </p>
                                <ul className="grid grid-cols-1 gap-x-4 gap-y-0.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                                  {sg.sizes.map(renderSize)}
                                </ul>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <ul className="grid grid-cols-1 gap-x-4 gap-y-0.5 px-3 pb-3 pt-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                            {g.sizes.map(renderSize)}
                          </ul>
                        )
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {selectedCount === 0 ? (
                <p className="shrink-0 px-4 pt-2 text-center text-xs text-muted-foreground">
                  {tr("banner.resize.pickOne")}
                </p>
              ) : null}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 max-sm:justify-stretch">
                <TooltipProvider delayDuration={150}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <label className="flex cursor-pointer select-none items-center gap-2 text-xs text-muted-foreground max-sm:order-last max-sm:w-full max-sm:justify-center">
                        <input
                          type="checkbox"
                          checked={remember}
                          onChange={toggleRemember}
                          className="h-4 w-4 accent-[color:var(--brand-lime)]"
                        />
                        <span className="inline-flex items-center gap-1">
                          {tr("banner.resize.remember")}
                          <Info className="h-3.5 w-3.5 text-muted-foreground/70" />
                        </span>
                      </label>
                    </TooltipTrigger>
                    <TooltipContent className="max-w-[260px] text-left">
                      {tr("banner.resize.rememberHint")}
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>

                <div className="flex items-center gap-2 max-sm:w-full">
                  {selectedCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => setSelected(new Map())}
                      className="ds-btn ds-btn-secondary px-5 py-2.5 max-sm:min-h-12 max-sm:flex-1"
                      disabled={disabled}
                    >
                      {tr("banner.resize.reset")}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={startBatch}
                    disabled={selectedCount === 0 || disabled}
                    className="ds-btn ds-btn-primary px-5 py-2.5 max-sm:min-h-12 max-sm:flex-[2]"
                  >
                    {tr("banner.resize.generatePack")}
                    {selectedCount > 0 ? ` · ${packageCredits}` : ""}
                  </button>
                </div>
              </div>
            </>
          ) : null}

          {effectivePhase === "generating" ? (
            <>
              <DialogHeader className="shrink-0 border-b border-border px-5 py-4">
                <DialogTitle className="ds-h4 text-left">{tr("banner.resize.generatingPack")}</DialogTitle>
              </DialogHeader>

              <div className="flex flex-1 flex-col items-center justify-center gap-6 p-10 text-center">
                <Loader2 className="h-9 w-9 animate-spin text-accent-green" />
                <div className="w-full max-w-sm">
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-accent-green transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <p className="mt-4 text-sm font-medium">
                    {tr("banner.resize.generatedOf", { done: doneCount, total })}
                    {errorCount ? ` · ${tr("banner.resize.errorCount", { n: errorCount })}` : ""}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {etaSecRounded == null
                      ? tr("banner.resize.etaEstimating")
                      : tr("banner.resize.eta", { n: etaSecRounded })}
                  </p>
                  {onCancel ? (
                    <button
                      type="button"
                      onClick={() => onCancel()}
                      className="ds-btn ds-btn-secondary mt-6 px-5 py-2.5 max-sm:min-h-12 max-sm:w-full"
                    >
                      {tr("banner.common.cancel")}
                    </button>
                  ) : null}
                </div>
              </div>
            </>
          ) : null}

          {effectivePhase === "result" ? (
            <>
              <DialogHeader className="shrink-0 border-b border-border px-5 py-4 max-sm:px-3">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={backToSelect}
                    className="-mx-2 inline-flex min-h-11 w-fit items-center gap-1 rounded-lg px-2 text-sm text-muted-foreground transition hover:bg-white/5 hover:text-foreground"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    {tr("banner.common.back")}
                  </button>
                  {/* Direct exit from the result — the natural end of the flow.
                      "Назад" only steps back to the format picker; without this
                      the user had to go back then close to leave. */}
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="-mr-2 inline-flex min-h-11 w-fit items-center rounded-lg px-3 text-sm font-medium text-foreground transition hover:bg-white/5"
                  >
                    {tr("banner.resize.done")}
                  </button>
                </div>
                <DialogTitle className="ds-h4 flex items-center gap-2 text-left">
                  {total === 0 ? (
                    <>
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-muted-foreground">
                        <Trash2 className="h-3 w-3" strokeWidth={2.5} />
                      </span>
                      {tr("banner.resize.allRemoved")}
                    </>
                  ) : doneCount === 0 ? (
                    <>
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[color:var(--status-error)] text-white">
                        <AlertTriangle className="h-3 w-3" strokeWidth={3} />
                      </span>
                      {tr("banner.resize.packFail")}
                    </>
                  ) : errorCount > 0 ? (
                    <>
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[color:var(--status-premium)] text-on-accent">
                        <AlertTriangle className="h-3 w-3" strokeWidth={3} />
                      </span>
                      {tr("banner.resize.packPartial")}
                    </>
                  ) : (
                    <>
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent-green text-on-accent">
                        <Check className="h-3 w-3" strokeWidth={3} />
                      </span>
                      {tr("banner.resize.packReady")}
                    </>
                  )}
                </DialogTitle>
              </DialogHeader>

              <div className="min-h-0 flex-1 overflow-y-auto p-4">
                {total === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
                    <p className="text-sm font-medium text-foreground">{tr("banner.resize.youRemovedAll")}</p>
                    <p className="text-xs text-muted-foreground">
                      {tr("banner.resize.removedAllHint")}
                    </p>
                  </div>
                ) : (
                  <>
                <p className="mb-3 px-1 text-xs text-muted-foreground">
                  {tr("banner.resize.readyOf", { done: doneCount, total })}
                  {errorCount ? ` · ${tr("banner.resize.errorCount", { n: errorCount })}` : ""}
                </p>
                <ul className="divide-y divide-border/60 overflow-hidden rounded-lg border border-border">
                  {tiles.map((t) => {
                    const running = t.status === "running";
                    return (
                      <li
                        key={t.id}
                        className={`flex items-center gap-3 px-3 py-2.5 transition ${
                          running ? "opacity-70" : ""
                        }`}
                      >
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                          {running ? (
                            <Loader2 className="h-4 w-4 animate-spin text-accent-green" />
                          ) : t.status === "done" ? (
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent-green text-on-accent">
                              <Check className="h-3 w-3" strokeWidth={3} />
                            </span>
                          ) : (
                            <span
                              className="text-xs text-[color:var(--status-error,#ff5c5c)]"
                              title={t.error || tr("banner.resize.genError")}
                            >
                              ✕
                            </span>
                          )}
                        </span>
                        <div className="flex min-w-0 flex-1 items-baseline gap-2">
                          <span className="font-mono text-sm tabular-nums">
                            {t.size.w}×{t.size.h}
                          </span>
                          {t.status === "error" ? (
                            <span
                              className="truncate text-xs text-[color:var(--status-error)]"
                              title={t.error || tr("banner.resize.genError")}
                            >
                              {t.error || tr("banner.resize.genError")}
                            </span>
                          ) : t.status === "done" && t.warning ? (
                            <span className="truncate text-xs text-amber-400" title={tr("banner.resize.imageCheck", { w: t.warning })}>
                              ⚠ {t.warning}
                            </span>
                          ) : t.status === "done" && tileIssues?.[t.id]?.length ? (
                            <span className="truncate text-xs text-amber-400" title={tr("banner.resize.notByTz", { list: tileIssues[t.id].join("; ") })}>
                              ⚠ {tileIssues[t.id].join("; ")}
                            </span>
                          ) : (
                            <span className="truncate text-xs text-muted-foreground">
                              {t.size.label || (t.size.w / t.size.h >= 1 ? tr("banner.resize.horizShort") : tr("banner.resize.vertShort"))}
                              {t.status === "done" && tileIssues?.[t.id] ? <span className="text-accent-green"> · {tr("banner.resize.byTz")}</span> : null}
                            </span>
                          )}
                        </div>

                        {running ? (
                          <span className="shrink-0 text-xs text-muted-foreground">{tr("banner.app.generating")}</span>
                        ) : (
                          <div className="flex shrink-0 items-center gap-1.5">
                            {t.status === "done" && t.dataUrl ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setViewTile(t)}
                                  className="inline-flex items-center justify-center rounded-md border border-border px-2 py-1 text-muted-foreground transition hover:bg-white/5 hover:text-foreground max-sm:h-11 max-sm:w-11"
                                  title={tr("banner.resize.view")}
                                  aria-label={`${tr("banner.resize.view")} ${t.size.w}×${t.size.h}`}
                                >
                                  <Eye className="h-3.5 w-3.5 max-sm:h-5 max-sm:w-5" />
                                </button>
                                {/* Per-tile download — visible on desktop; on
                                    mobile it moves into the "⋯" menu to save row
                                    width. */}
                                <a
                                  href={t.dataUrl}
                                  download={`banner-${t.size.w}x${t.size.h}.jpg`}
                                  onClick={() => toast.success(tr("banner.resize.downloadedSize", { size: `${t.size.w}×${t.size.h}` }))}
                                  className="inline-flex items-center justify-center rounded-md border border-border px-2 py-1 text-muted-foreground transition hover:bg-white/5 hover:text-foreground max-sm:hidden"
                                  title={tr("banner.app.download")}
                                  aria-label={`${tr("banner.app.download")} ${t.size.w}×${t.size.h}`}
                                >
                                  <Download className="h-3.5 w-3.5" />
                                </a>
                              </>
                            ) : null}

                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <button
                                  type="button"
                                  aria-label={`${tr("banner.app.more")} — ${t.size.w}×${t.size.h}`}
                                  title={tr("banner.app.more")}
                                  className="flex h-7 w-7 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur transition hover:bg-black/70 max-sm:h-11 max-sm:w-11"
                                >
                                  <MoreHorizontal className="h-4 w-4" />
                                </button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent
                                align="end"
                                sideOffset={8}
                                className="w-52 rounded-xl border-border bg-popover p-1.5 text-foreground max-sm:w-56"
                              >
                                {t.status === "done" && t.dataUrl ? (
                                  <DropdownMenuItem
                                    onClick={() => {
                                      const a = document.createElement("a");
                                      a.href = t.dataUrl as string;
                                      a.download = `banner-${t.size.w}x${t.size.h}.jpg`;
                                      document.body.appendChild(a);
                                      a.click();
                                      a.remove();
                                      toast.success(tr("banner.resize.downloadedSize", { size: `${t.size.w}×${t.size.h}` }));
                                    }}
                                    className="gap-2.5 rounded-lg px-2.5 py-2 text-base focus:bg-white/10 focus:text-foreground sm:hidden max-sm:py-3"
                                  >
                                    <Download className="h-5 w-5 text-muted-foreground" />
                                    {tr("banner.app.download")}
                                  </DropdownMenuItem>
                                ) : null}
                                {t.status === "done" && t.dataUrl ? (
                                  <DropdownMenuItem
                                    onClick={() => setGifTile(t)}
                                    className="gap-2.5 rounded-lg px-2.5 py-2 text-sm focus:bg-white/10 focus:text-foreground max-sm:py-3 max-sm:text-base"
                                  >
                                    <Sparkles className="h-4 w-4 text-muted-foreground max-sm:h-5 max-sm:w-5" />
                                    {tr("banner.app.makeGif")}
                                  </DropdownMenuItem>
                                ) : null}
                                <DropdownMenuItem
                                  onClick={() => {
                                    toast(tr("banner.resize.regenToast", { size: `${t.size.w}×${t.size.h}` }));
                                    void onRegenerateTile?.(t.id);
                                  }}
                                  className="gap-2.5 rounded-lg px-2.5 py-2 text-sm focus:bg-white/10 focus:text-foreground max-sm:py-3 max-sm:text-base"
                                >
                                  <RefreshCw className="h-4 w-4 text-muted-foreground max-sm:h-5 max-sm:w-5" />
                                  {tr("banner.app.regen")}
                                </DropdownMenuItem>
                                <DropdownMenuSeparator className="bg-border" />
                                <DropdownMenuItem
                                  onClick={() => setConfirmDelete(t)}
                                  className="gap-2.5 rounded-lg px-2.5 py-2 text-sm text-[color:var(--status-error)] focus:bg-[color:var(--status-error)]/10 focus:text-[color:var(--status-error)] max-sm:py-3 max-sm:text-base"
                                >
                                  <Trash2 className="h-4 w-4 max-sm:h-5 max-sm:w-5" />
                                  {tr("banner.app.delete")}
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                  </>
                )}
              </div>

              {total === 0 ? null : (
              <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-4 py-3 max-sm:flex-wrap max-sm:justify-stretch">
                {errorCount > 0 ? (
                  <button
                    type="button"
                    onClick={retryFailed}
                    className="mr-auto inline-flex items-center justify-center gap-1.5 rounded-md border border-[color:var(--status-error)]/40 px-4 py-2.5 text-sm text-[color:var(--status-error)] transition hover:bg-[color:var(--status-error)]/10 max-sm:min-h-12 max-sm:w-full"
                  >
                    <RefreshCw className="h-4 w-4" />
                    {tr("banner.resize.retryFailed", { n: errorCount })}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={regenerate}
                  className="ds-btn ds-btn-secondary px-5 py-2.5 max-sm:min-h-12 max-sm:flex-1"
                >
                  {tr("banner.app.regenerate")}
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      disabled={!canZip}
                      className="ds-btn ds-btn-secondary px-5 py-2.5 max-sm:min-h-12 max-sm:flex-1"
                    >
                      <Sparkles className="h-4 w-4" />
                      {tr("banner.resize.gifForNet")}
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" sideOffset={8} className="w-72 rounded-xl border-border bg-popover p-1.5 text-foreground">
                    <div className="px-2.5 pb-1 pt-1 ds-caption text-muted-foreground">
                      {tr("banner.resize.gifForNetHint")}
                    </div>
                    <div className="px-2.5 py-1.5">
                      <WeightField value={gifWeight} onChange={setGifWeight} placeholder={tr("banner.resize.byNet")} />
                    </div>
                    {GIF_NETWORKS.map((n) => (
                      <DropdownMenuItem
                        key={n.id}
                        onClick={() => void downloadGifZip(n.id)}
                        className="flex-col items-start gap-0.5 rounded-lg px-2.5 py-2 text-sm focus:bg-white/10 focus:text-foreground"
                      >
                        <span className="font-medium">{netText(tr, n, locale).label}</span>
                        <span className="ds-caption text-muted-foreground">{netText(tr, n, locale).hint}</span>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                <button
                  type="button"
                  onClick={downloadZip}
                  disabled={!canZip}
                  className="ds-btn ds-btn-primary px-5 py-2.5 max-sm:min-h-12 max-sm:flex-[2]"
                >
                  <FileArchive className="h-4 w-4" />
                  {zipping ? tr("banner.resize.zipping") : tr("banner.resize.downloadZipShort")}
                </button>
              </div>
              )}
            </>
          ) : null}

          {/* Delete confirmation — an in-modal overlay so it never tears down
              the batch modal; only removes the one card on confirm. */}
          {confirmDelete ? (
            <div
              className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-black/60 p-4 backdrop-blur-sm"
              onClick={() => setConfirmDelete(null)}
            >
              <div
                className="w-full max-w-xs rounded-2xl border border-border bg-panel p-5 shadow-xl"
                onClick={(e) => e.stopPropagation()}
              >
                <p className="ds-h4 mb-1">{tr("banner.resize.removeQ")}</p>
                <p className="mb-4 text-xs text-muted-foreground">
                  {confirmDelete.size.w}×{confirmDelete.size.h}
                  {confirmDelete.size.label ? ` · ${confirmDelete.size.label}` : ""}
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(null)}
                    className="ds-btn ds-btn-secondary px-4 py-2 text-sm"
                  >
                    {tr("banner.resize.cancelShort")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const { w, h } = confirmDelete.size;
                      onRemoveTile?.(confirmDelete.id);
                      setConfirmDelete(null);
                      toast.success(tr("banner.resize.removed", { size: `${w}×${h}` }));
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[color:var(--status-error)] px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90"
                  >
                    <Trash2 className="h-4 w-4" />
                    {tr("banner.app.delete")}
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {viewTile ? (
        <ResizeLightbox tile={viewTile} onClose={() => setViewTile(null)} />
      ) : null}

      {gifTile?.dataUrl ? (
        <GifDialog open onOpenChange={(v) => !v && setGifTile(null)} maxKb={parseKb(gifWeight)} src={gifTile.dataUrl} size={{ w: gifTile.size.w, h: gifTile.size.h }} layers={gifTile.layers} buildLayers={gifLayers} />
      ) : null}
    </div>
  );
}
