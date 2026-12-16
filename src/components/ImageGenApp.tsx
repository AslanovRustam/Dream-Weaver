"use client";

import { brandForTz, dropNote } from "@/lib/offerTruth";
import { track } from "@/lib/analytics";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { renderBanner, type LayerSource } from "@/lib/bannerLayers";
import { isLayered, type SavedLayers } from "@/lib/bannerLayersRun";
import { resizeIssues, resizeRequirements } from "@/lib/tz/resizeCheck";
import { idbSet } from "@/lib/idbStore";
import { saveLockup } from "@/lib/landingForms";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  ArrowLeft,
  ChevronDown,
  Download,
  Image as ImageIcon,
  LayoutGrid,
  LayoutTemplate,
  Loader2,
  MoreHorizontal,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { apiFetch, apiJson, ApiError } from "@/lib/api-client";
import { BriefUploader } from "@/components/BriefUploader";
import { PresetSidebar, PRESETS, compileTemplateOptions } from "./PresetSidebar";
import { type ModelKey } from "./ModelToggle";
import { SettingsDrawer, getBrandSettings } from "./SettingsDrawer";
import { BrandLookup, type BrandLookupFound } from "./BrandLookup";
import { FullscreenImageModal } from "./FullscreenImageModal";
import { GenerationErrorCard } from "./GenerationErrorCard";
import { ToolCoachmark } from "./ToolCoachmark";
import { type Quality } from "./QualityPicker";
import { toast } from "sonner";
import { prepareLogo } from "@/lib/imageCompress";
import { downloadAsJpg, type GeneratePayload } from "@/lib/imageGen";
import { estimateBannerCredits, LANDING_FROM_BANNER_PRICE_CREDITS, RESIZE_CREDITS_PER_FORMAT } from "@/lib/credit-estimate";
import { SimpleBannerInput, SimpleBannerStatus, type AutoCandidate, type AutoPhase, type AutoState } from "./banner/SimpleBannerPanel";
import {
  checkByTz,
  checkResizeByTz,
  failedCritical,
  loadAutoSnapshot,
  needsReview,
  rememberLastTz,
  saveAutoSnapshot,
  understandTz,
  withClarifications,
  extraOf,
  type TzCheck,
  type TzRequirement,
  type TzRunInput,
  type TzUnderstood,
} from "@/lib/tz/client";
import { takeTzHandoff } from "@/lib/tz/handoff";
import { ModeSwitch } from "./simple/ModeSwitch";
import { useToolMode } from "./simple/useToolMode";
import { BANNER_SIZE_GROUPS, type BannerSize } from "@/lib/bannerSizes";
import { CREATIVE_LANGUAGES } from "@/lib/creative-language";
import type { TzBanner, TzJob } from "@/lib/tz/understand";
import type { TzImage } from "@/lib/tz/ingest";
import { VariantCount, VariantStrip } from "@/components/banner/VariantPicker";
import { GenerationSteps } from "@/components/banner/GenerationSteps";
import { fetchBalance } from "@/components/AppHeader";
import { formatGenerationError } from "@/lib/generation-errors";
import { bannerPresetToVertical } from "@/lib/landingGen";
import { ResizeBatchPanel, type SelectedSize } from "@/components/resize/ResizeBatchPanel";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MAX_MASTER_VARIANTS, useGeneration, type BatchTile } from "@/lib/generation-context";
import { useWorkspace } from "@/lib/workspace-context";
import { setUnsavedWork } from "@/lib/unsaved-work";
import { useConfirm } from "@/components/ui/confirm";
import { useAuthGate } from "@/components/AuthGate";
import { useEditorHistory, type Snapshot } from "@/lib/editor-history";
import { GifDialog } from "@/components/resize/GifDialog";
import { translate, useT } from "@/lib/i18n";

const RATIOS_GPT = ["1:1", "3:2", "2:3", "16:9", "9:16", "4:3", "3:4", "4:5", "5:4"];
const RATIOS_NANO = [
  "1:1",
  "16:9",
  "9:16",
  "4:3",
  "3:4",
  "3:2",
  "2:3",
  "4:5",
  "5:4",
  "21:9",
  "9:21",
];

function aspectFromDims(w: number, h: number): string {
  const r = w / h;
  const candidates: Array<[string, number]> = [
    ["1:1", 1],
    ["16:9", 16 / 9],
    ["9:16", 9 / 16],
    ["4:3", 4 / 3],
    ["3:4", 3 / 4],
    ["3:2", 3 / 2],
    ["2:3", 2 / 3],
    ["4:5", 4 / 5],
    ["5:4", 5 / 4],
  ];
  let best = candidates[0];
  let bestDiff = Math.abs(r - best[1]);
  for (const c of candidates) {
    const d = Math.abs(r - c[1]);
    if (d < bestDiff) {
      best = c;
      bestDiff = d;
    }
  }
  return best[0];
}

const MODEL_IDS: Record<ModelKey, string> = {
  gpt: "openai/gpt-5.4-image-2", // richest OpenAI image model — the default for banners
  nano: "google/gemini-3.1-flash-image-preview", // fast/cheap (~$0.07/img)
};

const LANGUAGES: { value: string; label: string }[] = [
  { value: "auto", label: "" }, // подпись — t("banner.app.langAuto") при рендере
  { value: "ru", label: "Русский" },
  { value: "uk", label: "Українська" },
  { value: "en", label: "English" },
  { value: "es", label: "Español" },
  { value: "de", label: "Deutsch" },
  { value: "fr", label: "Français" },
  { value: "pl", label: "Polski" },
];

type Status = "idle" | "loading" | "success" | "error";

const SHOW_MOBILE_TABBAR = false;

// DEV ONLY: renders the result screen (banner → approve → resizes) with a
// placeholder image, skipping real generation (which requires auth).
// Set this back to false when you are done working on that screen.
const DEV_PREVIEW_RESULT = false;
const DEV_PREVIEW_IMAGE = "https://picsum.photos/seed/dwbanner/900/900";

/** Уменьшенная копия для визуальной оценки (640 px, JPEG) — модели хватает low detail. */
async function shrinkForJudge(src: string): Promise<string> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const k = 640 / Math.max(img.naturalWidth, img.naturalHeight);
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * k);
  c.height = Math.round(img.naturalHeight * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.8);
}

/** classic — ресайзы перерисовывает модель (тонкие — слоями); layers — все ресайзы слоями, как GIF. */
export type ResizeMode = "classic" | "layers";

