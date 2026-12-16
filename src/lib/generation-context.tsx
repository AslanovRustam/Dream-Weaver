// Global generation context — survives route navigation.
//
// Why it exists: the generation UI used to live inside ImageGenApp's
// local React state. The moment the user navigated to /history or
// /admin, the component unmounted and the resize batch silently lost
// its tile-grid and progress display. Backend work continued (fire-and-
// forget POSTs and FTP uploads), but the front-end "forgot" everything.
//
// This context lifts the relevant state — master image, last payload,
// resize tiles, status — to the root level. AppHeader can show a
// progress indicator from anywhere; ImageGenApp simply renders what the
// context already holds. Navigating away no longer drops anything.
//
// Persistence: when the active card changes or tiles update, we mirror
// a minimal snapshot to localStorage. A hard reload of the tab restores
// the most recent master and tile grid (history endpoint hydrates the
// authoritative state on demand).
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { apiFetch, apiJson } from "./api-client";
import { formatGenerationError } from "./generation-errors";
import {
  centerCropToExact,
  extractMasterDetails,
  generateImage,
  resizeContain,
  type GeneratePayload,
  type MasterDetails,
  type UsageInfo,
} from "./imageGen";
import { variationsFor } from "./bannerVariations";
import { planResizes, type SourcePlan } from "./resizePlan";
import { gifLayersFor, isLayered, landingLayers, layeredMaster, masterLayers, runLayered, splitReady, type SavedLayers } from "./bannerLayersRun";
import { buildLandingForms, type LandingForms, type MainLayers } from "./landingForms";
import type { LayerSource } from "./bannerLayers";
import { stripLogo } from "./logoCanvas";
import type { LogoLayer } from "./logoLayer";
import type { SelectedSize } from "@/components/resize/ResizeBatchPanel";

export type GenerationStatus = "idle" | "master_running" | "batch_running" | "done" | "error";

export type BatchTile = {
  id: string;
  size: SelectedSize;
  status: "queued" | "running" | "done" | "error";
  /** Tells the UI whether this tile is "free" (pure client-side scale
   *  of the existing master) or "paid" (came out of an i2i bucket
   *  generation shared with siblings of the same aspect). The flag is
   *  set at batch start based on the tile's aspect vs the master's. */
  kind: "scale_from_master" | "scale_from_bucket";
  /** Final image data URL, scaled to exact w×h. */
  dataUrl?: string;
  /** Тонкие форматы: слои, из которых собран баннер (для анимации GIF). */
  layers?: LayerSource;
  error?: string;
  /** Проверка готового размера по картинке нашла проблему (дубль, пропажа, наложение). */
  warning?: string;
};

/**
 * Вариант мастера. Одна генерация — один вариант: провайдер отдаёт по картинке
 * на запрос, и каждая стоит как отдельная, поэтому «4 варианта» — это честно
 * четыре оплаченные генерации, а не бесплатная развилка.
 */
export type MasterVariant = {
  id: string;
  status: "running" | "done" | "error";
  imageUrl?: string;
  cardId?: string | null;
  usage?: UsageInfo | null;
  error?: string;
  /** Логотип, который код поставил на этот вариант. */
  logoLayer?: LogoLayer | null;
  /** Чем этот вариант отличался от соседей — уезжает в бриф вместе с ним. */
  variation?: string;
  /** Собран из слоёв разбивки NB3. */
  layered?: boolean;
};

/** Сколько вариантов разрешаем за раз: роут держит 4 запроса от юзера в лёте. */
export const MAX_MASTER_VARIANTS = 4;

interface GenerationStateSnapshot {
  status: GenerationStatus;
  imageUrl: string | null;
  lastUsage: UsageInfo | null;
  lastPayload: GeneratePayload | null;
  lastMasterRatio: string;
  tiles: BatchTile[];
  errorMsg: string;
  /** Generation card id assigned by the server. */
  cardId: string | null;
  /** Варианты последней генерации. Пусто, когда вариант был один. */
  variants: MasterVariant[];
  /** Какой из вариантов сейчас лежит на холсте. */
  activeVariantId: string | null;
  /** Мастер по слоям: «layers» — мастер GPT готов, NB3 раскладывает его на слои (минуты). */
  masterPhase?: "layers" | null;
  /** Мастер на холсте уже собран из слоёв разбивки — пересобирать его ещё раз не нужно. */
  masterLayered?: boolean;
}

