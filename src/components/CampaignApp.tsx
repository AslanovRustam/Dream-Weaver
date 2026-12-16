"use client";

// Кампания: один бриф — лендинг, плейбл, письмо и баннер в одном стиле.
// Слева бриф: референс (с него цвета, фон и тексты), язык, оффер, механики;
// справа превью каждой части (собираются в браузере). «Скачать всё» — ZIP
// с готовыми файлами, «Открыть в редакторе» — черновик нужного редактора
// с брифом внутри, чтобы довести руками и ИИ-графикой в стиле рефа.
import { dropNote } from "@/lib/offerTruth";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Dices, Download, ExternalLink, ImageIcon, Loader2, Mail, Megaphone, MonitorSmartphone, Gamepad2, Pipette, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";

import { translate, useLocale, useT } from "@/lib/i18n";
import { emailTemplateName, kindName, mechanicName, partName, sceneName, scenePartName } from "@/lib/i18n/labels";

import { BrandLookup } from "@/components/BrandLookup";
import { lookupBrand } from "@/lib/brandLookup";
import { looksLikeUrl, nameFromHost } from "@/lib/brandExtract";
import { useAuthGate } from "@/components/AuthGate";
import { AssetRunPanel } from "@/components/landing/AssetRunPanel";
import { useExtrasAssets } from "@/components/landing/useExtrasAssets";
import { idbGet, idbSet } from "@/lib/idbStore";
import { prepareScenePart, sceneAiStyle, scenePartRequest } from "@/lib/scenes/assets";
import { useAssetRun, type AssetStep } from "@/lib/useAssetRun";
import { bannerRequestBody, generateImage, type GeneratePayload } from "@/lib/imageGen";
import { BANNER_PRICE_CREDITS, EMAIL_HERO_PRICE_CREDITS } from "@/lib/credit-estimate";
import { browserLoader } from "@/lib/scenes/build";
import { SCENES, scenePartsFor } from "@/lib/scenes/presets";
import { buildEmailHtml } from "@/lib/emailExport";
import { persistDraft } from "@/lib/emailDraftsStore";
import { prepareLogo, shrinkPng } from "@/lib/imageCompress";
import { apiFetch } from "@/lib/api-client";
import { sourceHash, type CampaignI18n } from "@/lib/campaignI18n";
import { EU_LANGS, isBuiltInLang } from "@/lib/euLangs";
import type { CampaignTzPlan } from "@/lib/campaignTz";
import { EMAIL_TEMPLATES } from "@/lib/emailTemplates";
import { paletteFromImage } from "@/lib/imagePalette";
import type { LandingKind } from "@/lib/landingKit";
import { isSectionEnabled } from "@/lib/mvp";
import { CAMPAIGN_BRIEF_KEY, forgetProject, saveProject } from "@/lib/projects";
import { useProjectAutosave } from "@/lib/useProjectAutosave";
import { enabledBlocks } from "@/components/landing/LandingBlocksPicker";
import { buildCampaignZip, campaignSlug, saveBlob } from "@/lib/campaignBundle";
import { humanizeOffer, humanizeUnit } from "@/lib/offerText";
import { useAuth } from "@/lib/auth-context";
import { PRESETS } from "@/components/PresetSidebar";
import { ModeSwitch } from "@/components/simple/ModeSwitch";
import { useToolMode } from "@/components/simple/useToolMode";
import { SimpleCampaignPanel, type BannerCheck, type CampaignAuto, type CampaignAutoPhase } from "@/components/campaign/simple/SimpleCampaignPanel";
import { briefFromJob, jobImages, type CampaignDecisions, type SimpleBannerSpec } from "@/components/campaign/simple/fromJob";
import {
  checkByTz,
  failedCritical,
  loadAutoSnapshot,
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
import { takeHubBrief } from "@/lib/hubBrief";
import {
  briefAccent,
  briefBanner,
  briefDefaults,
  briefEditorDraft,
  briefExtras,
  briefEmail,
  briefHeadline,
  briefLandingHtml,
  briefScene,
  briefBannerSpecs,
  type BannerSpec,
  type CampaignCopy,
  briefPlayableHtml,
  briefSource,
  defaultBrief,
  LUCKY_SCENES,
  luckyBannerPayload,
  luckyRoll,
  briefParts,
  CAMPAIGN_PARTS,
  type CampaignArt,
  type CampaignBrief,
  type CampaignParts,
  type LuckyRoll,
  type CampaignLanding,
} from "@/lib/campaign";

const KEY = "dw_campaign_brief";
const ART_KEY = "campaign_art";
const INPUT = "h-10 w-full rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green";
const CHIP_ON = "border-accent-green bg-accent-green/10 text-accent-green";
const CHIP_OFF = "border-border text-foreground/70 hover:bg-white/5";

type Tab = "landing" | "playable" | "email" | "banner";

/** Каталог шаблонов баннеров для движка ТЗ; спорт-шаблону нужны команды и составы — их здесь не собираем. */
const CAMPAIGN_TEMPLATES = PRESETS.filter((p) => p.id !== "preset4").map((p) => ({ id: p.id, name: p.name, description: p.description }));

const LANDING_OPTIONS: Record<LandingKind, { id: CampaignLanding; label: string }[]> = {
  casino: [
    { id: "wheel", label: "Колесо" },
    { id: "slot", label: "Слот" },
    { id: "crash", label: "Crash" },
    { id: "scene", label: "Сцена плейбла" },
  ],
  sport: [
    { id: "match", label: "Матч" },
    { id: "scene", label: "Сцена плейбла" },
  ],
};

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => (typeof r.result === "string" ? resolve(r.result) : reject(new Error("read")));
    r.onerror = () => reject(new Error("read"));
    r.readAsDataURL(file);
  });
}

/** Реф для хранения — сторона до 1024, как есть по пропорциям. */
async function shrinkRef(src: string): Promise<string> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("image"));
    i.src = src;
  });
  const k = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * k);
  c.height = Math.round(img.naturalHeight * k);
  c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
  const out = c.toDataURL("image/webp", 0.86);
  return out.startsWith("data:image/webp") ? out : c.toDataURL("image/jpeg", 0.86);
}

const trKey = (lang: string, hash: string) => `dw_campaign_tr:${lang}:${hash}`;

function loadBrief(): CampaignBrief {
  try {
    const raw = window.localStorage.getItem(KEY);
    // старые брифы с темой: тему просто не читаем, язык — любой из списка
    if (raw) {
      const p = { ...defaultBrief(), ...(JSON.parse(raw) as Partial<CampaignBrief>) };
      return EU_LANGS.some((l) => l.id === p.lang) ? p : { ...p, lang: "ru" };
    }
  } catch {
    /* хранилище недоступно */
  }
  return defaultBrief();
}