export function ImageGenApp({ resizeMode = "classic" }: { resizeMode?: ResizeMode } = {}) {
  // Generation context lives at root level so the master image and
  // resize-batch progress survive navigation to /history or /admin. We
  // proxy through it here instead of holding local state for these
  // fields.
  const gen = useGeneration();
  const { isGuest, openGate } = useAuthGate();
  const router = useRouter();
  const imageUrl = gen.imageUrl;
  // Вход в раздел — с чистого листа: прошлые генерации открываются из Истории (?card=).
  // Идущие генерацию и ресайзы не трогаем (clear() их и не сбросит) — иначе работа пропадёт.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("card")) return;
    gen.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const hasBanner = DEV_PREVIEW_RESULT || imageUrl !== null;
  const lastPayload = gen.lastPayload;
  const lastMasterRatio = gen.lastMasterRatio;
  const setLastPayload = gen.setLastPayload;

  // preset + model persist across remounts so that when the user
  // navigates to /admin or /history and comes back, the form still
  // reflects what their active master was generated with. Without
  // this, useState would default back to "preset1"/"gpt" on remount
  // and the preview thumbnail (which lives under whatever preset is
  // selected) would show the master in the wrong category.
  const [preset, setPreset] = useState<string>(() => {
    if (typeof window === "undefined") return "preset1";
    try {
      const known = (id: string | null): id is string => !!id && PRESETS.some((p) => p.id === id);
      const fromUrl = new URLSearchParams(window.location.search).get("preset");
      if (known(fromUrl)) return fromUrl;
      const stored = window.localStorage.getItem(resizeMode === "layers" ? "dw_preset_layers" : "dw_preset");
      if (known(stored)) return stored;
    } catch {
      /* localStorage blocked — fall back */
    }
    return "preset1";
  });
  // Шаблон, который человек выбрал сам (ссылкой ?preset= или в списке шаблонов). Простой
  // режим по ТЗ его не меняет: подбор шаблона по ТЗ — только когда человек не выбирал.
  const userPresetKey = resizeMode === "layers" ? "dw_preset_user_layers" : "dw_preset_user";
  const [userPreset, setUserPresetState] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const known = (id: string | null): id is string => !!id && PRESETS.some((p) => p.id === id);
      const fromUrl = new URLSearchParams(window.location.search).get("preset");
      if (known(fromUrl)) return fromUrl;
      const stored = window.localStorage.getItem(resizeMode === "layers" ? "dw_preset_user_layers" : "dw_preset_user");
      return known(stored) ? stored : null;
    } catch {
      return null;
    }
  });
  const userPresetRef = useRef(userPreset);
  userPresetRef.current = userPreset;
  const setUserPreset = (id: string | null) => {
    setUserPresetState(id);
    userPresetRef.current = id;
    try {
      if (id) window.localStorage.setItem(userPresetKey, id);
      else window.localStorage.removeItem(userPresetKey);
    } catch {
      /* localStorage blocked */
    }
  };
  const [buttonText, setButtonText] = useState("");
  const [bannerText, setBannerText] = useState("");
  const [buttonTextEnabled, setButtonTextEnabled] = useState(false);
  const [bannerTextEnabled, setBannerTextEnabled] = useState(false);
  const [adTextsEnabled, setAdTextsEnabled] = useState(true);
  const [personEnabled, setPersonEnabled] = useState(true);
  const [personGender, setPersonGender] = useState<"female" | "male">("female");
  const [prompt, setPrompt] = useState(() => {
    if (typeof window === "undefined") return "";
    try {
      const seed = window.localStorage.getItem("dw_hub_prompt");
      if (seed) {
        window.localStorage.removeItem("dw_hub_prompt");
        return seed;
      }
    } catch {
      /* ignore */
    }
    return "";
  });
  const [model, setModel] = useState<ModelKey>(() => {
    if (typeof window === "undefined") return "gpt";
    try {
      const stored = window.localStorage.getItem("dw_model");
      if (stored === "gpt" || stored === "nano") return stored;
    } catch {
      /* localStorage blocked */
    }
    return "gpt";
  });
  const [ratio, setRatio] = useState("1:1");
  const [quality, setQuality] = useState<Quality>("medium");
  const [status, setStatus] = useState<Status>("idle");
  const [gifOpen, setGifOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  // Live elapsed-seconds counter for the master loader. The static "10–30 сек"
  // copy alone reads as frozen on longer runs; a ticking counter proves the
  // process is still alive.
  const [genSeconds, setGenSeconds] = useState(0);
  // Active pane on mobile (< lg). Desktop shows all three columns at once and
  // ignores this. "templates" | "settings" | "result".
  // If a finished banner survived from a previous visit (its image is in the
  // shared context), land on the result pane so the user actually sees it —
  // otherwise the editor always reopened on "templates" and the banner looked
  // lost, reachable only by starting a new generation.
  const [mobileTab, setMobileTab] = useState<"templates" | "settings" | "result">(
    imageUrl ? "result" : "templates",
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);

  // Раздел «Слои»: мастер сразу после генерации разбирается на слои (подложка формы
  // + надписи и кнопка модели + лого) и показывается уже пересобранным. Оригинал
  // остаётся источником ресайзов и доступен переключателем — для сравнения.
  const [layeredView, setLayeredView] = useState<{
    forUrl: string;
    status: "running" | "done" | "error";
    src?: string;
    error?: string;
    /** Итог визуальной оценки раскладки — рядом с «Пересобрано по слоям». */
    note?: string;
    /** Мастер уже собран из разбивки NB3: показывать нечего, раскладка — для лендинга. */
    single?: boolean;
  } | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  // Раскладка, которую выбрала оценка: из неё же режутся слои для лендинга.
  const layeredPick = useRef<{ forUrl: string; w: number; h: number; kind: LayerSource["kind"]; plate: string; opts: LayerSource["opts"] } | null>(null);
  const [landingBusy, setLandingBusy] = useState(false);
  // Только мастер, сгенерированный здесь: восстановленный из памяти или открытый из
  // Истории не пересобираем сами — это платная генерация, человек её не просил.
  const armLayered = useRef(false);
  const layeredMaster =
    resizeMode === "layers" && armLayered.current && gen.status !== "master_running" ? gen.imageUrl : null;
  useEffect(() => {
    if (!layeredMaster) return;
    if (layeredView?.forUrl === layeredMaster) return;
    let alive = true;
    setShowOriginal(false);
    setLayeredView({ forUrl: layeredMaster, status: "running" });
    (async () => {
      try {
        // Размер пересборки — пропорции мастера, длинная сторона как у подложки формы.
        const [rw, rh] = (gen.lastMasterRatio || "1:1").split(":").map(Number);
        const r = rw && rh ? rw / rh : 1;
        const long = 1536;
        const w = Math.round(r >= 1 ? long : long * r);
        const h = Math.round(r >= 1 ? long / r : long);
        const layers = await gen.gifLayers({ w, h }, { ratio: gen.lastMasterRatio || "1:1" });
        // Мастер уже собран из разбивки NB3 — он и есть пересборка: второй и оценка не нужны,
        // раскладку запоминаем только для лендинга.
        if (gen.masterLayered) {
          layeredPick.current = { forUrl: layeredMaster, w, h, kind: layers.kind, plate: layers.plate, opts: layers.opts };
          if (alive) setLayeredView({ forUrl: layeredMaster, status: "done", src: layeredMaster, single: true });
          return;
        }
        // Два варианта раскладки: по местам надписей оригинала и стандартный. Какой лучше —
        // решает визуальная оценка (модель сравнивает их с оригиналом); не ответила — первый.
        // Лица персонажей знают все варианты: на них не ложится ничего.
        const faces = layers.opts.slots?.faces;
        const variants: LayerSource["opts"][] = [layers.opts];
        // Надписи вырезаны из самого мастера (на своих местах) — сравнивать не с чем, вариант один.
        if (layers.opts.slots && !layers.opts.pieces) variants.push({ ...layers.opts, slots: { blocks: [], faces } });
        const srcs = await Promise.all(
          variants.map((op) => renderBanner(w, h, layers.kind, layers.plate, op)),
        );
        let pick = 0;
        let note = "";
        if (srcs.length > 1) {
          try {
            const original = layeredMaster.startsWith("data:") ? await shrinkForJudge(layeredMaster) : layeredMaster;
            const judge = async (list: string[]) =>
              apiJson<{ best: number; scores: number[] }>("/api/judge-composition", {
                method: "POST",
                body: JSON.stringify({ original, candidates: await Promise.all(list.map(shrinkForJudge)) }),
              });
            let r = await judge(srcs);
            // Оба плохи (< 7) — «безопасная» пересборка: стандартная раскладка без декора и
            // списков, только заголовок, оффер и кнопка вокруг лиц. Судим все три.
            if (Math.max(...r.scores) < 7) {
              const safe = {
                ...layers.opts,
                slots: { blocks: [], faces },
                decorSrc: {},
                texts: { ...layers.opts.texts, sideL: [], sideR: [], row: [] },
              };
              variants.push(safe);
              srcs.push(await renderBanner(w, h, layers.kind, layers.plate, safe));
              r = await judge(srcs);
            }
            if (r.best >= 0 && r.best < srcs.length) pick = r.best;
            // Раскладка по местам оригинала (0) держит его композицию; стандартная перекладывает
            // текст в другую часть кадра и оставляет пустым место, где он был. Оценка шумная —
            // уступаем только явному перевесу (≥ 2 балла).
            if (pick !== 0 && layers.opts.slots && r.scores[0] !== undefined && r.scores[pick] - r.scores[0] < 2) pick = 0;
            note = translate("banner.app.layoutScore", { n: r.scores[pick] });
          } catch {
            /* оценка недоступна — берём раскладку по местам оригинала */
          }
        }
        const src = srcs[pick];
        layeredPick.current ={ forUrl: layeredMaster, w, h, kind: layers.kind, plate: layers.plate, opts: variants[pick] };
        if (alive) setLayeredView({ forUrl: layeredMaster, status: "done", src, note });
      } catch (e) {
        if (alive)
          setLayeredView({
            forUrl: layeredMaster,
            status: "error",
            error: e instanceof Error ? e.message : translate("banner.app.layersFail"),
          });
      }
    })();
    return () => {
      alive = false;
      // Прерванный прогон не должен остаться «running»: мастер мигнул (A → null → A) —
      // иначе проверка forUrl выше не даст пересобрать его заново, и спиннер висит вечно.
      setLayeredView((v) => (v?.forUrl === layeredMaster && v.status === "running" ? null : v));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layeredMaster]);
  const [zoomSrc, setZoomSrc] = useState<string | null>(null);
  const [history, setHistory] = useState<Record<string, string[]>>({});
  const [brandName, setBrandName] = useState("");
  const [brandLogo, setBrandLogo] = useState("");
  /** Бренд и логотип текущего ТЗ (простой режим): сохранённый в форме к чужому ТЗ не относится. */
  const tzBrandRef = useRef<{ name: string; logo: string } | null>(null);
  /** Сохранённый бренд прочитан — до этого пустую форму поверх него не пишем. */
  const [brandReady, setBrandReady] = useState(false);
  const [language, setLanguage] = useState("auto");
  const [slotName, setSlotName] = useState("");
  const [slotScreenshot, setSlotScreenshot] = useState("");
  const [slotLogo, setSlotLogo] = useState("");
  /** Референс — картинка слота/игры: её персонажи и символы — главный визуал, оформление — по шаблону. У всех шаблонов, только мастер. */
  const [referenceImage, setReferenceImage] = useState("");
  const referenceInputRef = useRef<HTMLInputElement>(null);
  const [eventText, setEventText] = useState("");
  const [subheadline, setSubheadline] = useState("");
  const [subheadlineEnabled, setSubheadlineEnabled] = useState(false);
  const [fieldValues, setFieldValues] = useState<Record<string, string | boolean>>({});
  // Brand color roles — primary / secondary / accent, each independently toggled.
  // Only enabled roles with a valid hex influence the banner palette; disabled or
  // empty roles do nothing. Colors are entered by hex or the native RGB picker.
  const [colorRoles, setColorRoles] = useState<
    { id: "primary" | "secondary" | "accent"; label: string; enabled: boolean; hex: string }[]
  >([
    { id: "primary", label: "Основной", enabled: false, hex: "#C6FF3D" },
    { id: "secondary", label: "Дополнительный", enabled: false, hex: "#7B5CFF" },
    { id: "accent", label: "Акцентный", enabled: false, hex: "#00E0FF" },
  ]);
  const patchRole = (i: number, patch: Partial<{ enabled: boolean; hex: string }>) =>
    setColorRoles((rs) => rs.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  // Advanced settings (the collapsible under the description) start OPEN —
  // only an explicitly remembered "simple" collapses them.
  const [uiMode, setUiMode] = useState<"simple" | "advanced">(() => {
    if (typeof window === "undefined") return "advanced";
    return window.localStorage.getItem("dw_ui_mode") === "simple" ? "simple" : "advanced";
  });
  useEffect(() => {
    try {
      window.localStorage.setItem("dw_ui_mode", uiMode);
    } catch {
      /* ignore */
    }
  }, [uiMode]);
  const advanced = uiMode === "advanced";
  const [pendingBriefGen, setPendingBriefGen] = useState(false);
  /** Выбранный шаблон — для разбора ТЗ: ТЗ сплавляется с ним в усиленный бриф. */
  const briefTemplate = (() => {
    const p = PRESETS.find((x) => x.id === preset);
    return p ? { name: p.name, description: p.description, prompt: p.template ?? "" } : undefined;
  })();
  const applyBrief = (f: Record<string, string>) => {
    if (f.prompt) setPrompt(f.prompt);
    if (f.brand) setBrandName(f.brand);
    if (f.bannerText) {
      setBannerText(f.bannerText);
      setBannerTextEnabled(true);
    }
    if (f.buttonText) {
      setButtonText(f.buttonText);
      setButtonTextEnabled(true);
    }
  };
  const [sportType, setSportType] = useState("");
  const [matchType, setMatchType] = useState("auto");
  const [sideAName, setSideAName] = useState("");
  const [sideALogo, setSideALogo] = useState("");
  const [sideBName, setSideBName] = useState("");
  const [sideBLogo, setSideBLogo] = useState("");
  const [eventName, setEventName] = useState("");
  const [matchDatetime, setMatchDatetime] = useState("");
  const [location, setLocation] = useState("");
  const [bonusText, setBonusText] = useState("");
  const [bonusEnabled, setBonusEnabled] = useState(false);
  const [playersEnabled, setPlayersEnabled] = useState(true);
  const [sideAPlayers, setSideAPlayers] = useState("");
  const [sideBPlayers, setSideBPlayers] = useState("");
  // Card pulled in from /history via ?card=<id>. When set, every resize
  // attaches to this card so re-runs don't fragment the history.
  // Re-pressing "Сгенерировать" (master gen) still creates a fresh card.
  const [loadedCardId, setLoadedCardId] = useState<string | null>(null);
  const [loadedCardName, setLoadedCardName] = useState<string | null>(null);

  // Warn on tab close / navigation when a freshly generated banner isn't saved
  // to a history card yet — Playable and Video already do this; Banner didn't,
  // so closing the tab silently lost the result. A banner loaded from history
  // (loadedCardId) is already persisted, so it doesn't count as unsaved.
  useEffect(() => {
    // Dirty = project-specific work not yet saved as a history card: a typed
    // topic ("Описание") or a freshly generated, unsaved result. A
    // banner loaded from history (loadedCardId) is already persisted.
    const dirty = !loadedCardId && (prompt.trim() !== "" || imageUrl !== null);
    setUnsavedWork(dirty ? "banner" : null);
    return () => setUnsavedWork(null);
  }, [imageUrl, loadedCardId, prompt]);

  const confirm = useConfirm();
  const t = useT();

  // Brand-kit prefill: a project created inside a workspace inherits that
  // client's brand kit (brand name + language) as defaults. Fills BLANKS only —
  // never clobbers a saved draft, user input, or a history-loaded card (skipped
  // entirely when opened via ?card=). Other generators can adopt the same hook.
  const { active: activeWorkspace } = useWorkspace();
  useEffect(() => {
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("card")) {
      return;
    }
    const bk = activeWorkspace?.brandKit;
    if (!bk) return;
    if (bk.brandName) setBrandName((cur) => (cur.trim() === "" ? bk.brandName : cur));
    if (bk.language && bk.language !== "auto") {
      setLanguage((cur) => (cur === "auto" ? bk.language : cur));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWorkspace?.id]);
  // Preset the loaded card was originally created with. If the user
  // switches the preset to anything different after loading, we treat
  // the next resize batch as a NEW card so the new tiles don't bleed
  // into the original history entry.
  const [loadedFromPreset, setLoadedFromPreset] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const slotShotInputRef = useRef<HTMLInputElement>(null);
  const slotLogoInputRef = useRef<HTMLInputElement>(null);
  const sideALogoInputRef = useRef<HTMLInputElement>(null);
  const sideBLogoInputRef = useRef<HTMLInputElement>(null);
  const isSlotPreset = preset === "preset2";
  const isEventPreset = preset === "preset3";
  const isSportPreset = preset === "preset4";
  // Martial-arts preset reuses the whole Event pipeline (same fields, same
  // person on/off + gender selector) and only swaps the visual style on the
  // server. Anywhere Event-specific fields are shown/sent, treat it like Event.
  const isMartialPreset = preset === "preset5";
  const isEventLikePreset = isEventPreset || isMartialPreset;

  // ---- Undo/Redo wiring -----------------------------------------------------
  // The header's Undo/Redo buttons drive the global editor history. We keep a
  // live snapshot of the editable content fields in a ref, register a
  // getState/setState pair once, and push a debounced snapshot on every edit.
  const editHistory = useEditorHistory();
  const editStateRef = useRef<Snapshot>({});
  editStateRef.current = {
    preset,
    buttonText,
    bannerText,
    buttonTextEnabled,
    bannerTextEnabled,
    adTextsEnabled,
    personEnabled,
    personGender,
    prompt,
    model,
    ratio,
    quality,
    brandName,
    brandLogo,
    language,
    slotName,
    slotScreenshot,
    slotLogo,
    referenceImage,
    eventText,
    subheadline,
    subheadlineEnabled,
    sportType,
    matchType,
    sideAName,
    sideALogo,
    sideBName,
    sideBLogo,
    eventName,
    matchDatetime,
    location,
    bonusText,
    bonusEnabled,
    playersEnabled,
    sideAPlayers,
    sideBPlayers,
  };
  const applyEditSnapshot = useCallback((s: Snapshot) => {
    setPreset(s.preset as string);
    setButtonText(s.buttonText as string);
    setBannerText(s.bannerText as string);
    setButtonTextEnabled(s.buttonTextEnabled as boolean);
    setBannerTextEnabled(s.bannerTextEnabled as boolean);
    setAdTextsEnabled(s.adTextsEnabled as boolean);
    setPersonEnabled(s.personEnabled as boolean);
    setPersonGender(s.personGender as "female" | "male");
    setPrompt(s.prompt as string);
    setModel(s.model as ModelKey);
    setRatio(s.ratio as string);
    setQuality(s.quality as Quality);
    setBrandName(s.brandName as string);
    setBrandLogo(s.brandLogo as string);
    setLanguage(s.language as string);
    setSlotName(s.slotName as string);
    setSlotScreenshot(s.slotScreenshot as string);
    setSlotLogo(s.slotLogo as string);
    setReferenceImage(typeof s.referenceImage === "string" ? s.referenceImage : "");
    setEventText(s.eventText as string);
    setSubheadline(s.subheadline as string);
    setSubheadlineEnabled(s.subheadlineEnabled as boolean);
    setSportType(s.sportType as string);
    setMatchType(s.matchType as string);
    setSideAName(s.sideAName as string);
    setSideALogo(s.sideALogo as string);
    setSideBName(s.sideBName as string);
    setSideBLogo(s.sideBLogo as string);
    setEventName(s.eventName as string);
    setMatchDatetime(s.matchDatetime as string);
    setLocation(s.location as string);
    setBonusText(s.bonusText as string);
    setBonusEnabled(s.bonusEnabled as boolean);
    setPlayersEnabled(s.playersEnabled as boolean);
    setSideAPlayers(s.sideAPlayers as string);
    setSideBPlayers(s.sideBPlayers as string);
  }, []);
  useEffect(() => {
    editHistory.register({ getState: () => editStateRef.current, setState: applyEditSnapshot });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const editSerialized = JSON.stringify(editStateRef.current);
  useEffect(() => {
    const id = window.setTimeout(() => editHistory.record(), 500);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editSerialized]);

  const masterLoading = status === "loading" || gen.status === "master_running";
  useEffect(() => {
    if (!masterLoading) {
      setGenSeconds(0);
      return;
    }
    setGenSeconds(0);
    const id = window.setInterval(() => setGenSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [masterLoading]);

  // Restore the form from the banner that survived a previous visit. The image
  // and the values that produced it live in the shared context, but the editor
  // fields are local and would otherwise come back blank after visiting another
  // screen — making the on-screen banner and the form disagree, and letting a
  // regenerate run with emptied fields. Runs once on mount; only fills fields
  // the user hasn't already typed into. The ?card flow has its own restore.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (new URLSearchParams(window.location.search).get("card")) return;
    const p = gen.lastPayload;
    if (!p) return;
    const fillStr = (setter: (v: string | ((cur: string) => string)) => void, val: unknown) => {
      if (typeof val === "string" && val) setter((cur) => (cur.trim() === "" ? val : cur));
    };
    fillStr(setPrompt, p.prompt);
    fillStr(setSlotName, p.slot_name);
    fillStr(setBannerText, p.banner_text);
    fillStr(setButtonText, p.button_text);
    fillStr(setEventText, p.event_text);
    fillStr(setSubheadline, p.subheadline_text);
    fillStr(setSportType, p.sport_type);
    fillStr(setSideAName, p.side_a_name);
    fillStr(setSideBName, p.side_b_name);
    fillStr(setEventName, p.event_name);
    fillStr(setMatchDatetime, p.match_datetime);
    fillStr(setLocation, p.location);
    fillStr(setBonusText, p.bonus_text);
    if (typeof p.match_type === "string" && p.match_type) setMatchType(p.match_type);
    if (typeof p.banner_text_enabled === "boolean") setBannerTextEnabled(p.banner_text_enabled);
    if (typeof p.button_text_enabled === "boolean") setButtonTextEnabled(p.button_text_enabled);
    if (typeof p.subheadline_enabled === "boolean") setSubheadlineEnabled(p.subheadline_enabled);
    if (typeof p.bonus_enabled === "boolean") setBonusEnabled(p.bonus_enabled);
    // Banner master is always square (1:1) now — presets no longer override the
    // aspect ratio; resizes are derived from the square master afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const b = getBrandSettings();
    setBrandName(b.brand_name);
    setBrandLogo(b.brand_logo);
    setBrandReady(true);
    // Default the field from the global creative language unless the brand has
    // an explicit (non-auto) language saved — a local override stays a local
    // override and isn't clobbered by the global.
    setLanguage(b.language || "auto");
    if (typeof window !== "undefined") {
      try {
        // History of generations is intentionally NOT persisted — proper
        // history will land as a separate feature later. We still wipe
        // any legacy gen_history so old thumbnails disappear after this
        // release.
        localStorage.removeItem("gen_history");
        // Quality has no UI picker — it's a fixed product default (medium). Don't
        // restore a stale stored value (older builds auto-saved "low"), so the
        // default always wins.
        localStorage.removeItem("gen_quality");
      } catch {
        /* localStorage unavailable — ignore */
      }
    }
  }, []);
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem("gen_quality", quality);
    } catch {
      /* localStorage unavailable — ignore */
    }
  }, [quality]);
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(resizeMode === "layers" ? "dw_preset_layers" : "dw_preset", preset);
    } catch {
      /* localStorage unavailable — ignore */
    }
  }, [preset]);
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem("dw_model", model);
    } catch {
      /* localStorage unavailable — ignore */
    }
  }, [model]);

  // ?card=<id> entry point from /history "Использовать как мастер".
  // Pulls the card detail, drops the master image into the canvas,
  // mirrors form_snapshot into our form state (only fields the user
  // hasn't already typed into get overwritten), then strips the URL
  // param so refresh doesn't re-trigger the load.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const cardId = url.searchParams.get("card");
    if (!cardId) return;

    type CardGeneration = {
      image_url: string | null;
      width: number | null;
      height: number | null;
    };
    type CardDetail = {
      id: string;
      name: string;
      preset_id: string;
      form_snapshot: Record<string, unknown>;
      master: CardGeneration | null;
      // Sibling resize generations (is_master=false) saved for this card. The
      // detail API returns these; the restore flow rehydrates them as tiles so
      // opening a project pulls the resizes too, not just the master.
      resizes?: CardGeneration[];
    };

    apiJson<{ card: CardDetail }>(`/api/history/${cardId}`)
      .then(({ card }) => {
        if (!card.master?.image_url) {
          setStatus("error");
          setErrorMsg(translate("banner.app.noMaster"));
          return;
        }
        const snap = card.form_snapshot || {};
        // Карточка «Слоёв», открытая в классике (Главная, шапка, История) — уводим в «Слои»:
        // иначе её ресайзы досоздались бы другим способом и смешали бы A/B.
        if (snap.resize_mode === "layers" && resizeMode !== "layers") {
          router.replace(`/banner-layers?card=${cardId}`);
          return;
        }
        const getStr = (k: string): string =>
          typeof snap[k] === "string" ? (snap[k] as string) : "";
        const getBool = (k: string, fallback: boolean): boolean =>
          typeof snap[k] === "boolean" ? (snap[k] as boolean) : fallback;
        const overwriteIfEmpty = (current: string, fresh: string) =>
          current.trim() === "" ? fresh : current;

        // Preset switches even if user picked another — they came here
        // explicitly via "Использовать как мастер", they expect the
        // original preset. We also remember THIS preset value so the
        // detach-on-preset-change effect below knows what's "original".
        const originalPreset =
          typeof snap.preset_id === "string" && snap.preset_id
            ? (snap.preset_id as string)
            : card.preset_id || null;
        if (originalPreset) {
          setPreset(originalPreset);
        }
        setLoadedFromPreset(originalPreset);

        // Aspect: derive from master width/height (cheaper than parsing
        // snap.aspect_ratio which might be missing). lastMasterRatio is
        // set by gen.setMasterImage below — here we only sync the form
        // ratio picker so the UI reflects the loaded master.
        let derivedRatio = "1:1";
        if (card.master.width && card.master.height) {
          derivedRatio = aspectFromDims(card.master.width, card.master.height);
        } else if (typeof snap.aspect_ratio === "string") {
          derivedRatio = snap.aspect_ratio as string;
        }
        setRatio(derivedRatio);

        setPrompt((cur) => overwriteIfEmpty(cur, getStr("subject")));
        setBannerText((cur) => overwriteIfEmpty(cur, getStr("banner_text")));
        setButtonText((cur) => overwriteIfEmpty(cur, getStr("button_text")));
        // Имя бренда карточки — только вместе с её логотипом или если своего логотипа в форме нет:
        // иначе сохранённый логотип (ASTRIA) получал чужое имя (BetPrime), и следующее ТЗ
        // этого бренда ставило на баннер чужой знак.
        const cardHasLogo = !!(snap.banner_layers && (snap.banner_layers as { logo?: unknown }).logo);
        if (cardHasLogo || !getBrandSettings().brand_logo)
          setBrandName((cur) => overwriteIfEmpty(cur, getStr("brand_name")));
        setSlotName((cur) => overwriteIfEmpty(cur, getStr("slot_name")));
        setEventText((cur) => overwriteIfEmpty(cur, getStr("event_text")));
        setSubheadline((cur) => overwriteIfEmpty(cur, getStr("subheadline_text")));
        setSportType((cur) => overwriteIfEmpty(cur, getStr("sport_type")));
        setMatchType((cur) => overwriteIfEmpty(cur, getStr("match_type")));
        setSideAName((cur) => overwriteIfEmpty(cur, getStr("side_a_name")));
        setSideBName((cur) => overwriteIfEmpty(cur, getStr("side_b_name")));
        setEventName((cur) => overwriteIfEmpty(cur, getStr("event_name")));
        setMatchDatetime((cur) => overwriteIfEmpty(cur, getStr("match_datetime")));
        setLocation((cur) => overwriteIfEmpty(cur, getStr("location")));
        setBonusText((cur) => overwriteIfEmpty(cur, getStr("bonus_text")));
        setSideAPlayers((cur) => overwriteIfEmpty(cur, getStr("side_a_players")));
        setSideBPlayers((cur) => overwriteIfEmpty(cur, getStr("side_b_players")));
        if (typeof snap.language === "string") {
          setLanguage(snap.language as string);
        }
        setBannerTextEnabled(getBool("banner_text_enabled", false));
        setButtonTextEnabled(getBool("button_text_enabled", false));
        setSubheadlineEnabled(getBool("subheadline_enabled", false));
        setBonusEnabled(getBool("bonus_enabled", false));
        setPlayersEnabled(getBool("players_enabled", true));
        setAdTextsEnabled(getBool("ad_texts_enabled", true));
        setPersonEnabled(getBool("person_enabled", true));

        // Master canvas + lastPayload land together in the global
        // generation context so navigation away from / doesn't drop
        // them.
        setStatus("success");
        setLoadedCardId(card.id);
        setLoadedCardName(card.name);

        const restoredPayload: GeneratePayload = {
          preset_id:
            (typeof snap.preset_id === "string" ? (snap.preset_id as string) : card.preset_id) ||
            "preset1",
          button_text: getStr("button_text"),
          banner_text: getStr("banner_text"),
          prompt: getStr("subject") || getStr("slot_name"),
          model: typeof snap.model === "string" ? (snap.model as string) : MODEL_IDS.gpt,
          aspect_ratio: derivedRatio,
          ad_texts_enabled: getBool("ad_texts_enabled", true),
          person_enabled: getBool("person_enabled", true),
          person_gender:
            snap.person_gender === "male" || snap.person_gender === "female"
              ? (snap.person_gender as "male" | "female")
              : null,
          brand_name: getStr("brand_name"),
          language: typeof snap.language === "string" ? (snap.language as string) : "auto",
          slot_name: getStr("slot_name"),
          event_text: getStr("event_text"),
          subheadline_text: getStr("subheadline_text"),
          banner_text_enabled: getBool("banner_text_enabled", false),
          button_text_enabled: getBool("button_text_enabled", false),
          subheadline_enabled: getBool("subheadline_enabled", false),
          sport_type: getStr("sport_type"),
          match_type: getStr("match_type"),
          side_a_name: getStr("side_a_name"),
          side_b_name: getStr("side_b_name"),
          event_name: getStr("event_name"),
          match_datetime: getStr("match_datetime"),
          location: getStr("location"),
          bonus_text: getStr("bonus_text"),
          bonus_enabled: getBool("bonus_enabled", false),
          players_enabled: getBool("players_enabled", true),
          side_a_players: getStr("side_a_players"),
          side_b_players: getStr("side_b_players"),
          quality:
            snap.quality === "low" || snap.quality === "medium" || snap.quality === "high"
              ? (snap.quality as "low" | "medium" | "high")
              : "low",
          card_id: card.id,
        };
        // Rehydrate the resize grid: every saved resize becomes a "done" tile
        // showing its stored image, so the project opens with master + resizes
        // (deduped by w×h; the saved URL is the tile image directly).
        const seenTiles = new Set<string>();
        const restoredTiles: BatchTile[] = [];
        for (const r of card.resizes ?? []) {
          if (!r.image_url || !r.width || !r.height) continue;
          const id = `${r.width}x${r.height}`;
          if (seenTiles.has(id)) continue;
          seenTiles.add(id);
          restoredTiles.push({
            id,
            size: { w: r.width, h: r.height, ratio: aspectFromDims(r.width, r.height) },
            status: "done",
            kind: "scale_from_master",
            dataUrl: r.image_url,
          });
        }

        // Логотип карточки — в форму: следующая генерация будет с ним же.
        if (snap.banner_layers && (snap.banner_layers as { logo?: unknown }).logo)
          apiJson<{ layers: SavedLayers | null }>(`/api/history/${card.id}/layers`)
            .then((r) => r.layers?.logo && setBrandLogo(r.layers.logo.src))
            .catch(() => undefined);

        gen.setMasterImage({
          image: card.master.image_url,
          payload: restoredPayload,
          ratio: derivedRatio,
          cardId: card.id,
          tiles: restoredTiles,
        });
        // On mobile the loaded master lives on the "result" pane; jump there so
        // the user actually sees the banner they picked (desktop shows all
        // columns at once, so this is a no-op there).
        setMobileTab("result");

        url.searchParams.delete("card");
        const cleaned = url.pathname + (url.search ? url.search : "") + url.hash;
        window.history.replaceState({}, "", cleaned);
      })
      .catch((e) => {
        setStatus("error");
        setErrorMsg(e instanceof ApiError ? e.message : translate("banner.app.loadCardFail"));
      });
    // Empty deps: runs once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!brandReady) return;
    localStorage.setItem("brand_name", brandName);
    localStorage.setItem("brand_language", language);
    try {
      if (brandLogo) localStorage.setItem("brand_logo", brandLogo);
      else localStorage.removeItem("brand_logo");
    } catch {
      /* места в хранилище нет — лого останется до перезагрузки и в карточке */
    }
  }, [brandReady, brandName, brandLogo, language]);

  // Detach + auto-clone when the user moves the loaded master into a
  // different preset. We POST /api/history/clone-card which creates a
  // fresh card (under the NEW preset) pointing at the same master FTP
  // file. Resizes then attach to the clone — original card stays
  // untouched in the original preset's history.
  //
  // We compare to loadedFromPreset (the snapshot's preset, captured at
  // card-load time) rather than initial mount state, so the auto-switch
  // performed during the snapshot apply doesn't trip this branch.
  useEffect(() => {
    if (!loadedCardId || !loadedFromPreset) return;
    if (preset === loadedFromPreset) return;
    const oldCardId = loadedCardId;
    const newPreset = preset;
    setLoadedCardId(null);
    setLoadedCardName(null);
    setLoadedFromPreset(null);
    setLastPayload((prev) => (prev ? { ...prev, card_id: undefined } : prev));

    apiJson<{ card_id: string; name: string; preset_id: string }>("/api/history/clone-card", {
      method: "POST",
      json: { source_card_id: oldCardId, preset_id: newPreset },
    })
      .then((r) => {
        setLoadedCardId(r.card_id);
        setLoadedCardName(r.name);
        setLoadedFromPreset(r.preset_id);
        setLastPayload((prev) => (prev ? { ...prev, card_id: r.card_id } : prev));
      })
      .catch((e) => {
        // Non-fatal: the master banner is still valid — only re-attaching this
        // round's resizes to a new card under the new preset failed. Surface it
        // as a toast (visible, non-blocking) instead of the full error card,
        // which would blank the still-usable result. Previously this wrote to
        // errorMsg, which is only rendered when status==="error" — so the user
        // never actually saw it.
        toast.error(
          e instanceof ApiError
            ? translate("banner.app.rebindFail", { msg: e.message })
            : translate("banner.app.rebindFailRetry"),
        );
      });
  }, [preset, loadedCardId, loadedFromPreset]);
  const compressImageFile = (file: File | null, setter: (v: string) => void, maxPx = 512) => {
    if (!file) return;
    const isSvg = file.type === "image/svg+xml" || /\.svg$/i.test(file.name);
    if (!isSvg && !file.type.startsWith("image/")) {
      alert(translate("banner.app.needImage"));
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      alert(translate("banner.app.fileTooBig"));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => alert(translate("banner.app.readFail"));
    reader.onload = () => {
      const r = reader.result;
      if (typeof r !== "string") return;
      const img = new Image();
      img.onload = () => {
        const iw = img.width || maxPx;
        const ih = img.height || maxPx;
        const scale = Math.min(1, maxPx / Math.max(iw, ih));
        const w = Math.max(1, Math.round(iw * scale));
        const h = Math.max(1, Math.round(ih * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          setter(r);
          return;
        }
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        setter(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = () => alert(translate("banner.app.processFail"));
      img.src = r;
    };
    if (isSvg) {
      reader.readAsText(file);
      reader.onload = () => {
        const text = reader.result;
        if (typeof text !== "string") return;
        const svgUrl = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(text)))}`;
        const img = new Image();
        img.onload = () => {
          const iw = img.width || maxPx;
          const ih = img.height || maxPx;
          const scale = Math.min(1, maxPx / Math.max(iw, ih));
          const w = Math.max(1, Math.round(iw * scale));
          const h = Math.max(1, Math.round(ih * scale));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) return;
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          setter(canvas.toDataURL("image/png"));
        };
        img.src = svgUrl;
      };
    } else {
      reader.readAsDataURL(file);
    }
  };

  // Логотип ставит на баннер код — из самого файла, поэтому без белой подложки и JPEG.
  const onLogoFile = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/") && !/\.svg$/i.test(file.name)) {
      alert(translate("banner.app.needImage"));
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      alert(translate("banner.app.fileTooBig"));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => alert(translate("banner.app.readFail"));
    reader.onload = () => {
      let src = String(reader.result);
      // Windows без записи о .svg отдаёт файл без типа — картинкой он так не откроется.
      if (/\.svg$/i.test(file.name)) src = src.replace(/^data:[^;,]*/, "data:image/svg+xml");
      prepareLogo(src)
        .then(setBrandLogo)
        .catch(() => alert(translate("banner.app.processFail")));
    };
    reader.readAsDataURL(file);
  };

  // Сколько вариантов баннера просить за одну кнопку. Выбор помним между
  // сессиями: у человека обычно есть своя привычка — одному хватает одного,
  // другой всегда смотрит четыре.
  const [variantCount, setVariantCount] = useState(1);
  useEffect(() => {
    const saved = Number(window.localStorage.getItem("dw_banner_variants"));
    if (saved >= 1 && saved <= MAX_MASTER_VARIANTS) setVariantCount(saved);
  }, []);
  const pickVariantCount = (n: number) => {
    setVariantCount(n);
    try {
      window.localStorage.setItem("dw_banner_variants", String(n));
    } catch {
      /* приватный режим — переживём без запоминания */
    }
  };

  const estCredits = useMemo(
    () => estimateBannerCredits({ model, quality }) * variantCount,
    [model, quality, variantCount],
  );
  const currentPreset = PRESETS.find((p) => p.id === preset);

  // Reset custom-field values to the preset's defaults whenever the template
  // changes, so switching templates never carries stale option values.
  useEffect(() => {
    const fields = PRESETS.find((p) => p.id === preset)?.fields;
    const init: Record<string, string | boolean> = {};
    if (fields) {
      for (const f of fields) {
        init[f.id] =
          f.type === "select" ? (f.default ?? f.options[0]?.value ?? "") : (f.default ?? false);
      }
    }
    setFieldValues(init);
  }, [preset]);

  // Switching the preset or model invalidates a FRESHLY-generated
  // master — its image was made for the old brief and is misleading
  // under a new one. But:
  //   1. On the very FIRST mount this effect would also fire (React
  //      effects run on mount), wiping any in-progress generation that
  //      the user left running in the global context while they were
  //      visiting /history or /admin. We skip that with a ref.
  //   2. When the master was LOADED from history, changing the preset
  //      triggers the clone-card flow (see effect below) which
  //      re-targets the same master at a new card under the new
  //      preset, so we must NOT wipe imageUrl / lastPayload there.
  // Mirror the current master image into the in-memory `history`
  // preview list whenever the context's imageUrl changes. This restores
  // the thumbnail + zoom-on-click control after a remount and after a
  // fresh generation.
  //
  // IMPORTANT: only `imageUrl` is in the dep array. If we put `preset`
  // there too, switching preset while imageUrl is still set (e.g.
  // before gen.clear() finishes its render) would cross-add the old
  // master to the new preset's history list.
  useEffect(() => {
    if (!imageUrl) return;
    setHistory((prev) => {
      const list = prev[preset] ?? [];
      if (list[0] === imageUrl) return prev;
      return { ...prev, [preset]: [imageUrl, ...list.filter((s) => s !== imageUrl)].slice(0, 30) };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageUrl]);

  const presetWatcherInitialized = useRef(false);
  useEffect(() => {
    if (!presetWatcherInitialized.current) {
      presetWatcherInitialized.current = true;
      return;
    }
    if (loadedCardId) return; // history flow — clone-card handles it
    // Don't blow up a generation in flight just because the user
    // bounced the preset/model picker — clear is meant to invalidate a
    // stale FINISHED master, not abort an active job. The active job's
    // cardId and basePayload are already locked in.
    if (gen.isBusy) return;
    gen.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, model]);

  const onLaunchBatch = (sizes: SelectedSize[], opts?: { reuseCache?: boolean }) => {
    const master = imageUrl ?? (DEV_PREVIEW_RESULT ? DEV_PREVIEW_IMAGE : null);
    if (!master) return;
    void gen.runBatch({
      sizes,
      master,
      masterRatio: imageUrl ? lastMasterRatio : ratio,
      basePayload: lastPayload ?? ({} as GeneratePayload),
      reuseCache: opts?.reuseCache,
      resizeMode,
    });
  };

  // "Сделать лендинг из баннера": переносит в конструктор лендинга то, что
  // известно баннер-генератору (бренд, лого, тексты полей, цвет), и уходит на
  // страницу механики. Сам баннер лендинг возьмёт из общего контекста
  // генерации: он же станет стилевым референсом для фона и персонажа.
  // «Лендинг из слоёв»: режем выбранную раскладку на прозрачные слои (без новых
  // генераций — всё уже есть) и открываем конструктор живого первого экрана.
  const makeLayeredLanding = async () => {
    const p = layeredPick.current;
    if (!p || landingBusy) return;
    setLandingBusy(true);
    try {
      // Своя раскладка под десктоп, планшет и телефон — как ресайзы.
      const main = { w: p.w, h: p.h, kind: p.kind, plate: p.plate, opts: p.opts };
      await idbSet("dw:layeredLanding", {
        forms: await gen.landingForms(main),
        main,
        forUrl: p.forUrl,
        texts: { headline: p.opts.texts.headline, offer: p.opts.texts.offer, cta: p.opts.texts.cta },
        accent: p.opts.accent,
        brand: brandName,
        language,
        vertical: bannerPresetToVertical(preset),
        at: Date.now(),
      });
      router.push("/landing/layers");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : translate("banner.app.splitFail"));
    } finally {
      setLandingBusy(false);
    }
  };

  const makeLandingFromBanner = async (mechanic: "wheel" | "slot" | "crash") => {
    if (!imageUrl) return;
    // Баннер собран по слоям — его надписи одним блоком уйдут в шапку лендинга (без генераций).
    const p = layeredPick.current;
    await saveLockup(imageUrl, p && p.forUrl === imageUrl ? { w: p.w, h: p.h, kind: p.kind, plate: p.plate, opts: p.opts } : null).catch(() => {});
    // Разбор баннера переехал на лендинг: там он первый шаг сборки и виден в
    // общем списке. Здесь бы он означал несколько секунд тоста на уходящем
    // экране — ожидание без единого признака, что дальше будет ещё дольше.
    try {
      const hexRe = /^#[0-9a-fA-F]{6}$/;
      const seedAccent =
        colorRoles.find((r) => r.id === "accent" && r.enabled && hexRe.test(r.hex))?.hex ||
        colorRoles.find((r) => r.enabled && hexRe.test(r.hex))?.hex ||
        "";
      window.localStorage.setItem(
        "dw:landingSeed",
        JSON.stringify({
          brand_name: (simpleMode ? tzBrandRef.current : null)?.name ?? brandName,
          brand_logo: (simpleMode ? tzBrandRef.current : null)?.logo ?? brandLogo,
          subject: isSlotPreset ? prompt.trim() || slotName : prompt,
          language,
          banner_text: bannerTextEnabled ? bannerText : "",
          cta: buttonTextEnabled ? buttonText : "",
          accent: seedAccent,
          vertical: bannerPresetToVertical(preset),
          from_banner: true,
          // Лендинг разберёт баннер сам и перекроет этим тексты, акцент и
          // промпты — но только те поля, которые модель реально вернула.
          needs_analysis: true,
          mechanic,
        }),
      );
    } catch {
      /* quota — landing just opens empty */
    }
    router.push(`/${mechanic}`);
  };

  const onModelChange = (m: ModelKey) => {
    setModel(m);
    const next = m === "gpt" ? RATIOS_GPT : RATIOS_NANO;
    if (!next.includes(ratio)) setRatio("1:1");
  };

  const onGenerate = async (): Promise<string | null> => {
    // Tracked before the guest check on purpose: the gap between clicks and
    // results is the interesting number, and guests bouncing off the gate are
    // part of it.
    track("generate_clicked", { preset, guest: isGuest });
    if (isGuest) {
      openGate();
      return null;
    }
    // Guard EVERY generation path against an empty required field. The two
    // "Сгенерировать" buttons gate via `disabled`, but the "Перегенерировать"
    // menu item calls this directly — without this check it would wipe a
    // finished banner and start a new one from almost nothing.
    const requiredEmpty =
      !isSlotPreset && prompt.trim().length === 0;
    if (requiredEmpty) {
      toast.error(
        translate("banner.app.fillToGenerate", {
          field: translate(
            isSlotPreset ? "banner.app.fieldSlotName" : isSportPreset ? "banner.app.fieldMatch" : "banner.app.fieldDescription",
          ),
        }),
      );
      return null;
    }
    setStatus("loading");
    setErrorMsg("");
    setMobileTab("result");
    setLoadedCardId(null);
    setLoadedCardName(null);
    setLoadedFromPreset(null);
    const activeColors = colorRoles.filter(
      (r) => r.enabled && /^#[0-9a-fA-F]{6}$/.test(r.hex),
    );
    const brandColorsText = activeColors.length
      ? `Brand palette — ${activeColors
          .map((r) => `${r.id} ${r.hex}`)
          .join(
            ", ",
          )}. Use exactly these colors as the banner's dominant palette (primary = dominant, secondary = support, accent = highlights/CTA); keep strong contrast and readability.`
      : "";
    const templateOptions = [
      brandColorsText,
      compileTemplateOptions(currentPreset?.fields, fieldValues),
    ]
      .filter(Boolean)
      .join(" ");
    const tzBrand = simpleMode ? tzBrandRef.current : null;
    const payload: GeneratePayload = {
      preset_id: preset,
      // Раздел, где сделан баннер: карточка из Истории откроется там же (A/B способов ресайза).
      ...(resizeMode === "layers" ? { resize_mode: "layers" as const } : {}),
      button_text: buttonTextEnabled ? buttonText : "",
      banner_text: bannerTextEnabled ? bannerText : "",
      // «Слот»: описание (оно же усиленное ТЗ) — направление; название слота — отдельно.
      prompt: isSlotPreset ? prompt.trim() || slotName : prompt,
      model: MODEL_IDS[model],
      aspect_ratio: ratio,
      ad_texts_enabled: isSlotPreset || isSportPreset ? true : adTextsEnabled,
      person_enabled: isSlotPreset || isSportPreset ? false : personEnabled,
      person_gender: isSlotPreset || isSportPreset ? null : personEnabled ? personGender : null,

      person_from_brief: !!tzBrand,
      brand_name: tzBrand ? tzBrand.name : brandName,
      brand_logo: tzBrand ? tzBrand.logo : brandLogo,
      language: language,
      slot_name: isSlotPreset ? slotName : "",
      slot_screenshot: isSlotPreset ? slotScreenshot : "",
      slot_logo: isSlotPreset ? slotLogo : "",
      reference_image: referenceImage,
      event_text: isEventLikePreset ? eventText : "",
      subheadline_text:
        (isEventLikePreset || isSportPreset) && subheadlineEnabled ? subheadline : "",
      banner_text_enabled: bannerTextEnabled,
      button_text_enabled: buttonTextEnabled,
      subheadline_enabled: (isEventLikePreset || isSportPreset) && subheadlineEnabled,
      sport_type: isSportPreset ? sportType : "",
      match_type: isSportPreset ? matchType : "",
      side_a_name: isSportPreset ? sideAName : "",
      side_a_logo: isSportPreset ? sideALogo : "",
      side_b_name: isSportPreset ? sideBName : "",
      side_b_logo: isSportPreset ? sideBLogo : "",
      event_name: isSportPreset ? eventName : "",
      match_datetime: isSportPreset ? matchDatetime : "",
      location: isSportPreset ? location : "",
      bonus_text: isSportPreset && bonusEnabled ? bonusText : "",
      bonus_enabled: isSportPreset && bonusEnabled,
      players_enabled: isSportPreset ? playersEnabled : undefined,
      side_a_players: isSportPreset && playersEnabled ? sideAPlayers : "",
      side_b_players: isSportPreset && playersEnabled ? sideBPlayers : "",
      quality,
      template_options: templateOptions,
    };
    // Пачку проверяем по балансу заранее. Иначе из четырёх вариантов два
    // сгенерируются, а третий вернёт 402 — деньги списаны, результат неполный,
    // и человек узнаёт о нехватке кредитов постфактум. Узнать баланс не
    // удалось — не мешаем: сервер всё равно проверит при списании.
    const balance = await fetchBalance();
    if (balance !== null && balance < estCredits) {
      const single = estimateBannerCredits({ model, quality });
      const affordable = Math.floor(balance / Math.max(1, single));
      setStatus("idle");
      toast.error(
        affordable > 0
          ? translate("banner.app.notEnoughAfford", { need: estCredits, balance, n: affordable })
          : translate("banner.app.notEnough", { need: estCredits, balance }),
      );
      return null;
    }

    try {
      // runMaster pushes imageUrl + lastPayload + lastMasterRatio into
      // the context directly, but it ALSO returns the fresh image
      // string. We use the return value (not gen.imageUrl, which would
      // be stale in this closure) to seed the in-memory thumbnail list.
      armLayered.current = true;
      const img = await gen.runMasterVariants(payload, variantCount);
      // runMaster never throws: on failure it patches gen.status="error" +
      // gen.errorMsg and returns null. Don't force "success" in that case —
      // otherwise the error branch below (driven off gen.status) is masked
      // and the user sees the idle placeholder instead of the error card.
      setStatus(img ? "success" : "idle");
      if (img) {
        setHistory((prev) => {
          const list = prev[preset] ? [img, ...prev[preset]] : [img];
          return { ...prev, [preset]: list.slice(0, 30) };
        });
      }
      return img;
    } catch (e) {
      setErrorMsg(formatGenerationError(e instanceof Error ? e.message : "Unknown error"));
      setStatus("error");
      return null;
    }
  };

  const reset = () => {
    setStatus("idle");
    setErrorMsg("");
    gen.clear();
  };

  // Abort a running master generation and return to the settings screen so the
  // user can tweak and retry. gen.cancel() flips master_running → idle; the
  // orphaned request (if it later resolves) is ignored via cancelRef, so it
  // can't resurrect a result. Gives mobile a real exit from the loader.
  const cancelMaster = () => {
    gen.cancel();
    setStatus("idle");
    setMobileTab("settings");
  };

  // "Начать заново" — clears the generated result and returns the editor
  // to its empty starting state (form inputs are kept so the user can tweak
  // and regenerate). Does not touch generation logic beyond clearing.
  // Because this discards a fresh, not-yet-saved master, confirm first so a
  // stray click can't silently destroy the user's banner.
  // Fire the deferred brief-generation once the prompt state has updated.
  useEffect(() => {
    if (pendingBriefGen && prompt.trim() && status !== "loading") {
      setPendingBriefGen(false);
      void onGenerate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingBriefGen, prompt, status]);

  // ---- Простой режим: ТЗ → движок ТЗ → план → баннер → проверка → ресайзы ----
  // Режим у каждого инструмента свой; простой — по умолчанию (useToolMode).
  const autoTool = resizeMode === "layers" ? "bannerLayers" : "banner";
  const autoToolLabel = translate(resizeMode === "layers" ? "banner.app.toolLayers" : "banner.app.toolBanner");
  const [toolMode, setToolMode, showToolMode] = useToolMode(autoTool);
  const simpleMode = toolMode === "simple";
  const masterCredits = estimateBannerCredits({ model: "gpt", quality });
  // Свежий контекст генерации внутри асинхронного автопилота (замыкания видят старый рендер).
  const genRef = useRef(gen);
  genRef.current = gen;
  /** Замечания к ресайзам по ТЗ: id плитки → список (пусто — по ТЗ). */
  const [resizeChecks, setResizeChecks] = useState<Record<string, string[]>>({});
  /** Какую картинку плитки уже проверяли: новая (перегенерация) — проверяем снова. */
  const resizeCheckedSrc = useRef<Record<string, string>>({});

  const [auto, setAuto] = useState<AutoState | null>(null);
  const autoRef = useRef<AutoState | null>(null);
  const patchAuto = (p: Partial<AutoState>) => {
    const next = autoRef.current ? { ...autoRef.current, ...p } : null;
    autoRef.current = next;
    setAuto(next);
  };
  /** Строка в живой журнал текущего шага. */
  const logAuto = (line: string) => {
    if (autoRef.current) patchAuto({ log: [...autoRef.current.log, line].slice(-30) });
  };
  /** Описание, которое должно оказаться в форме, прежде чем запустить генерацию. */
  const [autoGen, setAutoGen] = useState<string | null>(null);
  /** Размеры, которые надо запустить, как только мастер окажется в контексте. */
  const [autoBatch, setAutoBatch] = useState<BannerSize[] | null>(null);
  /** Следующий креатив из ТЗ — когда текущий баннер и его ресайзы закончатся. */
  const [autoNext, setAutoNext] = useState<number | null>(null);
  const autoBusy = !!auto && !["done", "error", "review", "decide"].includes(auto.phase);

  const templatesForTz = () =>
    // Шаблон выбрал человек — подбирать нечего, модель пишет тексты под него.
    // Спорт-шаблону нужны команды и составы — их в простом режиме пока не собираем.
    PRESETS.filter((p) => (userPresetRef.current ? p.id === userPresetRef.current : p.id !== "preset4")).map((p) => ({ id: p.id, name: p.name, description: p.description }));

  /** Размеры ресайзов из задания: точные из ТЗ, иначе по одному на площадку. */
  const sizesFor = (job: TzJob): BannerSize[] => {
    const all = BANNER_SIZE_GROUPS.flatMap((g) => g.sizes.map((sz) => ({ ...sz, group_id: g.id })));
    const out: BannerSize[] = [];
    const push = (sz: BannerSize) => {
      if (!out.some((o) => o.w === sz.w && o.h === sz.h)) out.push(sz);
    };
    const val = (q: string) => {
      const [a, b] = q.split(":").map(Number);
      return a / b;
    };
    for (const x of job.sizes) {
      const hit = all.find((a) => a.w === x.w && a.h === x.h);
      if (hit) push(hit);
      else {
        const r = x.w / x.h;
        const ratioPick = RATIOS_GPT.reduce((best, q) => (Math.abs(val(q) - r) < Math.abs(val(best) - r) ? q : best), "1:1");
        push({ w: x.w, h: x.h, ratio: ratioPick, label: x.label });
      }
    }
    if (!out.length)
      for (const id of job.sizeGroups) {
        const g = BANNER_SIZE_GROUPS.find((gg) => gg.id === id);
        if (g?.sizes[0]) push({ ...g.sizes[0], group_id: g.id });
      }
    return out;
  };

  /** Цена запуска по плану: мастера (все креативы или один) + ресайзы каждого. */
  const autoCost = (job: TzJob, queueAll: boolean, wantResizes: boolean, two = false) => {
    const n = queueAll ? job.banners.length : 1;
    const sizes = wantResizes ? sizesFor(job).length : 0;
    const per = two ? masterCredits * 2 : masterCredits;
    return {
      cost: n * (per + sizes * RESIZE_CREDITS_PER_FORMAT),
      note: translate("banner.auto.costNote", {
        banners: n > 1 ? translate("banner.auto.costBanners", { n }) : translate("banner.auto.costBanner"),
        per: two ? translate("banner.auto.costTwo", { c: masterCredits }) : masterCredits,
        resizes: sizes
          ? translate(n > 1 ? "banner.auto.costResizesEach" : "banner.auto.costResizes", { n: sizes, c: RESIZE_CREDITS_PER_FORMAT })
          : "",
        retry: masterCredits,
      }),
    };
  };

  /** Бренд и логотип — из ТЗ; сохранённый бренд формы не трогаем. */
  const setTzBrand = async (job: TzJob, images: TzImage[]) => {
    const logoId = job.images.find((i) => i.role === "brand")?.id;
    const logo = images.find((i) => i.id === logoId)?.src;
    tzBrandRef.current = brandForTz(
      { name: job.brand.name, logo: logo ? await prepareLogo(logo).catch(() => logo) : "" },
      { name: brandName, logo: brandLogo },
    );
  };

  /** Баннер №index из задания: шаблон, описание от арт-директора, форма — и генерация. */
  const planAutoBanner = async (job: TzJob, index: number, images: TzImage[], which: "A" | "B" = "A", extra = "") => {
    const b: TzBanner = job.banners[index];
    // Шаблон, выбранный человеком, главнее подбора по ТЗ — и для второго варианта тоже.
    const own = PRESETS.find((p) => p.id === userPresetRef.current);
    const useAlt = !own && which === "B" && !!b.altPresetId;
    const tpl = own ?? PRESETS.find((p) => p.id === (useAlt ? b.altPresetId : b.presetId)) ?? PRESETS[0];
    const fresh = which === "A" && !extra;
    patchAuto({
      phase: "planning",
      bannerIndex: index,
      templateName: tpl.name,
      check: undefined,
      accepted: false,
      error: undefined,
      interrupted: false,
      log: [],
      variant: which,
      ...(fresh ? { retried: false, candidates: [], chosen: undefined } : {}),
    });
    logAuto(`${autoRef.current?.twoVariants ? `${translate(which === "A" ? "banner.auto.variantA" : "banner.auto.variantB")}: ` : ""}${translate("banner.auto.template", { name: tpl.name })}${own ? "" : (useAlt ? b.altWhy : b.presetWhy) ? ` — ${useAlt ? b.altWhy : b.presetWhy}` : ""}`);
    logAuto(translate("banner.auto.writingBrief"));
    const brief = await apiJson<{ prompt: string; bannerText: string; buttonText: string; ideas: string[] }>("/api/tz/banner-brief", {
      method: "POST",
      body: JSON.stringify({ job, banner: b, template: { name: tpl.name, description: tpl.description, prompt: tpl.template } }),
    });
    const fullPrompt = extra ? `${brief.prompt}\n\n${extra}` : brief.prompt;
    setPreset(tpl.id);
    setPrompt(fullPrompt);
    setBannerText(brief.bannerText);
    setBannerTextEnabled(!!brief.bannerText);
    setButtonText(brief.buttonText);
    setButtonTextEnabled(!!brief.buttonText);
    setSubheadline(b.sub);
    setSubheadlineEnabled(!!b.sub);
    setRatio(b.aspect);
    setModel("gpt");
    setVariantCount(1);
    await setTzBrand(job, images);
    setReferenceImage(images.find((i) => i.id === b.mainRefId)?.src ?? "");
    const pal = job.brand.colors.length ? job.brand.colors : job.style.palette;
    setColorRoles((rs) => rs.map((r, i) => (pal[i] ? { ...r, enabled: true, hex: pal[i] } : { ...r, enabled: false })));
    if (CREATIVE_LANGUAGES.some((l) => l.value === job.language)) setLanguage(job.language);
    patchAuto({ phase: "generating", ideas: brief.ideas, prompt: fullPrompt, log: [] });
    logAuto(`«${brief.bannerText || b.headline}»${brief.buttonText ? ` / «${brief.buttonText}»` : ""} · ${b.aspect}`);
    setAutoGen(fullPrompt);
  };

  /** После разбора: дорогой запуск или вопросы по ТЗ — сначала план; иначе сразу в работу. */
  const afterUnderstood = async (r: TzUnderstood, skipGate: boolean) => {
    const a = autoRef.current!;
    const { cost, note } = autoCost(r.job, a.queueAll, a.wantResizes, a.twoVariants);
    patchAuto({ job: r.job, images: r.images, links: r.links, sources: r.sources, cost, costNote: note, bannerIndex: 0, results: [] });
    if (!skipGate && needsReview(r, cost)) {
      patchAuto({ phase: "review" });
      return;
    }
    await planAutoBanner(r.job, 0, r.images);
  };

  const understandForAuto = (input: TzRunInput) =>
    understandTz(input, autoTool, templatesForTz(), (m) => logAuto(m));

  /** Очки варианта по проверке ТЗ: выполненные пункты, минус критичные провалы и закрытые лица. */
  const scoreOf = (check: TzCheck | null, reqs: TzRequirement[]) =>
    check ? check.results.filter((r) => r.ok).length - 3 * failedCritical(check, reqs).length - (check.faceCovered ? 2 : 0) - 3 * extraOf(check).length : -100;

  const runAuto = async (input: TzRunInput, prepared?: TzUnderstood) => {
    if (isGuest) {
      openGate();
      return;
    }
    const init: AutoState = {
      phase: "reading",
      bannerIndex: 0,
      wantResizes: !!input.options.resizes,
      queueAll: input.options.all !== false,
      twoVariants: !!input.options.two,
      input,
      log: [],
      results: [],
    };
    autoRef.current = init;
    setAuto(init);
    resetResizeChecks();
    setMobileTab("result");
    void rememberLastTz(input, autoTool, autoToolLabel);
    try {
      await afterUnderstood(prepared ?? (await understandForAuto(input)), false);
    } catch (e) {
      patchAuto({ phase: "error", error: e instanceof Error ? e.message : translate("banner.auto.tzFail") });
    }
  };

  /** План одобрен. Были ответы на вопросы — понимаем ТЗ заново с ними и запускаем без второго показа плана. */
  const runAfterGate = async (clarifications: string) => {
    const a = autoRef.current;
    if (!a?.job || !a.input) return;
    try {
      if (clarifications) {
        const input = withClarifications(a.input, clarifications);
        patchAuto({ phase: "reading", input, log: [] });
        await afterUnderstood(await understandForAuto(input), true);
      } else await planAutoBanner(a.job, 0, a.images ?? []);
    } catch (e) {
      patchAuto({ phase: "error", error: e instanceof Error ? e.message : translate("banner.auto.prepareFail") });
    }
  };

  const makeAutoBanner = async (index: number) => {
    const a = autoRef.current;
    if (!a?.job) return;
    try {
      await planAutoBanner(a.job, index, a.images ?? []);
    } catch (e) {
      patchAuto({ phase: "error", error: e instanceof Error ? e.message : translate("banner.auto.prepareFail") });
    }
  };

  /** Перегенерация текущего баннера с добавкой к описанию (исправления по проверке или правка словами). */
  const regenerateWith = (addition: string, phase: AutoPhase) => {
    const a = autoRef.current;
    if (!a) return;
    if (a.twoVariants && a.chosen && a.chosen !== a.variant && a.job) {
      patchAuto({ phase, accepted: false });
      void planAutoBanner(a.job, a.bannerIndex, a.images ?? [], a.chosen, addition).catch((e) =>
        patchAuto({ phase: "error", error: e instanceof Error ? e.message : translate("banner.auto.regenFail") }),
      );
      return;
    }
    const p2 = `${a.prompt ?? prompt}\n\n${addition}`;
    patchAuto({ phase, prompt: p2, accepted: false, log: [] });
    setPrompt(p2);
    setAutoGen(p2);
  };

  const fixesFor = (check: TzCheck, reqs: TzRequirement[]) => {
    const fixes = failedCritical(check, reqs).map((r) => {
      const q = reqs.find((x) => x.id === r.id)!;
      return q.exact ? `Текст «${q.exact}» обязательно на баннере, дословно и без ошибок.` : q.text;
    });
    if (check.faceCovered) fixes.push("Никакой текст, кнопка или плашка не перекрывают лицо персонажа.");
    if (extraOf(check).length) fixes.push(dropNote(extraOf(check)));
    return fixes;
  };

  /** Баннер принят (прошёл проверку или «Принять как есть»): ресайзы, затем следующий креатив. */
  const continueAfterBanner = () => {
    const a = autoRef.current;
    if (!a?.job) return;
    if (a.wantResizes) {
      const sizes = sizesFor(a.job);
      if (sizes.length) {
        patchAuto({ phase: "resizing" });
        logAuto(`${translate("banner.auto.resizes")}: ${sizes.map((s) => `${s.w}×${s.h}`).join(", ")}`);
        resetResizeChecks();
        setAutoBatch(sizes);
        return;
      }
    }
    finishBanner();
  };

  /** Проверка ресайза по ТЗ (пункты — resizeRequirements): замечания по-русски или null, если проверка недоступна. */
  const checkOneResize = async (t: BatchTile) => {
    const a = autoRef.current;
    if (!a?.job || !t.dataUrl) return null;
    const b = a.job.banners[a.bannerIndex];
    const base = a.job.requirements.filter((r) => !b?.requirementIds.length || b.requirementIds.includes(r.id));
    const reqs = resizeRequirements(base, b, t.size);
    resizeCheckedSrc.current[t.id] = t.dataUrl;
    try {
      const issues = resizeIssues(await checkResizeByTz(t.dataUrl, t.size, reqs, a.job), reqs);
      setResizeChecks((p) => ({ ...p, [t.id]: issues }));
      return issues;
    } catch {
      return null;
    }
  };

  const resetResizeChecks = () => {
    resizeCheckedSrc.current = {};
    setResizeChecks({});
  };

  /**
   * Ресайзы готовы → каждый сверяем с ТЗ (по 3 параллельно). Не прошедшие ИИ-ресайзы
   * один раз переделываем сами (перепроверит эффект ниже); раскладку слоями перегенерация
   * не меняет — её только показываем человеку.
   */
  const checkResizes = async () => {
    const tiles = genRef.current.tiles.filter((t) => t.status === "done" && t.dataUrl);
    if (!autoRef.current?.job || !tiles.length) return;
    logAuto(translate("banner.auto.checkingResizes", { n: tiles.length }));
    const bad: { t: BatchTile; issues: string[] }[] = [];
    const queue = [...tiles];
    await Promise.all(
      Array.from({ length: Math.min(3, queue.length) }, async () => {
        for (let t = queue.shift(); t; t = queue.shift()) {
          const issues = await checkOneResize(t);
          if (issues?.length) bad.push({ t, issues });
        }
      }),
    );
    if (!bad.length) {
      logAuto(translate("banner.auto.resizesOk"));
      return;
    }
    for (const { t, issues } of bad) logAuto(`${t.size.w}×${t.size.h}: ${issues.join("; ")}`);
    const fixable = bad.filter(({ t }) => resizeMode !== "layers" && !isLayered(t.size));
    for (const { t } of fixable) {
      logAuto(translate("banner.auto.redoing", { size: `${t.size.w}×${t.size.h}` }));
      await genRef.current.regenerateTile(t.id);
    }
  };

  /** Баннер со всеми ресайзами готов: следующий креатив из ТЗ или конец. */
  const finishBanner = () => {
    const a = autoRef.current;
    if (!a?.job) return;
    const next = a.job.banners.findIndex((_, i) => i > a.bannerIndex && !a.results.some((r) => r.index === i));
    if (a.queueAll && next >= 0) {
      patchAuto({ phase: "planning" });
      setAutoNext(next);
    } else patchAuto({ phase: "done" });
  };

  /** Готовый мастер: проверка по требованиям, одна попытка исправить, затем решение человека или дальше. */
  const afterAutoMaster = async (img: string) => {
    const a = autoRef.current;
    if (!a?.job) return;
    const job = a.job;
    const b = job.banners[a.bannerIndex];
    patchAuto({ results: [...a.results.filter((r) => r.index !== a.bannerIndex), { index: a.bannerIndex, image: img }] });
    const reqs = job.requirements.filter((r) => r.kind !== "format" && (!b.requirementIds.length || b.requirementIds.includes(r.id)));
    patchAuto({ phase: "checking", log: [] });
    logAuto(translate("banner.auto.checking", { n: reqs.length }));
    let check: TzCheck | null = null;
    try {
      check = await checkByTz(img, reqs, job);
      patchAuto({ check });
      const bad = check.results.filter((r) => !r.ok).length + (check.faceCovered ? 1 : 0) + extraOf(check).length;
      logAuto(bad ? translate("banner.auto.failedN", { n: bad }) : translate("banner.auto.allOk"));
    } catch {
      logAuto(translate("banner.auto.checkUnavailable"));
    }
    const cur = autoRef.current!;
    if (cur.twoVariants && b.altPresetId && cur.variant && !cur.chosen) {
      const g = genRef.current;
      const cand: AutoCandidate = {
        key: cur.variant,
        image: img,
        cardId: g.cardId,
        payload: g.lastPayload,
        prompt: cur.prompt ?? "",
        template: cur.templateName ?? "",
        check,
        score: scoreOf(check, reqs),
      };
      const candidates = [...(cur.candidates ?? []).filter((c) => c.key !== cand.key), cand];
      patchAuto({ candidates });
      if (cur.variant === "A") {
        logAuto(translate("banner.auto.aReady"));
        await planAutoBanner(job, cur.bannerIndex, cur.images ?? [], "B");
        return;
      }
      const best = [...candidates].sort((x, y) => y.score - x.score)[0];
      if (best.key === "A" && best.payload) genRef.current.adoptMaster({ image: best.image, cardId: best.cardId, payload: best.payload });
      patchAuto({
        chosen: best.key,
        check: best.check ?? undefined,
        prompt: best.prompt,
        templateName: best.template,
        results: [...(autoRef.current?.results ?? []).filter((r) => r.index !== cur.bannerIndex), { index: cur.bannerIndex, image: best.image }],
      });
      logAuto(translate("banner.auto.chosen", { v: translate(best.key === "A" ? "banner.auto.letterA" : "banner.auto.letterB"), name: best.template }));
      // Лучший всё равно не по ТЗ — решает человек (автоисправление варианта А пересобрало бы шаблон).
      if (best.check && fixesFor(best.check, reqs).length) {
        patchAuto({ phase: "decide", retried: true });
        return;
      }
      continueAfterBanner();
      return;
    }
    const fixes = check ? fixesFor(check, reqs) : [];
    if (fixes.length && !autoRef.current?.retried) {
      patchAuto({ retried: true });
      regenerateWith(`ОБЯЗАТЕЛЬНО ИСПРАВИТЬ: ${fixes.join(" ")}`, "fixing");
      return;
    }
    // Не прошло и после исправления — решает человек: ещё попытка (с ценой) или «как есть».
    if (fixes.length) {
      patchAuto({ phase: "decide" });
      return;
    }
    continueAfterBanner();
  };

  // Форма заполнена описанием автопилота → генерация (в этом рендере состояние уже свежее).
  useEffect(() => {
    if (!autoGen || prompt !== autoGen || status === "loading" || gen.isBusy) return;
    setAutoGen(null);
    void (async () => {
      logAuto(translate("banner.auto.drawing"));
      // После перезагрузки страницы бренд ТЗ ещё не собран.
      const cur = autoRef.current;
      if (cur?.job && !tzBrandRef.current) await setTzBrand(cur.job, cur.images ?? []);
      const img = await onGenerate();
      if (!autoRef.current?.job) return;
      if (!img) {
        patchAuto({ phase: "error", error: translate("banner.auto.genFailed") });
        return;
      }
      await afterAutoMaster(img);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoGen, prompt, status, gen.isBusy]);

  // Мастер и его payload в контексте → запускаем ресайзы автопилота.
  /** 0 — нет, 1 — ресайзы запущены, 2 — генератор занят ими. */
  const autoBatchStage = useRef(0);
  useEffect(() => {
    if (!autoBatch || !imageUrl || !lastPayload || gen.isBusy) return;
    const sizes = autoBatch;
    setAutoBatch(null);
    autoBatchStage.current = 1;
    onLaunchBatch(sizes);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoBatch, imageUrl, lastPayload, gen.isBusy]);
  // Ресайзы закончились (генератор был занят и освободился) → баннер готов.
  useEffect(() => {
    if (!autoBatchStage.current || autoRef.current?.phase !== "resizing") return;
    if (gen.isBusy) {
      autoBatchStage.current = 2;
      return;
    }
    if (autoBatchStage.current < 2) return;
    autoBatchStage.current = 0;
    void checkResizes().finally(finishBanner);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gen.isBusy, gen.status]);
  // Перегенерированный ресайз (сами или человек из меню плитки) — сверяем с ТЗ заново.
  useEffect(() => {
    if (!autoRef.current?.job) return;
    for (const t of gen.tiles) {
      const was = resizeCheckedSrc.current[t.id];
      if (was && t.status === "done" && t.dataUrl && t.dataUrl !== was) void checkOneResize(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gen.tiles]);
  // Следующий креатив — только когда генератор свободен (смена шаблона сбросила бы идущие ресайзы).
  useEffect(() => {
    if (autoNext === null || gen.isBusy || status === "loading") return;
    const a = autoRef.current;
    setAutoNext(null);
    if (a?.job) void makeAutoBanner(autoNext);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoNext, gen.isBusy, status]);

  // Снимок автопилота — переживает перезагрузку; при открытии простого режима восстанавливаем.
  const autoRestored = useRef(false);
  useEffect(() => {
    if (autoRestored.current) return;
    autoRestored.current = true;
    void (async () => {
      // Передача из другого инструмента («Баннер по этому ТЗ») важнее снимка; показываем
      // простой режим на этот раз, сохранённый выбор человека не трогаем.
      const h = await takeTzHandoff(autoTool);
      if (h) {
        showToolMode("simple");
        const same = h.understood.job.product === "banner" || h.understood.job.product === "bannerLayers";
        void runAuto(h.input, same ? h.understood : undefined);
        return;
      }
      const snap = await loadAutoSnapshot<AutoState>(autoTool);
      if (!snap || autoRef.current) return;
      const midRun = !["done", "error", "review", "decide"].includes(snap.phase);
      // Вход в раздел — с чистого листа (баннер сбрасывается выше): поднимаем только прогон,
      // оборванный посреди работы, — его можно продолжить. Готовые прогоны — в Истории.
      if (!midRun && !snap.interrupted) return;
      const restored: AutoState = midRun ? { ...snap, phase: "error", interrupted: true, error: translate("banner.auto.interrupted") } : snap;
      autoRef.current = restored;
      setAuto(restored);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!auto) return;
    void saveAutoSnapshot(autoTool, auto);
  }, [auto, autoTool]);

  // ТЗ, итог проверки и проверка ресайзов — в карточку Истории (по разу на каждое
  // изменение итога; ресайзы проверяются по одному — пишем, когда затихло).
  const tzSavedFor = useRef("");
  useEffect(() => {
    const a = auto;
    const cardId = gen.cardId;
    if (!a?.job || !a.input || !cardId || !a.check) return;
    const resizes = gen.tiles
      .filter((t) => resizeChecks[t.id] && t.status === "done" && resizeCheckedSrc.current[t.id] === t.dataUrl)
      .map((t) => ({ size: `${t.size.w}×${t.size.h}`, issues: resizeChecks[t.id] }));
    const key = `${cardId}:${a.check.results.map((r) => (r.ok ? 1 : 0)).join("")}:${JSON.stringify(resizes)}`;
    if (tzSavedFor.current === key) return;
    const timer = setTimeout(() => {
      tzSavedFor.current = key;
      void apiFetch(`/api/history/${cardId}/tz`, {
        method: "POST",
        body: JSON.stringify({ text: a.input!.text, job: a.job, check: a.check, ...(resizes.length ? { resizes } : {}) }),
      }).catch(() => {});
    }, 1500);
    return () => clearTimeout(timer);
  }, [auto, gen.cardId, gen.tiles, resizeChecks]);

  /** Продолжить после прерывания или ошибки: задание уже понято — разбор не повторяем. */
  const resumeAuto = () => {
    const a = autoRef.current;
    if (!a) return;
    if (a.job) void makeAutoBanner(a.bannerIndex);
    else if (a.input) void runAuto(a.input);
  };

  const backToStart = async () => {
    if (imageUrl !== null && !loadedCardId && !gen.isBusy) {
      const ok = await confirm({ title: translate("banner.app.restartQ"), body: translate("banner.app.willDelete"), destructive: true, confirmLabel: translate("banner.app.restart") });
      if (!ok) return;
    }
    reset();
    setLoadedCardId(null);
    setLoadedCardName(null);
    setLoadedFromPreset(null);
  };

  // Picking a different template invalidates a freshly-generated master —
  // the [preset] effect above calls gen.clear() on the change. If such a
  // result exists and isn't already safely saved in history, confirm before
  // discarding it; otherwise the switch is free and silent.
  const changePreset = async (p: string) => {
    if (p !== preset && imageUrl !== null && !loadedCardId && !gen.isBusy) {
      const ok = await confirm({ title: translate("banner.app.changeTplQ"), body: translate("banner.app.willDelete"), destructive: true, confirmLabel: translate("banner.app.change") });
      if (!ok) return;
    }
    setPreset(p);
    setUserPreset(p);
    setMobileTab("settings");
  };

  return (
    <div className="bg-background text-foreground">
      <ToolCoachmark section="banner" />

      {/* Fill exactly the viewport below the sticky 4rem header so the columns
          never push the page into a scroll — the left templates column stays
          fixed; only the middle settings + result columns scroll internally. */}
      <div className="flex flex-col p-0 lg:h-[calc(100vh-4rem-1px)] lg:flex-row lg:gap-6 lg:overflow-hidden lg:p-3">
        <h1 className="sr-only">Image Generator</h1>

        {/* COLUMN 1 — templates. Own mobile tab; a normal column on desktop.
            lg:contents makes this wrapper vanish from layout on desktop so the
            sidebar's own flex-[2] participates directly in the row. */}
        {simpleMode ? null : (
          <div className={`lg:contents ${mobileTab !== "templates" ? "max-lg:hidden" : ""}`}>
            <PresetSidebar value={preset} onChange={changePreset} />
          </div>
        )}

        <section
          className={`flex min-w-0 flex-1 flex-col overflow-hidden border-border bg-panel max-lg:h-[calc(100dvh-4rem)] max-lg:flex-none lg:h-full lg:flex-[4] lg:rounded-2xl lg:border ${
            mobileTab !== "settings" ? "max-lg:hidden" : ""
          }`}
        >
          <div className="px-2 pb-3 pt-3 lg:hidden">
            <button
              type="button"
              onClick={() => setMobileTab("templates")}
              className="inline-flex min-h-11 w-fit items-center gap-1 rounded-lg px-2 text-sm text-muted-foreground transition hover:bg-white/5 hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4" />
              {t("banner.common.back")}
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-4">
            <div className="flex flex-col gap-6">
              <ModeSwitch mode={toolMode} onChange={setToolMode} />
              {simpleMode ? (
                <SimpleBannerInput
                  tool={autoTool}
                  busy={autoBusy || status === "loading" || gen.isBusy}
                  estimate={t("banner.app.estimate", { m: masterCredits, r: RESIZE_CREDITS_PER_FORMAT })}
                  onRun={(i) => void runAuto(i)}
                  userTemplate={userPreset ? translate(`banner.presetNames.${userPreset}`) : null}
                  onResetTemplate={() => setUserPreset(null)}
                />
              ) : (
              <>
              <BriefUploader
                product="banner"
                template={briefTemplate}
                onApply={applyBrief}
                onGenerate={(r) => {
                  applyBrief(r.fields);
                  if (r.generationPrompt && !r.fields.prompt) setPrompt(r.generationPrompt);
                  setPendingBriefGen(true);
                }}
              />

              {/* У «Слота» описание необязательно: направление креатива (в т.ч. усиленное ТЗ). */}
              {(
                <div>
                  <label className="mb-2 block ds-h4">
                    {isSportPreset ? t("banner.app.fieldMatch") : t("banner.app.fieldDescription")}{" "}
                    {isSlotPreset ? <span className="text-muted-foreground">{t("banner.app.optionalParen")}</span> : <span className="text-[color:var(--status-error)]">*</span>}
                  </label>
                  <textarea
                    data-tour="banner-prompt"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    rows={3}
                    className="min-h-[96px] w-full resize-y rounded-lg border border-border bg-elevated px-3 py-2.5 text-sm outline-none focus:border-accent-green"
                    placeholder={
                      isSportPreset
                        ? t("banner.app.phSport")
                        : isMartialPreset
                          ? t("banner.app.phMartial")
                          : isEventPreset
                            ? t("banner.app.phEvent")
                            : t("banner.app.phDefault")
                    }
                  />
                </div>
              )}

              {isSlotPreset && (
                <div className="rounded-xl border border-border bg-background/40 p-3">
                  <p className="mb-2 ds-h4">
                    {t("banner.app.slot")} <span className="text-muted-foreground">{t("banner.app.optionalParen")}</span>
                  </p>
                  <input
                    type="text"
                    value={slotName}
                    onChange={(e) => setSlotName(e.target.value)}
                    placeholder={t("banner.app.phSlotName")}
                    className="mb-3 w-full h-12 rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green"
                  />
                  <div className="flex gap-3">
                    <div className="min-w-0 flex-1">
                      <SlotUpload
                        label={t("banner.app.slotScreenshot")}
                        value={slotScreenshot}
                        onClear={() => setSlotScreenshot("")}
                        onPick={() => slotShotInputRef.current?.click()}
                        inputRef={slotShotInputRef}
                        onFile={(f) => compressImageFile(f, setSlotScreenshot, 512)}
                        aspect="fixed"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <SlotUpload
                        label={t("banner.app.slotLogo")}
                        value={slotLogo}
                        onClear={() => setSlotLogo("")}
                        onPick={() => slotLogoInputRef.current?.click()}
                        inputRef={slotLogoInputRef}
                        onFile={(f) => compressImageFile(f, setSlotLogo, 256)}
                        aspect="fixed"
                      />
                    </div>
                  </div>
                  <p className="mt-2 ds-caption">
                    {t("banner.app.slotHint")}
                  </p>
                </div>
              )}

              <div className="rounded-xl border border-border bg-background/40 p-3">
                <p className="mb-2 ds-h4">
                  {t("banner.app.reference")} <span className="text-muted-foreground">{t("banner.app.optionalParen")}</span>
                </p>
                <div className="max-w-[220px]">
                  <SlotUpload
                    label={t("banner.app.slotGame")}
                    value={referenceImage}
                    onClear={() => setReferenceImage("")}
                    onPick={() => referenceInputRef.current?.click()}
                    inputRef={referenceInputRef}
                    onFile={(f) => compressImageFile(f, setReferenceImage, 1024)}
                    aspect="fixed"
                  />
                </div>
                <p className="mt-2 ds-caption">
                  {t("banner.app.referenceHint")}
                </p>
              </div>

              {/* Advanced settings are a collapsible section right under the
                  required field instead of a separate "Простой / Расширенный"
                  mode switch: description filled + this closed = simple mode,
                  opening it reveals every extra control below. */}
              <button
                type="button"
                onClick={() => setUiMode(advanced ? "simple" : "advanced")}
                aria-expanded={advanced}
                className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-border bg-background/40 px-3 py-2 text-left transition hover:bg-white/5"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-green/15 text-accent-green">
                  <SlidersHorizontal className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1 ds-h4">{t("banner.app.advanced")}</span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-muted-foreground transition ${
                    advanced ? "rotate-180" : ""
                  }`}
                />
              </button>

              {advanced && isEventLikePreset && (
                <div>
                  <label className="mb-2 block ds-h4">
                    {t("banner.app.eventOccasion")} <span className="text-muted-foreground">{t("banner.app.optionalParen")}</span>
                  </label>
                  <input
                    type="text"
                    value={eventText}
                    onChange={(e) => setEventText(e.target.value)}
                    className="w-full h-12 rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green"
                    placeholder={t("banner.app.phOccasion")}
                  />
                </div>
              )}

              {advanced && isSportPreset && (
                <div className="space-y-3 rounded-xl border border-border bg-background/40 p-3">
                  <p className="ds-h4">{t("banner.app.matchParams")}</p>
                  <div className="flex flex-col gap-4">
                    <div>
                      <label className="mb-2 block ds-label">{t("banner.app.sportType")}</label>
                      <select
                        value={sportType}
                        onChange={(e) => setSportType(e.target.value)}
                        className="w-full h-12 rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green"
                      >
                        <option value="">{t("banner.app.sportAuto")}</option>
                        <option value="football">{t("banner.app.sport.football")}</option>
                        <option value="basketball">{t("banner.app.sport.basketball")}</option>
                        <option value="tennis">{t("banner.app.sport.tennis")}</option>
                        <option value="boxing">{t("banner.app.sport.boxing")}</option>
                        <option value="mma">{t("banner.app.sport.mma")}</option>
                        <option value="hockey">{t("banner.app.sport.hockey")}</option>
                        <option value="baseball">{t("banner.app.sport.baseball")}</option>
                        <option value="american_football">{t("banner.app.sport.american_football")}</option>
                        <option value="esports">{t("banner.app.sport.esports")}</option>
                        <option value="f1">{t("banner.app.sport.f1")}</option>
                        <option value="rugby">{t("banner.app.sport.rugby")}</option>
                        <option value="cricket">{t("banner.app.sport.cricket")}</option>
                        <option value="badminton">{t("banner.app.sport.badminton")}</option>
                        <option value="volleyball">{t("banner.app.sport.volleyball")}</option>
                        <option value="other">{t("banner.app.sport.other")}</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-2 block ds-label">{t("banner.app.matchType")}</label>
                      <select
                        value={matchType}
                        onChange={(e) => setMatchType(e.target.value)}
                        className="w-full h-12 rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green"
                      >
                        <option value="auto">{t("banner.app.matchKind.auto")}</option>
                        <option value="national">{t("banner.app.matchKind.national")}</option>
                        <option value="clubs">{t("banner.app.matchKind.clubs")}</option>
                        <option value="individual">{t("banner.app.matchKind.individual")}</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                    <div>
                      <label className="mb-2 block ds-label">{t("banner.app.sideA")}</label>
                      <input
                        type="text"
                        value={sideAName}
                        onChange={(e) => setSideAName(e.target.value)}
                        placeholder={t("banner.app.phTeam")}
                        className="mb-2 w-full h-12 rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green"
                      />
                      <div className="w-full">
                        <SlotUpload
                          label={t("banner.app.logoFlagA")}
                          value={sideALogo}
                          onClear={() => setSideALogo("")}
                          onPick={() => sideALogoInputRef.current?.click()}
                          inputRef={sideALogoInputRef}
                          onFile={(f) => compressImageFile(f, setSideALogo, 256)}
                          aspect="fixed"
                        />
                      </div>
                    </div>
                    <span className="text-base font-bold text-muted-foreground">VS</span>
                    <div>
                      <label className="mb-2 block ds-label">{t("banner.app.sideB")}</label>
                      <input
                        type="text"
                        value={sideBName}
                        onChange={(e) => setSideBName(e.target.value)}
                        placeholder={t("banner.app.phTeam")}
                        className="mb-2 w-full h-12 rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green"
                      />
                      <div className="w-full">
                        <SlotUpload
                          label={t("banner.app.logoFlagB")}
                          value={sideBLogo}
                          onClear={() => setSideBLogo("")}
                          onPick={() => sideBLogoInputRef.current?.click()}
                          inputRef={sideBLogoInputRef}
                          onFile={(f) => compressImageFile(f, setSideBLogo, 256)}
                          aspect="fixed"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col gap-4">
                    <div>
                      <label className="mb-2 block ds-label">{t("banner.app.eventName")}</label>
                      <input
                        type="text"
                        value={eventName}
                        onChange={(e) => setEventName(e.target.value)}
                        placeholder="UFC 312, Champions League Final…"
                        className="w-full h-12 rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green"
                      />
                    </div>
                    <div>
                      <label className="mb-2 block ds-label">{t("banner.app.dateTime")}</label>
                      <input
                        type="text"
                        value={matchDatetime}
                        onChange={(e) => setMatchDatetime(e.target.value)}
                        placeholder="SAT OCT 17, 9:24 PM"
                        className="w-full h-12 rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green"
                      />
                    </div>
                    <div>
                      <label className="mb-2 block ds-label">{t("banner.app.location")}</label>
                      <input
                        type="text"
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        placeholder="Wembley, MSG, Camp Nou…"
                        className="w-full h-12 rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green"
                      />
                    </div>
                  </div>

                  <OptionalField
                    label={t("banner.app.bonusOdds")}
                    enabled={bonusEnabled}
                    onToggle={setBonusEnabled}
                    value={bonusText}
                    onChange={setBonusText}
                    placeholder={t("banner.app.phBonus")}
                    maxLength={60}
                    hint={t("banner.app.bonusHint")}
                  />

                  <div className="rounded-xl border border-border bg-background/40 p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="ds-h4">{t("banner.app.players")}</p>
                        <p className="mt-1 ds-caption leading-relaxed">
                          {t("banner.app.playersOff")}
                        </p>
                      </div>
                      <ToggleSwitch enabled={playersEnabled} onToggle={setPlayersEnabled} />
                    </div>
                    {playersEnabled && (
                      <div className="mt-5 space-y-5">
                        <div className="flex flex-col gap-5">
                          <div>
                            <label className="mb-2 block ds-label">{t("banner.app.sideAPlayers")}</label>
                            <input
                              type="text"
                              value={sideAPlayers}
                              onChange={(e) => setSideAPlayers(e.target.value)}
                              placeholder={t("banner.app.phPlayersA")}
                              className="w-full h-12 rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green"
                            />
                          </div>
                          <div>
                            <label className="mb-2 block ds-label">{t("banner.app.sideBPlayers")}</label>
                            <input
                              type="text"
                              value={sideBPlayers}
                              onChange={(e) => setSideBPlayers(e.target.value)}
                              placeholder={t("banner.app.phPlayersB")}
                              className="w-full h-12 rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green"
                            />
                          </div>
                        </div>
                        <div className="space-y-2 ds-caption leading-relaxed">
                          <p>{t("banner.app.playersEmptyHint")}</p>
                          <p>
                            💡 {t("banner.app.playersListHint")}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {advanced && (
                <>
              <div className="rounded-xl border border-border bg-background/40 p-3">
                <p className="mb-2 ds-h4">{t("banner.app.brand")}</p>
                <BrandLookup
                  className="mb-3"
                  onFound={(found: BrandLookupFound) => {
                    if (found.brandName) setBrandName(found.brandName);
                    setBrandLogo(found.logoDataUrl);
                    if (found.accentHex) {
                      setColorRoles((rs) =>
                        rs.map((r) => (r.id === "accent" ? { ...r, enabled: true, hex: found.accentHex } : r)),
                      );
                    }
                  }}
                />
                <div className="flex items-start gap-3">
                  <div className="shrink-0">
                    {brandLogo ? (
                      <div className="relative h-16 w-16">
                        <img
                          src={brandLogo}
                          alt="brand logo"
                          className="h-16 w-16 rounded-md border border-border logo-tile object-contain p-1"
                        />
                        <button
                          type="button"
                          onClick={() => setBrandLogo("")}
                          aria-label={t("banner.app.removeLogo")}
                          className="absolute -right-2 -top-2 rounded-full bg-foreground p-1 text-background hover:opacity-80 after:absolute after:-inset-2.5 after:content-['']"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => logoInputRef.current?.click()}
                        aria-label={t("banner.app.uploadLogo")}
                        className="flex h-16 w-16 flex-col items-center justify-center gap-0.5 rounded-md border border-dashed border-border ds-caption hover:border-foreground/40 hover:text-foreground/80"
                      >
                        <Upload size={16} />
                        {t("banner.app.logo")}
                      </button>
                    )}
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/*,.svg"
                      className="hidden"
                      onChange={(e) => onLogoFile(e.target.files?.[0] ?? null)}
                    />
                    <p className="mt-1 text-center ds-caption">{t("banner.app.optShort")}</p>
                  </div>
                  <div className="min-w-0 flex-1">
                    <input
                      type="text"
                      value={brandName}
                      onChange={(e) => setBrandName(e.target.value)}
                      data-tour="banner-brand"
                      placeholder={t("banner.app.phBrand")}
                      className="h-12 w-full rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green"
                    />
                    <p className="mt-2 ds-caption">
                      {t("banner.app.brandHint")}
                    </p>
                  </div>
                </div>
              </div>

              {/* Brand color roles — primary / secondary / accent, each toggled.
                  Sits with Бренд near the top; only enabled roles with a valid
                  hex influence the palette (disabled = no effect). */}
              <div className="rounded-xl border border-border bg-background/40 p-3">
                <p className="mb-1 ds-h4">{t("banner.app.brandColors")}</p>
                <p className="mb-3 ds-caption">
                  {t("banner.app.brandColorsHint")}
                </p>
                <div className="flex flex-col gap-2.5">
                  {colorRoles.map((r, i) => {
                    const valid = /^#[0-9a-fA-F]{6}$/.test(r.hex);
                    return (
                      <div key={r.id} className="flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium">{t(`banner.app.color.${r.id}`)}</span>
                          <ToggleSwitch
                            enabled={r.enabled}
                            onToggle={(v) => patchRole(i, { enabled: v })}
                          />
                        </div>
                        {r.enabled ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="color"
                              value={valid ? r.hex : "#000000"}
                              onChange={(e) => patchRole(i, { hex: e.target.value })}
                              aria-label={t("banner.app.pickColor", { role: t(`banner.app.color.${r.id}`) })}
                              className="h-11 w-12 shrink-0 cursor-pointer rounded-lg border border-border bg-elevated"
                            />
                            <input
                              type="text"
                              value={r.hex}
                              onChange={(e) => patchRole(i, { hex: e.target.value })}
                              placeholder="#RRGGBB"
                              maxLength={7}
                              className="h-11 flex-1 rounded-lg border border-border bg-elevated px-3 text-sm uppercase outline-none focus:border-accent-green"
                            />
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-border bg-background/40 p-3">
                <p className="mb-2 ds-h4">{t("banner.app.languages")}</p>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="h-12 w-full rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green"
                  aria-label={t("banner.app.creativeLang")}
                >
                  {LANGUAGES.map((l) => (
                    <option key={l.value} value={l.value}>
                      {l.value === "auto" ? t("banner.app.langAuto") : l.label}
                    </option>
                  ))}
                </select>
                <p className="mt-2 ds-caption">
                  {t("banner.app.creativeLangHint")}
                </p>
              </div>

              <div className="flex flex-col gap-4">
                <OptionalField
                  label={t("banner.app.bannerText")}
                  enabled={bannerTextEnabled}
                  onToggle={setBannerTextEnabled}
                  value={bannerText}
                  onChange={setBannerText}
                  placeholder={isEventLikePreset ? t("banner.app.phAiWill") : t("banner.app.phBannerText")}
                  maxLength={50}
                  hint={t("banner.app.bannerTextHint")}
                />
                <OptionalField
                  label={t("banner.app.buttonText")}
                  enabled={buttonTextEnabled}
                  onToggle={setButtonTextEnabled}
                  value={buttonText}
                  onChange={setButtonText}
                  placeholder={isEventLikePreset ? t("banner.app.phAiWill") : t("banner.app.phButtonText")}
                  maxLength={24}
                  hint={t("banner.app.buttonTextHint")}
                />
              </div>
                </>
              )}

              {advanced && (isEventLikePreset || isSportPreset) && (
                <OptionalField
                  label={t("banner.app.subheadline")}
                  enabled={subheadlineEnabled}
                  onToggle={setSubheadlineEnabled}
                  value={subheadline}
                  onChange={setSubheadline}
                  placeholder={t("banner.app.phSub")}
                  maxLength={120}
                  hint={t("banner.app.subHint")}
                />
              )}

              {advanced && !isSlotPreset && !isSportPreset && (
                <div className="flex flex-col gap-4">
                  <div className="rounded-xl border border-border bg-background/40 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="ds-h4">{t("banner.app.adTexts")}</p>
                        <p className="mt-0.5 ds-caption">{t("banner.app.adTextsHint")}</p>
                      </div>
                      <ToggleSwitch enabled={adTextsEnabled} onToggle={setAdTextsEnabled} />
                    </div>
                  </div>

                  <div className="rounded-xl border border-border bg-background/40 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="ds-h4">{t("banner.app.person")}</p>
                        <p className="mt-0.5 ds-caption">{t("banner.app.personHint")}</p>
                      </div>
                      <ToggleSwitch enabled={personEnabled} onToggle={setPersonEnabled} />
                    </div>
                    {personEnabled && (
                      <div className="mt-3 flex gap-2">
                        {(["female", "male"] as const).map((g) => (
                          <button
                            key={g}
                            type="button"
                            onClick={() => setPersonGender(g)}
                            className={`flex-1 rounded-md border px-3 py-1.5 text-sm font-medium transition ${
                              personGender === g
                                ? "border-accent-green bg-accent-green/10 text-accent-green"
                                : "border-border text-foreground/70 hover:bg-white/5"
                            }`}
                          >
                            {g === "female" ? t("banner.app.female") : t("banner.app.male")}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
              {/* Per-template custom fields (creature/setting, bonus %, prop,
                  win-callout, etc.) are intentionally NOT rendered here — the
                  user found them unwanted clutter below "Человек в кадре".
                  Each preset's `fields` still exist in PresetSidebar.tsx and
                  compileTemplateOptions() still applies their declared
                  DEFAULT values to the prompt (see the call below), so
                  generation quality/behaviour is unchanged — only the manual
                  per-template dropdowns/toggles are hidden. */}
              </>
              )}
            </div>
          </div>

          <div className={`shrink-0 border-t border-border bg-panel p-3 lg:hidden ${simpleMode ? "hidden" : ""}`}>
            <div className="mb-2">
              <VariantCount
                value={variantCount}
                onChange={pickVariantCount}
                disabled={status === "loading" || gen.isBusy}
              />
            </div>
            <button
              type="button"
              data-tour="banner-generate"
              onClick={onGenerate}
              disabled={
                !isGuest &&
                (status === "loading" ||
                  gen.isBusy ||
                  (!isSlotPreset && prompt.trim().length === 0))
              }
              className="min-h-12 w-full rounded-lg bg-accent-green px-8 text-base font-semibold text-on-accent transition hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {status === "loading"
                ? t("banner.app.generating")
                : `${imageUrl ? t("banner.app.regenerate") : t("banner.app.generate")} · ${estCredits}`}
            </button>
            {!isSlotPreset && prompt.trim().length === 0 &&
            status !== "loading" &&
            !gen.isBusy ? (
              <p className="mt-2 text-center text-xs text-muted-foreground">
                {t("banner.app.fillToGenerate", {
                  field: t(isSlotPreset ? "banner.app.fieldSlotName" : isSportPreset ? "banner.app.fieldMatch" : "banner.app.fieldDescription"),
                })}
              </p>
            ) : null}
          </div>
        </section>

        <div
          className={`flex min-w-0 flex-1 flex-col gap-6 overflow-y-auto max-lg:h-[calc(100dvh-4rem)] max-lg:flex-none max-lg:p-4 lg:h-full lg:flex-[4] ${
            mobileTab !== "result" ? "max-lg:hidden" : ""
          }`}
        >
          {simpleMode && auto ? (
            <SimpleBannerStatus
              auto={auto}
              busy={autoBusy || status === "loading" || gen.isBusy}
              from={autoTool}
              image={imageUrl}
              editCost={masterCredits}
              resizeReport={gen.tiles
                .filter((t) => resizeChecks[t.id])
                .map((t) => ({ size: `${t.size.w}×${t.size.h}`, issues: resizeChecks[t.id], checking: t.status === "running" || resizeCheckedSrc.current[t.id] !== t.dataUrl }))}
              onGateRun={(c) => void runAfterGate(c)}
              onGateEdit={() => {
                patchAuto({ phase: "error", error: t("banner.auto.fixTz") });
                setMobileTab("settings");
              }}
              onResume={resumeAuto}
              onOutcomeRetry={() => {
                const a = autoRef.current;
                const b = a?.job?.banners[a.bannerIndex];
                if (!a?.job || !a.check || !b) return;
                const reqs = a.job.requirements.filter((r) => r.kind !== "format" && (!b.requirementIds.length || b.requirementIds.includes(r.id)));
                regenerateWith(`ОБЯЗАТЕЛЬНО ИСПРАВИТЬ: ${fixesFor(a.check, reqs).join(" ")}`, "fixing");
              }}
              onOutcomeAccept={() => {
                patchAuto({ accepted: true });
                continueAfterBanner();
              }}
              onEdit={(t) => {
                patchAuto({ retried: false, check: undefined });
                regenerateWith(`ПРАВКА КЛИЕНТА (обязательно учесть): ${t}`, "generating");
              }}
              onMakeBanner={(i) => void makeAutoBanner(i)}
              onShowResult={(src) => {
                setZoomSrc(src);
                setZoomOpen(true);
              }}
            />
          ) : null}
          {status !== "loading" && gen.status !== "master_running" ? (
            <button
              type="button"
              onClick={() => setMobileTab("settings")}
              className="-mx-2 inline-flex min-h-11 w-fit items-center gap-1 rounded-lg px-2 text-sm text-muted-foreground transition hover:bg-white/5 hover:text-foreground lg:hidden"
            >
              <ArrowLeft className="h-4 w-4" />
              {t("banner.common.back")}
            </button>
          ) : null}

          {/* "Начать заново" — discards the current result and returns the
              editor to its empty starting state. Desktop only (both columns are
              visible side by side here, so this is a reset, not navigation);
              mobile uses the screen-header back above, which only switches tab.
              Hidden while the master is actively generating: the loader's own
              "Отменить" is the correct action then (mirrors the mobile back,
              which is also hidden during generation). */}
          {(hasBanner ||
            status !== "idle" ||
            gen.status === "master_running" ||
            gen.status === "batch_running") &&
          !(status === "loading" || gen.status === "master_running") ? (
            <button
              type="button"
              onClick={backToStart}
              className="flex w-fit items-center gap-1 text-xs text-muted-foreground transition hover:text-foreground max-lg:hidden"
            >
              <RefreshCw className="h-4 w-4" />
              {t("banner.app.restart")}
            </button>
          ) : null}

          {/* Flow steps — step 2 lights up once a banner exists. Kept compact
              (12px) so the two labels stay on one line; it's a progress
              indicator, not body content. */}
          <div className="flex items-center gap-3 text-xs">
            <div className="flex items-center gap-2">
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold ${
                  hasBanner ? "bg-muted text-muted-foreground" : "bg-accent-green text-on-accent"
                }`}
              >
                1
              </span>
              <span className={hasBanner ? "text-muted-foreground" : "font-medium text-foreground"}>
                {t("banner.app.stepGenerate")}
              </span>
            </div>
            <span className="h-px w-6 bg-border" />
            <div className="flex items-center gap-2">
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold ${
                  hasBanner
                    ? "bg-accent-green text-on-accent"
                    : "border border-border text-muted-foreground"
                }`}
              >
                2
              </span>
              <span className={hasBanner ? "font-medium text-foreground" : "text-muted-foreground"}>
                {t("banner.app.stepResizes")}
              </span>
            </div>
          </div>

          {/* Master-generate button. On mobile it lives only on the settings
              screen (single sticky CTA); here it's desktop-only to avoid a
              duplicate. In simple mode generation is started by «Создать». */}
          {simpleMode ? null : (
          <>
          <VariantCount
            value={variantCount}
            onChange={pickVariantCount}
            disabled={status === "loading" || gen.isBusy}
          />

          <button
            type="button"
            data-tour="banner-generate"
            onClick={() => void onGenerate()}
            disabled={
              !isGuest &&
              (status === "loading" ||
                gen.isBusy ||
                (!isSlotPreset && prompt.trim().length === 0))
            }
            className="w-full rounded-lg bg-accent-green px-8 py-3 text-base font-semibold text-on-accent transition hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50 max-lg:hidden lg:text-sm"
          >
            {status === "loading"
              ? t("banner.app.generating")
              : `${imageUrl ? t("banner.app.regenerate") : t("banner.app.generate")} · ${estCredits}`}
          </button>
          {!isSlotPreset && prompt.trim().length === 0 &&
          status !== "loading" &&
          !gen.isBusy ? (
            <p className="-mt-1 text-center text-xs text-muted-foreground max-lg:hidden">
              {t("banner.app.fillToGenerate", {
                field: t(isSlotPreset ? "banner.app.fieldSlotName" : isSportPreset ? "banner.app.fieldMatch" : "banner.app.fieldDescription"),
              })}
            </p>
          ) : null}
          </>
          )}

          {loadedCardId && loadedCardName ? (
            <div className="flex items-center justify-between gap-2 rounded-md border border-accent-green/40 bg-accent-green/5 px-3 py-2 text-xs">
              <span className="min-w-0">
                {t("banner.app.loadedFromHistory")} <span className="font-medium">{loadedCardName}</span>. {t("banner.app.resizesWillAdd")}
              </span>
              <button
                type="button"
                onClick={() => {
                  setLoadedCardId(null);
                  setLoadedCardName(null);
                  setLoadedFromPreset(null);
                  setLastPayload((prev) => (prev ? { ...prev, card_id: undefined } : prev));
                }}
                className="relative ml-2 shrink-0 text-muted-foreground transition after:absolute after:-inset-3 after:content-[''] hover:text-foreground"
                aria-label={t("banner.app.unlink")}
                title={t("banner.app.unlinkHint")}
              >
                ✕
              </button>
            </div>
          ) : null}

          {(() => {
            const rawUrl = DEV_PREVIEW_RESULT ? DEV_PREVIEW_IMAGE : gen.imageUrl;
            const lv0 = resizeMode === "layers" && layeredView?.forUrl === rawUrl ? layeredView : null;
            const lv = lv0?.single || gen.masterLayered ? null : lv0;
            const imageUrl = lv?.status === "done" && lv.src && !showOriginal ? lv.src : rawUrl;
            const lastPayload = DEV_PREVIEW_RESULT
              ? ({ preset_id: preset } as unknown as GeneratePayload)
              : gen.lastPayload;
            const isLoading =
              !DEV_PREVIEW_RESULT &&
              (status === "loading" || gen.status === "master_running") &&
              !imageUrl;
            const [rw, rh] = ratio.split(":").map(Number);
            const frameAspect = rw && rh ? `${rw} / ${rh}` : "1 / 1";
            // Placeholders (empty / loading) must fit the column so they never
            // trigger a scrollbar. Wrap them in a flex-1 box and drive the
            // aspect card by its limiting dimension (height for portrait, width
            // otherwise) so it scales down to "contain". The real result below
            // is left free to overflow → scroll when it's genuinely tall.
            const portrait = rh > rw;
            const fitStyle = { aspectRatio: frameAspect, ...(portrait ? { height: "100%" } : { width: "100%" }) };

            if (isLoading) {
              return (
                <div className="flex min-h-0 w-full flex-1 items-center justify-center">
                <div
                  className="relative flex max-h-full max-w-full items-center justify-center overflow-hidden rounded-2xl border border-border bg-muted"
                  style={fitStyle}
                >
                  <div className="absolute inset-0 animate-pulse bg-muted" />
                  <div className="relative flex flex-col items-center gap-3 px-6 text-center">
                    <Loader2 className="h-8 w-8 animate-spin text-accent-green" />
                    <GenerationSteps
                      seconds={genSeconds}
                      done={gen.variants.filter((v) => v.status === "done").length}
                      total={gen.variants.length || 1}
                      phase={gen.masterPhase}
                    />
                    <button
                      type="button"
                      onClick={cancelMaster}
                      className="mt-2 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-border px-4 py-2 text-sm text-muted-foreground transition hover:bg-white/5 hover:text-foreground max-sm:w-full"
                    >
                      <X className="h-4 w-4" />
                      {t("banner.common.cancel")}
                    </button>
                  </div>
                </div>
                </div>
              );
            }

            // Error — classified message with retry (or top-up) action.
            // gen.runMaster reports failures via gen.status/gen.errorMsg (fresh
            // at render), so check both the local status and the context status.
            if (status === "error" || gen.status === "error") {
              return (
                <GenerationErrorCard
                  message={errorMsg || gen.errorMsg}
                  onRetry={onGenerate}
                  onDismiss={reset}
                />
              );
            }

            if (imageUrl) {
              return (
                <div className="flex flex-col gap-6">
                  <VariantStrip
                    variants={gen.variants}
                    activeId={gen.activeVariantId}
                    onPick={gen.pickVariant}
                  />
                  {lv ? (
                    <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1.5">
                        {lv.status === "running" ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-accent-green" />
                            {t("banner.app.layering")}
                          </>
                        ) : lv.status === "error" ? (
                          <span className="text-destructive">{t("banner.app.layersLabel")}: {lv.error}</span>
                        ) : showOriginal ? (
                          t("banner.app.modelOriginal")
                        ) : (
                          `${t("banner.app.rebuiltByLayers")}${lv.note ? ` · ${lv.note}` : ""}`
                        )}
                      </span>
                      {lv.status === "done" ? (
                        <div className="flex overflow-hidden rounded-md border border-border">
                          {[
                            { on: false, label: t("banner.app.layersLabel") },
                            { on: true, label: t("banner.app.original") },
                          ].map((o) => (
                            <button
                              key={o.label}
                              type="button"
                              onClick={() => setShowOriginal(o.on)}
                              className={`px-2.5 py-1 transition ${showOriginal === o.on ? "bg-white/10 text-foreground" : "hover:bg-white/5"}`}
                            >
                              {o.label}
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                  <div
                    className="group relative w-full overflow-hidden rounded-2xl border border-border bg-card"
                    title={t("banner.app.clickToZoom")}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setZoomSrc(imageUrl);
                        setZoomOpen(true);
                      }}
                      className="flex w-full justify-center"
                    >
                      <img
                        src={imageUrl}
                        alt={t("banner.app.generatedAlt")}
                        className="max-h-[360px] w-auto max-w-full cursor-zoom-in object-contain transition group-hover:opacity-90"
                      />
                    </button>
                    <div className="absolute right-2 top-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          downloadAsJpg(imageUrl, `banner-${Date.now()}.jpg`);
                          toast.success(t("banner.app.downloaded"));
                        }}
                        aria-label={t("banner.app.download")}
                        title={t("banner.app.download")}
                        className="flex h-9 w-9 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur transition hover:bg-black/70 max-sm:h-11 max-sm:w-11"
                      >
                        <Download className="h-4 w-4" />
                      </button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            aria-label={t("banner.app.more")}
                            title={t("banner.app.more")}
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur transition hover:bg-black/70 max-sm:h-11 max-sm:w-11"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align="end"
                          sideOffset={8}
                          className="w-56 rounded-xl border-border bg-popover p-1.5 text-foreground"
                        >
                          <DropdownMenuItem
                            onClick={() => {
                              setZoomSrc(imageUrl);
                              setZoomOpen(true);
                            }}
                            className="gap-2.5 rounded-lg px-2.5 py-2 text-sm focus:bg-white/10 focus:text-foreground"
                          >
                            <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
                            {t("banner.app.open")}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={async () => {
                              if (!(await confirm({ title: t("banner.app.regenQ"), body: t("banner.app.willReplace"), confirmLabel: t("banner.app.regen") }))) return;
                              void onGenerate();
                            }}
                            className="gap-2.5 rounded-lg px-2.5 py-2 text-sm focus:bg-white/10 focus:text-foreground"
                          >
                            <RefreshCw className="h-4 w-4 text-muted-foreground" />
                            {t("banner.app.regen")}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator className="bg-border" />
                          <DropdownMenuItem
                            onClick={() => {
                              downloadAsJpg(imageUrl, `banner-${Date.now()}.jpg`);
                              toast.success(t("banner.app.downloaded"));
                            }}
                            className="gap-2.5 rounded-lg px-2.5 py-2 text-sm focus:bg-white/10 focus:text-foreground"
                          >
                            <Download className="h-4 w-4 text-muted-foreground" />
                            {t("banner.app.download")}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => setGifOpen(true)}
                            className="gap-2.5 rounded-lg px-2.5 py-2 text-sm focus:bg-white/10 focus:text-foreground"
                          >
                            <Sparkles className="h-4 w-4 text-muted-foreground" />
                            {t("banner.app.makeGif")}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator className="bg-border" />
                          <DropdownMenuItem
                            onClick={async () => {
                              if (!(await confirm({ title: t("banner.app.deleteQ"), body: t("banner.app.irreversible"), destructive: true, confirmLabel: t("banner.app.delete") }))) return;
                              gen.clear();
                              setStatus("idle");
                              // Also drop the history link so the "Загружено из
                              // истории" banner doesn't linger over an empty
                              // editor, pointing at a banner that's gone.
                              setLoadedCardId(null);
                              setLoadedCardName(null);
                              setLoadedFromPreset(null);
                              toast(t("banner.app.deleted"));
                            }}
                            className="gap-2.5 rounded-lg px-2.5 py-2 text-sm text-[color:var(--status-error)] focus:bg-[color:var(--status-error)]/10 focus:text-[color:var(--status-error)]"
                          >
                            <Trash2 className="h-4 w-4" />
                            {t("banner.app.delete")}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>

                  {/* Direct step: the resize picker's own secondary button
                      opens the modal in one click — no intermediate screen.
                      Keep it mounted across a master regeneration (when
                      lastPayload/imageUrl briefly go null but gen.isBusy is
                      true) so the user's format selection isn't discarded. */}
                  {lastPayload || hasBanner || gen.isBusy ? (
                    <ResizeBatchPanel
                      disabled={gen.isBusy}
                      masterRatio={lastMasterRatio}
                      onLaunch={onLaunchBatch}
                      tiles={gen.tiles}
                      batchStatus={gen.status}
                      onRegenerateTile={gen.regenerateTile}
                      tileIssues={simpleMode ? resizeChecks : undefined}
                      gifLayers={gen.gifLayers}
                      resizeMode={resizeMode}
                      onRemoveTile={gen.removeTile}
                      onCancel={gen.cancel}
                      leadingButton={
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              disabled={gen.isBusy}
                              className="flex items-center justify-center gap-2 rounded-lg bg-white px-5 py-2.5 text-sm font-semibold text-on-accent shadow-sm transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-50 max-lg:min-h-12 max-lg:flex-1 max-lg:text-base max-lg:shadow-[0_-8px_24px_rgba(0,0,0,0.5)]"
                            >
                              <LayoutTemplate className="h-4 w-4 text-on-accent/70" />
                              {t("banner.app.makeLanding")}
                              <span className="rounded-full bg-black/10 px-2 py-0.5 text-xs font-semibold text-on-accent">
                                {LANDING_FROM_BANNER_PRICE_CREDITS}
                              </span>
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="start"
                            sideOffset={8}
                            className="w-56 rounded-xl border-border bg-popover p-1.5 text-foreground"
                          >
                            {resizeMode === "layers" ? (
                              <>
                                <DropdownMenuItem
                                  onClick={makeLayeredLanding}
                                  disabled={landingBusy || layeredView?.status !== "done"}
                                  className="gap-2.5 rounded-lg px-2.5 py-2 text-sm focus:bg-white/10 focus:text-foreground"
                                >
                                  {landingBusy || layeredView?.status === "running" ? (
                                    <Loader2 className="h-4 w-4 animate-spin text-accent-green" />
                                  ) : (
                                    <LayoutTemplate className="h-4 w-4 text-accent-green" />
                                  )}
                                  <span className="flex flex-col">
                                    {t("banner.app.liveBanner")}
                                    <span className="text-xs text-muted-foreground">{t("banner.app.liveBannerHint")}</span>
                                  </span>
                                </DropdownMenuItem>
                                <div className="mx-2 my-1 h-px bg-border" />
                              </>
                            ) : null}
                            <div className="px-2.5 pb-1 pt-1 ds-caption text-muted-foreground">
                              {resizeMode === "layers" ? t("banner.app.orGameTemplate") : t("banner.app.pickTemplate")}
                            </div>
                            <DropdownMenuItem
                              onClick={() => makeLandingFromBanner("wheel")}
                              className="gap-2.5 rounded-lg px-2.5 py-2 text-sm focus:bg-white/10 focus:text-foreground"
                            >
                              <LayoutTemplate className="h-4 w-4 text-muted-foreground" />
                              {t("banner.app.wheel")}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => makeLandingFromBanner("slot")}
                              className="gap-2.5 rounded-lg px-2.5 py-2 text-sm focus:bg-white/10 focus:text-foreground"
                            >
                              <LayoutTemplate className="h-4 w-4 text-muted-foreground" />
                              {t("banner.app.slotMachine")}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => makeLandingFromBanner("crash")}
                              className="gap-2.5 rounded-lg px-2.5 py-2 text-sm focus:bg-white/10 focus:text-foreground"
                            >
                              <LayoutTemplate className="h-4 w-4 text-muted-foreground" />
                              {t("banner.app.crash")}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      }
                    />
                  ) : null}
                </div>
              );
            }

            return (
              <div className="flex min-h-0 w-full flex-1 items-center justify-center">
                <div
                  className="flex max-h-full max-w-full items-center justify-center rounded-2xl border border-dashed border-border bg-card p-6"
                  style={fitStyle}
                >
                <div className="flex max-w-xs flex-col items-center gap-6 text-center">
                  <ImageIcon className="h-20 w-20 text-brand-violet/35" strokeWidth={1.5} />
                  <div className="space-y-1">
                    <h2 className="ds-h4">{t("banner.app.emptyTitle")}</h2>
                    <p className="ds-caption">
                      {simpleMode
                        ? t("banner.app.emptySimple")
                        : t("banner.app.emptyAdvanced")}
                    </p>
                  </div>
                </div>
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {imageUrl ? <GifDialog open={gifOpen} onOpenChange={setGifOpen} src={imageUrl} buildLayers={gen.gifLayers} /> : null}

      {zoomOpen && zoomSrc && (
        <FullscreenImageModal src={zoomSrc} onClose={() => setZoomOpen(false)} />
      )}

      {/* Mobile bottom navigation — turns the three desktop columns into
          switchable panes. Hidden on lg where all three show side by side.
          Currently gated off via SHOW_MOBILE_TABBAR (kept for quick re-enable). */}
      {SHOW_MOBILE_TABBAR ? (
        <nav className="fixed inset-x-0 bottom-0 z-40 flex h-[4.25rem] items-stretch border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
          {(
            [
              { id: "templates", label: t("banner.app.tabTemplates"), Icon: LayoutGrid },
              { id: "settings", label: t("banner.app.tabSettings"), Icon: SlidersHorizontal },
              { id: "result", label: t("banner.app.tabResult"), Icon: Sparkles },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = mobileTab === id;
            const busyDot = id === "result" && (gen.isBusy || hasBanner);
            return (
              <button
                key={id}
                type="button"
                onClick={() => setMobileTab(id)}
                aria-current={active ? "page" : undefined}
                className={`relative flex flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium transition ${
                  active ? "text-accent-green" : "text-muted-foreground"
                }`}
              >
                <span className="relative">
                  <Icon className="h-5 w-5" />
                  {busyDot ? (
                    <span
                      className={`absolute -right-1.5 -top-1 h-2 w-2 rounded-full bg-accent-green ${
                        gen.isBusy ? "animate-pulse" : ""
                      }`}
                    />
                  ) : null}
                </span>
                {label}
              </button>
            );
          })}
        </nav>
      ) : null}
    </div>
  );
}

function OptionalField({
  label,
  enabled,
  onToggle,
  value,
  onChange,
  placeholder,
  maxLength,
  hint,
}: {
  label: string;
  enabled: boolean;
  onToggle: (v: boolean) => void;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  maxLength?: number;
  /** Caption shown under the field while it's enabled — clarifies that
   *  leaving it empty is fine, the AI will fill it in on its own. */
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-background/40 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="ds-h4">{label}</span>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          onClick={() => onToggle(!enabled)}
          className={`relative h-5 w-9 shrink-0 rounded-full transition-colors after:absolute after:left-1/2 after:top-1/2 after:h-11 after:w-11 after:-translate-x-1/2 after:-translate-y-1/2 after:content-[''] ${
            enabled ? "bg-accent-green" : "bg-white/15"
          }`}
        >
          <span
            className={`absolute left-0.5 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full transition-transform ${
              enabled ? "translate-x-4 bg-[color:var(--text-on-accent)]" : "translate-x-0 bg-white"
            }`}
          />
        </button>
      </div>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={!enabled}
        maxLength={maxLength}
        className="w-full h-12 rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green disabled:opacity-40"
        placeholder={placeholder}
      />
      {maxLength && enabled ? (
        <p
          className={`mt-1 text-right ds-micro ${
            value.length >= maxLength ? "text-[color:var(--status-error)]" : "text-muted-foreground"
          }`}
        >
          {value.length}/{maxLength}
        </p>
      ) : null}
      {hint && enabled ? <p className="mt-1.5 ds-caption">{hint}</p> : null}
    </div>
  );
}

function ToggleSwitch({ enabled, onToggle }: { enabled: boolean; onToggle: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      onClick={() => onToggle(!enabled)}
      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors after:absolute after:left-1/2 after:top-1/2 after:h-11 after:w-11 after:-translate-x-1/2 after:-translate-y-1/2 after:content-[''] ${
        enabled ? "bg-accent-green" : "bg-white/15"
      }`}
    >
      <span
        className={`absolute left-0.5 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full transition-transform ${
          enabled ? "translate-x-4 bg-[color:var(--text-on-accent)]" : "translate-x-0 bg-white"
        }`}
      />
    </button>
  );
}

function SlotUpload({
  label,
  value,
  onClear,
  onPick,
  inputRef,
  onFile,
  aspect,
}: {
  label: string;
  value: string;
  onClear: () => void;
  onPick: () => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onFile: (f: File | null) => void;
  aspect: "rect" | "square" | "fixed";
}) {
  const t = useT();
  const aspectClass =
    aspect === "rect" ? "aspect-video" : aspect === "fixed" ? "h-24" : "aspect-square";
  return (
    <div>
      <p className="mb-1.5 ds-label">{label}</p>
      {value ? (
        <div className="relative">
          <img
            src={value}
            alt={label}
            className={`${aspectClass} w-full rounded-md border border-border bg-black object-contain`}
          />
          <button
            type="button"
            onClick={onClear}
            aria-label={t("banner.app.delete")}
            className="absolute -right-2 -top-2 rounded-full bg-foreground p-1 text-background hover:opacity-80 after:absolute after:-inset-2.5 after:content-['']"
          >
            <X size={12} />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={onPick}
          className={`${aspectClass} flex w-full flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border ds-caption hover:border-foreground/40 hover:text-foreground/80`}
        >
          <Upload size={16} />
          {t("banner.app.upload")}
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/*,.svg"
        className="hidden"
        onChange={(e) => onFile(e.target.files?.[0] ?? null)}
      />
    </div>
  );
}