interface GenerationContextValue extends GenerationStateSnapshot {
  /** Counts that drive the header indicator. */
  totalTiles: number;
  doneTiles: number;
  runningTiles: number;
  /** True when ANY background work is in flight. */
  isBusy: boolean;
  /** Run a master generation with full payload. Returns the generated
   *  image dataURL on success (or null on failure / cancellation) so
   *  the caller can immediately use it without waiting for a re-render
   *  to read it from context state. */
  runMaster: (payload: GeneratePayload) => Promise<string | null>;
  /** То же, но несколькими вариантами разом. Возвращает первую удавшуюся
   *  картинку — она же сразу встаёт на холст, не дожидаясь остальных. */
  runMasterVariants: (payload: GeneratePayload, count: number) => Promise<string | null>;
  /** Перенести вариант на холст. Ресайзы прошлого мастера при этом сбрасываются:
   *  они сделаны из другой картинки. */
  pickVariant: (id: string) => void;
  /** Сделать мастером уже готовую картинку (выбор из двух вариантов автопилотом). */
  adoptMaster: (m: { image: string; cardId: string | null; payload: GeneratePayload }) => void;
  /** Start a resize batch — same args we used to feed useResizeBatch. */
  runBatch: (args: {
    sizes: SelectedSize[];
    master: string;
    masterRatio: string;
    basePayload: GeneratePayload;
    /** True for a "retry failed" re-run: reuse an aspect+detail bucket's
     *  already-generated source (from an earlier call this session) instead of
     *  minting a new, visually inconsistent one. False/omitted (a fresh
     *  "Сгенерировать" / "Сгенерировать заново") always generates anew. */
    reuseCache?: boolean;
    /** layers — все размеры собираются слоями (раздел «Слои»). */
    resizeMode?: "classic" | "layers";
  }) => Promise<void>;
  /** Abort everything pending. In-flight provider calls return naturally. */
  cancel: () => void;
  /** Re-run generation for ONE tile in place. Does NOT flip global status to
   *  batch_running, so the result list stays visible and the other tiles are
   *  untouched — only this tile shows a local "running" spinner. */
  regenerateTile: (id: string) => Promise<void>;
  /** Слои для GIF любого размера от текущего мастера: подложка формы + надписи
   *  (одна генерация подложки на форму и одна — листа надписей на мастер). */
  gifLayers: (
    size: { w: number; h: number },
    /** Пересборка самого мастера (раздел «Слои»): его пропорции — чистая копия мастера + раскладка как у него. */
    asMaster?: { ratio: string },
  ) => Promise<LayerSource>;
  /** Первый экран лендинга под десктоп, планшет и телефон из слоёв мастера. Без генераций;
   *  generate — нарисовать недостающую подложку этой ориентации (одна генерация). */
  landingForms: (main: MainLayers, generate?: "landscape" | "portrait") => Promise<LandingForms>;
  /** Drop a single tile from the current batch (user deleted that format).
   *  A later "Download ZIP" naturally excludes it. */
  removeTile: (id: string) => void;
  /** Wipe master + tiles. Used when starting fresh from a different brief. */
  clear: () => void;
  /** Imperatively patch payload (e.g. when loaded from history). Pass `tiles`
   *  to rehydrate the resize grid from a saved card — the history restore flow
   *  supplies the previously-generated resizes here so opening a project pulls
   *  the master AND its resizes (omit → the grid resets to empty as before). */
  setMasterImage: (args: {
    image: string;
    payload: GeneratePayload;
    ratio: string;
    cardId: string | null;
    usage?: UsageInfo | null;
    tiles?: BatchTile[];
  }) => void;
  /** Hard-set a single field that ImageGenApp owns externally (history flow). */
  setLastPayload: (
    updater: GeneratePayload | null | ((prev: GeneratePayload | null) => GeneratePayload | null),
  ) => void;
}

const STORAGE_KEY = "dw_generation_state_v1";

const INITIAL: GenerationStateSnapshot = {
  status: "idle",
  imageUrl: null,
  lastUsage: null,
  lastPayload: null,
  lastMasterRatio: "1:1",
  tiles: [],
  errorMsg: "",
  cardId: null,
  variants: [],
  activeVariantId: null,
  masterPhase: null,
};

const Ctx = createContext<GenerationContextValue | null>(null);

export function useGeneration(): GenerationContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useGeneration must be used inside <GenerationProvider>");
  return v;
}

interface ProviderProps {
  children: ReactNode;
}

/**
 * Strip oversized fields from the snapshot before localStorage save.
 *
 * Master imageUrl is KEPT regardless of whether it's a dataURL or an
 * FTP URL — losing it means a refresh wipes the user's master from
 * the canvas, which was the whole reason we added persistence. One
 * master ≈ 1–2 MB base64; fits comfortably in the 5 MB quota. If we
 * ever exceed it, saveToStorage's try/catch will swallow the failure.
 *
 * What we still drop:
 *   • lastPayload's ref dataURLs (brand_logo, side_a_logo, ...) — they
 *     can be huge stacked, and the form re-attaches them on the next
 *     generation if the user still wants them.
 *   • Tile dataURLs — already on FTP / in history.
 *   • Варианты целиком: четыре мастера по 1–2 МБ не влезут в квоту, а полоса
 *     из пустых плиток после перезагрузки только путает. Сами картинки никуда
 *     не деваются — каждая генерация лежит в истории своей карточкой.
 */
