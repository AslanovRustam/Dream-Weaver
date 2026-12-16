"use client";

import { LivePreview } from "@/components/LivePreview";
import { track } from "@/lib/analytics";
import { translate, translateX, useT } from "@/lib/i18n";
import { sceneName } from "@/lib/i18n/labels";
// Landing-generator — full "create from scratch" flow, structured like the
// Banner-generator: three columns on desktop (templates / settings / result),
// a step wizard on mobile (Назад + sticky tr("landing.common.generateVerb")). Generation is
// client-side today (see src/lib/landingGen.ts) but the shape matches the
// banner so a real API can be slotted in later.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { BriefUploader } from "@/components/BriefUploader";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronDown,
  ArrowLeft,
  Filter,
  Image as ImageIcon,
  Search,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { getBrandSettings } from "@/components/SettingsDrawer";
import { MobileScrim } from "@/components/MobileScrim";
import { ToolCoachmark } from "@/components/ToolCoachmark";
import { SettingsSection, SectionDots } from "@/components/SettingsSection";
import { CREATIVE_LANGUAGES, creativeLangShort } from "@/lib/creative-language";
import { useGeneration } from "@/lib/generation-context";
import { setUnsavedWork } from "@/lib/unsaved-work";
import { useAuthGate } from "@/components/AuthGate";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ModeSwitch } from "@/components/simple/ModeSwitch";
import { useToolMode } from "@/components/simple/useToolMode";
import { SimpleLandingPanel } from "@/components/landing/simple/SimpleLandingPanel";
import {
  LANDING_SECTIONS,
  LANDING_TEMPLATE_CATEGORIES,
  LANDING_TEMPLATE_BY_ID,
  accentForVertical,
  normalizeLandingLang,
  type LandingInput,
  type LandingSectionId,
  type LandingTemplate,
  type LandingTextOverrides,
  type LandingVertical,
} from "@/lib/landingGen";

type MobileTab = "templates" | "settings" | "result";
type Status = "idle" | "loading" | "done" | "error";

// MVP: default to an interactive template (wheel/slot/crash are the only
// selectable ones). gambling-bonus and other static templates are "Скоро".
const DEFAULT_TEMPLATE = "gambling-wheel";

type BannerSeed = {
  brand_name?: string;
  brand_logo?: string;
  subject?: string;
  language?: string;
  banner_text?: string;
  vertical?: LandingVertical;
  from_banner?: boolean;
};

const ALL_ON: Record<LandingSectionId, boolean> = {
  hero: true,
  benefits: true,
  howto: true,
  trust: true,
  cta: true,
  footer: true,
};

/** Template name/description in the UI language (data lives in landingGen). */
function tplName(tp: LandingTemplate): string {
  if (tp.interactive === "scene" && tp.scenePick) {
    const sid = tp.scenePick.replace(/^scene-/, "");
    return translate("landing.gen.tplScene", { name: sceneName(sid, tp.name.replace(/ — премиум$/, "")) });
  }
  return translateX(`landing.gen.tpl.${tp.id}.name`, tp.name);
}
function tplDesc(tp: LandingTemplate): string {
  if (tp.interactive === "scene") {
    return tp.description.replace("Премиум-сцена первым экраном, ниже бонусы, игры, отзывы и FAQ.", translate("landing.gen.tplSceneDesc"));
  }
  return translateX(`landing.gen.tpl.${tp.id}.desc`, tp.description);
}

const VERTICAL_LABEL: Record<LandingVertical, string> = {
  betting: "Sport",
  gambling: "Gambling",
  sport: "Sport",
};

function compressImageFile(file: File | null, setter: (v: string) => void, maxPx = 256) {
  if (!file) return;
  const isSvg = file.type === "image/svg+xml" || /\.svg$/i.test(file.name);
  if (!isSvg && !file.type.startsWith("image/")) {
    alert(translate("landing.gen.needImage"));
    return;
  }
  if (file.size > 8 * 1024 * 1024) {
    alert(translate("landing.gen.tooBig"));
    return;
  }
  const draw = (src: string, asPng: boolean) => {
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
        setter(src);
        return;
      }
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      setter(canvas.toDataURL(asPng ? "image/png" : "image/jpeg", 0.85));
    };
    img.onerror = () => alert(translate("landing.gen.processFail"));
    img.src = src;
  };
  const reader = new FileReader();
  reader.onerror = () => alert(translate("landing.gen.readFail"));
  if (isSvg) {
    reader.onload = () => {
      const text = reader.result;
      if (typeof text !== "string") return;
      draw(`data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(text)))}`, true);
    };
    reader.readAsText(file);
  } else {
    reader.onload = () => {
      const r = reader.result;
      if (typeof r === "string") draw(r, false);
    };
    reader.readAsDataURL(file);
  }
}

// Cap how many landing drafts we keep in localStorage. Each generation minted a
// new dw:landingProject:<id> entry (with a possibly-large base64 hero) and
// nothing ever pruned them, so storage grew unbounded until quota errors made
// edits silently stop saving. Keep the newest N, drop the rest.
const LANDING_PROJECT_PREFIX = "dw:landingProject:";
const MAX_LANDING_PROJECTS = 20;

