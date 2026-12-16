"use client";

// Редактор сценарных плейблов («Сейф», «Колесо», «Скретч-карта»). Сцена —
// готовая хореография из public/playable; здесь задаются тексты, сумма,
// бренд, ссылка и сеть, а ИИ по желанию рисует фон и награду для попапа.
// Превью — тот же файл, что уйдёт в сеть, только без сетевых скриптов.
// Простой режим: ТЗ → движок ТЗ выбирает сцену, тексты, бренд, цвета и тему →
// сразу рисуется графика; продвинутый — ручные настройки, как было.
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  Download,
  ImageIcon,
  Maximize2,
  Minimize2,
  Monitor,
  Pipette,
  Plus,
  RefreshCw,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { translate, useT, useTx } from "@/lib/i18n";
import { sceneName } from "@/lib/i18n/labels";

import { SettingsSection } from "@/components/SettingsSection";
import { AssetRunPanel } from "@/components/landing/AssetRunPanel";
import { BuildingOverlay } from "@/components/landing/BuildingOverlay";
import { useConfirm } from "@/components/ui/confirm";
import { BrandLookup } from "@/components/BrandLookup";
import { useAuthGate } from "@/components/AuthGate";
import { useAssetRun, type AssetStep } from "@/lib/useAssetRun";
import { apiFetch } from "@/lib/api-client";
import { shrinkPng } from "@/lib/imageCompress";
import { prepareSprite, type FrameArt } from "@/lib/scenes/art";
import { mergeScenePatch, prepareScenePart, sceneAiStyle, scenePartRequest } from "@/lib/scenes/assets";
import { NETWORK_BY_ID, PLAYABLE_NETWORKS, type PlayableNetwork } from "@/lib/scenes/networks";
import { packageFor } from "@/lib/scenes/export";
import { browserLoader, buildScenePlayable, type SceneConfig, type SceneId, type SceneLoader } from "@/lib/scenes/build";
import { LandingExtrasPanel, LandingExtrasPreview } from "@/components/landing/LandingExtrasPanel";
import { defaultExtras, normalizeExtras, stripExtrasImages, type LandingExtras, type LandingLang } from "@/lib/landingKit";
import { promoFromScene, sceneLandingKind, wrapSceneLanding } from "@/lib/sceneLanding";
import { humanizeOffer } from "@/lib/offerText";
import { useExtrasAssets } from "@/components/landing/useExtrasAssets";
import { paletteFromHex, paletteFromImage, uiFromPalette, wheelFromPalette } from "@/lib/imagePalette";
import type { UiPalette, WheelPalette } from "@/lib/scenes/presets";
import { forgetProject, saveProject, sceneDraftKey } from "@/lib/projects";
import { useProjectAutosave } from "@/lib/useProjectAutosave";
import { useAuth } from "@/lib/auth-context";
import { fetchBalance } from "@/components/AppHeader";
import { ModeSwitch } from "@/components/simple/ModeSwitch";
import type { ToolMode } from "@/components/simple/useToolMode";
import { SimpleScenePanel, type SceneAutoState } from "@/components/playable/simple/SimpleScenePanel";
import { planFromJob, type PlayablePlan } from "@/components/playable/simple/scenePlan";
import {
  loadAutoSnapshot,
  needsReview,
  rememberLastTz,
  saveAutoSnapshot,
  tzImageByRole,
  understandTz,
  withClarifications,
  type TzRunInput,
  type TzUnderstood,
} from "@/lib/tz/client";
import { takeTzHandoff } from "@/lib/tz/handoff";
import type { TzJob } from "@/lib/tz/understand";
import {
  DEFAULT_WIN_INDEX,
  SCENE_LANGS,
  SCENES,
  sceneMeta,
  scenePartsFor,
  scenePreset,
  sceneStyle,
  type SceneLang,
  type ScenePart,
} from "@/lib/scenes/presets";

/** Базовые цвета сцены, пока нет ни фона, ни выбранного цвета. */
const BASE_LOOK = sceneStyle("ruby");

const INPUT = "h-11 w-full rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green";
const AREA = "w-full resize-y rounded-lg border border-border bg-elevated px-3 py-2 text-sm outline-none focus:border-accent-green";
const CHIP_ON = "border-accent-green bg-accent-green/10 text-accent-green";
const CHIP_OFF = "border-border text-foreground/70 hover:bg-white/5";

const draftKey = (scene: SceneId, mode: StudioMode = "playable") => sceneDraftKey(scene, mode === "landing");
/** Плейбл — файлы под рекламные сети; лендинг — страница: сцена первым экраном и блоки под ней. */
export type StudioMode = "playable" | "landing";

/** Файлы сцены одинаковы для всех сборок — грузим один раз за сессию. */
const cache = new Map<string, Promise<string>>();
const cachedLoader: SceneLoader = {
  text: (p) => {
    const key = `t:${p}`;
    if (!cache.has(key)) cache.set(key, browserLoader.text(p).catch((e) => { cache.delete(key); throw e; }));
    return cache.get(key)!;
  },
  base64: (p) => {
    const key = `b:${p}`;
    if (!cache.has(key)) cache.set(key, browserLoader.base64(p).catch((e) => { cache.delete(key); throw e; }));
    return cache.get(key)!;
  },
};

type Draft = {
  lang: SceneLang;
  text: Record<string, string>;
  amount: number;
  unit: string;
  legal: string;
  prizes: string[];
  winIndex: number;
  brandName: string;
  logo: string;
  clickUrl: string;
  /** Куда размещаем: по файлу на каждую площадку. */
  targets: PlayableNetwork[];
  /** Стиль сцены: промпт для всей ИИ-графики и палитра интерфейса. */
  style: string;
  /** Тема оформления — общая для всех деталей. */
  theme: string;
  /** Какие детали генерировать. */
  parts: Record<string, boolean>;
  bgImage: string;
  reward: string;
  /** Спрайты деталей по ключам из SCENE_PARTS; рама колеса — с радиусом. */
  art: Record<string, string | FrameArt>;
  /** Набор символов (6): [0] — выигрышный. */
  symbols: string[];
  /** Только у лендинга: язык, трекинг и блоки под сценой. */
  extras?: LandingExtras;
  /** Гамма интерфейса, выбранная пипеткой или палитрой; пусто — по картинке фона. */
  pickColor?: string;
  /** Посчитанные по фону цвета заголовков/плашек и секторов колеса. */
  uiAuto?: UiPalette;
  wheelAuto?: WheelPalette;
};

function freshDraft(scene: SceneId, lang: SceneLang, brandName: string, logo: string): Draft {
  const p = scenePreset(scene, lang);
  const meta = sceneMeta(scene);
  return {
    lang,
    text: p.text,
    amount: 500,
    unit: p.unit,
    legal: p.legal,
    prizes: p.prizes ?? [],
    winIndex: DEFAULT_WIN_INDEX,
    brandName,
    logo,
    clickUrl: "",
    targets: ["mraid"],
    style: "ruby",
    theme: meta.bgTheme,
    parts: {},
    bgImage: "",
    reward: "",
    art: {},
    symbols: [],
  };
}

function loadDraft(scene: SceneId, brandName: string, logo: string, mode: StudioMode): Draft {
  const base = freshDraft(scene, "ru", brandName, logo);
  try {
    const raw = localStorage.getItem(draftKey(scene, mode));
    if (!raw) return base;
    const d = JSON.parse(raw) as Partial<Draft>;
    return {
      ...base,
      ...d,
      text: { ...base.text, ...(d.text ?? {}) },
      parts: { ...base.parts, ...(d.parts ?? {}) },
      art: d.art ?? {},
      symbols: d.symbols ?? [],
      // Черновики до общего стиля хранили его как wheelStyle.
      style: d.style ?? (d as { wheelStyle?: string }).wheelStyle ?? base.style,
      // Черновики до мультивыбора хранили одну сеть в network.
      targets: (Array.isArray(d.targets) ? d.targets : [(d as { network?: PlayableNetwork }).network ?? "mraid"]).filter((t) =>
        NETWORK_BY_ID.has(t),
      ),
    };
  } catch {
    return base;
  }
}

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => (typeof r.result === "string" ? resolve(r.result) : reject(new Error("read")));
    r.onerror = () => reject(new Error("read"));
    r.readAsDataURL(file);
  });
}

const mb = (b: number) => translate("playable.studio.mb", { n: (b / 1024 / 1024).toFixed(2) });