function sanitizeForStorage(s: GenerationStateSnapshot): GenerationStateSnapshot {
  const stripPayload = (p: GeneratePayload | null): GeneratePayload | null => {
    if (!p) return null;
    const copy: GeneratePayload = { ...p };
    const dataUrlKeys: Array<keyof GeneratePayload> = [
      "brand_logo",
      "slot_screenshot",
      "slot_logo",
      "side_a_logo",
      "side_b_logo",
      "source_image",
    ];
    for (const k of dataUrlKeys) {
      const value = copy[k];
      if (typeof value === "string" && value.startsWith("data:")) {
        (copy as Record<string, unknown>)[k] = undefined;
      }
    }
    return copy;
  };
  return {
    ...s,
    imageUrl: s.imageUrl,
    lastPayload: stripPayload(s.lastPayload),
    tiles: s.tiles.map((t) => ({ ...t, dataUrl: undefined })),
    variants: [],
    activeVariantId: null,
  };
}

function loadFromStorage(): GenerationStateSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GenerationStateSnapshot> | null;
    if (!parsed || typeof parsed !== "object") return null;
    const merged = { ...INITIAL, ...parsed };
    // A persisted in-flight status can't have a live request behind it after a
    // reload (the fetch died with the old page). Coerce it to a terminal state
    // so the app never rehydrates into a stuck loader with no way out — this is
    // especially bad on mobile, where cancel/back are hidden during generation.
    if (merged.status === "master_running" || merged.status === "batch_running") {
      merged.status = "idle";
      merged.tiles = [];
    }
    return merged;
  } catch {
    return null;
  }
}

function saveToStorage(s: GenerationStateSnapshot): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitizeForStorage(s)));
  } catch {
    // Quota exceeded — drop the persistence rather than crash the page.
  }
}

async function persistResizeTile(
  cardId: string | undefined,
  size: SelectedSize,
  dataUrl: string,
): Promise<void> {
  if (!cardId) return;
  if (!dataUrl || dataUrl.length < 200 || !dataUrl.includes(",")) {
    console.warn("persistResizeTile: skipping empty dataUrl for", size);
    return;
  }
  try {
    await apiFetch(`/api/history/${cardId}/resize-tile`, {
      method: "POST",
      json: {
        image: dataUrl,
        width: size.w,
        height: size.h,
        aspect_ratio: size.ratio,
        group_id: size.group_id,
      },
    });
  } catch (e) {
    console.warn("persistResizeTile failed", e);
  }
}