export function CampaignApp() {
  const t = useT();
  const { locale } = useLocale();
  const router = useRouter();
  const { isGuest, openGate } = useAuthGate();
  const [b, setB] = useState<CampaignBrief>(defaultBrief);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>("landing");
  const [landingHtml, setLandingHtml] = useState("");
  const [playableHtml, setPlayableHtml] = useState("");
  const [zipping, setZipping] = useState(false);
  /** Перевод для языка без готовых текстов (и письма — для всех, кроме русского). */
  const [i18n, setI18n] = useState<CampaignI18n>({});
  const [translating, setTranslating] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [hasEyeDropper, setHasEyeDropper] = useState(false);
  /** Графика «Мне повезёт» — в IndexedDB: несколько мегабайт картинок в localStorage не влезают. */
  const [art, setArt] = useState<CampaignArt | null>(null);
  const [artLoaded, setArtLoaded] = useState(false);
  const full = useMemo(() => ({ ...b, i18n, art }), [b, i18n, art]);
  const logoInput = useRef<HTMLInputElement>(null);
  const refInput = useRef<HTMLInputElement>(null);
  useEffect(() => setHasEyeDropper(typeof window !== "undefined" && "EyeDropper" in window), []);

  const showPlayable = isSectionEnabled("playable");
  /** Что делаем в этой кампании (галочки); плейбл — ещё и если раздел открыт. */
  const parts = briefParts(b);
  const doPlayable = parts.playable && showPlayable;
  /** Письмо — всегда часть кампании; открыть его в редакторе — только где раздел писем открыт. */
  const emailEditor = isSectionEnabled("email");
  const set = <K extends keyof CampaignBrief>(k: K, v: CampaignBrief[K]) => setB((p) => ({ ...p, [k]: v }));
  const latestB = useRef(b);
  latestB.current = b;

  useEffect(() => {
    setB(loadBrief());
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(KEY, JSON.stringify(b));
    } catch {
      try {
        window.localStorage.setItem(KEY, JSON.stringify({ ...b, logo: "", ref: "" }));
      } catch {
        /* без сохранения */
      }
    }
  }, [b, ready]);

  useEffect(() => {
    void idbGet<CampaignArt>(ART_KEY).then((a) => {
      if (a && typeof a === "object" && a.scene) setArt(a);
      setArtLoaded(true);
    });
  }, []);
  useEffect(() => {
    if (artLoaded) void idbSet(ART_KEY, art ?? undefined);
  }, [art, artLoaded]);

  // ---- «Мне повезёт»: случайная тема (или с рефа) и сцена → вся графика от ИИ одной кнопкой
  // ---- ТЗ: файл (.txt, .docx, .pdf) или текст → поля брифа кампании
  const [topicMode, setTopicMode] = useState<"topic" | "tz">("topic");
  const [tzText, setTzText] = useState("");
  const [tzBusy, setTzBusy] = useState(false);
  const [tzFilled, setTzFilled] = useState<string[]>([]);
  const tzFile = useRef<HTMLInputElement>(null);
  const TZ_FIELDS = ["topic", "brand", "site", "kind", "lang", "offer", "headline", "cta", "link", "amount", "unit", "parts"];
  const TZ_LABELS: Record<string, string> = Object.fromEntries(TZ_FIELDS.map((k) => [k, t(`campaign.tz.fields.${k}`)]));
  const applyTz = async (fields: Record<string, string>, plan: CampaignTzPlan | null = null) => {
    const filled: string[] = [];
    let sceneFilled = false;
    // Новый бриф считаем сразу (а не в updater React — тот выполнится позже, и список «что заполнено» был бы пуст).
    {
      const p = latestB.current;
      const next = { ...p };
      const str = (k: keyof CampaignBrief, v: string | undefined, max: number) => {
        if (v && v.trim()) {
          (next as Record<string, unknown>)[k] = v.trim().slice(0, max);
          filled.push(TZ_LABELS[k as string] ?? String(k));
        }
      };
      if (fields.kind === "casino" || fields.kind === "sport") {
        next.kind = fields.kind;
        filled.push(TZ_LABELS.kind);
      }
      if (fields.lang && EU_LANGS.some((l) => l.id === fields.lang.trim().toLowerCase())) {
        next.lang = fields.lang.trim().toLowerCase();
        filled.push(TZ_LABELS.lang);
      }
      str("topic", fields.topic, 200);
      // Игра из ТЗ — сцена лендинга и плейбла, закреплена для «Мне повезёт».
      const game = SCENES.find((sc) => sc.id === fields.game?.trim());
      if (game) {
        next.scene = game.id;
        next.fixedScene = game.id;
        next.landing = "scene";
        filled.push(t("campaign.tz.fields.game", { name: sceneName(game.id, game.label) }));
        sceneFilled = true;
      }
      // Название игры — не бренд (в ТЗ «название казино — Plinko»): тогда бренд возьмём с сайта.
      const isGameName = (s: string) => {
        const v = s.trim().toLowerCase();
        return SCENES.some((sc) => sc.id === v || sc.label.toLowerCase() === v) || /^(plinko|aviator|mines|crash|slots?|sweet bonanza|gates of olympus)$/.test(v);
      };
      if (fields.brand && !looksLikeUrl(fields.brand) && !isGameName(fields.brand)) str("brand", fields.brand, 40);
      else if (fields.brand && isGameName(fields.brand) && !fields.site) next.brand = "";
      // Оффер и заголовок — как читает игрок: fs → фриспины, rub → ₽, 50.000 → 50 000.
      str("offer", fields.offer && humanizeOffer(fields.offer, next.lang), 80);
      str("headline", fields.headline && humanizeOffer(fields.headline, next.lang), 60);
      str("cta", fields.cta, 24);
      if (fields.link && /^https?:\/\//i.test(fields.link.trim())) str("link", fields.link, 500);
      const amount = Number(String(fields.amount ?? "").replace(/[^\d.]/g, ""));
      if (amount > 0) {
        next.amount = Math.round(amount);
        filled.push(TZ_LABELS.amount);
      }
      str("unit", fields.unit && humanizeUnit(fields.unit), 12);
      if (fields.parts) {
        const want = fields.parts.toLowerCase();
        const chosen = { landing: want.includes("landing"), playable: want.includes("playable"), email: want.includes("email"), banner: want.includes("banner") };
        if (Object.values(chosen).some(Boolean)) {
          next.parts = chosen;
          filled.push(TZ_LABELS.parts);
        }
      }
      next.tzPlan = plan;
      next.emailTemplate = "";
      next.bannerText = "";
      next.banners = [];
      if (plan) {
        // Тематика плана главнее поля: поле модель иногда додумывает из примеров подсказки.
        if (plan.topic) {
          next.topic = plan.topic.slice(0, 200);
          if (!filled.includes(TZ_LABELS.topic)) filled.push(TZ_LABELS.topic);
        }
        // Механика лендинга — из доступных для типа трафика.
        const mech = LANDING_OPTIONS[next.kind].some((o) => o.id === plan.landing.mechanic) ? plan.landing.mechanic : null;
        const sceneId = (mech === "scene" ? plan.landing.scene : null) ?? plan.playable.scene;
        const sc = SCENES.find((x) => x.id === sceneId);
        if (sc) {
          next.scene = sc.id;
          next.fixedScene = sc.id;
          if (!sceneFilled) filled.push(t("campaign.tz.fields.game", { name: sceneName(sc.id, sc.label) }));
        }
        if (mech && (mech !== "scene" || sc)) next.landing = mech;
        if (!fields.parts) next.parts = { landing: plan.landing.make, playable: plan.playable.make, email: plan.email.make, banner: plan.banner.make };
        next.emailTemplate = plan.email.template;
        next.bannerText = humanizeOffer(plan.bannerText, next.lang);
        // Несколько баннеров в ТЗ — у каждого своё задание: формат, текст, что на нём.
        next.banners = (plan.banners ?? []).map((bn) => ({ name: bn.name, aspect: bn.aspect, text: humanizeOffer(bn.text, next.lang), visual: bn.visual }));
        if (!next.headline.trim() && plan.headline) next.autoHeadline = humanizeOffer(plan.headline, next.lang);
        filled.push(t("campaign.tz.fields.plan"));
      }
      setB(next);
    }
    // Сайт бренда в ТЗ — лого, название и цвет с него (как «Найти по сайту»).
    if (fields.site && !isGuest) {
      try {
        const r = await lookupBrand(fields.site);
        const logo = await prepareLogo(r.logo_data_url).catch(() => r.logo_data_url);
        setB((p) => ({
          ...p,
          logo,
          brand:
            p.brand.trim() && !(fields.brand && p.brand.trim() === fields.brand.trim() && SCENES.some((sc) => sc.id === p.brand.trim().toLowerCase()))
              ? p.brand
              : r.brand_name && !looksLikeUrl(r.brand_name)
                ? r.brand_name
                : nameFromHost(r.site_url || fields.site),
          ...(/^#[0-9a-f]{6}$/i.test(r.accent_color_hex) && !p.pickColor && !p.ref ? { pickColor: r.accent_color_hex } : {}),
        }));
        filled.push(TZ_LABELS.site);
      } catch {
        /* сайт не нашёлся — остальное из ТЗ уже на месте */
      }
    }
    setTzFilled(filled);
    return filled;
  };
  const parseTz = async (file?: File) => {
    if (isGuest) return openGate(t("campaign.tz.gate"));
    const text = tzText.trim();
    if (!file && !text) return;
    if (file && file.size > 10 * 1024 * 1024) return toast.error(t("campaign.tz.tooBig"));
    setTzBusy(true);
    setTzFilled([]);
    try {
      const payload = file ? { product: "campaign", fileBase64: await readFile(file), fileName: file.name } : { product: "campaign", text };
      const res = await apiFetch("/api/parse-brief", { method: "POST", json: payload });
      const data = (await res.json().catch(() => ({}))) as { fields?: Record<string, string>; plan?: CampaignTzPlan | null; links?: { url: string; ok: boolean }[]; error?: string };
      if (!res.ok || !data.fields) throw new Error(data.error || t("campaign.tz.parseFail"));
      // Ссылка в ТЗ одна, а «сайт» модель не заполнила — она и есть сайт бренда: оттуда лого и название.
      if (!data.fields.site && data.links?.length === 1) data.fields.site = data.links[0].url;
      const filled = await applyTz(data.fields, data.plan ?? null);
      if (filled.length) toast.success(t("campaign.tz.fromTz", { list: filled.join(", ") }));
      else toast(t("campaign.tz.nothing"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("campaign.tz.parseFail"));
    } finally {
      setTzBusy(false);
    }
  };

  const [roll, setRoll] = useState<LuckyRoll | null>(null);
  const [planning, setPlanning] = useState(false);
  const topic = b.topic.trim();
  // Без тематики — тема с рефа или случайная.
  /** Сцены для «Мне повезёт»: игра из ТЗ — только она. */
  const luckyScenes = b.fixedScene ? [b.fixedScene] : LUCKY_SCENES[b.kind];
  useEffect(() => {
    if (ready && !topic) setRoll((prev) => {
      const r = luckyRoll(b.kind, b.refScene, prev);
      return b.fixedScene ? { ...r, scene: b.fixedScene } : r;
    });
  }, [ready, b.kind, b.refScene, topic, b.fixedScene]);
  // Тематика задана — сцена, визуал и заголовок подбираются по ней (после паузы в наборе).
  useEffect(() => {
    if (!ready || !topic) return;
    let alive = true;
    const id = window.setTimeout(async () => {
      const scenes = luckyScenes;
      if (isGuest) {
        // Без входа — без подбора: тема как есть, сцена случайная.
        setRoll({ scene: scenes[Math.floor(Math.random() * scenes.length)], theme: topic, themeName: topic });
        return;
      }
      const tz = latestB.current.tzPlan;
      if (tz && tz.topic && tz.topic === topic && tz.visual) {
        setRoll({ scene: latestB.current.fixedScene ?? scenes[0], theme: tz.visual, themeName: topic });
        return;
      }
      setPlanning(true);
      try {
        const res = await apiFetch("/api/campaign-plan", { method: "POST", json: { theme: topic, kind: b.kind, lang: b.lang, scenes } });
        const plan = (await res.json().catch(() => ({}))) as { scene?: string; visual?: string; headline?: string; error?: string };
        if (!alive) return;
        if (!res.ok || !plan.scene) throw new Error(plan.error || t("campaign.lucky.pickFail"));
        setRoll({ scene: plan.scene as LuckyRoll["scene"], theme: plan.visual || topic, themeName: topic });
        setB((p) => ({ ...p, autoHeadline: plan.headline ?? "" }));
      } catch {
        if (alive) setRoll({ scene: scenes[0], theme: topic, themeName: topic });
      } finally {
        if (alive) setPlanning(false);
      }
    }, 900);
    return () => {
      alive = false;
      window.clearTimeout(id);
    };
  }, [ready, topic, b.kind, b.lang, isGuest, b.fixedScene]); // eslint-disable-line react-hooks/exhaustive-deps
  /** «Другая»: с тематикой — другая сцена в той же теме; без неё — другая тема и сцена. */
  const rerollLucky = () =>
    setRoll((prev) => {
      if (b.fixedScene) {
        // Игра задана в ТЗ — «Другая» меняет только тему.
        const r = luckyRoll(b.kind, b.refScene, prev);
        return { ...(topic && prev ? prev : r), scene: b.fixedScene };
      }
      if (!topic || !prev) return luckyRoll(b.kind, b.refScene, prev);
      const others = LUCKY_SCENES[b.kind].filter((s) => s !== prev.scene);
      return { ...prev, scene: others[Math.floor(Math.random() * others.length)] ?? prev.scene };
    });
  /** Сцена, под которую идёт текущая сборка, — для раскладки деталей, пришедших позже. */
  const luckyScene = useRef(b.scene);
  const luckyBrief = useMemo(() => ({ ...full, landing: "scene" as const, scene: roll?.scene ?? b.scene }), [full, roll, b.scene]);
  const luckyExtras = useMemo(() => briefExtras(luckyBrief), [luckyBrief]);
  const extrasAssets = useExtrasAssets({
    value: luckyExtras,
    // Хук отдаёт блоки целиком — нам нужны только картинки: бонусы по карточкам с заголовками, игры по порядку.
    onChange: (x) =>
      setArt((a) =>
        a && {
          ...a,
          bonusImgs: x.bonuses.items.filter((it) => it.title.trim()).map((it) => it.image ?? ""),
          gameImgs: x.games.items.map((g) => g.image ?? ""),
        },
      ),
    kind: b.kind,
    theme: roll?.theme ?? "",
  });
  const applyLucky = async (key: string, dataUrl: string) => {
    const bm = key === "banner" ? 0 : /^banner-(\d+)$/.exec(key) ? Number(key.slice(7)) : -1;
    if (bm >= 0) {
      const spec = briefBannerSpecs(latestB.current)[bm] ?? { name: bm ? t("campaign.lucky.bannerN", { n: bm + 1 }) : t("campaign.lucky.banner"), aspect: "16:9" };
      setArt((a) => {
        if (!a) return a;
        const banners = [...(a.banners ?? [])];
        banners[bm] = { name: spec.name, aspect: spec.aspect, image: dataUrl };
        return { ...a, banners, ...(bm === 0 ? { banner: dataUrl } : {}) };
      });
      // Шапка письма — из первого баннера.
      if (bm === 0 && briefParts(latestB.current).email) void makeEmailHero(dataUrl);
      return;
    }
    if (key.startsWith("x-")) {
      await extrasAssets.apply(key.slice(2), dataUrl);
      return;
    }
    const part = scenePartsFor(luckyScene.current).find((p) => `s-${p.id}` === key);
    if (!part) return;
    const patch = await prepareScenePart(part, dataUrl);
    // Фон задаёт гамму, если нет рефа и пипетки.
    const palette = patch.bgImage ? await paletteFromImage(patch.bgImage).catch(() => null) : undefined;
    setArt((a) =>
      a && {
        ...a,
        ...(patch.bgImage ? { bg: patch.bgImage, palette } : {}),
        ...(patch.reward ? { reward: patch.reward } : {}),
        ...(patch.symbols ? { symbols: patch.symbols } : {}),
        ...(patch.art ? { art: { ...(a.art ?? {}), ...patch.art } } : {}),
      },
    );
  };
  const lucky = useAssetRun({ resumeKey: "dw_jobs_campaign", apply: applyLucky });
  // Нарисовалась графика — кампания в «Моих проектах»: бриф и вся графика, откроется как есть.
  const { user } = useAuth();
  useProjectAutosave({
    uid: user?.id,
    art: [art],
    save: () =>
      saveProject({
        kind: "campaign",
        scene: art?.scene ?? b.scene,
        name: [b.topic.trim() || art?.themeName || t("campaign.lucky.campaign"), b.brand.trim()].filter(Boolean).join(" — "),
        uid: user?.id,
        data: async () => ({ brief: { ...latestB.current, i18n: undefined, bg: undefined, art: undefined }, art }),
      }),
  });
  /**
   * Шапка письма — тот же баннер, но без текстов (правкой готового баннера,
   * а не новой генерацией — иначе картинка была бы другой). Идёт после
   * баннера: ей нужен готовый.
   */
  const [heroBusy, setHeroBusy] = useState(false);
  const makeEmailHero = async (banner: string) => {
    if (isGuest) return;
    setHeroBusy(true);
    try {
      // Баннер ужимаем до 1536 px по ширине: запросу хватает, а тело — в разы меньше.
      const src = await shrinkPng(banner, 1536).catch(() => banner);
      // Лого бренда сервер ставит из файла; тексты баннера из шапки уходят.
      const logo = b.logo ? { logoBase64: b.logo, logoMode: "reference" } : {};
      const res = await apiFetch("/api/generate-email-hero", { method: "POST", json: { textlessOf: src, aspectRatio: "16:9", feature: "email-hero", brand: b.brand, ...logo } });
      const data = (await res.json().catch(() => ({}))) as { imageUrl?: string; error?: string };
      if (!res.ok || !data.imageUrl) throw new Error(data.error || t("campaign.lucky.heroFail"));
      const hero = data.imageUrl;
      setArt((a) => a && { ...a, emailHero: hero });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("campaign.lucky.heroFail"));
    } finally {
      setHeroBusy(false);
    }
  };
  const callStep = (key: string, route: string, body: Record<string, unknown>) => async () => {
    const res = await apiFetch(route, { method: "POST", json: body });
    const data = (await res.json().catch(() => ({}))) as { imageUrl?: string; error?: string; detail?: string };
    if (!res.ok || !data.imageUrl) throw new Error([data.error, data.detail].filter(Boolean).join(" — ") || t("campaign.lucky.genFail"));
    await applyLucky(key, data.imageUrl);
    return true;
  };
  /**
   * Графика для набора частей: детали сцены, фон, награда, картинки блоков
   * лендинга, баннеры. bgOnly — лендинг на механике без сцены и без плейбла:
   * от сцены нужен только фон (простой режим).
   */
  const stepsFor = (r: LuckyRoll, p: CampaignParts, specs: BannerSpec[], bgOnly = false): AssetStep[] => {
    const style = sceneAiStyle(r.theme);
    return [
      // Детали сцены — для лендинга на сцене и для плейбла.
      ...(p.landing || p.playable
        ? scenePartsFor(r.scene)
            .filter((sp) => !bgOnly || sp.id === "bg")
            .map((sp) => {
              const q = scenePartRequest(sp, style, r.theme);
              return { id: `s-${sp.id}`, label: scenePartName(r.scene, sp.id, sp.label), credits: q.credits, run: callStep(`s-${sp.id}`, q.route, q.body), server: { route: q.route, body: q.body } };
            })
        : []),
      // Картинки блоков — только у лендинга.
      ...(p.landing ? extrasAssets.allSteps({ floaters: false }).map((st) => ({ ...st, id: `x-${st.id}` })) : []),
      // Баннер — сам по себе или как основа шапки письма.
      ...(p.banner ? specs : p.email ? specs.slice(0, 1) : []).map((spec, i) => bannerStep(r.theme, spec, i, p.banner)),
    ];
  };
  /** Вся графика: детали сцены, фон, награда — и картинки блоков лендинга. */
  const luckySteps = (bgOnly = false): AssetStep[] => (roll ? stepsFor(roll, { ...parts, playable: doPlayable }, briefBannerSpecs(b), bgOnly) : []);
  /** Баннер в той же теме — генератором баннеров; попадает и в «Мои проекты» как обычный баннер. */
  /** Баннер из простого режима — со своим шаблоном, подзаголовком и кнопкой из ТЗ. */
  const bannerPayload = (theme: string, spec: SimpleBannerSpec): GeneratePayload => {
    const base = luckyBannerPayload(full, theme, spec);
    return {
      ...base,
      ...(spec.texts !== undefined ? { prompt: `${base.prompt}\n\n${spec.texts}` } : {}),
      ...(spec.presetId && PRESETS.some((pr) => pr.id === spec.presetId) ? { preset_id: spec.presetId } : {}),
      ...(spec.sub ? { subheadline_text: spec.sub, subheadline_enabled: true } : {}),
      ...(spec.cta ? { button_text: spec.cta } : {}),
      // Простой режим: тексты баннера — только из ТЗ, чего в нём нет, того на баннере нет.
      ...(spec.texts !== undefined
        ? {
            person_enabled: true,
            person_from_brief: true,
            banner_text: spec.text || (full.offer.length <= 50 ? full.offer : ""),
            banner_text_enabled: !!(spec.text || (full.offer && full.offer.length <= 50)),
            button_text: spec.cta ?? "",
            button_text_enabled: !!spec.cta,
          }
        : {}),
    } as GeneratePayload;
  };
  const bannerStep = (theme: string, spec: SimpleBannerSpec, i: number, asBanner = parts.banner): AssetStep => {
    const payload = bannerPayload(theme, spec);
    const key = i === 0 ? "banner" : `banner-${i}`;
    return {
      id: key,
      label: asBanner ? `${spec.name} · ${spec.aspect}` : t("campaign.lucky.bannerBase"),
      credits: BANNER_PRICE_CREDITS,
      run: async () => {
        const r = await generateImage(payload);
        await applyLucky(key, r.image);
        return true;
      },
      server: { route: "/api/generate-image", body: bannerRequestBody(payload) },
    };
  };
  /** В смете — ещё шапка письма: делается из готового баннера, после него. */
  const HERO_PLAN = { id: "email-hero", label: t("campaign.lucky.heroPlan"), credits: EMAIL_HERO_PRICE_CREDITS };
  const luckyPlan = [...luckySteps(), ...(parts.email ? [HERO_PLAN] : [])];
  const luckyCredits = luckyPlan.reduce((sum, st) => sum + st.credits, 0);
  /**
   * «Собрать кампанию»: шаг 1 — тема или ТЗ раскладываются по всем частям
   * (/api/campaign-copy: заголовок, баннер, тексты плейбла, письмо, блоки
   * лендинга); шаг 2 — графика для отмеченных частей. Шаг 2 стартует из эффекта,
   * когда бриф с новыми текстами уже отрисован: подсказки картинок бонусов
   * строятся по их названиям, а смета и баннер — по свежему брифу.
   */
  const [copying, setCopying] = useState(false);
  /** Шаг 2 ждёт свежий бриф; simple — сборка простого режима. */
  const [pendingRun, setPendingRun] = useState<false | { simple: boolean }>(false);
  const startLucky = async () => {
    if (!roll) return;
    if (isGuest) return openGate(t("campaign.lucky.gate"));
    if (!topic) return toast.error(t("campaign.lucky.needTopicToast"));
    const tz = b.tzPlan ? [b.tzPlan.summary, ...b.tzPlan.notes].filter(Boolean).join(" ") : "";
    await buildCampaign(roll, { ...full, landing: "scene" as const, scene: roll.scene }, tz, false);
  };
  /** Шаг 1 (тексты всех частей под тему) и запуск шага 2 — для обоих режимов. */
  const buildCampaign = async (r: LuckyRoll, nb: CampaignBrief, tz: string, simple: boolean) => {
    luckyScene.current = r.scene;
    const np = briefParts(nb);
    setCopying(true);
    let copy: CampaignCopy | null = null;
    try {
      const sc = briefScene(nb);
      const fields = (SCENES.find((x) => x.id === r.scene)?.fields ?? [])
        .filter((fl) => fl.key !== "cta")
        .map((fl) => ({ key: fl.key, label: fl.label, value: String((sc.text as Record<string, string>)[fl.key] ?? "") }));
      const res = await apiFetch("/api/campaign-copy", {
        method: "POST",
        json: {
          topic: nb.topic.trim(),
          brief: tz,
          kind: nb.kind,
          lang: nb.lang,
          brand: nb.brand,
          offer: nb.offer,
          cta: nb.cta,
          parts: { ...np, playable: np.playable && showPlayable },
          scene: { id: r.scene, fields },
          blocks: enabledBlocks(briefExtras(nb), nb.kind),
        },
      });
      const data = (await res.json().catch(() => ({}))) as { copy?: CampaignCopy; error?: string };
      if (!res.ok || !data.copy) throw new Error(data.error || t("campaign.lucky.copyFail"));
      copy = data.copy;
    } catch (e) {
      toast.error(t("campaign.lucky.copyFallback", { error: e instanceof Error ? e.message : t("campaign.lucky.copyFailShort") }));
    } finally {
      setCopying(false);
    }
    forgetProject(CAMPAIGN_BRIEF_KEY); // новая сборка — новая кампания в истории
    setArt({ scene: r.scene, theme: r.theme, themeName: r.themeName });
    setB((p) => ({ ...p, landing: nb.landing, scene: r.scene, ...(copy ? { copy } : {}) }));
    setTab(np.landing ? "landing" : np.playable && showPlayable ? "playable" : np.email ? "email" : "banner");
    setPendingRun({ simple });
  };
  useEffect(() => {
    if (!pendingRun || b.scene !== roll?.scene) return;
    const { simple } = pendingRun;
    setPendingRun(false);
    // Простой режим: лендинг на механике без сцены и без плейбла — от сцены нужен только фон.
    const list = luckySteps(simple && b.landing !== "scene" && !doPlayable);
    if (simple) {
      if (!list.length) return patchAuto({ phase: "done" });
      patchAuto({ phase: "generating", count: list.length, credits: list.reduce((s, st) => s + st.credits, 0) + (parts.email ? EMAIL_HERO_PRICE_CREDITS : 0) });
    }
    void lucky.start(list);
  }, [pendingRun, full]); // eslint-disable-line react-hooks/exhaustive-deps
  const sceneLabel = (id: string) => sceneName(id, SCENES.find((s) => s.id === id)?.label ?? id);

  // ---- Простой режим: ТЗ → движок ТЗ → план с ценой → тексты → вся графика → проверка баннеров ----
  // Режим у каждого инструмента свой; простой — по умолчанию (useToolMode).
  const [toolMode, setToolMode] = useToolMode("campaign");
  const simpleMode = toolMode === "simple";
  const [auto, setAuto] = useState<CampaignAuto | null>(null);
  const autoRef = useRef<CampaignAuto | null>(null);
  const patchAuto = (p: Partial<CampaignAuto>) => {
    const next = autoRef.current ? { ...autoRef.current, ...p } : null;
    autoRef.current = next;
    setAuto(next);
  };
  const startAuto = (a: CampaignAuto | null) => {
    autoRef.current = a;
    setAuto(a);
  };
  const addLog = (line: string) => patchAuto({ log: [...(autoRef.current?.log ?? []), line].slice(-30) });
  const failAuto = (at: CampaignAutoPhase, e: unknown) =>
    patchAuto({ phase: "error", failedAt: at, error: e instanceof Error ? e.message : translate("campaign.auto.failed") });
  const autoBusy = !!auto && !["done", "error", "review"].includes(auto.phase);
  // Свежие значения для асинхронных шагов (замыкания рендера устаревают).
  const artRef = useRef(art);
  artRef.current = art;
  const runningRef = useRef(lucky.running);
  runningRef.current = lucky.running;
  const guestRef = useRef(isGuest);
  guestRef.current = isGuest;

  /** Задание → бриф кампании, лого, реф и гамма; превью справа сразу показывает план. */
  const prepareSimple = async (u: TzUnderstood, input: TzRunInput) => {
    patchAuto({ phase: "planning", u, input, error: undefined, failedAt: undefined, checks: undefined });
    const o = input.options;
    const ticks = { landing: o.landing !== false, playable: o.playable !== false, email: o.email !== false, banner: o.banner !== false };
    const { brief, d } = briefFromJob(u.job, ticks, showPlayable);
    patchAuto({ d });
    addLog(translate("campaign.auto.logKind", { kind: kindName(d.plan.kind === "sport" ? "sport" : "casino"), theme: d.roll.themeName, scene: sceneLabel(d.roll.scene) }));
    addLog(translate("campaign.auto.logParts", { parts: d.parts.filter((p) => p.on).map((p) => partName(p.id).toLowerCase()).join(", ") }));
    if (u.job.images.some((i) => i.role === "brand")) addLog(translate("campaign.auto.logLogoTz"));
    else if (u.job.brand.site || u.job.links.some((l) => l.role === "brand")) addLog(translate("campaign.auto.logLogoSite"));
    const img = await jobImages(u, brief);
    const nb: CampaignBrief = { ...brief, ...img.patch };
    // Новый бриф целиком: прежние лого, ссылка, реф и графика к этой кампании не относятся.
    setB(nb);
    latestB.current = nb;
    setI18n({});
    setRoll(d.roll);
    setArt(null);
    patchAuto({ img });
    return { nb, d };
  };
  /** После «Запускаем»: тексты всех частей, затем графика (эффект pendingRun). */
  const launchSimple = async (nb: CampaignBrief, d: CampaignDecisions) => {
    patchAuto({ phase: "copy" });
    addLog(translate("campaign.auto.logCopy"));
    await buildCampaign(d.roll, { ...nb, i18n: {}, art: null }, d.copyBrief, true);
  };
  const runSimple = async (input: TzRunInput) => {
    if (guestRef.current) return openGate(translate("campaign.auto.gate"));
    if (runningRef.current) return toast.error(translate("campaign.auto.wait"));
    void rememberLastTz(input, "campaign", translate("campaign.lucky.campaign"));
    startAuto({ phase: "reading", input, log: [] });
    let at: CampaignAutoPhase = "reading";
    try {
      const u = await understandTz(input, "campaign", CAMPAIGN_TEMPLATES, addLog);
      at = "planning";
      await prepareSimple(u, input);
      // Кампания дорогая — всегда план и цена, запуск по кнопке.
      patchAuto({ phase: "review" });
    } catch (e) {
      failAuto(at, e);
    }
  };
  /** «Запускаем»: были ответы на вопросы — понимаем ТЗ заново и запускаем сразу, без второго плана. */
  const confirmSimple = async (clarifications: string) => {
    const a = autoRef.current;
    if (!a?.u || !a.input || !a.d) return;
    if (runningRef.current) return toast.error(translate("campaign.auto.wait"));
    let at: CampaignAutoPhase = "copy";
    try {
      let nb = latestB.current;
      let d = a.d;
      if (clarifications.trim()) {
        const input = withClarifications(a.input, clarifications);
        at = "reading";
        patchAuto({ phase: "reading", input, log: [translate("campaign.auto.logAnswers")] });
        const u = await understandTz(input, "campaign", CAMPAIGN_TEMPLATES, addLog);
        at = "planning";
        ({ nb, d } = await prepareSimple(u, input));
      }
      at = "copy";
      await launchSimple(nb, d);
    } catch (e) {
      failAuto(at, e);
    }
  };
  /** Повтор после ошибки или перезагрузки: проверку — заново; иначе с понятого ТЗ к плану. */
  const retrySimple = () => {
    const a = autoRef.current;
    if (!a) return;
    if ((a.failedAt === "checking" || a.failedAt === "fixing") && a.u) return void runChecks();
    if (a.u && a.input) {
      const { u, input } = a;
      return void prepareSimple(u, input)
        .then(() => patchAuto({ phase: "review" }))
        .catch((e) => failAuto("planning", e));
    }
    if (a.input) void runSimple(a.input);
  };

  // Сборка графики: запустилась → закончилась (и шапка письма готова) → проверка баннеров.
  const simpleWasRunning = useRef(false);
  useEffect(() => {
    if (auto?.phase !== "generating") {
      simpleWasRunning.current = false;
      return;
    }
    if (lucky.notEnough) return failAuto("generating", new Error(lucky.notEnough));
    if (lucky.running) simpleWasRunning.current = true;
    else if (simpleWasRunning.current && !heroBusy) {
      simpleWasRunning.current = false;
      void runChecks();
    }
  }, [auto?.phase, lucky.running, lucky.notEnough, heroBusy]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Требования ТЗ для баннера №i: свои из задания; нет — тексты, оффер и юр. строка. */
  const reqsFor = (i: number): TzRequirement[] => {
    const job = autoRef.current?.u?.job;
    const spec = briefBannerSpecs(latestB.current)[i] as SimpleBannerSpec | undefined;
    if (!job || !spec) return [];
    return job.requirements.filter(
      (r) => r.kind !== "format" && (spec.req?.length ? spec.req.includes(r.id) : r.kind === "text" || r.kind === "offer" || r.kind === "legal"),
    );
  };
  const fixesFor = (check: TzCheck, reqs: TzRequirement[], all: boolean) => {
    const bad = all ? check.results.filter((r) => !r.ok) : failedCritical(check, reqs);
    const out = bad.map((r) => {
      const q = reqs.find((x) => x.id === r.id);
      return q?.exact ? `Текст «${q.exact}» обязательно на баннере, дословно и без ошибок.` : (q?.text ?? r.note);
    });
    if (check.faceCovered) out.push("Никакой текст, кнопка или плашка не перекрывают лицо персонажа.");
    if (extraOf(check).length) out.push(dropNote(extraOf(check)));
    return out.filter(Boolean).join(" ");
  };
  /** Перерисовать баннер №i с исправлениями (шапку письма не трогаем — она без текстов). */
  const regenBanner = async (i: number, fixes: string): Promise<string> => {
    const spec = briefBannerSpecs(latestB.current)[i] as SimpleBannerSpec;
    const p = bannerPayload(artRef.current?.theme || roll?.theme || "", spec);
    const r = await generateImage({ ...p, prompt: `${p.prompt}\n\nОБЯЗАТЕЛЬНО ИСПРАВИТЬ: ${fixes}` });
    setArt((a) => {
      if (!a) return a;
      const banners = [...(a.banners ?? [])];
      banners[i] = { name: spec.name, aspect: spec.aspect, image: r.image };
      return { ...a, banners, ...(i === 0 ? { banner: r.image } : {}) };
    });
    return r.image;
  };
  /** Проверка каждого баннера по его требованиям; не прошёл по текстам — одна перегенерация. */
  const runChecks = async () => {
    const job = autoRef.current?.u?.job;
    const nb = latestB.current;
    if (!job || !briefParts(nb).banner) return patchAuto({ phase: "done" });
    const specs = briefBannerSpecs(nb);
    const checks: Record<number, BannerCheck> = {};
    patchAuto({ phase: "checking", checks, error: undefined, failedAt: undefined });
    try {
      for (let i = 0; i < specs.length; i++) {
        const img = artRef.current?.banners?.[i]?.image || (i === 0 ? artRef.current?.banner : "");
        const reqs = reqsFor(i);
        if (!img || !reqs.length) continue;
        addLog(translate("campaign.auto.logCheck", { name: specs[i].name }));
        let check = await checkByTz(img, reqs, job).catch(() => null);
        if (!check) continue;
        let fixed = false;
        if (failedCritical(check, reqs).length || check.faceCovered || extraOf(check).length) {
          patchAuto({ phase: "fixing" });
          addLog(translate("campaign.auto.logFix", { name: specs[i].name, credits: BANNER_PRICE_CREDITS }));
          const img2 = await regenBanner(i, fixesFor(check, reqs, false)).catch(() => "");
          if (img2) {
            fixed = true;
            check = (await checkByTz(img2, reqs, job).catch(() => null)) ?? check;
          }
          patchAuto({ phase: "checking" });
        }
        checks[i] = { check, fixed };
        patchAuto({ checks: { ...checks } });
      }
    } finally {
      patchAuto({ phase: "done" });
    }
  };
  const patchCheck = (i: number, p: Partial<BannerCheck>) => {
    const cs = autoRef.current?.checks ?? {};
    if (cs[i]) patchAuto({ checks: { ...cs, [i]: { ...cs[i], ...p } } });
  };
  /** «Попробовать ещё» у баннера: исправить всё, что не прошло, и проверить снова. */
  const retryBanner = async (i: number) => {
    const c = autoRef.current?.checks?.[i];
    if (!c) return;
    const reqs = reqsFor(i);
    patchCheck(i, { busy: true });
    try {
      const img = await regenBanner(i, fixesFor(c.check, reqs, true));
      const check = (await checkByTz(img, reqs, autoRef.current?.u?.job).catch(() => null)) ?? c.check;
      patchCheck(i, { check, fixed: true, busy: false });
    } catch (e) {
      patchCheck(i, { busy: false });
      toast.error(e instanceof Error ? e.message : translate("campaign.auto.redrawFail"));
    }
  };
  /** Правка словами — к стилю всей кампании: тема дополняется правкой, вся графика рисуется заново. */
  const editStyle = (text: string) => {
    if (!roll || runningRef.current) return;
    const theme = `${roll.theme}. Client correction (apply to every image): ${text}`.slice(0, 700);
    const nr = { ...roll, theme };
    setRoll(nr);
    setB((p) => ({ ...p, tzPlan: p.tzPlan ? { ...p.tzPlan, visual: theme } : p.tzPlan }));
    setArt((a) => (a ? { ...a, theme } : a));
    const d = autoRef.current?.d;
    patchAuto({ checks: undefined, log: [...(autoRef.current?.log ?? []), translate("campaign.auto.logStyle", { text })], ...(d ? { d: { ...d, roll: nr } } : {}) });
    setPendingRun({ simple: true });
  };

  // Снимок автопилота — переживает перезагрузку (пишем после попытки восстановить).
  const snapReady = useRef(false);
  useEffect(() => {
    if (snapReady.current) void saveAutoSnapshot("campaign", auto ? { ...auto, log: [] } : null);
  }, [auto]);
  // При открытии: передача ТЗ из другого инструмента, иначе — прошлый запуск.
  const simpleInit = useRef(false);
  useEffect(() => {
    if (simpleInit.current) return;
    simpleInit.current = true;
    void (async () => {
      const h = await takeTzHandoff("campaign").catch(() => null);
      if (h) {
        snapReady.current = true;
        setToolMode("simple");
        if (h.understood.job.product !== "campaign") return void runSimple(h.input);
        void rememberLastTz(h.input, "campaign", translate("campaign.lucky.campaign"));
        startAuto({ phase: "planning", input: h.input, log: [translate("campaign.auto.logShared")] });
        try {
          await prepareSimple(h.understood, h.input);
          patchAuto({ phase: "review" });
        } catch (e) {
          failAuto("planning", e);
        }
        return;
      }
      let a = await loadAutoSnapshot<CampaignAuto>("campaign").catch(() => null);
      snapReady.current = true;
      if (!a || autoRef.current) return;
      // Посреди работы: графику, возможно, доводит серверная очередь — ждём её; остальное прервано.
      if (!["done", "error", "review"].includes(a.phase) && !(a.phase === "generating" && runningRef.current))
        a = { ...a, phase: "error", failedAt: a.phase, error: translate("campaign.auto.reload") };
      startAuto(a);
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // ТЗ с главной: ждёт входа, затем сразу разбор — до плана и цены, кредиты не тратятся.
  const { isAuthenticated: authed, loading: authLoading } = useAuth();
  const hubTaken = useRef(false);
  useEffect(() => {
    if (authLoading || !authed || hubTaken.current) return;
    hubTaken.current = true;
    void takeHubBrief()
      .then((input) => {
        if (!input) return;
        setToolMode("simple");
        void runSimple(input);
      })
      .catch(() => {});
  }, [authLoading, authed]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Цена запуска по плану: графика отмеченных частей и шапка письма. */
  const simpleBgOnly = b.landing !== "scene" && !doPlayable;
  const simpleSteps = simpleMode && roll && auto ? luckySteps(simpleBgOnly) : [];
  const creditsOf = (pre: string) => simpleSteps.filter((s) => s.id.startsWith(pre)).reduce((n, s) => n + s.credits, 0);
  const simpleBanners = simpleSteps.filter((s) => s.id.startsWith("banner")).length;
  const simpleCost = simpleSteps.reduce((n, s) => n + s.credits, 0) + (parts.email && simpleSteps.length ? EMAIL_HERO_PRICE_CREDITS : 0);
  const simpleCostNote =
    [
      creditsOf("s-") ? t("campaign.auto.costGame", { n: creditsOf("s-") }) : "",
      creditsOf("x-") ? t("campaign.auto.costBlocks", { n: creditsOf("x-") }) : "",
      simpleBanners ? t(parts.banner ? "campaign.auto.costBanners" : "campaign.auto.costBannerBase", { n: simpleBanners, price: BANNER_PRICE_CREDITS }) : "",
      parts.email ? t("campaign.auto.costHero", { n: EMAIL_HERO_PRICE_CREDITS }) : "",
    ]
      .filter(Boolean)
      .join(" · ") +
    (parts.banner ? t("campaign.auto.costRetry", { price: BANNER_PRICE_CREDITS }) : ".") +
    t("campaign.auto.costFree");

  /** Смета до разбора: вся кампания на типичной сцене этого типа трафика, один баннер и шапка письма. */
  const simpleEstimate = (() => {
    if (!simpleMode) return "";
    const r: LuckyRoll = { scene: LUCKY_SCENES[b.kind][0], theme: "", themeName: "" };
    const all = stepsFor(r, { landing: true, playable: showPlayable, email: true, banner: true }, briefBannerSpecs({ ...b, banners: [] }));
    const sum = all.reduce((s, st) => s + st.credits, 0) + EMAIL_HERO_PRICE_CREDITS;
    return t("campaign.auto.estimate", { sum });
  })();

  // Перевод: один раз на язык и набор текстов (тип трафика, сцена), с кэшем в браузере.
  const source = useMemo(() => briefSource(b), [b.lang, b.kind, b.scene]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!ready) return;
    const keys = Object.keys(source);
    if (!keys.length) {
      setI18n({});
      return;
    }
    const key = trKey(b.lang, sourceHash(source));
    try {
      const cached = window.localStorage.getItem(key);
      if (cached) {
        setI18n(JSON.parse(cached) as CampaignI18n);
        return;
      }
    } catch {
      /* без кэша */
    }
    setI18n({});
    if (isGuest) return;
    let alive = true;
    setTranslating(true);
    void apiFetch("/api/translate-texts", { method: "POST", json: { lang: b.lang, texts: source } })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as { texts?: CampaignI18n; error?: string };
        if (!res.ok || !data.texts) throw new Error(data.error || translate("campaign.lang.fail"));
        if (!alive) return;
        setI18n(data.texts);
        try {
          window.localStorage.setItem(key, JSON.stringify(data.texts));
        } catch {
          /* без кэша */
        }
      })
      .catch((e) => alive && toast.error(e instanceof Error ? e.message : translate("campaign.lang.fail")))
      .finally(() => alive && setTranslating(false));
    return () => {
      alive = false;
    };
  }, [source, b.lang, ready, isGuest]);

  // Перевод пришёл — умолчания брифа (ещё не тронутые руками) тоже на этом языке.
  useEffect(() => {
    if (!i18n["brief.offer"] && !i18n["brief.cta"]) return;
    const en = briefDefaults(b.kind, "en");
    const now = briefDefaults(b.kind, b.lang, i18n);
    setB((p) => ({ ...p, offer: p.offer === en.offer ? now.offer : p.offer, cta: p.cta === en.cta ? now.cta : p.cta }));
  }, [i18n]); // eslint-disable-line react-hooks/exhaustive-deps

  // Превью — после паузы в наборе.
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    const id = window.setTimeout(async () => {
      try {
        const [l, p] = await Promise.all([parts.landing ? briefLandingHtml(full, browserLoader) : Promise.resolve(""), doPlayable ? briefPlayableHtml(full, browserLoader) : Promise.resolve("")]);
        if (!alive) return;
        setLandingHtml(l);
        setPlayableHtml(p);
      } catch (e) {
        if (alive) toast.error(e instanceof Error ? e.message : translate("campaign.preview.buildFail"));
      }
    }, 400);
    return () => {
      alive = false;
      window.clearTimeout(id);
    };
  }, [full, ready, parts.landing, doPlayable]); // eslint-disable-line react-hooks/exhaustive-deps

  const emailHtml = useMemo(() => buildEmailHtml(briefEmail(full)), [full]);
  /** Поле ещё не трогали руками: пустое или равно умолчанию брифа на этом языке. */
  const untouched = (p: CampaignBrief, k: "offer" | "cta" | "headline") => {
    const v = p[k].trim();
    return !v || v === briefDefaults(p.kind, p.lang, i18n)[k];
  };
  const switchKind = (kind: LandingKind) => {
    if (kind === b.kind) return;
    const d = defaultBrief(kind, b.lang);
    const now = briefDefaults(kind, b.lang, i18n);
    // Своё (оффер, заголовок, кнопка, сумма) не теряем — меняем только то, что ещё по умолчанию.
    setB((p) => ({
      ...d,
      brand: p.brand,
      logo: p.logo,
      link: p.link,
      lang: p.lang,
      ref: p.ref,
      refScene: p.refScene,
      refPalette: p.refPalette,
      pickColor: p.pickColor,
      offer: untouched(p, "offer") ? now.offer : p.offer,
      cta: untouched(p, "cta") ? now.cta : p.cta,
      headline: untouched(p, "headline") ? "" : p.headline,
    }));
  };
  // Демо до генерации — на языке интерфейса: пока кампания не начата и язык не выбран руками,
  // язык брифа следует за языком UI (ru/uk/en — готовые наборы текстов).
  useEffect(() => {
    if (!ready || !artLoaded || b.langPicked || b.lang === locale) return;
    if (b.topic.trim() || b.copy || b.tzPlan || art || autoRef.current) return;
    switchLang(locale);
  }, [ready, artLoaded, locale, b.lang]); // eslint-disable-line react-hooks/exhaustive-deps
  /** picked — язык выбран руками: после этого язык интерфейса его больше не меняет. */
  const switchLang = (lang: string, picked = false) => {
    if (picked) set("langPicked", true);
    if (lang === b.lang) return;
    const was = briefDefaults(b.kind, b.lang, i18n);
    const now = briefDefaults(b.kind, lang);
    // Свои тексты не трогаем; заменяем только то, что ещё из пресета (или перевода).
    setB((p) => ({ ...p, lang, offer: p.offer === was.offer ? now.offer : p.offer, cta: p.cta === was.cta ? now.cta : p.cta }));
  };

  /**
   * Реф: ужимаем, считаем палитру (цвета всей кампании) и разбираем картинку:
   * бренд, заголовок, оффер, кнопка — если они на ней есть, и сцена — тема для ИИ.
   */
  const pickRef = async (file: File | undefined) => {
    if (!file || !file.type.startsWith("image/")) return;
    let ref = "";
    try {
      ref = await shrinkRef(await readFile(file));
    } catch {
      toast.error(t("campaign.ref.readFail"));
      return;
    }
    const refPalette = await paletteFromImage(ref).catch(() => null);
    setB((p) => ({ ...p, ref, refPalette, pickColor: undefined, refScene: "" }));
    if (isGuest) {
      toast(t("campaign.ref.guestColors"));
      return;
    }
    setAnalyzing(true);
    try {
      const mechanic = b.landing === "wheel" || b.landing === "slot" || b.landing === "crash" ? b.landing : undefined;
      const res = await apiFetch("/api/analyze-banner-for-landing", { method: "POST", json: { source_image: ref, mechanic } });
      const data = (await res.json().catch(() => ({}))) as {
        result?: { headline?: string; subheadline?: string; cta_text?: string; brand_name?: string; background_prompt?: string };
        error?: string;
      };
      if (!res.ok || !data.result) throw new Error(data.error || t("campaign.ref.fail"));
      const r = data.result;
      // Тексты с картинки — на языке кампании (переводчик оставит как есть, если язык уже тот).
      let texts: Record<string, string> = {};
      for (const [k, v] of [["headline", r.headline], ["offer", r.subheadline], ["cta", r.cta_text]] as const) {
        if (v && v.trim()) texts[k] = v.trim();
      }
      if (Object.keys(texts).length) {
        const tr = await apiFetch("/api/translate-texts", { method: "POST", json: { lang: b.lang, texts } })
          .then((res) => (res.ok ? (res.json() as Promise<{ texts?: Record<string, string> }>) : null))
          .catch(() => null);
        if (tr?.texts) texts = { ...texts, ...tr.texts };
      }
      // Заполняем только пустое и стандартное — вписанное руками не трогаем.
      setB((p) => ({
        ...p,
        brand: p.brand.trim() || (r.brand_name ?? "").slice(0, 40),
        headline: texts.headline && untouched(p, "headline") ? texts.headline.slice(0, 60) : p.headline,
        offer: texts.offer && untouched(p, "offer") ? texts.offer.slice(0, 80) : p.offer,
        cta: texts.cta && untouched(p, "cta") ? texts.cta.slice(0, 24) : p.cta,
        refScene: (r.background_prompt ?? "").trim(),
      }));
      toast.success(t("campaign.ref.done"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("campaign.ref.fail"));
    } finally {
      setAnalyzing(false);
    }
  };
  const pickFromScreen = async () => {
    try {
      const Ctor = (window as unknown as { EyeDropper: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper;
      const { sRGBHex } = await new Ctor().open();
      if (/^#[0-9a-f]{6}$/i.test(sRGBHex)) set("pickColor", sRGBHex);
    } catch {
      /* закрыли пипетку — ничего не меняем */
    }
  };
  const pickLogo = async (file: File | undefined) => {
    // Windows без записи о .svg отдаёт файл без типа.
    const svg = !!file && /\.svg$/i.test(file.name);
    if (!file || !(svg || file.type.startsWith("image/"))) return;
    try {
      const src = await readFile(file);
      set("logo", await prepareLogo(svg ? src.replace(/^data:[^;,]*/, "data:image/svg+xml") : src));
    } catch {
      toast.error(t("campaign.ref.readFail"));
    }
  };

  const openEditor = async (part: "landing" | "playable" | "email" | "banner") => {
    try {
      if (part === "email") {
        const d = briefEmail(full);
        await persistDraft(d, !isGuest);
        router.push(`/email?draft=${encodeURIComponent(d.id)}`);
        return;
      }
      if (part === "banner") {
        const s = briefBanner(full);
        window.localStorage.setItem("dw_hub_prompt", s.prompt);
        if (b.brand.trim()) window.localStorage.setItem("brand_name", b.brand.trim());
        if (b.logo) window.localStorage.setItem("brand_logo", b.logo);
        // При мягком переходе адрес меняется позже первой отрисовки — шаблон передаём и ключом.
        window.localStorage.setItem("dw_preset_layers", s.preset);
        router.push(`/banner-layers?preset=${s.preset}`);
        return;
      }
      const { writes, route } = briefEditorDraft(full, part);
      for (const [k, v] of writes) {
        window.localStorage.setItem(k, JSON.stringify(v));
        forgetProject(k); // открываем как новый проект
      }
      router.push(route);
    } catch {
      toast.error(t("campaign.preview.draftFail"));
    }
  };

  const downloadAll = async () => {
    setZipping(true);
    try {
      saveBlob(await buildCampaignZip(full, browserLoader, { playable: doPlayable }), `${campaignSlug(b)}-campaign.zip`);
      toast.success(t("campaign.zip.done"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("campaign.zip.fail"));
    } finally {
      setZipping(false);
    }
  };

  const tabs: { id: Tab; label: string; icon: typeof Mail; on: boolean }[] = [
    { id: "landing", label: t("campaign.tabs.landing"), icon: MonitorSmartphone, on: parts.landing },
    { id: "playable", label: t("campaign.tabs.playable"), icon: Gamepad2, on: doPlayable },
    { id: "email", label: t("campaign.tabs.email"), icon: Mail, on: parts.email },
    { id: "banner", label: t("campaign.tabs.banner"), icon: Megaphone, on: parts.banner },
  ];
  // Сняли галочку с открытой вкладки — на первую оставшуюся.
  const shownTabs = tabs.filter((t) => t.on).map((t) => t.id).join(",");
  useEffect(() => {
    const list = shownTabs.split(",") as Tab[];
    if (list.length && !list.includes(tab)) setTab(list[0]);
  }, [shownTabs, tab]);
  const accent = briefAccent(b);
  const needsScene = b.landing === "scene" || showPlayable;

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-6 p-4 lg:flex-row lg:items-start lg:p-6">
      <section className="flex w-full flex-col gap-4 lg:sticky lg:top-6 lg:w-[420px] lg:shrink-0">
        <div>
          <p className="ds-caption">{t("campaign.header.overline")}</p>
          <h1 className="ds-h1 mt-1">{t("campaign.header.title")}</h1>
          <p className="mt-1 ds-caption">{t("campaign.header.sub")}</p>
        </div>

        <ModeSwitch mode={toolMode} onChange={setToolMode} />

        {simpleMode ? (
          <SimpleCampaignPanel
            auto={auto}
            busy={autoBusy || copying || lucky.running}
            estimate={simpleEstimate}
            showPlayable={showPlayable}
            brief={b}
            run={{ steps: lucky.steps, running: lucky.running, notEnough: lucky.notEnough }}
            cost={simpleCost}
            costNote={simpleCostNote}
            bannerImages={(art?.banners?.length ? art.banners : [{ image: art?.banner ?? "" }]).map((x) => x?.image || undefined)}
            bannerCost={BANNER_PRICE_CREDITS}
            editCost={simpleCost}
            onRun={(i) => void runSimple(i)}
            onConfirm={(c) => void confirmSimple(c)}
            onEditTz={() => startAuto(null)}
            onRetry={retrySimple}
            onCancel={lucky.cancel}
            onDownload={() => void downloadAll()}
            onRetryBanner={(i) => void retryBanner(i)}
            onAcceptBanner={(i) => patchCheck(i, { accepted: true })}
            onEditStyle={editStyle}
            reqsFor={reqsFor}
            zipping={zipping}
          />
        ) : (
          <>
          <div>
            <div role="tablist" className="mb-2 grid grid-cols-2 gap-2">
              {(
                [
                  ["topic", t("campaign.tz.modeTopic")],
                  ["tz", t("campaign.tz.modeTz")],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={topicMode === id}
                  onClick={() => setTopicMode(id)}
                  className={`rounded-lg border px-3 py-2 text-sm transition ${topicMode === id ? CHIP_ON : CHIP_OFF}`}
                >
                  {label}
                </button>
              ))}
            </div>
            {topicMode === "topic" ? (
              <>
                <label htmlFor="campaign-topic" className="mb-1.5 block ds-caption">{t("campaign.tz.topicLabel")}</label>
                <input
                  id="campaign-topic"
                  value={b.topic}
                  maxLength={200}
                  onChange={(e) => setB((p) => ({ ...p, topic: e.target.value, ...(e.target.value.trim() ? {} : { autoHeadline: "" }) }))}
                  className={INPUT}
                  placeholder={t("campaign.tz.topicPlaceholder")}
                />
              </>
            ) : (
              <div className="flex flex-col gap-2">
                <p className="ds-caption">
                  {t("campaign.tz.hint")}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={tzBusy}
                    onClick={() => tzFile.current?.click()}
                    className={`inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg border border-dashed px-3 text-sm transition disabled:opacity-60 ${CHIP_OFF}`}
                  >
                    {tzBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                    {tzBusy ? t("campaign.tz.parsing") : t("campaign.tz.upload")}
                  </button>
                  <input
                    ref={tzFile}
                    type="file"
                    accept=".docx,.pdf,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) void parseTz(f);
                    }}
                  />
                </div>
                <textarea
                  id="campaign-tz"
                  value={tzText}
                  onChange={(e) => setTzText(e.target.value)}
                  rows={4}
                  placeholder={t("campaign.tz.textPlaceholder")}
                  className="w-full rounded-lg border border-border bg-elevated px-3 py-2 text-sm outline-none focus:border-accent-green"
                />
                <button
                  type="button"
                  disabled={tzBusy || !tzText.trim()}
                  onClick={() => void parseTz()}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-accent-green px-3 text-sm font-semibold text-on-accent transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  {tzBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} {t("campaign.tz.parseText")}
                </button>
                {tzFilled.length ? (
                  <p className="ds-caption">
                    {t("campaign.tz.filled", { list: tzFilled.join(", ") })}{b.topic ? <> {t("campaign.tz.topic")} <b className="text-foreground">{b.topic}</b>.</> : null}
                  </p>
                ) : null}
                {b.tzPlan ? <TzPlanCard plan={b.tzPlan} kind={b.kind} /> : null}
              </div>
            )}
          </div>

          <fieldset>
            <legend className="mb-1.5 ds-caption">{t("campaign.parts.legend")}</legend>
            <div className="flex flex-wrap gap-2">
              {CAMPAIGN_PARTS.filter((p) => p.id !== "playable" || showPlayable).map((p) => {
                const on = parts[p.id];
                // Хотя бы одна часть остаётся.
                const last = on && CAMPAIGN_PARTS.filter((x) => parts[x.id] && (x.id !== "playable" || showPlayable)).length === 1;
                return (
                  <label
                    key={p.id}
                    className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm transition ${on ? CHIP_ON : CHIP_OFF} ${last ? "cursor-not-allowed opacity-70" : ""}`}
                    title={last ? t("campaign.parts.keepOne") : undefined}
                  >
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={last}
                      onChange={(e) => setB((prev) => ({ ...prev, parts: { ...briefParts(prev), [p.id]: e.target.checked } }))}
                      className="h-4 w-4 accent-[var(--accent-green,#c6ff3d)]"
                    />
                    {partName(p.id, p.label)}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="flex flex-col gap-2">
            <div className="flex items-start justify-between gap-3">
              <p className="ds-caption">
                {planning ? (
                  <span className="inline-flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {t("campaign.lucky.picking")}</span>
                ) : copying ? (
                  <span className="inline-flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {t("campaign.lucky.copying")}</span>
                ) : !topic ? (
                  t("campaign.lucky.needTopic")
                ) : roll ? (
                  <>
                    {t("campaign.lucky.planTheme")} <b className="text-foreground">{roll.themeName}</b> · {t("campaign.lucky.planScene")} <b className="text-foreground">{sceneLabel(roll.scene)}</b>.{" "}
                    {t("campaign.lucky.planRest", { parts: CAMPAIGN_PARTS.filter((p) => parts[p.id] && (p.id !== "playable" || showPlayable)).map((p) => partName(p.id, p.label).toLowerCase()).join(", ") })}
                  </>
                ) : (
                  t("campaign.lucky.choosing")
                )}
              </p>
              <button
                type="button"
                onClick={rerollLucky}
                disabled={lucky.running || planning}
                title={t(topic ? "campaign.lucky.otherSceneTopic" : b.refScene ? "campaign.lucky.otherSceneRef" : "campaign.lucky.otherTheme")}
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs transition disabled:opacity-50 ${CHIP_OFF}`}
              >
                <Dices className="h-3.5 w-3.5" /> {t("campaign.lucky.other")}
              </button>
            </div>
            <AssetRunPanel
              title={t("campaign.lucky.build")}
              plan={luckyPlan}
              steps={lucky.steps}
              running={lucky.running}
              notEnough={lucky.notEnough}
              credits={luckyCredits}
              onStart={startLucky}
              onCancel={lucky.cancel}
              disabled={!roll || planning || copying || !topic}
            />
            {art ? (
              <p className="ds-caption">
                {t("campaign.lucky.art", { theme: art.themeName, scene: sceneLabel(art.scene) })}
                {art.scene !== b.scene ? t("campaign.lucky.artOtherScene") : ""}.{" "}
                <button type="button" onClick={() => setArt(null)} disabled={lucky.running} className="text-foreground/80 underline-offset-2 hover:text-foreground hover:underline">
                  {t("campaign.lucky.removeArt")}
                </button>{" "}·{" "}
                <Link href="/campaign/view" className="text-foreground/80 underline-offset-2 hover:text-foreground hover:underline">
                  {t("campaign.lucky.viewPage")}
                </Link>
              </p>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(["casino", "sport"] as LandingKind[]).map((k) => (
              <button key={k} type="button" onClick={() => switchKind(k)} aria-pressed={b.kind === k} className={`rounded-lg border px-3 py-2 text-sm transition ${b.kind === k ? CHIP_ON : CHIP_OFF}`}>
                {kindName(k)}
              </button>
            ))}
          </div>

          {/* Найти по сайту: лого (уйдёт в баннер и шапку письма), название и фирменный цвет. */}
          <BrandLookup
            onFound={(f) =>
              setB((p) => ({
                ...p,
                brand: f.brandName || p.brand,
                logo: f.logoDataUrl,
                // Фирменный цвет — гаммой кампании, если её не задали пипеткой и нет рефа.
                ...(/^#[0-9a-f]{6}$/i.test(f.accentHex) && !p.pickColor && !p.ref ? { pickColor: f.accentHex } : {}),
              }))
            }
          />
          <div className="flex gap-2">
            <div className="flex-1">
              <label className="mb-1.5 block ds-caption">{t("campaign.brand.label")}</label>
              <input value={b.brand} maxLength={40} onChange={(e) => set("brand", e.target.value)} className={INPUT} placeholder={b.logo ? t("campaign.brand.placeholderLogo") : t("campaign.brand.placeholder")} />
            </div>
            <div>
              <label className="mb-1.5 block ds-caption">{t("campaign.brand.logo")}</label>
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => logoInput.current?.click()} className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-lg border border-border bg-elevated" aria-label={t("campaign.brand.uploadLogo")}>
                  {b.logo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={b.logo} alt="" className="logo-tile h-full w-full object-contain p-0.5" />
                  ) : (
                    <Upload className="h-4 w-4 text-muted-foreground" />
                  )}
                </button>
                {b.logo ? (
                  <button type="button" onClick={() => set("logo", "")} aria-label={t("campaign.brand.removeLogo")} className="flex h-10 w-8 items-center justify-center text-muted-foreground hover:text-foreground">
                    <Trash2 className="h-4 w-4" />
                  </button>
                ) : null}
                <input ref={logoInput} type="file" accept="image/*,.svg" className="hidden" onChange={(e) => void pickLogo(e.target.files?.[0])} />
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block ds-caption">{t("campaign.ref.label")}</label>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => refInput.current?.click()}
                className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-dashed border-border bg-elevated"
                aria-label={t("campaign.ref.upload")}
              >
                {b.ref ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={b.ref} alt="" className="h-full w-full object-cover" />
                ) : (
                  <Upload className="h-5 w-5 text-muted-foreground" />
                )}
              </button>
              <div className="min-w-0 flex-1 ds-caption">
                {analyzing ? (
                  <span className="inline-flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {t("campaign.ref.analyzing")}</span>
                ) : b.ref ? (
                  <>
                    {b.refScene ? <span className="line-clamp-3">{t("campaign.ref.scene", { scene: b.refScene })}</span> : t("campaign.ref.colorsOnly")}
                    <span className="mt-1 flex gap-3">
                      <button type="button" onClick={() => refInput.current?.click()} className="text-foreground/80 hover:text-foreground">{t("campaign.ref.replace")}</button>
                      <button type="button" onClick={() => setB((p) => ({ ...p, ref: "", refScene: "", refPalette: null }))} className="text-foreground/80 hover:text-foreground">{t("campaign.ref.remove")}</button>
                    </span>
                  </>
                ) : (
                  t("campaign.ref.hint")
                )}
              </div>
              <input ref={refInput} type="file" accept="image/*" className="hidden" onChange={(e) => { void pickRef(e.target.files?.[0]); e.target.value = ""; }} />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block ds-caption">{t("campaign.color.label")}</label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => set("pickColor", undefined)}
                aria-pressed={!b.pickColor}
                title={b.ref ? t("campaign.color.fromRef") : t("campaign.color.uploadRef")}
                className={`flex h-10 items-center gap-2 rounded-lg border px-2.5 text-sm transition ${!b.pickColor ? CHIP_ON : CHIP_OFF}`}
              >
                <span className="h-4 w-4 rounded-full ring-2 ring-[var(--bg-panel,#111)]" style={{ background: briefAccent({ ...b, pickColor: undefined }) }} />
                {b.ref ? t("campaign.color.autoRef") : t("campaign.color.auto")}
              </button>
              {hasEyeDropper ? (
                <button type="button" onClick={() => void pickFromScreen()} title={t("campaign.color.eyedropperTitle")} className={`flex h-10 items-center gap-1.5 rounded-lg border px-2.5 text-sm transition ${CHIP_OFF}`}>
                  <Pipette className="h-4 w-4" /> {t("campaign.color.eyedropper")}
                </button>
              ) : null}
              <label title={t("campaign.color.pick")} className={`relative flex h-10 cursor-pointer items-center gap-2 rounded-lg border px-2.5 text-sm transition ${b.pickColor ? CHIP_ON : CHIP_OFF}`}>
                <span className="h-5 w-5 rounded-full ring-1 ring-white/30" style={{ background: b.pickColor ?? accent }} />
                {b.pickColor ? b.pickColor.toUpperCase() : t("campaign.color.own")}
                <input type="color" value={b.pickColor ?? accent} onChange={(e) => set("pickColor", e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
              </label>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block ds-caption">{t("campaign.lang.label")}</label>
            <select value={b.lang} onChange={(e) => switchLang(e.target.value, true)} className={INPUT}>
              {EU_LANGS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
            {!isBuiltInLang(b.lang) ? (
              <p className="mt-1.5 ds-caption">
                {translating ? (
                  <span className="inline-flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {t("campaign.lang.translating")}</span>
                ) : isGuest && !Object.keys(i18n).length ? (
                  t("campaign.lang.guest")
                ) : (
                  t("campaign.lang.done")
                )}
              </p>
            ) : null}
          </div>

          <div>
            <label className="mb-1.5 block ds-caption">{t("campaign.fields.headline")}</label>
            <input value={b.headline} maxLength={60} onChange={(e) => set("headline", e.target.value)} className={INPUT} placeholder={briefHeadline({ ...full, headline: "" })} />
          </div>
          <div>
            <label className="mb-1.5 block ds-caption">{t("campaign.fields.offer")}</label>
            <input value={b.offer} maxLength={80} onChange={(e) => set("offer", e.target.value)} className={INPUT} />
          </div>
          <div className="flex gap-2">
            <div className="flex-1">
              <label className="mb-1.5 block ds-caption">{t("campaign.fields.amount")}</label>
              <input type="number" min={1} value={b.amount} onChange={(e) => set("amount", Math.max(1, Number(e.target.value) || 1))} className={INPUT} />
            </div>
            <div className="w-28">
              <label className="mb-1.5 block ds-caption">{t("campaign.fields.unit")}</label>
              <input value={b.unit} maxLength={12} onChange={(e) => set("unit", e.target.value)} className={INPUT} />
            </div>
          </div>
          <div className="flex gap-2">
            <div className="w-40">
              <label className="mb-1.5 block ds-caption">{t("campaign.fields.cta")}</label>
              <input value={b.cta} maxLength={24} onChange={(e) => set("cta", e.target.value)} className={INPUT} />
            </div>
            <div className="flex-1">
              <label className="mb-1.5 block ds-caption">{t("campaign.fields.link")}</label>
              <input type="url" value={b.link} onChange={(e) => set("link", e.target.value)} className={INPUT} placeholder={t("campaign.fields.linkPlaceholder")} />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block ds-caption">{t("campaign.fields.mechanic")}</label>
            <div className="grid grid-cols-2 gap-2">
              {LANDING_OPTIONS[b.kind].map((o) => (
                <button key={o.id} type="button" onClick={() => set("landing", o.id)} aria-pressed={b.landing === o.id} className={`rounded-lg border px-2 py-2 text-sm transition ${b.landing === o.id ? CHIP_ON : CHIP_OFF}`}>
                  {mechanicName(o.id, o.label)}
                </button>
              ))}
            </div>
          </div>
          {needsScene ? (
            <div>
              <label className="mb-1.5 block ds-caption">{b.landing === "scene" ? t("campaign.fields.sceneBoth") : t("campaign.fields.scenePlayable")}</label>
              <select value={b.scene} onChange={(e) => set("scene", e.target.value as CampaignBrief["scene"])} className={INPUT}>
                {SCENES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {sceneName(s.id, s.label)}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => void downloadAll()}
            disabled={zipping}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent-green px-4 text-sm font-semibold text-on-accent transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            <Download className="h-4 w-4" /> {zipping ? t("campaign.zip.busy") : t("campaign.zip.download")}
          </button>
          <p className="-mt-2 ds-caption">{t("campaign.zip.refNote")}</p>
          </>
        )}
      </section>

      <section className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          {tabs
            .filter((t) => t.on)
            .map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                aria-pressed={tab === t.id}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm transition ${tab === t.id ? CHIP_ON : CHIP_OFF}`}
              >
                <t.icon className="h-4 w-4" /> {t.label}
              </button>
            ))}
        </div>

        <div className="flex justify-center rounded-2xl border border-border bg-card p-3">
          {tab === "landing" ? (
            <iframe title={t("campaign.preview.landing")} srcDoc={landingHtml} sandbox="allow-scripts" className="block h-[720px] w-full max-w-[400px] rounded-xl border border-border bg-black" />
          ) : tab === "playable" ? (
            <iframe title={t("campaign.preview.playable")} srcDoc={playableHtml} sandbox="allow-scripts" className="block w-full max-w-[340px] rounded-xl border border-border bg-black" style={{ aspectRatio: "9 / 16" }} />
          ) : tab === "email" ? (
            <div className="flex w-full flex-col items-center gap-2 overflow-x-auto">
              {heroBusy ? (
                <p className="inline-flex items-center gap-1.5 ds-caption">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> {t("campaign.preview.heroBusy")}
                </p>
              ) : art?.banner && !art.emailHero ? (
                <button type="button" onClick={() => void makeEmailHero(art.banner!)} className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm transition ${CHIP_OFF}`}>
                  <ImageIcon className="h-4 w-4" /> {t("campaign.preview.makeHero", { credits: EMAIL_HERO_PRICE_CREDITS })}
                </button>
              ) : null}
              <iframe title={t("campaign.preview.email")} srcDoc={emailHtml} sandbox="" className="mx-auto block h-[720px] w-[640px] rounded-xl border border-border bg-white" />
            </div>
          ) : (
            art?.banner || art?.banners?.some(Boolean) ? (
              <div className="flex w-full flex-col items-center gap-4">
                {(art.banners?.length ? art.banners : [{ name: t("campaign.lucky.banner"), aspect: "16:9", image: art.banner ?? "" }]).map((bn, i) =>
                  bn?.image ? (
                    <figure key={i} className="flex w-full max-w-2xl flex-col items-center gap-1.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={bn.image} alt={bn.name} className="max-h-[70vh] w-auto max-w-full rounded-xl border border-border" />
                      <figcaption className="ds-caption">{bn.name} · {bn.aspect}</figcaption>
                    </figure>
                  ) : null,
                )}
                <p className="ds-caption">{t("campaign.preview.bannersNote")}</p>
              </div>
            ) : (
            <div className="flex w-full max-w-xl flex-col items-center gap-3 py-10 text-center">
              <ImageIcon className="h-8 w-8 text-muted-foreground" />
              <p className="ds-h4">{t("campaign.preview.bannerEmpty")}</p>
              <p className="ds-caption">
                {t("campaign.preview.bannerEmptyHint", { prompt: briefBanner(b).prompt })}
              </p>
            </div>
            )
          )}
        </div>

        <div className={`flex flex-wrap items-center justify-center gap-2 ${tab === "email" && !emailEditor ? "hidden" : ""}`}>
          <button
            type="button"
            onClick={() => void openEditor(tab)}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-4 text-sm font-medium transition hover:bg-white/5"
          >
            <ExternalLink className="h-4 w-4" />
            {t(tab === "landing" ? "campaign.preview.openLanding" : tab === "playable" ? "campaign.preview.openPlayable" : tab === "email" ? "campaign.preview.openEmail" : "campaign.preview.openBanner")}
          </button>
        </div>
        <p className="text-center ds-caption">
          {tab === "landing"
            ? t("campaign.preview.noteLanding", { headline: briefHeadline(full) })
            : tab === "playable"
              ? t("campaign.preview.notePlayable")
              : tab === "email"
                ? t("campaign.preview.noteEmail")
                : t("campaign.preview.noteBanner")}
        </p>
      </section>
    </div>
  );
}

/** «Как поняли ТЗ»: что делаем и почему — выбор креативов по ТЗ. */
function TzPlanCard({ plan, kind }: { plan: CampaignTzPlan; kind: LandingKind }) {
  const t = useT();
  const sceneLabel = (id: string | null) => (id ? sceneName(id, SCENES.find((s) => s.id === id)?.label) : "");
  const mech = LANDING_OPTIONS[kind].some((o) => o.id === plan.landing.mechanic) ? mechanicName(plan.landing.mechanic) : plan.landing.mechanic;
  const rows: { on: boolean; title: string; what: string; why: string }[] = [
    { on: plan.landing.make, title: t("campaign.tabs.landing"), what: plan.landing.mechanic === "scene" ? t("campaign.plan.game", { name: sceneLabel(plan.landing.scene) }) : mech, why: plan.landing.why },
    { on: plan.playable.make, title: t("campaign.tabs.playable"), what: plan.playable.scene ? t("campaign.plan.quoted", { name: sceneLabel(plan.playable.scene) }) : "", why: plan.playable.why },
    {
      on: plan.banner.make,
      title: (plan.banners ?? []).length > 1 ? t("campaign.plan.banners", { n: plan.banners.length }) : t("campaign.tabs.banner"),
      what: (plan.banners ?? []).length > 1 ? plan.banners.map((bn) => `${bn.name} ${bn.aspect}`).join("; ") : plan.bannerText ? `«${plan.bannerText}»` : "",
      why: plan.banner.why,
    },
    { on: plan.email.make, title: t("campaign.tabs.email"), what: emailTemplateName(plan.email.template, EMAIL_TEMPLATES.find((x) => x.id === plan.email.template)?.name), why: plan.email.why },
  ];
  return (
    <div className="space-y-2 rounded-lg border border-border bg-elevated/60 p-3 text-sm">
      <p className="font-semibold">{t("campaign.plan.title")}</p>
      {plan.summary ? <p className="ds-caption">{plan.summary}</p> : null}
      <ul className="space-y-1.5">
        {rows.map((r) => (
          <li key={r.title} className={r.on ? "" : "opacity-50"}>
            <b>{r.title}</b>
            {r.on ? (r.what ? <> — {r.what}</> : null) : t("campaign.plan.skip")}
            {r.why ? <span className="block ds-caption">{r.why}</span> : null}
          </li>
        ))}
      </ul>
      {plan.notes.length ? (
        <div className="ds-caption">
          <p className="font-medium text-foreground/80">{t("campaign.plan.notes")}</p>
          <ul className="list-disc pl-4">
            {plan.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