export function SceneStudio({
  scene,
  brandName,
  brandLogo,
  hiddenOnMobile,
  onBack,
  mode = "playable",
  toolMode = "advanced",
  onToolMode,
  onPickScene,
}: {
  scene: SceneId;
  mode?: StudioMode;
  /** Простой / продвинутый режим (держит страница: в простом она прячет каталог). */
  toolMode?: ToolMode;
  onToolMode?: (m: ToolMode) => void;
  /** Автопилот выбрал сцену — переключить шаблон так же, как это делает каталог. */
  onPickScene?: (scene: SceneId) => void;
  /** Бренд из основного генератора — стартовое значение для нового черновика. */
  brandName: string;
  brandLogo: string;
  hiddenOnMobile: boolean;
  onBack: () => void;
}) {
  const meta = sceneMeta(scene);
  const t = useT();
  const tx = useTx();
  const name = sceneName(scene, meta.label);
  const netLabel = (id: PlayableNetwork) => tx(`playable.net.${id}.label`, NETWORK_BY_ID.get(id)!.label);
  const netText = (id: PlayableNetwork, f: "hint" | "rules") => tx(`playable.net.${id}.${f}`, NETWORK_BY_ID.get(id)![f]);
  const partText = (p: ScenePart, f: "label" | "hint") =>
    tx(`playable.part.${scene}.${p.id}.${f}`, tx(`playable.part.common.${p.id}.${f}`, p[f]));
  const fieldLabel = (key: string, fallback: string) =>
    tx(`playable.field.${scene}.${key}`, tx(`playable.field.common.${key}`, fallback));
  const landing = mode === "landing";
  const kind = sceneLandingKind(scene);
  const confirm = useConfirm();
  const { isGuest, openGate } = useAuthGate();
  const { user } = useAuth();
  /** После скачивания — в «Мои проекты» (если таблица проектов уже есть). */
  const saveToHistory = () =>
    void saveProject({
      kind: mode === "landing" ? "landing-scene" : "playable",
      scene,
      name: d.brandName.trim() ? `${meta.label} — ${d.brandName.trim()}` : meta.label,
      uid: user?.id,
    }).then((r) => {
      if (r === "saved") toast.success(t("playable.toast.saved"));
    });

  const [d, setD] = useState<Draft>(() => freshDraft(scene, "ru", brandName, brandLogo));
  const [restored, setRestored] = useState(false);
  const [open, setOpen] = useState({ art: true, text: false, prize: false, brand: false, net: true });
  const [html, setHtml] = useState("");
  /** Вес HTML под каждую выбранную площадку. */
  const [sizes, setSizes] = useState<Partial<Record<PlayableNetwork, number>>>({});
  const [buildErr, setBuildErr] = useState("");
  const [hasEyeDropper, setHasEyeDropper] = useState(false);
  useEffect(() => setHasEyeDropper(typeof window !== "undefined" && "EyeDropper" in window), []);
  const pickFromScreen = async () => {
    try {
      const Ctor = (window as unknown as { EyeDropper: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper;
      const { sRGBHex } = await new Ctor().open();
      if (/^#[0-9a-f]{6}$/i.test(sRGBHex)) set("pickColor", sRGBHex);
    } catch {
      /* закрыли пипетку — ничего не меняем */
    }
  };
  // Фон сменился (сгенерирован, загружен, восстановлен) — цвета интерфейса подстраиваются под него.
  useEffect(() => {
    if (!d.bgImage) return;
    let alive = true;
    void paletteFromImage(d.bgImage)
      .then((p) => {
        if (alive) setD((prev) => (prev.bgImage === d.bgImage ? { ...prev, uiAuto: uiFromPalette(p), wheelAuto: wheelFromPalette(p) } : prev));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [d.bgImage]);
  /** Лендинг: вся страница для «На весь экран» и вес выгрузки. */
  const [pageHtml, setPageHtml] = useState("");
  const [pageSize, setPageSize] = useState(0);
  const [replay, setReplay] = useState(0);
  /** Как смотреть превью: телефон (9:16) или десктоп (16:9, сцена по центру на размытом фоне). */
  const [view, setView] = useState<"mobile" | "desktop">("mobile");
  const [fullscreen, setFullscreen] = useState(false);
  const fsRef = useRef<HTMLDivElement>(null);

  // На весь экран: нативный fullscreen, если браузер даст, иначе — оверлей на
  // всё окно. Esc и выход из нативного режима закрывают оба.
  useEffect(() => {
    if (!fullscreen) return;
    fsRef.current?.requestFullscreen?.().catch(() => {});
    const onFsChange = () => {
      if (!document.fullscreenElement) setFullscreen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFullscreen(false);
    };
    document.addEventListener("fullscreenchange", onFsChange);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      document.removeEventListener("keydown", onKey);
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    };
  }, [fullscreen]);
  const logoInput = useRef<HTMLInputElement>(null);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));
  const setText = (k: string, v: string) => setD((p) => ({ ...p, text: { ...p.text, [k]: v } }));
  const toggle = (k: keyof typeof open) => setOpen((p) => ({ ...p, [k]: !p[k] }));

  // Черновик — свой у каждой сцены.
  useEffect(() => {
    setD(loadDraft(scene, brandName, brandLogo, mode));
    setRestored(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene]);
  useEffect(() => {
    if (!restored) return;
    const id = window.setTimeout(() => {
      try {
        localStorage.setItem(draftKey(scene, mode), JSON.stringify(d));
      } catch {
        // Квота: картинки — самое тяжёлое, без них черновик всё равно полезен.
        try {
          localStorage.setItem(
            draftKey(scene, mode),
            JSON.stringify({ ...d, bgImage: "", reward: "", logo: "", art: {}, symbols: [], extras: d.extras ? stripExtrasImages(d.extras) : undefined }),
          );
        } catch {
          /* хранилище недоступно — работаем без черновика */
        }
      }
    }, 500);
    return () => window.clearTimeout(id);
  }, [d, restored, scene, mode]);

  /** Блоки лендинга; язык — как у сцены, если он есть среди языков лендинга. */
  const extras: LandingExtras = d.extras
    ? normalizeExtras(d.extras, kind)
    : defaultExtras((["ru", "uk", "en", "es"].includes(d.lang) ? d.lang : "ru") as LandingLang, kind);
  const setExtras = (x: LandingExtras) => setD((p) => ({ ...p, extras: x }));
  // Гамма: выбранная пипеткой — главнее; иначе — по картинке фона; без фона — базовые цвета сцены.
  const picked = d.pickColor ? paletteFromHex(d.pickColor) : null;
  const uiColors = picked ? uiFromPalette(picked) : (d.bgImage && d.uiAuto) || BASE_LOOK.ui;
  const wheelColors = picked ? wheelFromPalette(picked) : (d.bgImage && d.wheelAuto) || BASE_LOOK.palette;
  const accent = uiColors.accent;

  const config = (): SceneConfig => {
    const loc = SCENE_LANGS.find((l) => l.id === d.lang) ?? SCENE_LANGS[0];
    const prizes = d.prizes.map((p) => p.trim()).filter(Boolean);
    return {
      scene,
      text: d.text,
      amount: Number(d.amount) || 0,
      unit: d.unit,
      locale: loc.locale,
      clickUrl: d.clickUrl.trim(),
      legal: d.legal,
      brandName: d.brandName.trim(),
      logo: d.logo,
      bgImage: d.bgImage || undefined,
      reward: d.reward || undefined,
      art: d.art,
      symbols: d.symbols,
      palette: wheelColors,
      ui: uiColors,
      prizes,
      winIndex: Math.min(d.winIndex, Math.max(0, prizes.length - 1)),
      lang: d.lang,
    };
  };

  /** Лендинг в промо-раскладке: сцена в рамке — без своего лого, заголовка и юр. строки. */
  const landingCfg = (cfg: SceneConfig): SceneConfig => ({ ...cfg, embed: extras.look.sceneHero !== "full" });
  /** Первый экран промо: заголовок — заголовок сцены, оффер — первая карточка бонусов (или выигрыш сцены). */
  const landingPromo = (cfg: SceneConfig) =>
    promoFromScene(cfg, {
      headline: (cfg.text.title ?? "").replace(/\n/g, " ") || meta.label,
      offer: humanizeOffer(extras.bonuses.on && extras.bonuses.items[0]?.title.trim() ? extras.bonuses.items[0].title : `${cfg.amount} ${cfg.unit}`.trim(), d.lang),
      cta: cfg.text.cta ?? "",
      game: meta.label,
    });

  // Превью и вес выгрузки пересобираются после паузы в наборе.
  useEffect(() => {
    if (!restored) return;
    let alive = true;
    const id = window.setTimeout(async () => {
      try {
        const cfg = config();
        const preview = await buildScenePlayable(landing ? landingCfg(cfg) : cfg, { network: "web", preview: true, load: cachedLoader });
        if (landing) {
          // Для сети «web» сборка превью и выгрузки совпадает (сетевых скриптов нет) — одна на правку.
          const page = wrapSceneLanding(preview, { extras, accent, ctaUrl: cfg.clickUrl, kind, title: d.brandName || meta.label, promo: landingPromo(cfg) });
          if (!alive) return;
          setHtml(preview);
          setPageHtml(page);
          setPageSize(new Blob([page]).size);
          setBuildErr("");
          return;
        }
        const real = await Promise.all(
          d.targets.map(async (t) => [t, new Blob([await buildScenePlayable(cfg, { network: t, preview: false, load: cachedLoader })]).size] as const),
        );
        if (!alive) return;
        setHtml(preview);
        setSizes(Object.fromEntries(real));
        setBuildErr("");
      } catch (e) {
        if (alive) setBuildErr(e instanceof Error ? e.message : t("playable.toast.buildFail"));
      }
    }, 350);
    return () => {
      alive = false;
      window.clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, restored, scene, mode]);

  const changeLang = async (lang: SceneLang) => {
    if (lang === d.lang) return;
    const p = scenePreset(scene, d.lang);
    const edited =
      Object.keys(p.text).some((k) => (d.text[k] ?? "") !== p.text[k]) ||
      d.unit !== p.unit ||
      d.legal !== p.legal ||
      (scene === "wheel" && d.prizes.join("|") !== (p.prizes ?? []).join("|"));
    if (edited) {
      const ok = await confirm({
        title: t("playable.toast.langTitle"),
        body: t("playable.toast.langBody"),
        confirmLabel: t("playable.toast.langConfirm"),
      });
      if (!ok) return;
    }
    const n = scenePreset(scene, lang);
    setD((prev) => ({ ...prev, lang, text: n.text, unit: n.unit, legal: n.legal, prizes: n.prizes ?? prev.prizes }));
  };

  const resetScene = async () => {
    const ok = await confirm({
      title: t("playable.toast.resetTitle", { name }),
      body: t("playable.toast.resetBody"),
      confirmLabel: t("playable.toast.reset"),
      destructive: true,
    });
    if (!ok) return;
    setD((p) => ({ ...freshDraft(scene, p.lang, p.brandName, p.logo), clickUrl: p.clickUrl, targets: p.targets }));
    forgetProject(draftKey(scene, mode));
  };

  const pickLogo = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error(t("playable.toast.needImage"));
    if (file.size > 8 * 1024 * 1024) return toast.error(t("playable.toast.fileTooBig"));
    try {
      set("logo", await shrinkPng(await readFile(file), 560));
    } catch {
      toast.error(t("playable.toast.readFail"));
    }
  };

  // ---- ИИ-графика: генерация через серверную очередь или своя картинка
  const parts = scenePartsFor(scene);
  const partById = (id: string) => parts.find((p) => p.id === id);

  /** Довести картинку детали до сцены: обрезка, ужатие, у рамы — радиус. */
  const applyPart = async (part: ScenePart, dataUrl: string) => {
    const patch = await prepareScenePart(part, dataUrl);
    setD((p) => mergeScenePatch(p, patch));
  };
  // Лендинг на сцене: картинки блоков (бонусы, обложки игр) — в той же сборке и по теме сцены.
  const extrasAssets = useExtrasAssets({ value: extras, onChange: setExtras, kind, theme: d.theme.trim() || meta.bgTheme });
  const applyAsset = async (key: string, dataUrl: string) => {
    if (key.startsWith("x-")) {
      await extrasAssets.apply(key.slice(2), dataUrl);
      return;
    }
    const part = partById(key);
    if (part) await applyPart(part, dataUrl);
  };
  const assetRun = useAssetRun({ resumeKey: "dw_jobs_scene", apply: applyAsset });
  // Сгенерировали картинку — проект сразу в «Мои проекты», не дожидаясь скачивания.
  useProjectAutosave({
    uid: restored ? user?.id : null,
    art: [d.bgImage, d.art],
    save: () =>
      saveProject({
        kind: mode === "landing" ? "landing-scene" : "playable",
        scene,
        name: d.brandName.trim() ? `${meta.label} — ${d.brandName.trim()}` : meta.label,
        uid: user?.id,
      }),
  });

  /** Ошибка уходит наверх: панель сборки покажет причину по-человечески (фильтр, кредиты, таймаут). */
  const runInTab = (route: string, body: Record<string, unknown>, key: string) => async () => {
    const res = await apiFetch(route, { method: "POST", json: body });
    const data = (await res.json().catch(() => ({}))) as { imageUrl?: string; error?: string; detail?: string };
    if (!res.ok || !data.imageUrl) throw new Error([data.error, data.detail].filter(Boolean).join(" — ") || t("playable.toast.genFail"));
    await applyAsset(key, data.imageUrl);
    return true;
  };

  /**
   * Стиль для ИИ — только из темы (нет темы — из обстановки самой сцены), без
   * готовых палитр: пресеты перекрашивали любую тему в своё золото или неон.
   */
  const style = sceneAiStyle(d.theme.trim() || meta.bgTheme);
  const partImages = (part: ScenePart): string[] => {
    if (part.kind === "symbols") return d.symbols;
    if (part.id === "bg") return d.bgImage ? [d.bgImage] : [];
    if (part.id === "reward") return d.reward ? [d.reward] : [];
    const v = d.art[part.id];
    const src = typeof v === "string" ? v : v?.src;
    return src ? [src] : [];
  };
  const clearPart = (part: ScenePart) =>
    setD((p) => {
      if (part.kind === "symbols") return { ...p, symbols: [] };
      if (part.id === "bg") return { ...p, bgImage: "" };
      if (part.id === "reward") return { ...p, reward: "" };
      const art = { ...p.art };
      delete art[part.id];
      return { ...p, art };
    });

  /** Шаг генерации детали: символы — одной сеткой, остальное — своим роутом. */
  const stepFor = (part: ScenePart): AssetStep => {
    const req = scenePartRequest(part, style, d.theme);
    return { id: part.id, label: partText(part, "label"), credits: req.credits, run: runInTab(req.route, req.body, part.id), server: { route: req.route, body: req.body } };
  };
  const included = (part: ScenePart) => d.parts[part.id] !== false;
  const assetSteps = (): AssetStep[] => [
    ...parts.filter(included).map(stepFor),
    // У лендинга — ещё и блоки под сценой; парящих объектов у сцены нет.
    ...(landing ? extrasAssets.allSteps({ floaters: false }).map((st) => ({ ...st, id: `x-${st.id}` })) : []),
  ];
  const assetCredits = assetSteps().reduce((sum, st) => sum + st.credits, 0);
  const startAssets = () => {
    if (isGuest) return openGate();
    const steps = assetSteps();
    if (!steps.length) return toast.error(t("playable.toast.pickPart"));
    void assetRun.start(steps);
  };
  const generateOne = (part: ScenePart) => {
    if (isGuest) return openGate();
    if (assetRun.running) return toast(t("playable.toast.waitGen"));
    void assetRun.start([stepFor(part)]);
  };

  // ---- Простой режим: ТЗ → движок ТЗ → (план и цена) → сцена, тексты, бренд, цвета → ИИ-графика
  const simple = toolMode === "simple";
  const snapTool = landing ? "landingScene" : "playable";
  const [auto, setAuto] = useState<SceneAutoState | null>(null);
  const autoRef = useRef<SceneAutoState | null>(null);
  const patchAuto = (p: Partial<SceneAutoState>) => {
    const next = autoRef.current ? { ...autoRef.current, ...p } : null;
    autoRef.current = next;
    setAuto(next);
  };
  const startAuto = (s: SceneAutoState | null) => {
    autoRef.current = s;
    setAuto(s);
  };
  const pushLog = (line: string) => patchAuto({ log: [...(autoRef.current?.log ?? []), line].slice(-30) });
  const autoBusy = !!auto && (auto.phase === "reading" || auto.phase === "planning" || auto.phase === "art");
  /** Решение ждёт, пока студия переключится на выбранную сцену и подхватит её черновик. */
  const [pendingPlan, setPendingPlan] = useState<{
    plan: PlayablePlan;
    job: TzJob;
    logo: string;
    offer: string;
    sub: string;
    /** Правка: графику и бренд не трогаем, меняем тексты/тему; redraw — какие детали перерисовать (null — все). */
    keep?: { redraw: string[] | null | false };
  } | null>(null);
  /** Черновик разложен — графику запускаем, когда тема уже в нём (шаги берут её из черновика). */
  const [autoArt, setAutoArt] = useState<{ scene: SceneId; theme: string; only?: string[] | null } | null>(null);

  /** Графика сцены по каталогу: сколько стоит каждая сцена. */
  const sceneCredits = (id: SceneId) => scenePartsFor(id).reduce((sum, p) => sum + scenePartRequest(p, "", "").credits, 0);
  const blocksCredits = landing ? extrasAssets.allSteps({ floaters: false }).reduce((sum, st) => sum + st.credits, 0) : 0;
  const artCost = (id: SceneId) => sceneCredits(id) + blocksCredits;

  /** Понятое ТЗ + план → бренд-лого готовим заранее, сцену переключаем, раскладка — в эффекте ниже. */
  const decide = async (u: TzUnderstood, plan: PlayablePlan, decided?: Record<string, unknown>) => {
    patchAuto({ phase: "planning", u, plan, error: undefined, interrupted: false });
    pushLog(t("playable.log.pickGame", { name: sceneName(plan.scene, sceneMeta(plan.scene).label) }) + (plan.why ? ` — ${plan.why}` : ""));
    const logoSrc = tzImageByRole(u, "brand");
    if (logoSrc) pushLog(t("playable.log.logoFromTz"));
    const logo = logoSrc ? await shrinkPng(logoSrc, 560).catch(() => "") : "";
    const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
    setPendingPlan({ plan, job: u.job, logo, offer: str(decided?.offer) || u.job.offer, sub: str(decided?.sub) });
    // Всегда: замыкание могло застать старую сцену (передача приходит после того, как страница выбрала свою).
    onPickScene?.(plan.scene);
  };

  /** План готов: дорогой запуск или вопросы по ТЗ — сначала показываем план и цену. */
  const proceed = (u: TzUnderstood, plan: PlayablePlan, gate: boolean) => {
    const a = autoRef.current;
    const cost = a?.art ? artCost(plan.scene) : 0;
    if (gate && needsReview(u, cost)) return patchAuto({ phase: "review", u, plan, cost });
    return decide(u, plan, a?.decided);
  };

  type RunOpts = { clar?: string; decided?: Record<string, unknown>; fromHub?: boolean; gate?: boolean };
  const runAuto = async (input: TzRunInput, o: RunOpts = {}) => {
    if (isGuest) return openGate();
    if (assetRun.running) return toast(t("playable.toast.waitGen"));
    if (!o.clar && !o.fromHub) void rememberLastTz(input, snapTool, landing ? "Лендинг на сцене" : "Плейбл");
    startAuto({ phase: "reading", art: input.options.art !== false, input, clar: o.clar, decided: o.decided, fromHub: o.fromHub, log: [] });
    try {
      const u = await understandTz(withClarifications(input, o.clar ?? ""), "playable", [], pushLog);
      await proceed(u, planFromJob(u.job, o.decided), o.gate ?? !o.clar);
    } catch (e) {
      patchAuto({ phase: "error", error: e instanceof Error ? e.message : t("playable.toast.tzFail") });
    }
  };

  /** План в воротах → «Запускаем»: с ответами — понимаем ТЗ заново (уже без ворот), без — сразу раскладываем. */
  const runFromGate = (clar: string) => {
    const a = autoRef.current;
    if (!a?.u || !a.plan) return;
    if (clar && a.input) {
      const all = [a.clar, clar].filter(Boolean).join("\n");
      return void runAuto(a.input, { clar: all, decided: a.decided, fromHub: a.fromHub, gate: false });
    }
    void decide(a.u, a.plan, a.decided).catch((e) => patchAuto({ phase: "error", error: e instanceof Error ? e.message : t("playable.toast.applyFail") }));
  };

  /** Повтор после ошибки или перезагрузки — с того места, где остановились. */
  const retryAuto = () => {
    const a = autoRef.current;
    if (!a) return;
    if (a.applied && a.plan) {
      if (isGuest) return openGate();
      patchAuto({ phase: "art", error: undefined, interrupted: false });
      return setAutoArt({ scene, theme: d.theme });
    }
    if (a.u && a.plan) return void decide(a.u, a.plan, a.decided);
    if (a.input) void runAuto(a.input, { clar: a.clar, decided: a.decided, fromHub: a.fromHub });
  };

  // Детали сцены, о которых говорит правка («фон темнее» → фон); пусто — все.
  const partsInText = (text: string) => {
    const t = text.toLowerCase();
    return parts
      .filter((p) => {
        const w = p.label.toLowerCase().split(/\s+/)[0];
        return w.length >= 3 && t.includes(w.slice(0, Math.max(3, w.length - 2)));
      })
      .map((p) => p.id);
  };

  /** Правка словами: движок ТЗ пересобирает план с правкой; меняются только тексты и/или затронутая графика. */
  const runEdit = async (text: string) => {
    const a = autoRef.current;
    if (!a?.u || !a.plan) return;
    if (isGuest) return openGate();
    if (assetRun.running) return toast(t("playable.toast.waitGen"));
    const prev = a.plan;
    patchAuto({ phase: "planning", error: undefined, log: [...(a.log ?? []), t("playable.log.edit", { text })].slice(-30) });
    try {
      let u = a.u;
      let plan: PlayablePlan;
      let clar = a.clar;
      if (a.input) {
        const note =
          `ПРАВКА ПОСЛЕ РЕЗУЛЬТАТА: ${text}\n` +
          `Сейчас: сцена ${prev.scene}, заголовок «${prev.headline.replace(/\n/g, " ")}», кнопка «${prev.cta}», тема графики: ${prev.theme}. ` +
          "Сохрани всё, чего правка не касается; игру меняй, только если правка прямо об этом просит.";
        clar = [a.clar, note].filter(Boolean).join("\n");
        u = await understandTz(withClarifications(a.input, clar), "playable", [], pushLog);
        plan = planFromJob(u.job);
      } else plan = { ...prev, theme: `${prev.theme}. ${text}`.slice(0, 300) };
      patchAuto({ u, clar });
      if (plan.scene !== prev.scene) {
        pushLog(t("playable.log.switchGame", { name: sceneName(plan.scene, sceneMeta(plan.scene).label) }));
        return await decide(u, plan, a.decided);
      }
      const hit = partsInText(text);
      let redraw: string[] | null | false = false;
      if (plan.theme !== prev.theme) redraw = hit.length ? hit : null;
      else if (hit.length) {
        // Тема та же, но правка про конкретную деталь — дописываем правку к теме и рисуем только её.
        plan = { ...plan, theme: `${plan.theme}. ${text}`.slice(0, 300) };
        redraw = hit;
      }
      patchAuto({ plan });
      setPendingPlan({ plan, job: u.job, logo: "", offer: "", sub: "", keep: { redraw: a.art ? redraw : false } });
    } catch (e) {
      patchAuto({ phase: "error", error: e instanceof Error ? e.message : t("playable.toast.editFail") });
    }
  };

  // При открытии: передача из другого инструмента (лендинг-хаб, кампания) —
  // едем без повторного разбора, через план и цену; иначе — снимок прошлого
  // запуска (переживает перезагрузку). Ref: в StrictMode эффект идёт дважды,
  // а передача забирается один раз.
  const handoffTaken = useRef(false);
  const snapLoaded = useRef(false);
  useEffect(() => {
    if (handoffTaken.current) return;
    handoffTaken.current = true;
    void (async () => {
      const h = await takeTzHandoff(landing ? "scene" : "playable");
      if (h) {
        snapLoaded.current = true;
        onToolMode?.("simple");
        startAuto({ phase: "reading", art: h.input?.options?.art !== false, input: h.input, decided: h.decided, fromHub: true, log: [t("playable.log.tzKnown")] });
        await proceed(h.understood, planFromJob(h.understood.job, h.decided), true);
        return;
      }
      const snap = await loadAutoSnapshot<SceneAutoState>(snapTool);
      snapLoaded.current = true;
      if (!snap || autoRef.current) return;
      if (snap.phase === "art") startAuto({ ...snap, resumed: true });
      else if (snap.phase === "reading" || snap.phase === "planning")
        startAuto({ ...snap, phase: "error", error: t("playable.toast.interrupted"), interrupted: true });
      else startAuto(snap);
    })().catch((e) => patchAuto({ phase: "error", error: e instanceof Error ? e.message : t("playable.toast.applyFail") }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Снимок автопилота — после каждого шага (null — «Новое ТЗ», снимок стираем).
  useEffect(() => {
    if (!snapLoaded.current) return;
    const id = window.setTimeout(() => void saveAutoSnapshot(snapTool, auto), 400);
    return () => window.clearTimeout(id);
  }, [auto, snapTool]);

  // После перезагрузки посреди графики: серверная сборка подхватывается сама
  // (useAssetRun) — ждём её; не подхватилась за 5 с — «Прервано», повтор.
  const seenResumed = useRef(false);
  useEffect(() => {
    if (auto?.phase !== "art" || !auto.resumed) return;
    if (assetRun.running) {
      seenResumed.current = true;
      return;
    }
    if (seenResumed.current) {
      seenResumed.current = false;
      patchAuto({ phase: "done", resumed: false });
      return;
    }
    const id = window.setTimeout(() => {
      if (!seenResumed.current) patchAuto({ phase: "error", error: t("playable.toast.interrupted"), interrupted: true, resumed: false });
    }, 5000);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto?.phase, auto?.resumed, assetRun.running]);

  // Сцена выбрана и её черновик загружен (эффект черновика объявлен выше и идёт
  // раньше) → раскладываем решение: новое — поверх чистого черновика сцены,
  // правка — поверх текущего (графика и бренд остаются).
  useEffect(() => {
    if (!pendingPlan || pendingPlan.plan.scene !== scene || !restored) return;
    const { plan, job, logo, offer, sub, keep } = pendingPlan;
    setPendingPlan(null);
    const art = autoRef.current?.art ?? true;
    const iso = (plan.language || job.language).slice(0, 2).toLowerCase();
    // Готовых наборов четыре; на другом языке все тексты пишет план, а числа — по-английски.
    const lang = (SCENE_LANGS.some((l) => l.id === iso) ? iso : "en") as SceneLang;
    const theme = plan.theme || meta.bgTheme;
    if (keep) {
      pushLog(t("playable.log.editTexts"));
      setD((prev) => ({
        ...prev,
        text: { ...prev.text, ...plan.texts },
        amount: plan.amount || prev.amount,
        unit: plan.unit || prev.unit,
        legal: plan.legal || prev.legal,
        prizes: plan.prizes.length ? plan.prizes : prev.prizes,
        winIndex: plan.prizes.length ? plan.winPrize : prev.winIndex,
        theme,
      }));
      if (keep.redraw !== false) {
        patchAuto({ phase: "art", applied: true });
        setAutoArt({ scene, theme, only: keep.redraw });
      } else patchAuto({ phase: "done", applied: true });
      return;
    }
    pushLog(t("playable.log.applyBrand"));
    // Цвет бренда — главнее; без него и без графики — палитра стиля, иначе гамма по нарисованному фону.
    const color = job.brand.colors[0] ?? (art ? undefined : job.style.palette[0]);
    const rawSite = job.brand.site.trim();
    const site = /^https?:\/\//i.test(rawSite) ? rawSite : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(rawSite) ? `https://${rawSite}` : "";
    setD((prev) => {
      const base = freshDraft(scene, lang, job.brand.name.slice(0, 32) || prev.brandName, logo || prev.logo);
      let extras: LandingExtras | undefined;
      if (landing) {
        const x = defaultExtras(lang as LandingLang, kind);
        extras = {
          ...x,
          legal: plan.legal || x.legal,
          // Первая карточка бонусов — оффер из ТЗ: она же оффер первого экрана промо.
          bonuses: offer
            ? { ...x.bonuses, items: x.bonuses.items.map((it, i) => (i === 0 ? { ...it, title: humanizeOffer(offer, lang).slice(0, 60), text: sub.slice(0, 120) || it.text } : it)) }
            : x.bonuses,
        };
      }
      return {
        ...base,
        text: { ...base.text, ...plan.texts },
        amount: plan.amount || base.amount,
        unit: plan.unit || base.unit,
        legal: plan.legal || base.legal,
        prizes: plan.prizes.length ? plan.prizes : base.prizes,
        winIndex: plan.prizes.length ? plan.winPrize : base.winIndex,
        clickUrl: site || prev.clickUrl,
        targets: plan.networks.length ? plan.networks : prev.targets.length ? prev.targets : base.targets,
        theme,
        pickColor: color,
        extras,
      };
    });
    if (art) {
      patchAuto({ phase: "art", applied: true });
      setAutoArt({ scene, theme });
    } else patchAuto({ phase: "done", applied: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPlan, scene, restored]);

  // Тема легла в черновик → шаги графики собираются уже по ней; баланс — до старта.
  useEffect(() => {
    if (!autoArt || autoArt.scene !== scene || d.theme !== autoArt.theme) return;
    const only = autoArt.only;
    setAutoArt(null);
    const steps = assetSteps().filter((st) => !only || only.includes(st.id));
    const credits = steps.reduce((sum, st) => sum + st.credits, 0);
    void (async () => {
      if (isGuest) {
        openGate();
        return patchAuto({ phase: "error", error: t("playable.toast.needLogin") });
      }
      if (assetRun.running) return patchAuto({ phase: "error", error: t("playable.toast.artBusy") });
      if (!steps.length) return patchAuto({ phase: "done" });
      const balance = await fetchBalance();
      if (balance !== null && balance < credits) {
        return patchAuto({
          phase: "error",
          error: t("playable.toast.notEnough", { need: credits, balance }),
        });
      }
      pushLog(t("playable.log.drawArt", { n: steps.length, credits }));
      try {
        await assetRun.start(steps);
        patchAuto({ phase: "done" });
      } catch (e) {
        patchAuto({ phase: "error", error: e instanceof Error ? e.message : t("playable.toast.artFail") });
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoArt, scene, d.theme]);

  /** Живой ход графики — строками под шагом «Рисую…». */
  const artLog =
    auto?.phase === "art"
      ? assetRun.steps.map((st) =>
          st.status === "done" ? t("playable.log.artDone", { label: st.label }) : st.status === "running" ? t("playable.log.artRunning", { label: st.label }) : st.status === "error" ? t("playable.log.artErr", { label: st.label }) : t("playable.log.artQueued", { label: st.label }),
        )
      : [];

  /** Смета до разбора: сцена ещё не выбрана — вилка по каталогу сцен. */
  const artRange = useMemo(() => {
    const c = SCENES.map((s) => scenePartsFor(s.id).reduce((sum, p) => sum + scenePartRequest(p, "", "").credits, 0));
    return [Math.min(...c), Math.max(...c)] as const;
  }, []);
  const simpleEstimate =
    t("playable.estimate.base", { range: artRange[0] === artRange[1] ? artRange[0] : `${artRange[0]}–${artRange[1]}` }) +
    (landing && blocksCredits ? t("playable.estimate.blocks", { n: blocksCredits }) : ".") +
    t("playable.estimate.end");
  /** Своя картинка вместо ИИ: для символов — до шести файлов. */
  const uploadPart = async (part: ScenePart, files: FileList | null) => {
    const list = Array.from(files ?? []).filter((file) => file.type.startsWith("image/") && file.size <= 8 * 1024 * 1024);
    if (!list.length) return toast.error(t("playable.toast.needImage8"));
    try {
      if (part.kind === "symbols") {
        const symbols = await Promise.all(list.slice(0, 6).map(async (file) => prepareSprite(await readFile(file), 256, true)));
        setD((p) => ({ ...p, symbols }));
      } else {
        await applyPart(part, await readFile(list[0]));
      }
    } catch {
      toast.error(t("playable.toast.readFail"));
    }
  };

  // ---- выгрузка: по файлу на каждую выбранную площадку
  const needsUrl = d.targets.some((t) => NETWORK_BY_ID.get(t)?.needsUrl);
  const toggleTarget = (t: PlayableNetwork) =>
    setD((p) => ({
      ...p,
      // Порядок — как в списке площадок, чтобы файлы скачивались предсказуемо.
      targets: p.targets.includes(t)
        ? p.targets.filter((x) => x !== t)
        : PLAYABLE_NETWORKS.map((n) => n.id).filter((id) => id === t || p.targets.includes(id)),
    }));
  const [downloading, setDownloading] = useState(false);

  const downloadLanding = async () => {
    if (!d.clickUrl.trim()) {
      setOpen((p) => ({ ...p, net: true }));
      return toast.error(t("playable.toast.needUrlLanding"));
    }
    setDownloading(true);
    try {
      const cfg = config();
      const page = wrapSceneLanding(await buildScenePlayable(landingCfg(cfg), { network: "web", preview: false, load: cachedLoader }), {
        extras, accent, ctaUrl: cfg.clickUrl, kind, title: d.brandName || meta.label, promo: landingPromo(cfg),
      });
      const url = URL.createObjectURL(new Blob([page], { type: "text/html" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `landing-${scene}.html`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast.success(t("playable.toast.landingDone"));
      saveToHistory();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("playable.toast.landingFail"));
    } finally {
      setDownloading(false);
    }
  };

  const download = async () => {
    if (landing) return downloadLanding();
    if (!d.targets.length) {
      setOpen((p) => ({ ...p, net: true }));
      return toast.error(t("playable.toast.pickTargets"));
    }
    if (needsUrl && !d.clickUrl.trim()) {
      setOpen((p) => ({ ...p, net: true }));
      const names = d.targets.filter((t) => NETWORK_BY_ID.get(t)?.needsUrl).map((id) => netLabel(id));
      return toast.error(t("playable.toast.needUrlFor", { names: names.join(", ") }));
    }
    setDownloading(true);
    try {
      const cfg = config();
      const base = `playable-${scene}`;
      const files = [];
      for (const t of d.targets) {
        const file = await buildScenePlayable(cfg, { network: t, preview: false, load: cachedLoader });
        files.push(await packageFor(t, file, base, meta.label));
      }
      // Браузер может один раз спросить разрешение на несколько загрузок — поэтому с паузой.
      for (const p of files) {
        const url = URL.createObjectURL(p.blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = p.filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        await new Promise((r) => setTimeout(r, 350));
      }
      const over = files.filter((p) => p.bytes > p.limit || /не примет|требует/.test(p.note ?? ""));
      over.forEach((p) => toast.warning(t("playable.toast.overWarn", { net: netLabel(p.network), size: mb(p.bytes), note: p.note ?? t("playable.toast.overLimit", { limit: mb(p.limit) }) })));
      files.filter((p) => p.note && !over.includes(p)).forEach((p) => toast(`${netLabel(p.network)}: ${p.note}`));
      toast.success(files.length === 1 ? t("playable.toast.fileFor", { name: netLabel(files[0].network) }) : t("playable.toast.filesN", { n: files.length }));
      saveToHistory();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("playable.toast.playableFail"));
    } finally {
      setDownloading(false);
    }
  };

  const prizesOk = scene !== "wheel" || d.prizes.filter((p) => p.trim()).length >= 4;
  const textDone = useMemo(() => meta.fields.every((f) => (d.text[f.key] ?? "").trim()), [meta, d.text]);

  return (
    <div className={`flex min-w-0 flex-col gap-4 max-lg:p-0 lg:contents ${hiddenOnMobile ? "max-lg:hidden" : ""}`}>
      <section className="flex min-w-0 flex-1 flex-col overflow-hidden border-border bg-panel lg:h-full lg:flex-[4] lg:rounded-2xl lg:border">
        <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
          <button
            type="button"
            onClick={onBack}
            className={`inline-flex min-h-11 items-center gap-1 rounded-lg px-1 text-sm text-muted-foreground transition hover:text-foreground lg:hidden ${simple ? "hidden" : ""}`}
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="ds-h4">
              {name} <span className="ml-1 rounded-full bg-accent-green/15 px-2 py-0.5 align-middle text-[11px] font-semibold text-accent-green">{t("playable.studio.premium")}</span>
            </h2>
            <p className="ds-caption">{tx(`playable.sceneDesc.${scene}`, meta.description)}</p>
          </div>
          <button
            type="button"
            onClick={() => void resetScene()}
            title={t("playable.studio.resetTitle")}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-border text-muted-foreground transition hover:bg-white/5 hover:text-foreground"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          <div className="flex flex-col gap-3">
            {onToolMode ? <ModeSwitch mode={toolMode} onChange={onToolMode} className={simple ? "mb-2" : ""} /> : null}
            {simple ? (
              <SimpleScenePanel
                tool={snapTool}
                auto={auto}
                busy={autoBusy || assetRun.running}
                landing={landing}
                estimate={simpleEstimate}
                log={[...(auto?.log ?? []), ...artLog]}
                onRun={(i) => void runAuto(i)}
                onGateRun={runFromGate}
                onReset={() => startAuto(null)}
                onRetry={retryAuto}
                onEdit={(t) => void runEdit(t)}
                editCost={t("playable.studio.editCost", { n: assetCredits })}
                onCancelArt={assetRun.cancel}
                nextImage={d.bgImage}
                clickUrl={d.clickUrl}
                onClickUrl={(v) => set("clickUrl", v)}
                urlRequired={landing || needsUrl}
                artPanel={
                  // Только когда что-то не вышло: повтор по деталям; обычный ход — в журнале шагов.
                  !assetRun.running && (assetRun.notEnough || assetRun.steps.some((st) => st.status === "error")) ? (
                    <AssetRunPanel
                      title={t("playable.studio.fixArt")}
                      plan={assetSteps()}
                      steps={assetRun.steps}
                      running={assetRun.running}
                      notEnough={assetRun.notEnough}
                      credits={assetCredits}
                      onStart={startAssets}
                      onCancel={assetRun.cancel}
                    />
                  ) : null
                }
              />
            ) : (
            <>
            <SettingsSection
              title={t("playable.studio.aiArt")}
              icon={<Sparkles className="h-4 w-4 text-accent-green" />}
              done={parts.some((p) => partImages(p).length > 0)}
              open={open.art}
              onToggle={() => toggle("art")}
            >
              <p className="mb-3 ds-caption">
                {t("playable.studio.aiArtIntro")}
              </p>
              <label className="mb-1.5 block ds-caption">{t("playable.studio.gamma")}</label>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => set("pickColor", undefined)}
                  aria-pressed={!d.pickColor}
                  title={t("playable.studio.autoTitle")}
                  className={`flex h-10 items-center gap-2 rounded-lg border px-2.5 text-sm transition ${!d.pickColor ? CHIP_ON : CHIP_OFF}`}
                >
                  <span className="flex shrink-0 -space-x-1">
                    {[d.uiAuto?.g2 ?? BASE_LOOK.ui.g2, d.uiAuto?.accent ?? BASE_LOOK.ui.accent, d.uiAuto?.g4 ?? BASE_LOOK.ui.g4].map((c, i) => (
                      <span key={i} className="h-4 w-4 rounded-full ring-2 ring-[var(--bg-panel,#111)]" style={{ background: c }} />
                    ))}
                  </span>
                  {t("playable.studio.autoBg")}
                </button>
                {hasEyeDropper ? (
                  <button
                    type="button"
                    onClick={() => void pickFromScreen()}
                    title={t("playable.studio.pipetteTitle")}
                    className={`flex h-10 items-center gap-1.5 rounded-lg border px-2.5 text-sm transition ${CHIP_OFF}`}
                  >
                    <Pipette className="h-4 w-4" /> {t("playable.studio.pipette")}
                  </button>
                ) : null}
                <label
                  title={t("playable.studio.pickColorTitle")}
                  className={`relative flex h-10 cursor-pointer items-center gap-2 rounded-lg border px-2.5 text-sm transition ${d.pickColor ? CHIP_ON : CHIP_OFF}`}
                >
                  <span className="h-5 w-5 rounded-full ring-1 ring-white/30" style={{ background: d.pickColor ?? accent }} />
                  {d.pickColor ? d.pickColor.toUpperCase() : t("playable.studio.ownColor")}
                  <input
                    type="color"
                    value={d.pickColor ?? accent}
                    onChange={(e) => set("pickColor", e.target.value)}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </label>
              </div>
              <p className="mb-3 mt-1.5 ds-caption">{t("playable.studio.gammaNote")}</p>
              <label className="mb-1.5 block ds-caption">{t("playable.studio.themeLabel")}</label>
              <textarea
                rows={2}
                value={d.theme}
                maxLength={300}
                onChange={(e) => set("theme", e.target.value)}
                className={AREA}
                placeholder={t("playable.studio.themePlaceholder")}
              />
              <div className="mt-3 flex flex-col gap-2">
                {parts.map((p) => (
                  <PartRow
                    key={p.id}
                    label={partText(p, "label")}
                    hint={partText(p, "hint")}
                    images={partImages(p)}
                    multiple={p.kind === "symbols"}
                    checked={included(p)}
                    busy={assetRun.running}
                    onCheck={(v) => set("parts", { ...d.parts, [p.id]: v })}
                    onGenerate={() => generateOne(p)}
                    onUpload={(files) => void uploadPart(p, files)}
                    onClear={() => clearPart(p)}
                  />
                ))}
              </div>
              <div className="mt-3">
                <AssetRunPanel
                  title={t("playable.studio.allArt")}
                  plan={assetSteps()}
                  steps={assetRun.steps}
                  running={assetRun.running}
                  notEnough={assetRun.notEnough}
                  credits={assetCredits}
                  onStart={startAssets}
                  onCancel={assetRun.cancel}
                />
              </div>
            </SettingsSection>

            <div>
              <label className="mb-2 block ds-label">{t("playable.studio.lang")}</label>
              <div className="grid grid-cols-2 gap-2">
                {SCENE_LANGS.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => void changeLang(l.id)}
                    aria-pressed={d.lang === l.id}
                    className={`rounded-lg border px-2 py-2 text-sm transition ${d.lang === l.id ? CHIP_ON : CHIP_OFF}`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </div>

            <SettingsSection title={t("playable.studio.texts")} done={textDone} open={open.text} onToggle={() => toggle("text")}>
              <div className="flex flex-col gap-3">
                {meta.fields.map((f) => (
                  <div key={f.key}>
                    <label className="mb-1.5 block ds-caption">{fieldLabel(f.key, f.label)}</label>
                    {f.multiline ? (
                      <textarea
                        rows={2}
                        value={d.text[f.key] ?? ""}
                        maxLength={80}
                        onChange={(e) => setText(f.key, e.target.value)}
                        className={AREA}
                      />
                    ) : (
                      <input
                        value={d.text[f.key] ?? ""}
                        maxLength={48}
                        onChange={(e) => setText(f.key, e.target.value)}
                        className={INPUT}
                      />
                    )}
                  </div>
                ))}
                <p className="ds-caption">{t("playable.studio.textsNote")}</p>
              </div>
            </SettingsSection>

            <SettingsSection
              title={scene === "wheel" ? t("playable.studio.prizeWheel") : t("playable.studio.prize")}
              done={d.amount > 0 && prizesOk}
              open={open.prize}
              onToggle={() => toggle("prize")}
            >
              <div className="grid grid-cols-[1fr_1.4fr] gap-2">
                <div>
                  <label className="mb-1.5 block ds-caption">{t("playable.studio.amount")}</label>
                  <input
                    type="number"
                    min={0}
                    value={d.amount}
                    onChange={(e) => set("amount", Math.max(0, Number(e.target.value) || 0))}
                    className={INPUT}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block ds-caption">{t("playable.studio.unit")}</label>
                  <input value={d.unit} maxLength={24} onChange={(e) => set("unit", e.target.value)} className={INPUT} />
                </div>
              </div>
              <p className="mt-1.5 ds-caption">{t("playable.studio.amountNote")}</p>

              {scene === "wheel" ? (
                <div className="mt-4">
                  <label className="mb-1.5 block ds-caption">{t("playable.studio.sectors")}</label>
                  <div className="flex flex-col gap-1.5">
                    {d.prizes.map((p, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="winIndex"
                          checked={d.winIndex === i}
                          onChange={() => set("winIndex", i)}
                          aria-label={t("playable.studio.winSector", { n: i + 1 })}
                          className="h-4 w-4 accent-[var(--accent-green)]"
                        />
                        <input
                          value={p}
                          maxLength={12}
                          onChange={(e) => set("prizes", d.prizes.map((x, j) => (j === i ? e.target.value : x)))}
                          className={`${INPUT} h-10`}
                        />
                        <button
                          type="button"
                          disabled={d.prizes.length <= 4}
                          onClick={() => {
                            const next = d.prizes.filter((_, j) => j !== i);
                            setD((prev) => ({
                              ...prev,
                              prizes: next,
                              winIndex: prev.winIndex === i ? 0 : prev.winIndex > i ? prev.winIndex - 1 : prev.winIndex,
                            }));
                          }}
                          aria-label={t("playable.studio.removeSector")}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-white/5 hover:text-foreground disabled:opacity-30"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                  {d.prizes.length < 12 ? (
                    <button
                      type="button"
                      onClick={() => set("prizes", [...d.prizes, ""])}
                      className="mt-2 inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm text-accent-green transition hover:bg-white/5"
                    >
                      <Plus className="h-4 w-4" /> {t("playable.studio.addSector")}
                    </button>
                  ) : null}
                  <p className="mt-1 ds-caption">{t("playable.studio.sectorsNote")}</p>
                </div>
              ) : null}
            </SettingsSection>

            <SettingsSection title={t("playable.studio.brand")} done={!!(d.logo || d.brandName.trim())} open={open.brand} onToggle={() => toggle("brand")}>
              {/* Найти по сайту: лого и название; фирменный цвет — гаммой (как пипетка). */}
              <BrandLookup
                className="mb-3"
                onFound={(f) =>
                  setD((p) => ({ ...p, brandName: f.brandName || p.brandName, logo: f.logoDataUrl, ...(/^#[0-9a-f]{6}$/i.test(f.accentHex) ? { pickColor: f.accentHex } : {}) }))
                }
              />
              <label className="mb-1.5 block ds-caption">{t("playable.studio.brandName")}</label>
              <input value={d.brandName} maxLength={32} onChange={(e) => set("brandName", e.target.value)} className={INPUT} />
              <div className="mt-3 flex items-center gap-3">
                {d.logo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={d.logo} alt="" className="h-12 max-w-[160px] rounded-md bg-black/40 object-contain p-1" />
                ) : null}
                <button
                  type="button"
                  onClick={() => logoInput.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm transition hover:bg-white/5"
                >
                  <Upload className="h-4 w-4" /> {d.logo ? t("playable.studio.replaceLogo") : t("playable.studio.uploadLogo")}
                </button>
                {d.logo ? (
                  <button
                    type="button"
                    onClick={() => set("logo", "")}
                    aria-label={t("playable.studio.removeLogo")}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-white/5 hover:text-foreground"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                ) : null}
                <input
                  ref={logoInput}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    void pickLogo(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </div>
              <label className="mb-1.5 mt-4 block ds-caption">{t("playable.studio.legal")}</label>
              <textarea rows={2} value={d.legal} maxLength={240} onChange={(e) => set("legal", e.target.value)} className={AREA} />
            </SettingsSection>

            {landing ? (
              <>
                <SettingsSection title={t("playable.studio.clickUrl")} required done={!!d.clickUrl.trim()} open={open.net} onToggle={() => toggle("net")}>
                  <input
                    type="url"
                    value={d.clickUrl}
                    onChange={(e) => set("clickUrl", e.target.value)}
                    className={INPUT}
                    placeholder={t("playable.studio.landingUrlPlaceholder")}
                  />
                  <p className="mt-1.5 ds-caption">{t("playable.studio.landingUrlNote")}</p>
                </SettingsSection>
                <LandingExtrasPanel value={extras} onChange={setExtras} kind={kind} mechanic={`scene_${scene}`} theme={d.theme.trim() || meta.bgTheme} hideFirstScreen />
              </>
            ) : (
            <SettingsSection
              title={t("playable.studio.targets")}
              required
              done={d.targets.length > 0 && (!needsUrl || !!d.clickUrl.trim())}
              open={open.net}
              onToggle={() => toggle("net")}
            >
              <p className="mb-2 ds-caption">{t("playable.studio.targetsNote")}</p>
              <div className="grid grid-cols-2 gap-2">
                {PLAYABLE_NETWORKS.map((n) => {
                  const on = d.targets.includes(n.id);
                  return (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => toggleTarget(n.id)}
                      aria-pressed={on}
                      className={`relative rounded-lg border px-3 py-2.5 text-left text-sm transition ${on ? CHIP_ON : CHIP_OFF}`}
                    >
                      <span className="flex items-center gap-1.5 font-medium">
                        <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${on ? "border-accent-green bg-accent-green text-on-accent" : "border-border"}`}>
                          {on ? <Check className="h-3 w-3" /> : null}
                        </span>
                        {netLabel(n.id)}
                      </span>
                      <span className="mt-0.5 block ds-caption">{netText(n.id, "hint")}</span>
                    </button>
                  );
                })}
              </div>
              {d.targets.length ? (
                <ul className="mt-2 flex flex-col gap-1">
                  {d.targets.map((t) => (
                    <li key={t} className="ds-caption">
                      <span className="font-medium text-foreground/80">{netLabel(t)}:</span> {netText(t, "rules")}
                    </li>
                  ))}
                </ul>
              ) : null}
              <label className="mb-1.5 mt-3 block ds-caption">{t("playable.studio.clickUrl")}{needsUrl ? " *" : ""}</label>
              <input
                type="url"
                value={d.clickUrl}
                onChange={(e) => set("clickUrl", e.target.value)}
                className={INPUT}
                placeholder={t("playable.studio.playableUrlPlaceholder")}
              />
              <p className="mt-1.5 ds-caption">
                {needsUrl
                  ? t("playable.studio.urlNoteNeeds")
                  : t("playable.studio.urlNoteNo")}
              </p>
            </SettingsSection>
            )}
            </>
            )}
          </div>
        </div>
      </section>

      <div className="flex min-w-0 flex-1 flex-col gap-4 max-lg:order-first max-lg:p-4 lg:h-full lg:flex-[4] lg:overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <ViewToggle view={view} onChange={setView} />
          <button
            type="button"
            onClick={() => setFullscreen(true)}
            disabled={!html}
            title={t("playable.studio.fullscreenTitle")}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-sm text-muted-foreground transition hover:bg-white/5 hover:text-foreground disabled:opacity-40 max-sm:h-11 max-sm:w-11 max-sm:px-0"
          >
            <Maximize2 className="h-4 w-4" />
            <span className="max-sm:hidden">{t("playable.studio.fullscreen")}</span>
          </button>
        </div>

        <div className="relative flex shrink-0 justify-center overflow-hidden rounded-2xl border border-border bg-card p-3">
          {assetRun.running ? <BuildingOverlay steps={assetRun.steps} /> : null}
          <div
            className="overflow-hidden rounded-2xl border-[6px] border-[#1c2417] bg-black shadow-xl transition-[width]"
            style={{ width: view === "mobile" ? 300 : 640, maxWidth: "100%" }}
          >
            {html ? (
              <iframe
                key={`${scene}-${replay}-${html.length}`}
                srcDoc={html}
                title={t("playable.studio.iframeTitle", { name })}
                sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
                className="block w-full bg-black"
                style={{ aspectRatio: view === "mobile" ? "9 / 16" : "16 / 9", border: 0 }}
              />
            ) : (
              <div
                className="flex items-center justify-center bg-black text-sm text-white/50"
                style={{ aspectRatio: view === "mobile" ? "9 / 16" : "16 / 9" }}
              >
                {buildErr || t("playable.studio.building")}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => void download()}
            disabled={downloading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent-green px-4 py-2.5 text-sm font-semibold text-on-accent transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            <Download className="h-4 w-4" />
            {downloading
              ? t("playable.studio.downloading")
              : landing
                ? t("playable.studio.downloadLanding")
                : d.targets.length === 1
                ? t("playable.studio.downloadFor", { name: netLabel(d.targets[0]) })
                : t("playable.studio.downloadFiles", { n: d.targets.length })}
          </button>
          <button
            type="button"
            onClick={() => setReplay((n) => n + 1)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-4 py-2.5 text-sm transition hover:bg-white/5"
          >
            <RefreshCw className="h-4 w-4" /> {t("playable.studio.replay")}
          </button>
        </div>
        {buildErr ? <p className="text-center ds-caption text-[color:var(--status-error)]">{buildErr}</p> : null}
        <div className="flex flex-col items-center gap-0.5">
          {landing && pageSize ? <p className="text-center ds-caption">{t("playable.studio.landingSize", { size: mb(pageSize) })}</p> : null}
          {!landing && d.targets.map((nid) => {
            const n = NETWORK_BY_ID.get(nid)!;
            const b = sizes[nid] ?? 0;
            const over = b > n.limit;
            return (
              <p key={nid} className={`text-center ds-caption ${over && nid !== "meta" ? "text-amber-400" : ""}`}>
                {netLabel(nid)}: {mb(b)}
                {Number.isFinite(n.limit) ? t("playable.studio.sizeOf", { size: mb(n.limit) }) : ""}
                {over ? (nid === "meta" ? t("playable.studio.metaZip") : t("playable.studio.overLimit")) : ""}
              </p>
            );
          })}
        </div>
        <p className="text-center ds-caption">
          {landing
            ? t("playable.studio.previewLanding")
            : t("playable.studio.previewPlayable")}
        </p>
        {landing ? (
          <div className="shrink-0">
            <LandingExtrasPreview extras={extras} accent={accent} dark kind={kind} />
          </div>
        ) : null}
      </div>

      {fullscreen && html ? (
        <div
          ref={fsRef}
          role="dialog"
          aria-modal="true"
          aria-label={t("playable.studio.fsTitle", { name })}
          className="fixed inset-0 z-[90] flex flex-col bg-[var(--bg-void)]"
        >
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <span className="truncate text-sm font-medium text-white/80">{t("playable.studio.fsHeader", { name })}</span>
            <div className="flex items-center gap-2">
              <ViewToggle view={view} onChange={setView} />
              <button
                type="button"
                onClick={() => setReplay((n) => n + 1)}
                title={t("playable.studio.replay")}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-white transition hover:bg-white/10"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setFullscreen(false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-white transition hover:bg-white/10"
              >
                <Minimize2 className="h-4 w-4" />
                <span className="max-sm:hidden">{t("playable.studio.collapse")}</span>
                <span className="ml-1 hidden text-xs text-white/60 sm:inline">Esc</span>
              </button>
            </div>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center px-4 pb-4">
            {/* Сцена сама вписывается в любой размер — iframe просто занимает место:
                телефон — столбиком 9:16 во всю высоту, десктоп — всё окно. */}
            <iframe
              key={`fs-${scene}-${replay}-${(landing ? pageHtml : html).length}`}
              srcDoc={landing ? pageHtml || html : html}
              title={t("playable.studio.fsTitle", { name })}
              sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
              className="block rounded-2xl bg-black shadow-2xl ring-1 ring-white/10"
              style={
                view === "mobile"
                  ? { height: "100%", aspectRatio: "9 / 16", maxWidth: "100%", border: 0 }
                  : { width: "100%", height: "100%", border: 0 }
              }
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ViewToggle({ view, onChange }: { view: "mobile" | "desktop"; onChange: (v: "mobile" | "desktop") => void }) {
  const t = useT();
  const btn = (id: "mobile" | "desktop", label: string, Icon: typeof Monitor) => (
    <button
      type="button"
      onClick={() => onChange(id)}
      aria-pressed={view === id}
      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm transition ${
        view === id ? "bg-white/10 text-foreground" : "text-muted-foreground hover:text-foreground"
      }`}
    >
      <Icon className="h-4 w-4" />
      <span className="max-sm:hidden">{label}</span>
    </button>
  );
  return (
    <div className="inline-flex rounded-lg border border-border bg-background p-0.5">
      {btn("mobile", t("playable.studio.mobile"), Smartphone)}
      {btn("desktop", t("playable.studio.desktop"), Monitor)}
    </div>
  );
}

function PartRow({
  label,
  hint,
  images,
  multiple,
  checked,
  busy,
  onCheck,
  onGenerate,
  onUpload,
  onClear,
}: {
  label: string;
  hint: string;
  images: string[];
  /** Набор (символы): превью всех, загрузка — до шести файлов. */
  multiple?: boolean;
  checked: boolean;
  busy: boolean;
  onCheck: (v: boolean) => void;
  onGenerate: () => void;
  onUpload: (files: FileList | null) => void;
  onClear: () => void;
}) {
  const t = useT();
  const file = useRef<HTMLInputElement>(null);
  const ICON = "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-white/5 hover:text-foreground disabled:opacity-40";
  const has = images.length > 0;
  return (
    <div className="rounded-xl border border-border p-2">
      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onCheck(e.target.checked)}
          aria-label={t("playable.partRow.genCheck", { label })}
          title={t("playable.partRow.genCheckTitle")}
          className="h-4 w-4 shrink-0 accent-[var(--accent-green)]"
        />
        <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[repeating-conic-gradient(#222_0_25%,#2c2c2c_0_50%)] bg-[length:12px_12px]">
          {has ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={images[0]} alt="" className="h-full w-full object-contain" />
          ) : (
            <ImageIcon className="h-5 w-5 text-muted-foreground" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{label}</span>
          <span className="block ds-caption">{has ? (multiple ? t("playable.partRow.readyN", { n: images.length }) : t("playable.partRow.ready")) : hint}</span>
        </span>
        <button type="button" onClick={onGenerate} disabled={busy} title={t("playable.partRow.genOneTitle")} aria-label={t("playable.partRow.genOne", { label })} className={ICON}>
          <Sparkles className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => file.current?.click()} title={multiple ? t("playable.partRow.uploadMany") : t("playable.partRow.uploadOne")} aria-label={t("playable.partRow.upload", { label })} className={ICON}>
          <Upload className="h-4 w-4" />
        </button>
        {has ? (
          <button type="button" onClick={onClear} aria-label={t("playable.partRow.remove", { label })} title={t("playable.partRow.removeTitle")} className={ICON}>
            <Trash2 className="h-4 w-4" />
          </button>
        ) : null}
        <input
          ref={file}
          type="file"
          accept="image/*"
          multiple={multiple}
          className="hidden"
          onChange={(e) => {
            onUpload(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      {multiple && images.length > 1 ? (
        <div className="mt-2 grid grid-cols-6 gap-1.5 pl-6">
          {images.map((src, i) => (
            <span key={i} className="relative aspect-square overflow-hidden rounded-md bg-[repeating-conic-gradient(#222_0_25%,#2c2c2c_0_50%)] bg-[length:10px_10px]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" className="h-full w-full object-contain" />
              {i === 0 ? <span className="absolute left-0.5 top-0.5 rounded bg-accent-green px-1 text-[9px] font-bold text-on-accent">WIN</span> : null}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