export function GenerationProvider({ children }: ProviderProps) {
  const [state, setState] = useState<GenerationStateSnapshot>(() => loadFromStorage() ?? INITIAL);
  const cancelRef = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  // Cache of already-generated resize SOURCES (the uncropped flare canvas),
  // keyed by `${masterEpoch}|${ratio}|${detail}`. Every size sharing an
  // aspect+detail bucket must look like the SAME banner (just scaled) — a
  // bulk "Повторить упавшие" retry re-plans ONLY the failed sizes in its own
  // runBatch call, so without this cache it would mint a brand-new,
  // uncorrelated source for a bucket whose sibling tiles already succeeded in
  // the original run. masterEpoch bumps (invalidating the cache) whenever a
  // genuinely new master image becomes active.
  const masterEpochRef = useRef(0);
  // Режим последнего пакета: «Перегенерировать» тайла идёт тем же способом.
  const resizeModeRef = useRef<"classic" | "layers">("classic");
  // Слои, сохранённые в карточке Истории: грузим лениво, один раз на карточку.
  const savedLayersRef = useRef(new Map<string, Promise<SavedLayers | null>>());
  const savedFor = useCallback((cardId?: string) => {
    if (!cardId) return undefined;
    return () => {
      let p = savedLayersRef.current.get(cardId);
      if (!p) {
        p = apiJson<{ layers: SavedLayers | null }>(`/api/history/${cardId}/layers`)
          .then((r) => r.layers)
          .catch(() => null);
        savedLayersRef.current.set(cardId, p);
      }
      return p;
    };
  }, []);
  // Логотип мастера для ресайзов: после перезагрузки в памяти его нет — берём из карточки.
  const withCardLogo = useCallback(
    async (p: GeneratePayload): Promise<GeneratePayload> => {
      // null — мастер сделан без логотипа из файла; undefined — не знаем (карточка из Истории).
      if (p.logo_layer === null || (p.brand_logo && p.logo_layer)) return p;
      const saved = (await savedFor(p.card_id)?.())?.logo;
      return saved ? { ...p, brand_logo: saved.src, logo_layer: saved } : p;
    },
    [savedFor],
  );
  const sourceCacheRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    saveToStorage(state);
  }, [state]);

  const patch = useCallback(
    (
      p:
        | Partial<GenerationStateSnapshot>
        | ((s: GenerationStateSnapshot) => Partial<GenerationStateSnapshot>),
    ) => {
      setState((prev) => {
        const next = typeof p === "function" ? p(prev) : p;
        return { ...prev, ...next };
      });
    },
    [],
  );

  const updateTile = useCallback((id: string, tilePatch: Partial<BatchTile>) => {
    setState((prev) => ({
      ...prev,
      tiles: prev.tiles.map((t) => (t.id === id ? { ...t, ...tilePatch } : t)),
    }));
  }, []);

  const cancel = useCallback(() => {
    cancelRef.current = true;
    setState((prev) => ({
      ...prev,
      variants: prev.variants.map((v) =>
        v.status === "running" ? { ...v, status: "error" as const, error: "Отменено" } : v,
      ),
      status:
        prev.status === "batch_running"
          ? "done"
          : prev.status === "master_running"
            ? "idle"
            : prev.status,
      tiles: prev.tiles.map((t) =>
        t.status === "queued" || t.status === "running"
          ? { ...t, status: "error", error: "Отменено" }
          : t,
      ),
    }));
  }, []);

  const clear = useCallback(() => {
    // Don't blow up an in-flight batch if the user accidentally taps
    // the hide-indicator ✕ while it's still running. Cancel separately
    // via cancel() — clear() should only wipe a finished session.
    setState((prev) => {
      if (prev.status === "master_running" || prev.status === "batch_running") {
        return prev;
      }
      cancelRef.current = true;
      return { ...INITIAL };
    });
  }, []);

  const setMasterImage = useCallback<GenerationContextValue["setMasterImage"]>(
    ({ image, payload, ratio, cardId, usage, tiles }) => {
      masterEpochRef.current += 1;
      sourceCacheRef.current.clear();
      patch({
        status: "done",
        imageUrl: image,
        lastPayload: payload,
        lastMasterRatio: ratio,
        cardId,
        lastUsage: usage ?? null,
        errorMsg: "",
        tiles: tiles ?? [],
        masterLayered: false,
      });
    },
    [patch],
  );

  const setLastPayload = useCallback<GenerationContextValue["setLastPayload"]>((updater) => {
    setState((prev) => ({
      ...prev,
      lastPayload: typeof updater === "function" ? updater(prev.lastPayload) : updater,
    }));
  }, []);

  const updateVariant = useCallback((id: string, p: Partial<MasterVariant>) => {
    setState((prev) => ({
      ...prev,
      variants: prev.variants.map((v) => (v.id === id ? { ...v, ...p } : v)),
    }));
  }, []);

  /**
   * Сделать вариант активным мастером.
   *
   * Смена мастера обнуляет ресайзы и кэш источников: плитки нарезаны из другой
   * картинки, и оставить их — значит выдать чужие форматы за форматы этого
   * баннера.
   */
  const activate = useCallback(
    (v: MasterVariant, payload: GeneratePayload) => {
      if (!v.imageUrl) return;
      masterEpochRef.current += 1;
      sourceCacheRef.current.clear();
      patch({
        imageUrl: v.imageUrl,
        cardId: v.cardId ?? null,
        lastUsage: v.usage ?? null,
        // Бриф запоминаем вместе с директивой варианта: «сгенерировать заново»
        // и карточка истории должны повторять именно этот кадр.
        lastPayload: { ...payload, variation: v.variation ?? "", card_id: v.cardId ?? undefined, logo_layer: v.logoLayer ?? null },
        lastMasterRatio: payload.aspect_ratio,
        activeVariantId: v.id,
        masterLayered: !!v.layered,
        tiles: [],
      });
    },
    [patch],
  );

  /**
   * Несколько вариантов за одну кнопку.
   *
   * Запросы идут параллельно, но не все разом: роут пускает от одного
   * пользователя четыре генерации в лёте, и упереться в этот предел — значит
   * получить 429 вместо картинки. Первый же готовый вариант встаёт на холст,
   * чтобы не ждать самого медленного; остальные догружаются в полосу выбора.
   *
   * Упавший вариант не роняет остальные: генерация платная, и терять три
   * удачные картинки из-за одной неудачной нельзя.
   */
  const runMasterVariants = useCallback<GenerationContextValue["runMasterVariants"]>(
    async (payload, count) => {
      const n = Math.max(1, Math.min(MAX_MASTER_VARIANTS, Math.round(count)));
      cancelRef.current = false;
      const hints = variationsFor(n);
      const variants: MasterVariant[] = Array.from({ length: n }, (_, i) => ({
        id: `v${Date.now().toString(36)}${i}`,
        status: "running" as const,
        variation: hints[i],
      }));
      patch({
        status: "master_running",
        imageUrl: null,
        errorMsg: "",
        tiles: [],
        cardId: null,
        lastPayload: null,
        variants: n > 1 ? variants : [],
        activeVariantId: null,
        masterPhase: null,
      });

      let first: string | null = null;
      let firstError = "";

      const run = async (v: MasterVariant) => {
        try {
          const result = await generateImage({ ...payload, variation: v.variation ?? "" });
          if (cancelRef.current) return;
          // Мастер по слоям: сырой мастер GPT не показываем — после разбивки на слои и
          // пересборки баннер другой, ресайзы делаются из пересобранного. Разбивки нет
          // (выключена, не вышла) — показываем мастер GPT.
          let image = result.image;
          if (result.card_id) {
            const rebuilt = await layeredMaster(
              {
                master: result.image,
                base: { ...payload, card_id: result.card_id, logo_layer: result.logo_layer ?? null },
                plates: new Map(),
                epoch: -1,
                cardId: result.card_id,
                saved: savedFor(result.card_id),
              },
              () => cancelRef.current,
              () => {
                if (!first) patch({ masterPhase: "layers" });
              },
            ).catch((e) => {
              console.warn("[layeredMaster] fallback to GPT master", e);
              return null;
            });
            if (cancelRef.current) return;
            if (rebuilt) image = rebuilt;
          }
          const done: MasterVariant = {
            ...v,
            status: "done",
            imageUrl: image,
            layered: image !== result.image,
            cardId: result.card_id ?? null,
            usage: result.usage,
            logoLayer: result.logo_layer ?? null,
          };
          if (n > 1) updateVariant(v.id, done);
          if (!first) {
            first = image;
            activate(done, payload);
          }
        } catch (e) {
          if (cancelRef.current) return;
          const message = formatGenerationError(e instanceof Error ? e.message : "Unknown error");
          if (!firstError) firstError = message;
          if (n > 1) updateVariant(v.id, { status: "error", error: message });
        }
      };

      const queue = [...variants];
      const workers = Array.from({ length: Math.min(n, MAX_MASTER_VARIANTS) }, async () => {
        for (;;) {
          const next = queue.shift();
          if (!next || cancelRef.current) return;
          await run(next);
        }
      });
      await Promise.all(workers);

      if (cancelRef.current) return first;
      patch(first ? { status: "done", masterPhase: null } : { status: "error", errorMsg: firstError, masterPhase: null });
      return first;
    },
    [patch, updateVariant, activate, savedFor],
  );

  const runMaster = useCallback<GenerationContextValue["runMaster"]>(
    (payload) => runMasterVariants(payload, 1),
    [runMasterVariants],
  );

  const pickVariant = useCallback<GenerationContextValue["pickVariant"]>(
    (id) => {
      const snap = stateRef.current;
      const v = snap.variants.find((x) => x.id === id);
      // lastPayload — это бриф, общий для всех вариантов: они сгенерированы
      // одним запросом, отличается только результат.
      if (v?.status === "done" && snap.lastPayload) activate(v, snap.lastPayload);
    },
    [activate],
  );

  const adoptMaster = useCallback<GenerationContextValue["adoptMaster"]>(
    ({ image, cardId, payload }) => {
      activate({ logoLayer: payload.logo_layer ?? null, id: `adopt${Date.now().toString(36)}`, status: "done", imageUrl: image, cardId, variation: payload.variation }, payload);
      patch({ status: "done", variants: [] });
    },
    [activate, patch],
  );

  const runBatch = useCallback<GenerationContextValue["runBatch"]>(
    async ({ sizes, master, masterRatio, basePayload: basePayload0, reuseCache, resizeMode: mode0 = "classic" }) => {
      if (sizes.length === 0 || !master) return;
      const basePayload = await withCardLogo(basePayload0);
      // Мастер разобран на слои — все размеры из слоёв: без генераций и в одной вёрстке с мастером.
      const resizeMode = (await splitReady(basePayload.card_id, savedFor(basePayload.card_id))) ? "layers" : mode0;
      resizeModeRef.current = resizeMode;
      cancelRef.current = false;
      const epoch = masterEpochRef.current;
      const cacheKeyFor = (ratio: string, detail: string) => `${epoch}|${ratio}|${detail}`;

      // If master is an FTP/HTTP URL (history-loaded), resolve it to a
      // dataURL server-side before doing any canvas operations. The FTP
      // server doesn't send CORS headers so browser canvas would taint
      // and fail on client-side Image() loads.
      let masterDataUrl = master;
      if (master.startsWith("http://") || master.startsWith("https://")) {
        try {
          const r = await apiJson<{ dataUrl: string }>("/api/fetch-master", {
            method: "POST",
            body: JSON.stringify({ url: master }),
          });
          masterDataUrl = r.dataUrl;
        } catch (e) {
          console.warn("[runBatch] Could not resolve master URL to dataURL:", e);
          // Keep master as-is; same-aspect scale may still fail due to CORS,
          // but i2i path handles it server-side anyway.
        }
      }

      // Plan the batch: group every requested size by the canonical source
      // aspect flare can actually render (≤3:1), and size each source so a
      // pure client crop covers every member (resizePlan.ts).
      const sizeByKey = new Map(sizes.map((s) => [`${s.w}x${s.h}`, s]));
      // Тонкие форматы (728×90, 160×600…) — слоями: подложка без текста + текст кодом.
      const viaLayers = (s: { w: number; h: number }) => resizeMode === "layers" || isLayered(s);
      const layered = sizes.filter(viaLayers);
      const plans = planResizes(sizes.filter((s) => !viaLayers(s)).map((s) => ({ w: s.w, h: s.h })));
      const planByKey = new Map<string, SourcePlan>();
      for (const p of plans) for (const t of p.targets) planByKey.set(`${t.w}x${t.h}`, p);

      const initial: BatchTile[] = sizes.map((s) => {
        const plan = planByKey.get(`${s.w}x${s.h}`);
        // "Free" only when the source IS the (square) master itself: aspect 1:1
        // AND full detail. Micro tiles (even 1:1) need their own simplified
        // source, so they are never free.
        const free = plan?.ratio === masterRatio && plan?.detail === "full";
        return {
          id: `${s.w}x${s.h}`,
          size: s,
          status: "queued",
          kind: free ? "scale_from_master" : "scale_from_bucket",
        };
      });
      patch({ status: "batch_running", tiles: initial, errorMsg: "" });

      // Retry wrapper for the client center-crop. Browser canvas can fail
      // transiently under memory pressure; retry, then fall back to the source.
      const cropWithRetry = async (
        src: string,
        w: number,
        h: number,
        fallback: string,
      ): Promise<string> => {
        const maxAttempts = 3;
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          try {
            return await centerCropToExact(src, w, h, "image/jpeg", 0.92);
          } catch (e) {
            console.warn(`[runBatch] centerCropToExact failed (attempt ${attempt + 1}/${maxAttempts})`, {
              w,
              h,
              error: e,
            });
            if (attempt < maxAttempts - 1) {
              await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
            }
          }
        }
        console.error("[runBatch] centerCropToExact permanently failed, using fallback", { w, h });
        return fallback;
      };

      // Vision pre-pass only if some FULL-detail source must be regenerated
      // (not the master). Micro sources are deliberately stripped down and
      // don't reproduce the master's text, so they don't need it.
      const needsVision = plans.some((p) => p.detail === "full" && p.ratio !== masterRatio);
      let masterDetails: MasterDetails | null = null;
      if (needsVision) {
        try {
          // Надписи читаем без логотипа: его текст модель рисовать не должна.
          masterDetails = await extractMasterDetails(await stripLogo(masterDataUrl, basePayload.logo_layer));
        } catch {
          masterDetails = null;
        }
      }

      const isTransient = (e: unknown) => {
        const msg = e instanceof Error ? e.message : "";
        return (
          msg.includes("оборвалось") ||
          msg.includes("пустой ответ") ||
          msg.includes("Таймаут") ||
          msg.includes("empty model response") ||
          msg.includes("No image payload")
        );
      };
      const isContentFilter = (e: unknown) =>
        e instanceof Error && e.message.startsWith("[content_filter]");

      for (const plan of plans) {
        if (cancelRef.current) break;
        const planSizes = plan.targets.map((t) => sizeByKey.get(`${t.w}x${t.h}`)!);
        for (const s of planSizes) updateTile(`${s.w}x${s.h}`, { status: "running" });

        const isMicro = plan.detail !== "full";
        const cacheKey = cacheKeyFor(plan.ratio, plan.detail);
        let sourceUrl: string;
        const cached = reuseCache ? sourceCacheRef.current.get(cacheKey) : undefined;
        if (plan.ratio === masterRatio && !isMicro) {
          sourceUrl = masterDataUrl;
        } else if (cached) {
          // Retry mode: a sibling in this exact bucket already succeeded this
          // session — reuse its source so the retried tile matches it instead
          // of getting an uncorrelated fresh composition.
          sourceUrl = cached;
        } else {
          const rep = planSizes[0];
          const i2iPayload: GeneratePayload = {
            ...basePayload,
            aspect_ratio: plan.ratio,
            source_image: masterDataUrl,
            target_w: plan.source.w,
            target_h: plan.source.h,
            master_details: isMicro ? undefined : masterDetails ?? undefined,
            group_id: isMicro ? plan.detail : rep.group_id,
            skip_history_attach: true,
            logo_targets: planSizes.map((s) => ({ w: s.w, h: s.h })),
          };
          // t2i fallback: same prompt + aspect, no source image (used when i2i
          // trips content_filter — the master's prompt already passed safety).
          const t2iPayload: GeneratePayload = {
            ...i2iPayload,
            source_image: undefined,
            master_details: undefined,
          };
          const callWithRetry = async (
            attemptsLeft = 3,
          ): Promise<Awaited<ReturnType<typeof generateImage>>> => {
            try {
              return await generateImage(i2iPayload);
            } catch (e) {
              if (attemptsLeft > 1 && isTransient(e)) {
                console.warn("[runBatch] i2i transient error, retrying", e);
                await new Promise((r) => setTimeout(r, 1500));
                return callWithRetry(attemptsLeft - 1);
              }
              throw e;
            }
          };
          try {
            let src: Awaited<ReturnType<typeof generateImage>>;
            try {
              src = await callWithRetry();
            } catch (e) {
              if (isContentFilter(e)) {
                console.warn("[runBatch] i2i content_filter → retrying as t2i", { ratio: plan.ratio });
                src = await generateImage(t2iPayload);
              } else {
                throw e;
              }
            }
            sourceUrl = src.image;
            sourceCacheRef.current.set(cacheKey, sourceUrl);
          } catch (e) {
            // Source generation failed — mark every member of this plan as an
            // error (never pass off a wrong image as a real result).
            console.error("[runBatch] source generation failed", { ratio: plan.ratio, error: e });
            const message = formatGenerationError(e instanceof Error ? e.message : "Ошибка");
            for (const s of planSizes) updateTile(`${s.w}x${s.h}`, { status: "error", error: message });
            continue;
          }
        }

        if (cancelRef.current) break;
        for (const s of planSizes) {
          if (cancelRef.current) break;
          const exact = await cropWithRetry(sourceUrl, s.w, s.h, masterDataUrl);
          updateTile(`${s.w}x${s.h}`, { status: "done", dataUrl: exact });
          void persistResizeTile(basePayload.card_id, s, exact);
        }
      }

      if (layered.length && !cancelRef.current) {
        for (const s of layered) updateTile(`${s.w}x${s.h}`, { status: "running" });
        await runLayered(
          layered,
          { master: masterDataUrl, base: basePayload, plates: sourceCacheRef.current, epoch, cardId: basePayload.card_id, saved: savedFor(basePayload.card_id) },
          (t, r) => {
            const s = sizeByKey.get(`${t.w}x${t.h}`)!;
            if ("dataUrl" in r) {
              updateTile(`${t.w}x${t.h}`, { status: "done", dataUrl: r.dataUrl, layers: r.layers, warning: r.warning });
              void persistResizeTile(basePayload.card_id, s, r.dataUrl);
            } else updateTile(`${t.w}x${t.h}`, { status: "error", error: formatGenerationError(r.error) });
          },
          () => cancelRef.current,
        );
      }

      patch({ status: "done" });
    },
    [patch, updateTile, withCardLogo, savedFor],
  );

  const removeTile = useCallback((id: string) => {
    setState((prev) => ({ ...prev, tiles: prev.tiles.filter((t) => t.id !== id) }));
  }, []);

  const layerCtx = useCallback(async () => {
    const snap = stateRef.current;
    const master = snap.imageUrl;
    if (!master) throw new Error("Нет баннера");
    let masterDataUrl = master;
    if (master.startsWith("http://") || master.startsWith("https://")) {
      const r = await apiJson<{ dataUrl: string }>("/api/fetch-master", { method: "POST", body: JSON.stringify({ url: master }) });
      masterDataUrl = r.dataUrl;
    }
    const base = snap.lastPayload ?? ({} as GeneratePayload);
    return {
      master: masterDataUrl,
      base,
      plates: sourceCacheRef.current,
      epoch: masterEpochRef.current,
      cardId: base.card_id,
      saved: savedFor(base.card_id),
    };
  }, [savedFor]);

  const gifLayers = useCallback<GenerationContextValue["gifLayers"]>(async (size, asMaster) => {
    const ctx = await layerCtx();
    return asMaster ? masterLayers(size, asMaster.ratio, ctx) : gifLayersFor(size, ctx);
  }, [layerCtx]);

  const landingForms = useCallback<GenerationContextValue["landingForms"]>(async (main, generate) => {
    const ctx = await layerCtx();
    // Нарисовать попросили, а не вышло — ошибку показываем, а не молчим черновым фоном.
    const drawn = generate ? await landingLayers(generate, ctx, true) : null;
    return buildLandingForms(main, async (form) => (form === generate ? drawn : landingLayers(form, ctx)));
  }, [layerCtx]);

  const regenerateTile = useCallback<GenerationContextValue["regenerateTile"]>(
    async (id) => {
      const snap = stateRef.current;
      const tile = snap.tiles.find((t) => t.id === id);
      const master = snap.imageUrl;
      if (!tile || !master) return;
      // Already regenerating this tile (e.g. a fast double-tap, or a tap while a
      // full-batch run is in flight) — ignore the second request so two calls
      // can't race and overwrite each other's result out of order.
      if (tile.status === "running" || snap.status === "batch_running") return;
      const masterRatio = snap.lastMasterRatio;

      updateTile(id, { status: "running", error: undefined });
      const minVisible = new Promise((r) => setTimeout(r, 400));

      const cropWithRetry = async (src: string, w: number, h: number, fallback: string) => {
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            return await centerCropToExact(src, w, h, "image/jpeg", 0.92);
          } catch {
            if (attempt < 2) await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
          }
        }
        return fallback;
      };

      try {
        const basePayload = await withCardLogo(snap.lastPayload ?? ({} as GeneratePayload));
        // Resolve a remote master to a dataURL first (canvas is CORS-tainted
        // otherwise), same as runBatch.
        let masterDataUrl = master;
        if (master.startsWith("http://") || master.startsWith("https://")) {
          try {
            const r = await apiJson<{ dataUrl: string }>("/api/fetch-master", {
              method: "POST",
              body: JSON.stringify({ url: master }),
            });
            masterDataUrl = r.dataUrl;
          } catch {
            /* keep as-is; same-aspect crop may still work */
          }
        }

        // После перезагрузки режим страницы не известен — карточка с разбивкой собирается слоями.
        if (isLayered(tile.size) || resizeModeRef.current === "layers" || (await splitReady(basePayload.card_id, savedFor(basePayload.card_id)))) {
          // Тонкий формат: новая подложка (кэш этой формы сбрасываем) + текст кодом.
          const epoch = masterEpochRef.current;
          for (const k of [...sourceCacheRef.current.keys()]) if (k.startsWith(`${epoch}|plate|`)) sourceCacheRef.current.delete(k);
          const got: { dataUrl?: string; layers?: LayerSource; error?: string; warning?: string } = {};
          // Перегенерация — новая подложка (сохранённую не берём, новая её заменит); надписи — из карточки.
          await runLayered([tile.size], { master: masterDataUrl, base: basePayload, plates: sourceCacheRef.current, epoch, cardId: basePayload.card_id, saved: savedFor(basePayload.card_id), freshPlates: true }, (_, r) => Object.assign(got, r), () => false);
          await minVisible;
          if (got.dataUrl) {
            updateTile(id, { status: "done", dataUrl: got.dataUrl, layers: got.layers, warning: got.warning });
            void persistResizeTile(basePayload.card_id, tile.size, got.dataUrl);
          } else updateTile(id, { status: "error", error: formatGenerationError(got.error || "Ошибка") });
          return;
        }
        const plan = planResizes([{ w: tile.size.w, h: tile.size.h }])[0];
        let sourceForCrop = masterDataUrl;
        const isMicro = !!plan && plan.detail !== "full";
        // Regenerate a source when the aspect differs from the master, or when
        // this is a micro tile (which needs its own stripped composition even
        // at 1:1). Same aspect + full detail → crop straight from the master.
        if (plan && (plan.ratio !== masterRatio || isMicro)) {
          let masterDetails: MasterDetails | null = null;
          if (!isMicro) {
            try {
              masterDetails = await extractMasterDetails(await stripLogo(masterDataUrl, basePayload.logo_layer));
            } catch {
              masterDetails = null;
            }
          }
          const i2iPayload: GeneratePayload = {
            ...basePayload,
            aspect_ratio: plan.ratio,
            source_image: masterDataUrl,
            target_w: plan.source.w,
            target_h: plan.source.h,
            master_details: isMicro ? undefined : masterDetails ?? undefined,
            group_id: isMicro ? plan.detail : tile.size.group_id,
            skip_history_attach: true,
            logo_targets: [{ w: tile.size.w, h: tile.size.h }],
          };
          try {
            const res = await generateImage(i2iPayload);
            sourceForCrop = res.image;
            // Explicit single-tile regenerate: this is the user's chosen
            // version — adopt it as the bucket's canonical source so a later
            // "Повторить упавшие" for a sibling in this bucket matches it.
            sourceCacheRef.current.set(
              `${masterEpochRef.current}|${plan.ratio}|${plan.detail}`,
              sourceForCrop,
            );
          } catch (e) {
            // content_filter → retry as t2i with the original prompt.
            if (e instanceof Error && e.message.startsWith("[content_filter]")) {
              const res = await generateImage({
                ...i2iPayload,
                source_image: undefined,
                master_details: undefined,
              });
              sourceForCrop = res.image;
              sourceCacheRef.current.set(
                `${masterEpochRef.current}|${plan.ratio}|${plan.detail}`,
                sourceForCrop,
              );
            } else {
              throw e;
            }
          }
        }

        const exact = await cropWithRetry(sourceForCrop, tile.size.w, tile.size.h, masterDataUrl);
        await minVisible;
        updateTile(id, { status: "done", dataUrl: exact, error: undefined });
        void persistResizeTile(basePayload.card_id, tile.size, exact);
      } catch (e) {
        await minVisible;
        updateTile(id, {
          status: "error",
          error: formatGenerationError(e instanceof Error ? e.message : "Ошибка"),
        });
      }
    },
    [updateTile, withCardLogo, savedFor],
  );

  const totalTiles = state.tiles.length;
  const doneTiles = state.tiles.filter((t) => t.status === "done").length;
  const runningTiles = state.tiles.filter((t) => t.status === "running").length;
  const isBusy = state.status === "master_running" || state.status === "batch_running";

  const value = useMemo<GenerationContextValue>(
    () => ({
      ...state,
      totalTiles,
      doneTiles,
      runningTiles,
      isBusy,
      runMaster,
      runMasterVariants,
      pickVariant,
      adoptMaster,
      runBatch,
      cancel,
      regenerateTile,
      gifLayers,
      landingForms,
      removeTile,
      clear,
      setMasterImage,
      setLastPayload,
    }),
    [
      state,
      totalTiles,
      doneTiles,
      runningTiles,
      isBusy,
      runMaster,
      runMasterVariants,
      pickVariant,
      adoptMaster,
      runBatch,
      cancel,
      regenerateTile,
      gifLayers,
      landingForms,
      removeTile,
      clear,
      setMasterImage,
      setLastPayload,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