function pruneLandingProjects() {
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(LANDING_PROJECT_PREFIX)) keys.push(k);
    }
    if (keys.length <= MAX_LANDING_PROJECTS) return;
    keys.sort(
      (a, b) =>
        parseInt(a.slice(LANDING_PROJECT_PREFIX.length), 36) -
        parseInt(b.slice(LANDING_PROJECT_PREFIX.length), 36),
    );
    keys
      .slice(0, keys.length - MAX_LANDING_PROJECTS)
      .forEach((k) => window.localStorage.removeItem(k));
  } catch {
    /* storage unavailable — ignore */
  }
}

export function LandingGenApp() {
  const tr = useT();
  const { isGuest, openGate } = useAuthGate();
  const [templateId, setTemplateId] = useState(() => {
    if (typeof window !== "undefined") {
      try {
        const fromUrl = new URLSearchParams(window.location.search).get("template");
        if (fromUrl && LANDING_TEMPLATE_BY_ID.get(fromUrl)?.interactive) return fromUrl;
      } catch {
        /* ignore */
      }
    }
    return DEFAULT_TEMPLATE;
  });
  const template = LANDING_TEMPLATE_BY_ID.get(templateId) ?? LANDING_TEMPLATE_BY_ID.get(DEFAULT_TEMPLATE)!;

  const [subject, setSubject] = useState("");
  const [occasion, setOccasion] = useState("");
  const [brandName, setBrandName] = useState("");
  const [brandLogo, setBrandLogo] = useState("");
  const [language, setLanguage] = useState("auto");
  const [sections, setSections] = useState<Record<LandingSectionId, boolean>>(ALL_ON);
  const [ctaText, setCtaText] = useState("");
  const [offerDetails, setOfferDetails] = useState("");
  const applyBrief = (f: Record<string, string>) => {
    if (f.subject) setSubject(f.subject);
    if (f.occasion) setOccasion(f.occasion);
    if (f.brandName) setBrandName(f.brandName);
    if (f.ctaText) setCtaText(f.ctaText);
    if (f.offerDetails) setOfferDetails(f.offerDetails);
  };

  const [status, setStatus] = useState<Status>("idle");
  // The template gallery and the settings are shown ONE AT A TIME (on every
  // breakpoint): browse tiles first, pick one → settings, "back" → tiles.
  // A deep-link (?template=id) opens straight in settings.
  const [mobileTab, setMobileTab] = useState<MobileTab>(() => {
    if (typeof window !== "undefined") {
      try {
        const t = new URLSearchParams(window.location.search).get("template");
        if (t && LANDING_TEMPLATE_BY_ID.has(t)) return "settings";
      } catch {
        /* ignore */
      }
    }
    return "templates";
  });

  const gen = useGeneration();
  const router = useRouter();
  // Лендинг на сцене живёт в своём редакторе: ссылка ?template=<сцена> ведёт туда, а не в блочный.
  useEffect(() => {
    if (template.interactive === "scene" && template.scenePick) router.replace(`/landing/scene?pick=${template.scenePick}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [fromBanner, setFromBanner] = useState(false);
  const [bannerVertical, setBannerVertical] = useState<LandingVertical>("gambling");
  const [useBannerHero, setUseBannerHero] = useState(true);
  const [brandExpanded, setBrandExpanded] = useState(false);
  const bannerImage = gen.imageUrl ?? "";

  // Signal unsaved work (a typed offer) so the header can warn before the user
  // switches sections and loses it. Landing generates by navigating to the
  // editor, so the offer text is the dirty signal (no in-component result).
  useEffect(() => {
    // Dirty on the PRIMARY field (тема лендинга) too, not just the optional
    // offer text — otherwise filling only the required field left leaving unguarded.
    const dirty = subject.trim() !== "" || offerDetails.trim() !== "";
    setUnsavedWork(dirty ? "landing" : null);
    return () => setUnsavedWork(null);
  }, [subject, offerDetails]);

  const logoInputRef = useRef<HTMLInputElement>(null);
  // Runs the mount handoff exactly once. The effect consumes a one-time seed
  // (removeItem) and reads brand defaults, so it is NOT idempotent — without
  // this guard React StrictMode's double-invoke re-reads the now-empty defaults
  // and clobbers the seed-applied brand/language.
  const initedRef = useRef(false);

  useEffect(() => {
    if (initedRef.current) return;
    initedRef.current = true;
    document.title = tr("landing.gen.docTitle");
    const b = getBrandSettings();
    setBrandName(b.brand_name);
    setBrandLogo(b.brand_logo);
    let lang = b.language || "auto";

    if (typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem("dw:landingSeed");
        if (raw) {
          const s = JSON.parse(raw) as BannerSeed;
          if (s.brand_name) setBrandName(s.brand_name);
          if (s.brand_logo) setBrandLogo(s.brand_logo);
          if (s.subject) setSubject(s.subject);
          if (s.language) lang = s.language;
          if (s.from_banner) {
            setFromBanner(true);
            // Из баннера — режим «по баннеру» живёт в продвинутой форме; выбор режима не запоминаем.
            // Хук режима объявлен ниже и при монтировании читает память — переключаем после него.
            setTimeout(() => showToolMode("advanced"), 0);
            if (s.vertical) setBannerVertical(s.vertical);
          }
          window.localStorage.removeItem("dw:landingSeed");
          setMobileTab("settings");
          toast.success(tr("landing.gen.brandTransferred"));
        }
      } catch {
        /* ignore malformed seed */
      }
    }
    try {
      if (new URLSearchParams(window.location.search).get("template")) {
        setMobileTab("settings");
      }
    } catch {
      /* ignore */
    }
    setLanguage(lang);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectTemplate = (t: LandingTemplate) => {
    track("landing_template_selected", { template: t.id });
    if (t.interactive === "wheel") {
      router.push("/wheel");
      return;
    }
    if (t.interactive === "slot") {
      router.push("/slot");
      return;
    }
    if (t.interactive === "crash") {
      router.push("/crash");
      return;
    }
    if (t.interactive === "match") {
      router.push("/match");
      return;
    }
    if (t.interactive === "scene" && t.scenePick) {
      router.push(`/landing/scene?pick=${t.scenePick}`);
      return;
    }
    setTemplateId(t.id);
    setMobileTab("settings");
  };

  const toggleSection = (id: LandingSectionId) =>
    setSections((prev) => ({ ...prev, [id]: !prev[id] }));

  const sectionsOn = Object.values(sections).some(Boolean);
  const canGenerate =
    isGuest || (subject.trim().length > 0 && sectionsOn && status !== "loading");

  const [openSec, setOpenSec] = useState({
    subject: true,
    occasion: false,
    brand: false,
    structure: true,
    cta: false,
  });
  const toggleSec = (id: keyof typeof openSec) => setOpenSec((p) => ({ ...p, [id]: !p[id] }));
  const landSections = fromBanner
    ? [
        { id: "structure", title: tr("landing.gen.secStructure"), done: sectionsOn },
        { id: "cta", title: tr("landing.gen.secCta"), done: true },
      ]
    : [
        { id: "subject", title: tr("landing.common.topic"), done: subject.trim().length > 0 },
        { id: "occasion", title: tr("landing.gen.secOccasion"), done: true },
        { id: "brand", title: tr("landing.common.brand"), done: true },
        { id: "structure", title: tr("landing.gen.secStructure"), done: sectionsOn },
        { id: "cta", title: tr("landing.gen.secCta"), done: true },
      ];
  const vertical = fromBanner ? bannerVertical : template.vertical;
  const accent = fromBanner ? accentForVertical(bannerVertical) : template.accent;
  const heroFromBanner = fromBanner && useBannerHero && Boolean(bannerImage);

  const persistBrand = () => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem("brand_name", brandName);
      if (brandLogo) window.localStorage.setItem("brand_logo", brandLogo);
      else window.localStorage.removeItem("brand_logo");
      window.localStorage.setItem("brand_language", language);
    } catch {
      /* quota — ignore */
    }
  };

  // Простой режим: ТЗ → движок ТЗ решает, какой лендинг, и ведёт дальше сам
  // (SimpleLandingPanel). Продвинутый — галерея и настройки, как было.
  const [toolMode, setToolMode, showToolMode] = useToolMode("landing");
  const simpleMode = toolMode === "simple";

  /** Блочный лендинг из простого режима: тот же проект, что у «Сгенерировать», плюс тексты из ТЗ. */
  const openBlocksFromTz = (inputObj: LandingInput, overrides: LandingTextOverrides) => {
    const projectId = Date.now().toString(36);
    const lang = normalizeLandingLang(inputObj.language);
    window.localStorage.setItem(
      `${LANDING_PROJECT_PREFIX}${projectId}`,
      JSON.stringify({ input: inputObj, languages: [lang], overridesByLang: { [lang]: overrides } }),
    );
    pruneLandingProjects();
    router.push(`/landing/editor/${projectId}`);
  };

  const onGenerate = () => {
    if (isGuest) {
      openGate();
      return;
    }
    if (subject.trim().length === 0) {
      toast.error(tr("landing.gen.needTopic"));
      return;
    }
    if (!sectionsOn) {
      toast.error(tr("landing.gen.needBlock"));
      return;
    }
    persistBrand();
    setStatus("loading");
    try {
      const inputObj: LandingInput = {
        vertical,
        accent,
        brandName,
        brandLogo,
        language,
        subject,
        occasion,
        sections,
        ctaText,
        offerDetails,
        heroImage: heroFromBanner ? bannerImage : "",
      };
      const projectId = Date.now().toString(36);
      window.localStorage.setItem(
        `${LANDING_PROJECT_PREFIX}${projectId}`,
        JSON.stringify({
          input: inputObj,
          languages: [normalizeLandingLang(language)],
          overridesByLang: {},
        }),
      );
      pruneLandingProjects();
      router.push(`/landing/editor/${projectId}`);
    } catch {
      setStatus("idle");
      toast.error(tr("landing.gen.editorFail"));
    }
  };

  return (
    <div className="bg-background text-foreground">
      <ToolCoachmark section="landing" />
      {/* Fill exactly the viewport below the sticky 4rem header so the columns
          never push the page into a scroll — only the middle column scrolls
          internally, the templates column and the pinned CTA stay fixed. */}
      <div className="flex flex-col p-0 lg:h-[calc(100vh-4rem-1px)] lg:flex-row lg:gap-6 lg:overflow-hidden lg:p-3">
        <h1 className="sr-only">{tr("landing.gen.title")}</h1>

        {/* COLUMN 1 — templates / verticals. Hidden in from-banner mode: the
            vertical is inherited from the banner, so the picker isn't needed
            (leaves a 2-column settings + result layout). */}
        {!fromBanner && !simpleMode ? (
          <div className={mobileTab === "templates" ? "contents" : "hidden"}>
            <LandingTemplateSidebar
              value={templateId}
              onSelect={selectTemplate}
              top={<ModeSwitch mode={toolMode} onChange={setToolMode} />}
            />
          </div>
        ) : null}

        <section
          className={`flex min-w-0 flex-1 flex-col overflow-hidden border-border bg-panel max-lg:h-[calc(100dvh-4rem)] max-lg:flex-none lg:h-full lg:flex-[4] lg:rounded-2xl lg:border ${
            !(simpleMode || fromBanner || mobileTab === "settings") ? "!hidden" : ""
          }`}
        >
          {simpleMode ? (
            <div className="flex-1 overflow-y-auto p-4">
              <div className="mx-auto flex max-w-2xl flex-col gap-6">
                <ModeSwitch mode={toolMode} onChange={setToolMode} />
                <SimpleLandingPanel fallbackBrand={{ name: brandName, logo: brandLogo }} openBlocks={openBlocksFromTz} />
              </div>
            </div>
          ) : (
          <>
          {!fromBanner ? (
            <div className="flex items-center gap-3 px-2 pb-2 pt-3">
              <button
                type="button"
                onClick={() => setMobileTab("templates")}
                className="inline-flex min-h-11 w-fit items-center gap-1 rounded-lg px-2 text-sm text-muted-foreground transition hover:bg-white/5 hover:text-foreground"
              >
                <ArrowLeft className="h-4 w-4" />{tr("landing.gen.toTemplates")}
              </button>
              <SectionDots sections={landSections} />
            </div>
          ) : null}

          <div className="flex-1 overflow-y-auto p-4">
            <div className="flex flex-col gap-3">
              <ModeSwitch mode={toolMode} onChange={setToolMode} />
              {!fromBanner ? (
                <button
                  type="button"
                  onClick={() => setMobileTab("templates")}
                  className="flex items-center gap-2.5 rounded-xl border border-border bg-background/40 p-3 text-left transition hover:border-accent-green/40"
                >
                  <span
                    className="h-9 w-9 shrink-0 rounded-lg border border-white/10"
                    style={{ background: template.gradient }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block ds-caption">{tr("landing.gen.selectedTpl")}</span>
                    <span className="block truncate text-sm font-medium">{tplName(template)}</span>
                  </span>
                  <span className="shrink-0 ds-caption text-accent-green lg:hidden">{tr("landing.gen.change")}</span>
                </button>
              ) : null}
              <BriefUploader
                product="landing"
                onApply={applyBrief}
                onGenerate={(r) => {
                  applyBrief(r.fields);
                  if (r.generationPrompt && !r.fields.subject) setSubject(r.generationPrompt);
                }}
              />
              {fromBanner ? (
                <>
                  <div className="overflow-hidden rounded-xl border border-accent-green/40 bg-accent-green/5">
                    <button
                      type="button"
                      onClick={() => setBrandExpanded((v) => !v)}
                      aria-expanded={brandExpanded}
                      className="flex w-full items-center gap-3 p-3 text-left transition hover:bg-accent-green/10"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-green text-on-accent">
                        <Check className="h-4 w-4" />
                      </span>
                      {brandLogo ? (
                        <img
                          src={brandLogo}
                          alt=""
                          className="h-8 w-8 shrink-0 rounded-md border border-border bg-white object-contain p-0.5"
                        />
                      ) : null}
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{tr("landing.gen.fromBanner")}</span>
                        <span className="block truncate ds-caption">
                          {[brandName || tr("landing.gen.noBrand"), creativeLangShort(language), subject.trim()]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-muted-foreground transition ${
                          brandExpanded ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                    {brandExpanded ? (
                      <div className="flex flex-col gap-3 border-t border-accent-green/20 p-3">
                        <div className="flex items-center gap-2">
                          {brandLogo ? (
                            <div className="relative w-full">
                              <img
                                src={brandLogo}
                                alt="brand logo"
                                className="h-24 w-full rounded-md border border-border bg-white object-contain p-1"
                              />
                              <button
                                type="button"
                                onClick={() => setBrandLogo("")}
                                aria-label={tr("landing.gen.removeLogo")}
                                className="absolute -right-2 -top-2 rounded-full bg-foreground p-1 text-background hover:opacity-80 after:absolute after:-inset-2.5 after:content-['']"
                              >
                                <X size={12} />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => logoInputRef.current?.click()}
                              className="flex h-24 w-full flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border ds-caption hover:border-foreground/40 hover:text-foreground/80"
                            >
                              <Upload size={16} />
                              {tr("landing.gen.logo")}
                            </button>
                          )}
                          <input
                            ref={logoInputRef}
                            type="file"
                            accept="image/*,.svg"
                            className="hidden"
                            onChange={(e) =>
                              compressImageFile(e.target.files?.[0] ?? null, setBrandLogo, 256)
                            }
                          />
                        </div>
                        <input
                          type="text"
                          value={brandName}
                          onChange={(e) => setBrandName(e.target.value)}
                          placeholder={tr("landing.gen.brandPh")}
                          className="h-12 w-full rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green"
                        />
                        <div>
                          <label className="mb-1.5 block ds-label">
                            {tr("landing.gen.topicTitle")}{" "}
                            <span className="text-[color:var(--status-error)]">*</span>
                          </label>
                          <textarea
                            value={subject}
                            onChange={(e) => setSubject(e.target.value)}
                            rows={3}
                            className="min-h-[88px] w-full resize-y rounded-lg border border-border bg-elevated px-3 py-2.5 text-sm outline-none focus:border-accent-green"
                            placeholder={tr("landing.gen.topicPh")}
                          />
                        </div>
                        <select
                          value={language}
                          onChange={(e) => setLanguage(e.target.value)}
                          aria-label={tr("landing.gen.langAria")}
                          className="h-12 rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green"
                        >
                          {CREATIVE_LANGUAGES.map((l) => (
                            <option key={l.value} value={l.value}>
                              {l.label}
                            </option>
                          ))}
                        </select>
                        <p className="ds-caption">
                          {tr("landing.gen.inherited")}
                        </p>
                      </div>
                    ) : null}
                  </div>

                  <div className="rounded-xl border border-border bg-background/40 p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 ds-h4">
                          <ImageIcon className="h-4 w-4 text-accent-green" />
                          {tr("landing.gen.bannerAsHero")}
                        </p>
                        <p className="mt-0.5 ds-caption">
                          {bannerImage
                            ? tr("landing.gen.bannerAsHeroOn")
                            : tr("landing.gen.bannerAsHeroOff")}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={heroFromBanner}
                        disabled={!bannerImage}
                        onClick={() => setUseBannerHero((v) => !v)}
                        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-40 after:absolute after:left-1/2 after:top-1/2 after:h-11 after:w-11 after:-translate-x-1/2 after:-translate-y-1/2 after:content-[''] ${
                          heroFromBanner ? "bg-accent-green" : "bg-white/15"
                        }`}
                      >
                        <span
                          className={`absolute left-0.5 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full transition-transform ${
                            heroFromBanner ? "translate-x-4 bg-[color:var(--text-on-accent)]" : "translate-x-0 bg-white"
                          }`}
                        />
                      </button>
                    </div>
                    {bannerImage && useBannerHero ? (
                      <div className="mt-3 overflow-hidden rounded-lg border border-border bg-black">
                        <img
                          src={bannerImage}
                          alt={tr("landing.gen.bannerAlt")}
                          className="mx-auto max-h-40 w-full object-contain"
                        />
                      </div>
                    ) : null}
                    <p className="mt-2 ds-micro text-muted-foreground">
                      {tr("landing.gen.verticalInherited", { v: VERTICAL_LABEL[vertical] })}
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <SettingsSection
                    title={tr("landing.gen.topicTitle")}
                    required
                    done={subject.trim().length > 0}
                    open={openSec.subject}
                    onToggle={() => toggleSec("subject")}
                  >
                    <textarea
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      rows={3}
                      className="min-h-[96px] w-full resize-y rounded-lg border border-border bg-elevated px-3 py-2.5 text-sm outline-none focus:border-accent-green"
                      placeholder={tr("landing.gen.topicPh2")}
                    />
                  </SettingsSection>

                  <SettingsSection
                    title={tr("landing.gen.occasionTitle")}
                    done
                    open={openSec.occasion}
                    onToggle={() => toggleSec("occasion")}
                  >
                    <input
                      type="text"
                      value={occasion}
                      onChange={(e) => setOccasion(e.target.value)}
                      className="h-12 w-full rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green"
                      placeholder={tr("landing.gen.occasionPh")}
                    />
                  </SettingsSection>

                  <SettingsSection
                    title={tr("landing.common.brand")}
                    done
                    open={openSec.brand}
                    onToggle={() => toggleSec("brand")}
                  >
                    <div className="flex flex-col gap-3">
                      <div className="flex items-center gap-2">
                        {brandLogo ? (
                          <div className="relative w-full">
                            <img
                              src={brandLogo}
                              alt="brand logo"
                              className="h-24 w-full rounded-md border border-border bg-white object-contain p-1"
                            />
                            <button
                              type="button"
                              onClick={() => setBrandLogo("")}
                              aria-label={tr("landing.gen.removeLogo")}
                              className="absolute -right-2 -top-2 rounded-full bg-foreground p-1 text-background hover:opacity-80 after:absolute after:-inset-2.5 after:content-['']"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => logoInputRef.current?.click()}
                            className="flex h-24 w-full flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border ds-caption hover:border-foreground/40 hover:text-foreground/80"
                          >
                            <Upload size={16} />
                            {tr("landing.gen.logo")}
                          </button>
                        )}
                        <input
                          ref={logoInputRef}
                          type="file"
                          accept="image/*,.svg"
                          className="hidden"
                          onChange={(e) =>
                            compressImageFile(e.target.files?.[0] ?? null, setBrandLogo, 256)
                          }
                        />
                      </div>
                      <input
                        type="text"
                        value={brandName}
                        onChange={(e) => setBrandName(e.target.value)}
                        placeholder={tr("landing.gen.brandPh")}
                        className="h-12 w-full rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green"
                      />
                      <select
                        value={language}
                        onChange={(e) => setLanguage(e.target.value)}
                        aria-label={tr("landing.gen.langAria")}
                        className="h-12 rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green"
                      >
                        {CREATIVE_LANGUAGES.map((l) => (
                          <option key={l.value} value={l.value}>
                            {l.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <p className="mt-2 ds-caption">
                      {tr("landing.gen.langHint")}
                    </p>
                  </SettingsSection>
                </>
              )}

              <SettingsSection
                title={tr("landing.gen.structureTitle")}
                done={sectionsOn}
                open={openSec.structure}
                onToggle={() => toggleSec("structure")}
              >
                <p className="mb-3 ds-caption">
                  {tr("landing.gen.structureHint")}
                </p>
                <div className="flex flex-col gap-1">
                  {LANDING_SECTIONS.map((s) => {
                    const checked = sections[s.id];
                    return (
                      <button
                        key={s.id}
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        onClick={() => toggleSection(s.id)}
                        className="flex items-start gap-3 rounded-lg px-2 py-2 text-left transition hover:bg-white/5"
                      >
                        <span
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                            checked
                              ? "border-accent-green bg-accent-green text-on-accent"
                              : "border-border bg-elevated"
                          }`}
                        >
                          {checked ? <Check className="h-3.5 w-3.5" /> : null}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                            {translateX(`landing.gen.section.${s.id}.label`, s.label)}
                            {s.compliance ? (
                              <span className="rounded-full border border-[color:var(--status-premium)]/40 bg-[color:var(--status-premium)]/10 px-1.5 py-0.5 ds-micro text-[color:var(--status-premium)]">
                                {tr("landing.gen.recommended")}
                              </span>
                            ) : null}
                          </span>
                          <span className="mt-0.5 block ds-caption">{translateX(`landing.gen.section.${s.id}.hint`, s.hint)}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                {!sectionsOn ? (
                  <p className="mt-2 ds-micro text-[color:var(--status-error)]">
                    {tr("landing.gen.needBlockGen")}
                  </p>
                ) : null}
              </SettingsSection>

              <SettingsSection
                title={tr("landing.gen.secCta")}
                done
                open={openSec.cta}
                onToggle={() => toggleSec("cta")}
              >
                <div className="flex flex-col gap-4">
                  <div>
                    <label className="mb-1.5 block ds-label">
                      {tr("landing.gen.ctaText")} <span className="text-muted-foreground">{tr("landing.gen.optional")}</span>
                    </label>
                    <input
                      type="text"
                      value={ctaText}
                      onChange={(e) => setCtaText(e.target.value)}
                      maxLength={32}
                      className="h-12 w-full rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green"
                      placeholder={tr("landing.gen.ctaPh")}
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block ds-label">
                      {tr("landing.gen.offerDetails")} <span className="text-muted-foreground">{tr("landing.gen.optional")}</span>
                    </label>
                    <textarea
                      value={offerDetails}
                      onChange={(e) => setOfferDetails(e.target.value)}
                      rows={2}
                      className="min-h-[72px] w-full resize-y rounded-lg border border-border bg-elevated px-3 py-2.5 text-sm outline-none focus:border-accent-green"
                      placeholder={tr("landing.gen.offerPh")}
                    />
                  </div>
                </div>
              </SettingsSection>
            </div>
          </div>

          <div className="shrink-0 border-t border-border bg-panel p-3">
            <button
              type="button"
              onClick={onGenerate}
              disabled={!canGenerate}
              className="min-h-12 w-full rounded-lg bg-accent-green px-8 text-base font-semibold text-on-accent transition hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50 lg:min-h-0 lg:py-3 lg:text-sm"
            >
              {status === "loading" ? tr("landing.gen.opening") : tr("landing.common.generateVerb")}
            </button>
            {subject.trim().length === 0 && status !== "loading" ? (
              <p className="mt-2 text-center text-xs text-muted-foreground">
                {tr("landing.gen.fillTopic")}
              </p>
            ) : null}
          </div>
          </>
          )}
        </section>
      </div>
    </div>
  );
}

// Grid tile: gradient thumbnail on top, name below — reads clearly as one of
// several options in the expanded category grid (mirrors the banner sidebar's
// PresetTile). No single full-width "default" card.
function TemplateTile({
  template,
  selected,
  onSelect,
}: {
  template: LandingTemplate;
  selected: boolean;
  onSelect: () => void;
}) {
  // MVP: only the interactive templates (wheel / slot / crash) are available.
  // The rest are hidden from the gallery entirely — see LandingTemplateSidebar's
  // `groups` (filtered on `interactive`); they are not greyed out here.
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onSelect}
          className={`group relative flex flex-col gap-1.5 overflow-hidden rounded-lg border p-1.5 text-left transition ${
            selected
              ? "border-accent-green shadow-[0_0_30px_rgba(198,255,61,0.16)]"
              : "border-border hover:bg-[var(--bg-surface-hover)]"
          }`}
        >
          <LivePreview
            still={template.preview}
            className="aspect-[4/3] w-full rounded-md bg-[#0b0d12] bg-cover bg-center"
            fallback={{ background: template.gradient }}
          />
          <p className="truncate text-xs font-medium">{tplName(template)}</p>
          {selected && (
            <span className="absolute right-1.5 top-1.5 rounded-full bg-accent-green p-0.5 text-on-accent">
              <Check size={10} />
            </span>
          )}
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-[220px] text-left">
        <p className="font-medium">{tplName(template)}</p>
        <p className="mt-0.5 text-muted-foreground">{tplDesc(template)}</p>
      </TooltipContent>
    </Tooltip>
  );
}

// MVP: only interactive templates (wheel/slot/crash) are selectable — the rest
// are hidden from the gallery entirely (not shown greyed-out). A category with
// zero interactive templates (e.g. Sport, for now) drops out of both the
// filter dropdown and the results.
const LANDING_CATEGORIES_ACTIVE = LANDING_TEMPLATE_CATEGORIES.map((c) => ({
  ...c,
  templates: c.templates.filter((t) => t.interactive),
})).filter((c) => c.templates.length > 0);

const LANDING_CATEGORY_OPTIONS = [
  { id: "all", label: "Все категории" },
  ...LANDING_CATEGORIES_ACTIVE.map((c) => ({ id: c.id, label: c.label })),
];

// Same pattern as the banner-generator's PresetSidebar: a search box + funnel
// category filter above accordion categories. Each category HEADER is the
// toggle — collapsed shows only "Label (N)" + chevron (no preview, nothing
// reads as a pre-selected default); expanding reveals a grid of every template
// in it so the user consciously picks one. Search force-opens matching groups.
function LandingTemplateSidebar({
  value,
  onSelect,
  top,
}: {
  value: string;
  onSelect: (t: LandingTemplate) => void;
  /** Над поиском — переключатель режима. */
  top?: ReactNode;
}) {
  const tr = useT();
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(LANDING_CATEGORIES_ACTIVE.map((c) => [c.id, true])),
  );
  const [filterOpen, setFilterOpen] = useState(false);
  const [catMenuOpen, setCatMenuOpen] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [draftCategory, setDraftCategory] = useState("all");

  const q = query.trim().toLowerCase();
  const searching = q.length > 0;
  const filterActive = categoryFilter !== "all";
  const catLabel = (o?: { id: string; label: string }) => (o?.id === "all" ? tr("landing.gen.allCategories") : (o?.label ?? ""));
  const draftLabel =
    catLabel(LANDING_CATEGORY_OPTIONS.find((o) => o.id === draftCategory)) || tr("landing.gen.allCategories");
  const appliedLabel = catLabel(LANDING_CATEGORY_OPTIONS.find((o) => o.id === categoryFilter));

  const clearFilter = () => {
    setCategoryFilter("all");
    setDraftCategory("all");
    closeFilter();
  };
  const openFilter = () => {
    setDraftCategory(categoryFilter);
    setFilterOpen((o) => !o);
    setCatMenuOpen(false);
  };
  const closeFilter = () => {
    setFilterOpen(false);
    setCatMenuOpen(false);
  };

  const filterRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!filterOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (filterRef.current && !filterRef.current.contains(e.target as Node)) {
        closeFilter();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [filterOpen]);

  const groups = useMemo(() => {
    return LANDING_CATEGORIES_ACTIVE.filter(
      (cat) => categoryFilter === "all" || cat.id === categoryFilter,
    )
      .map((cat) => {
        const templates = cat.templates.filter(
          (t) =>
            !q ||
            t.name.toLowerCase().includes(q) ||
            t.description.toLowerCase().includes(q) ||
            tplName(t).toLowerCase().includes(q) ||
            tplDesc(t).toLowerCase().includes(q),
        );
        return { ...cat, templates };
      })
      .filter((cat) => cat.templates.length > 0);
  }, [q, categoryFilter]);

  return (
    <TooltipProvider delayDuration={200}>
    <aside
      data-tour="landing-templates"
      className="flex w-full min-w-0 flex-col overflow-hidden border-border bg-panel max-lg:h-[calc(100dvh-4rem)] lg:h-full lg:w-auto lg:flex-[2] lg:rounded-2xl lg:border"
    >
      <div className="border-b border-border px-4 py-2.5">
        <h2 className="ds-h4">{tr("landing.gen.templates")}</h2>
      </div>
      {top ? <div className="px-4 pt-3">{top}</div> : null}
      <div ref={filterRef} className="relative px-4 pb-2 pt-2">
        <div className="flex h-12 w-full items-center gap-2 rounded-lg border border-border bg-background px-3 transition focus-within:border-accent-green focus-within:ring-1 focus-within:ring-accent-green">
          <Search size={16} className="shrink-0 text-foreground/70" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tr("landing.gen.searchPh")}
            className="min-w-0 flex-1 bg-transparent text-sm text-foreground/70 placeholder:text-foreground/70 focus:outline-none"
          />
          <button
            type="button"
            onClick={openFilter}
            aria-label={tr("landing.gen.filter")}
            aria-expanded={filterOpen}
            className={`relative -mr-1 flex shrink-0 items-center justify-center rounded-md p-1 transition after:absolute after:-inset-2.5 after:content-[''] ${
              filterActive || filterOpen
                ? "text-accent-green"
                : "text-foreground/70 hover:text-foreground"
            }`}
          >
            <Filter size={16} />
            {filterActive && (
              <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-accent-green" />
            )}
          </button>
        </div>

        {filterActive && (
          <div className="mt-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={clearFilter}
              className="flex items-center gap-1 rounded-md bg-white/5 px-2 py-1 text-xs text-foreground transition hover:bg-white/10"
            >
              {appliedLabel}
              <X size={12} className="text-muted-foreground" />
            </button>
            <button
              type="button"
              onClick={clearFilter}
              className="text-xs text-muted-foreground transition hover:text-foreground"
            >
              {tr("landing.gen.clear")}
            </button>
          </div>
        )}

        <MobileScrim open={filterOpen} onClose={closeFilter} />
        {filterOpen && (
          <div className="absolute left-4 right-4 top-full z-50 mt-1 rounded-lg border border-border bg-popover p-3 text-foreground shadow-xl">
            <p className="mb-2 ds-h4">{tr("landing.gen.category")}</p>
            <div className="relative">
              <button
                type="button"
                onClick={() => setCatMenuOpen((o) => !o)}
                className="flex w-full items-center justify-between rounded-lg border border-border bg-white/5 px-3 py-2 text-sm transition hover:bg-white/10"
              >
                <span>{draftLabel}</span>
                <ChevronDown
                  size={16}
                  className={`text-muted-foreground transition ${catMenuOpen ? "rotate-180" : ""}`}
                />
              </button>
              {catMenuOpen && (
                <div className="mt-1 overflow-hidden rounded-lg border border-border bg-card">
                  {LANDING_CATEGORY_OPTIONS.map((opt) => {
                    const active = draftCategory === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setDraftCategory(opt.id);
                          setCategoryFilter(opt.id);
                          closeFilter();
                        }}
                        className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm transition ${
                          active
                            ? "bg-accent-green/15 text-accent-green"
                            : "text-foreground hover:bg-white/10"
                        }`}
                      >
                        {catLabel(opt)}
                        {active && <Check size={14} />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-2">
        {groups.length === 0 && (
          <div className="flex flex-col items-center gap-3 px-2 py-12 text-center">
            <Search className="h-7 w-7 text-muted-foreground/40" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">{tr("landing.gen.nothing")}</p>
              <p className="ds-caption">
                {q
                  ? tr("landing.gen.noResults", { q: query.trim() })
                  : tr("landing.gen.emptyCategory")}
              </p>
            </div>
            {(searching || filterActive) && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  clearFilter();
                }}
                className="rounded-lg border border-border px-3 py-1.5 text-xs text-foreground transition hover:bg-white/5"
              >
                {tr("landing.common.reset")}
              </button>
            )}
          </div>
        )}
        <div className="flex flex-col gap-3">
          {groups.map((cat) => {
            const isExpanded = searching || expanded[cat.id];
            return (
              <div
                key={cat.id}
                className="overflow-hidden rounded-xl border border-border bg-[var(--bg-surface)]"
              >
                <button
                  type="button"
                  onClick={() => setExpanded((prev) => ({ ...prev, [cat.id]: !prev[cat.id] }))}
                  aria-expanded={Boolean(isExpanded)}
                  className="flex min-h-11 w-full items-center gap-2 px-3 py-2.5 text-left transition hover:bg-white/5"
                >
                  <span className="flex-1 truncate text-sm font-semibold">
                    {cat.label}
                    <span className="ml-1.5 font-normal text-muted-foreground">
                      ({cat.templates.length})
                    </span>
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-muted-foreground transition ${
                      isExpanded ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {isExpanded ? (
                  <div className="border-t border-border p-2.5">
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
                      {cat.templates.map((t) => (
                        <TemplateTile
                          key={t.id}
                          template={t}
                          selected={value === t.id}
                          onSelect={() => onSelect(t)}
                        />
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </aside>
    </TooltipProvider>
  );
}
