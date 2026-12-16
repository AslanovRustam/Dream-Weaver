"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Download, Loader2, Monitor, Pipette, Smartphone, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";

import { SuggestButton } from "@/components/landing/SuggestButton";
import { BrandLookup } from "@/components/BrandLookup";
import { useAuthGate } from "@/components/AuthGate";
import { CollapsibleSection } from "@/components/landing/CollapsibleSection";
import { AssetRunPanel } from "@/components/landing/AssetRunPanel";
import { BuildingOverlay } from "@/components/landing/BuildingOverlay";
import { analyzeSeedBanner } from "@/lib/landingSeed";
import { BannerReferenceField } from "@/components/landing/BannerReferenceField";
import { useAssetRun, type AssetStep } from "@/lib/useAssetRun";
import { ModeSwitch } from "@/components/simple/ModeSwitch";
import { useToolMode } from "@/components/simple/useToolMode";
import { MECHANIC_EXAMPLES, matchDecisions } from "@/components/mechanics/simple/mechanics";
import { SimpleMechanicPanel } from "@/components/mechanics/simple/SimpleMechanicPanel";
import { useMechanicAutopilot } from "@/components/mechanics/simple/useMechanicAutopilot";
import type { MechanicPlan } from "@/components/mechanics/simple/plan";
import { FullscreenPreview } from "@/components/landing/FullscreenPreview";
import { LivePreview } from "@/components/landing/LivePreview";
import { LandingExtrasPanel, LandingExtrasPreview } from "@/components/landing/LandingExtrasPanel";
import { ApplyTopicButton, topicHasPair } from "@/components/landing/ApplyTopicButton";
import { LandingBlocksPicker } from "@/components/landing/LandingBlocksPicker";
import { useExtrasAssets } from "@/components/landing/useExtrasAssets";
import { accentFromPalette, paletteFromImage } from "@/lib/imagePalette";
import { defaultExtras, normalizeExtras, stripExtrasImages, type LandingExtras } from "@/lib/landingKit";
import { bgPreset, characterPreset, removeBackground, trimTransparent } from "@/lib/landingCreative";
import { downloadText, slugify } from "@/lib/download";
import { forgetProject, saveProject } from "@/lib/projects";
import { useProjectAutosave } from "@/lib/useProjectAutosave";
import { useAuth } from "@/lib/auth-context";
import { buildMatchHtml } from "@/lib/matchExport";
import {
  clampInt,
  SPORTS,
  type CountdownMode,
  type MatchSport,
  type OddsFormat,
  type PrizeType,
} from "@/lib/matchLogic";
import { apiFetch } from "@/lib/api-client";
import { useGeneration } from "@/lib/generation-context";
import { imageCredits, CHARACTER_PRICE_CREDITS, TEAM_CREST_PRICE_CREDITS } from "@/lib/credit-estimate";

const BG_PRICE = imageCredits(1);
const CHAR_PRICE = CHARACTER_PRICE_CREDITS;
const CREST_PRICE = TEAM_CREST_PRICE_CREDITS;
const DRAFT_KEY = "dw_match_draft";
const DEFAULT_THEME =
  "ночной стадион под софитами: зелёный газон, размытые трибуны, лучи прожекторов, лёгкая дымка, тёмно-синяя база";
const DEFAULT_CHAR = "восторженный болельщик в шарфе и куртке клубных цветов, кулаки вверх, динамичная поза";

type Side = "home" | "away";

// «Матч-прогноз» builder. The landing advertises ONE match: teams, crests,
// odds, kick-off countdown, bonus offer. Nothing is played on the page —
// the odds buttons and the CTA all lead to the sportsbook (ctaUrl).
export function MatchLandingApp() {
  const tr = useT();
  const gen = useGeneration();
  const { isGuest, openGate } = useAuthGate();
  const { user } = useAuth();
  /** Скачать и сохранить в «Мои проекты» — откроется из истории в том же виде. */
  const downloadAndSave = (file: string, html: string) => {
    downloadText(file, html);
    void saveProject({ kind: "landing-match", name: `${headline || tr("landing.match.title")} — ${brand}`, uid: user?.id }).then((r) => {
      if (r === "saved") toast.success(tr("landing.common.savedToProjects"));
    });
  };
  const [brand, setBrand] = useState("LOGO");
  const [brandLogo, setBrandLogo] = useState("");
  const onLogoFile = (f: File) => {
    const r = new FileReader();
    r.onload = () => setBrandLogo(String(r.result));
    r.readAsDataURL(f);
  };
  const [headline, setHeadline] = useState("СТАВЬ НА МАТЧ ДНЯ");
  const [topic, setTopic] = useState("");
  const [accent, setAccent] = useState("#38bdf8");
  /** Язык, 18+, трекинг и блоки под первым экраном — общие для всех механик. */
  const [extras, setExtras] = useState<LandingExtras>(() => defaultExtras("ru", "sport"));
  const [ctaText, setCtaText] = useState("СДЕЛАТЬ СТАВКУ");
  const [ctaUrl, setCtaUrl] = useState("");
  const [theme, setTheme] = useState(DEFAULT_THEME);
  const [bgImage, setBgImage] = useState("");
  const [charImages, setCharImages] = useState<{ left: string; right: string }>({
    left: "",
    right: "",
  });
  const [charOn, setCharOn] = useState<{ left: boolean; right: boolean }>({
    left: true,
    right: true,
  });
  const chars = useMemo(
    () => ({
      left: charOn.left ? charImages.left : "",
      right: charOn.right ? charImages.right : "",
    }),
    [charImages, charOn],
  );
  const [charPrompts, setCharPrompts] = useState<{ left: string; right: string }>({ left: DEFAULT_CHAR, right: "" });
  const [charGenning, setCharGenning] = useState<"left" | "right" | null>(null);

  // ── match ──
  const [sport, setSport] = useState<MatchSport>("football");
  const [eventName, setEventName] = useState("Финал кубка · Суббота 21:00");
  const [teams, setTeams] = useState<{ home: string; away: string }>({ home: "Нортбридж", away: "Харбор Сити" });
  const [crests, setCrests] = useState<{ home: string; away: string }>({ home: "", away: "" });
  const [crestTheme, setCrestTheme] = useState("");
  const [crestGenning, setCrestGenning] = useState<Side | null>(null);
  const [odds, setOdds] = useState<{ home: string; draw: string; away: string }>({ home: "1.85", draw: "3.40", away: "4.20" });
  const [oddsFormat, setOddsFormat] = useState<OddsFormat>("decimal");
  const [highlightFavourite, setHighlightFavourite] = useState(true);
  const [showOffer, setShowOffer] = useState(true);
  const [prizeType, setPrizeType] = useState<PrizeType>("freebet");
  const [prizeAmount, setPrizeAmount] = useState("500");
  const [prizeCurrency, setPrizeCurrency] = useState("₽");
  const [offerText, setOfferText] = useState("за первую ставку на этот матч");
  const [countdownMode, setCountdownMode] = useState<CountdownMode>("minutes");
  const [countdownMinutes, setCountdownMinutes] = useState(15);
  const [countdownDate, setCountdownDate] = useState("");

  const [viewport, setViewport] = useState<"desktop" | "portrait" | "landscape">("portrait");
  const [genning, setGenning] = useState(false);
  const [genError, setGenError] = useState("");
  const [bannerRef, setBannerRef] = useState("");
  const [restored, setRestored] = useState(false);
  // Простой / продвинутый режим. Цвет бренда из ТЗ держим, пока не перешли в продвинутый.
  const [toolMode, setToolModeRaw, showToolMode] = useToolMode("match");
  const accentLock = useRef(false);
  const setToolMode = (m: typeof toolMode) => {
    if (m === "advanced") accentLock.current = false;
    setToolModeRaw(m);
  };

  const oddsNum = {
    home: Math.max(1.01, parseFloat(odds.home.replace(",", ".")) || 1.01),
    draw: Math.max(1.01, parseFloat(odds.draw.replace(",", ".")) || 1.01),
    away: Math.max(1.01, parseFloat(odds.away.replace(",", ".")) || 1.01),
  };

  // Mount-time hydration — exactly once (StrictMode double-invokes effects).
  const hydratedRef = useRef(false);
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    try {
      const raw = window.localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const d = JSON.parse(raw) as Record<string, unknown>;
        if (d.extras) setExtras(normalizeExtras(d.extras, "sport"));
        const str = (k: string, set: (v: string) => void) => {
          if (typeof d[k] === "string") set(d[k] as string);
        };
        str("brand", setBrand);
        str("brandLogo", setBrandLogo);
        str("headline", setHeadline);
        str("topic", setTopic);
        str("accent", setAccent);
        str("ctaText", setCtaText);
        str("ctaUrl", setCtaUrl);
        str("theme", setTheme);
        str("bgImage", setBgImage);
        str("eventName", setEventName);
        str("crestTheme", setCrestTheme);
        str("prizeAmount", setPrizeAmount);
        str("prizeCurrency", setPrizeCurrency);
        str("offerText", setOfferText);
        str("countdownDate", setCountdownDate);
        if (typeof d.sport === "string" && SPORTS.some((s) => s.id === d.sport)) setSport(d.sport as MatchSport);
        if (typeof d.teamHome === "string" || typeof d.teamAway === "string") {
          setTeams((t) => ({
            home: typeof d.teamHome === "string" ? d.teamHome : t.home,
            away: typeof d.teamAway === "string" ? d.teamAway : t.away,
          }));
        }
        if (typeof d.crestHome === "string" || typeof d.crestAway === "string") {
          setCrests({
            home: typeof d.crestHome === "string" ? d.crestHome : "",
            away: typeof d.crestAway === "string" ? d.crestAway : "",
          });
        }
        if (d.odds && typeof d.odds === "object") {
          const o = d.odds as Record<string, unknown>;
          setOdds((p) => ({
            home: typeof o.home === "string" ? o.home : p.home,
            draw: typeof o.draw === "string" ? o.draw : p.draw,
            away: typeof o.away === "string" ? o.away : p.away,
          }));
        }
        if (["decimal", "american", "fractional"].includes(String(d.oddsFormat))) setOddsFormat(d.oddsFormat as OddsFormat);
        if (typeof d.highlightFavourite === "boolean") setHighlightFavourite(d.highlightFavourite);
        if (typeof d.showOffer === "boolean") setShowOffer(d.showOffer);
        if (["freebet", "deposit", "cashback"].includes(String(d.prizeType))) setPrizeType(d.prizeType as PrizeType);
        if (["off", "minutes", "date"].includes(String(d.countdownMode))) setCountdownMode(d.countdownMode as CountdownMode);
        if (typeof d.countdownMinutes === "number") setCountdownMinutes(clampInt(d.countdownMinutes, 1, 100000, 15));
        if (typeof d.charOnLeft === "boolean" || typeof d.charOnRight === "boolean") {
          setCharOn({ left: d.charOnLeft !== false, right: d.charOnRight !== false });
        }
        const cl = typeof d.charLeft === "string" ? d.charLeft : "";
        const cr = typeof d.charRight === "string" ? d.charRight : "";
        if (cl || cr) setCharImages({ left: cl, right: cr });
        if (typeof d.charPromptLeft === "string" || typeof d.charPromptRight === "string") {
          setCharPrompts((p) => ({
            left: typeof d.charPromptLeft === "string" ? d.charPromptLeft : p.left,
            right: typeof d.charPromptRight === "string" ? d.charPromptRight : p.right,
          }));
        }
      }
    } catch {
      /* ignore */
    }

    // Banner → landing handoff (same contract as the wheel/slot/crash builders).
    try {
      const raw = window.localStorage.getItem("dw:landingSeed");
      if (!raw) {
        setRestored(true);
        return;
      }
      const s = JSON.parse(raw) as Record<string, unknown>;
      if (!s.from_banner) {
        setRestored(true);
        return;
      }
      setBrand(typeof s.brand_name === "string" && s.brand_name ? s.brand_name : "LOGO");
      setBrandLogo(typeof s.brand_logo === "string" && s.brand_logo.startsWith("data:") ? s.brand_logo : "");
      setAccent(typeof s.accent === "string" && /^#[0-9a-fA-F]{6}$/.test(s.accent) ? s.accent : "#38bdf8");
      const head = (typeof s.banner_text === "string" && s.banner_text) || (typeof s.subject === "string" ? s.subject : "");
      if (head) setHeadline(String(head).toUpperCase());
      if (typeof s.cta === "string" && s.cta) setCtaText(s.cta);
      if (typeof s.subject === "string" && s.subject) setTopic(s.subject);
      const bannerImg = gen.imageUrl || "";
      // Баннер идёт только референсом. Фоном он раньше вставал сразу — и
      // лендинг успевал показаться с чужой композицией, текстом и кнопкой
      // поперёк экрана, пока настоящий фон ещё рисовался.
      if (bannerImg) setBannerRef(bannerImg);
      // AUTHORITATIVE и для самой картинки персонажа: восстановленный черновик
      // мог оставить персонажа от прошлого баннера. Если на этом баннере
      // человек есть, шаг сборки вернёт картинку через несколько секунд.
      setCharImages((c) => ({ ...c, left: "" }));
      window.localStorage.removeItem("dw:landingSeed");
      // Пришли из баннера: всё заполнено из него — открываем заполненную форму, выбор режима не трогаем.
      showToolMode("advanced");

      // Разбор баннера — первый шаг сборки, а не ожидание на прошлом экране.
      // Тексты, акцент и промпты перекрываем только тем, что модель реально
      // вернула: пустой ответ не должен затирать данные из баннер-генератора.
      void (async () => {
        setSeedAnalyzing(true);
        const a = s.needs_analysis ? await analyzeSeedBanner(bannerImg, "crash") : null;
        setSeedAnalyzing(false);
        if (a?.headline) setHeadline(a.headline.toUpperCase());
        if (a?.cta) setCtaText(a.cta);
        if (a?.accent) setAccent(a.accent);

        const bannerHasCharacter = a
          ? a.hasPerson
          : typeof s.character_prompt === "string" && s.character_prompt.length > 0;
        const bgPrompt =
          a?.bgPrompt ||
          (typeof s.background_prompt === "string" && s.background_prompt
            ? s.background_prompt
            : DEFAULT_THEME);
        const charPrompt =
          a?.charPrompt ||
          (typeof s.character_prompt === "string" && s.character_prompt
            ? s.character_prompt
            : DEFAULT_CHAR);
        setTheme(bgPrompt);
        setCharPrompts((p) => ({ ...p, left: charPrompt }));

        await assetRun.start([
          bgStep(bgPrompt, bannerImg || undefined),
          ...(bannerHasCharacter ? [charStep("left", charPrompt, bannerImg || undefined)] : []),
          ...(["home", "away"] as const)
            .filter((side) => teams[side].trim())
            .map((side) => crestStep(side, teams[side].trim())),
        ]);
      })();
      toast.success(tr("landing.common.bannerTransferred"));
    } catch {
      /* ignore */
    }
    setRestored(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!restored) return;
    const id = window.setTimeout(() => {
      const data = {
        extras,
        brand, brandLogo, headline, topic, accent, ctaText, ctaUrl, theme, bgImage,
        charLeft: charImages.left, charRight: charImages.right, charOnLeft: charOn.left, charOnRight: charOn.right, charPromptLeft: charPrompts.left, charPromptRight: charPrompts.right,
        sport, eventName, teamHome: teams.home, teamAway: teams.away, crestHome: crests.home, crestAway: crests.away, crestTheme,
        odds, oddsFormat, highlightFavourite, showOffer, prizeType, prizeAmount, prizeCurrency, offerText,
        countdownMode, countdownMinutes, countdownDate,
      };
      try {
        window.localStorage.setItem(DRAFT_KEY, JSON.stringify(data));
      } catch {
        try {
          window.localStorage.setItem(
            DRAFT_KEY,
            JSON.stringify({ ...data, extras: stripExtrasImages(extras), bgImage: "", charLeft: "", charRight: "", brandLogo: "", crestHome: "", crestAway: "" }),
          );
        } catch {
          /* ignore */
        }
      }
    }, 500);
    return () => window.clearTimeout(id);
  }, [extras, 
    restored, brand, brandLogo, headline, topic, accent, ctaText, ctaUrl, theme, bgImage, charImages, charOn, charPrompts,
    sport, eventName, teams, crests, crestTheme, odds, oddsFormat, highlightFavourite, showOffer,
    prizeType, prizeAmount, prizeCurrency, offerText, countdownMode, countdownMinutes, countdownDate,
  ]);

  const genImage = async (payload: Record<string, unknown>): Promise<string> => {
    const res = await apiFetch("/api/generate-email-hero", { method: "POST", json: payload });
    const data = await res.json();
    if (!res.ok || !data.imageUrl) {
      throw new Error([data?.error || tr("landing.common.genFailed"), data?.detail].filter(Boolean).join(" — "));
    }
    return data.imageUrl as string;
  };

  // Возвращают успех: пакетной сборке нужно знать, какой шаг не удался.
  const generateBg = async (themeOverride?: string, refOverride?: string): Promise<boolean> => {
    if (isGuest) {
      openGate();
      return false;
    }
    const useTheme = themeOverride ?? theme;
    const ref = refOverride ?? bannerRef;
    setGenning(true);
    setGenError("");
    try {
      setBgFromAi(
        await genImage({ presetTemplate: bgPreset(useTheme), feature: "landing-bg", ...(ref ? { styleReferenceImage: ref } : {}) }),
      );
      return true;
    } catch (e) {
      setGenError(e instanceof Error ? e.message : tr("landing.common.requestError"));
      return false;
    } finally {
      setGenning(false);
    }
  };

  const generateCharacter = async (
    side: "left" | "right",
    promptOverride?: string,
    refOverride?: string,
  ): Promise<boolean> => {
    if (isGuest) {
      openGate();
      return false;
    }
    const prompt = (promptOverride ?? charPrompts[side]).trim();
    if (!prompt) return false;
    const ref = refOverride ?? bannerRef;
    setCharGenning(side);
    setGenError("");
    try {
      const res = await apiFetch("/api/generate-character", {
        method: "POST",
        json: { prompt: characterPreset(prompt, side), ...(ref ? { reference_image: ref } : {}) },
      });
      const data = await res.json();
      if (res.ok && data.imageUrl) {
        const trimmed = await trimTransparent(data.imageUrl);
        setCharImages((c) => ({ ...c, [side]: trimmed }));
        return true;
      }
      throw new Error([data?.error, data?.detail].filter(Boolean).join(" — ") || tr("landing.common.genFailed"));
    } catch {
      try {
        const raw = await genImage({ presetTemplate: characterPreset(prompt, side), aspectRatio: "3:4", feature: "landing-character" });
        const cut = await removeBackground(raw);
        setCharImages((c) => ({ ...c, [side]: cut }));
        return true;
      } catch (e) {
        setGenError(e instanceof Error ? e.message : tr("landing.common.requestError"));
        return false;
      }
    } finally {
      setCharGenning(null);
    }
  };

  const generateCrest = async (side: Side): Promise<boolean> => {
    if (isGuest) {
      openGate();
      return false;
    }
    const team = teams[side].trim();
    if (!team) {
      toast.error(tr("landing.match.needTeam"));
      return false;
    }
    setCrestGenning(side);
    setGenError("");
    try {
      const res = await apiFetch("/api/generate-team-crest", {
        method: "POST",
        json: { team, sport, theme: crestTheme || topic, ...(bannerRef ? { reference_image: bannerRef } : {}) },
      });
      const data = await res.json();
      if (!res.ok || !data.imageUrl) {
        throw new Error([data?.error, data?.detail].filter(Boolean).join(" — ") || tr("landing.common.genFailed"));
      }
      const trimmed = await trimTransparent(data.imageUrl);
      setCrests((c) => ({ ...c, [side]: trimmed }));
      toast.success(tr("landing.match.crestGenerated", { team }));
      return true;
    } catch (e) {
      setGenError(e instanceof Error ? e.message : tr("landing.common.requestError"));
      return false;
    } finally {
      setCrestGenning(null);
    }
  };

  const applyTeams = (text: string) => {
    const m = /^(.+?)\s+vs\.?\s+(.+)$/i.exec(text.trim());
    if (m) setTeams({ home: m[1].trim(), away: m[2].trim() });
    else setTeams((t) => ({ ...t, home: text.trim() }));
  };

  /**
   * Пакетная сборка: фон первым и в одиночку, остальное следом парами.
   * Шаг без исходных данных (пустое описание персонажа, не введённая команда)
   * пропускаем — генерировать «что-нибудь» значит списать кредиты за картинку,
   * которую всё равно выбросят.
   */
  /**
   * Разложить готовую картинку шага по местам. Ключи шагов стабильны, поэтому
   * этим же раскладываются результаты сборки, подхваченной после перезагрузки.
   */
  /** Фон от ИИ: ставим и подстраиваем акцент (кнопки, подсветку, блоки) под его цвет. */
  function setBgFromAi(img: string) {
    setBgImage(img);
    // Цвет бренда из ТЗ (простой режим) главнее цвета фона.
    if (accentLock.current) return;
    void paletteFromImage(img)
      .then((p) => setAccent(accentFromPalette(p)))
      .catch(() => {});
  }
  // Картинки блоков (бонусы, обложки игр, парящие объекты) — в той же сборке «вся графика под тему».
  const extrasAssets = useExtrasAssets({ value: extras, onChange: setExtras, kind: "sport", theme: topic || theme });
  const applyAsset = async (key: string, dataUrl: string) => {
    if (key.startsWith("x-")) {
      await extrasAssets.apply(key.slice(2), dataUrl);
      return;
    }
    if (key === "bg") {
      setBgFromAi(dataUrl);
      return;
    }
    if (key === "char-left" || key === "char-right") {
      const side = key === "char-left" ? "left" : "right";
      const trimmed = await trimTransparent(dataUrl);
      setCharImages((c) => ({ ...c, [side]: trimmed }));
      return;
    }
    if (key === "crest-home" || key === "crest-away") {
      const side: Side = key === "crest-home" ? "home" : "away";
      const trimmed = await trimTransparent(dataUrl);
      setCrests((c) => ({ ...c, [side]: trimmed }));
    }
  };
  const assetRun = useAssetRun({ resumeKey: "dw_jobs_match", apply: applyAsset });
  // Сгенерировали картинку — проект сразу в «Мои проекты», не дожидаясь скачивания.
  useProjectAutosave({
    uid: user?.id,
    art: [bgImage, charImages, crests, extras],
    save: () => saveProject({ kind: "landing-match", name: `${headline || tr("landing.match.title")} — ${brand}`, uid: user?.id }),
  });

  /**
   * Шаги сборки. Каждый умеет два пути: на сервере (route + body — то же, что
   * отправила бы кнопка) и во вкладке (run — прежняя функция генерации), если
   * очереди на сервере ещё нет. Значения приходят явно: сборка из баннера
   * вызывает их в эффекте, где состояние формы ещё не обновилось.
   */
  const bgStep = (themeText: string, ref?: string): AssetStep => ({
    id: "bg",
    label: tr("landing.common.bgStep"),
    credits: BG_PRICE,
    blocking: true,
    run: () => generateBg(themeText, ref),
    server: {
      route: "/api/generate-email-hero",
      body: { presetTemplate: bgPreset(themeText), feature: "landing-bg", ...(ref ? { styleReferenceImage: ref } : {}) },
    },
  });
  const charStep = (side: "left" | "right", prompt: string, ref?: string): AssetStep => ({
    id: `char-${side}`,
    label: side === "left" ? tr("landing.common.charLeft") : tr("landing.common.charRight"),
    credits: CHAR_PRICE,
    run: () => generateCharacter(side, prompt, ref),
    server: {
      route: "/api/generate-character",
      body: { prompt: characterPreset(prompt, side), ...(ref ? { reference_image: ref } : {}) },
    },
  });
  const crestStep = (side: Side, team: string): AssetStep => ({
    id: `crest-${side}`,
    label: tr("landing.match.crestStep", { team }),
    credits: CREST_PRICE,
    run: () => generateCrest(side),
    server: {
      route: "/api/generate-team-crest",
      body: { team, sport, theme: crestTheme || topic, ...(bannerRef ? { reference_image: bannerRef } : {}) },
    },
  });

  const [seedAnalyzing, setSeedAnalyzing] = useState(false);

  /**
   * Загруженный клиентом баннер: разбираем его так же, как свой, и оставляем
   * стилевым референсом — дальше фон и персонаж рисуются от него (i2i).
   * Генерацию не запускаем: она платная, а загрузка файла — ещё не согласие
   * потратить кредиты.
   */
  const onBannerRefPick = (dataUrl: string) => {
    setBannerRef(dataUrl);
    void (async () => {
      setSeedAnalyzing(true);
      const a = await analyzeSeedBanner(dataUrl, "crash");
      setSeedAnalyzing(false);
      if (!a) {
        toast.error(tr("landing.common.bannerParseFail"));
        return;
      }
      if (a.headline) setHeadline(a.headline.toUpperCase());
      if (a.cta) setCtaText(a.cta);
      if (a.accent) setAccent(a.accent);
      if (a.bgPrompt) setTheme(a.bgPrompt);
      if (a.charPrompt) setCharPrompts((p) => ({ ...p, left: a.charPrompt as string }));
      toast.success(tr("landing.common.bannerParsed"));
    })();
  };
  const assetSteps = (): AssetStep[] => {
    const ref = bannerRef || undefined;
    const steps: AssetStep[] = [bgStep(theme, ref)];
    for (const side of ["left", "right"] as const) {
      const prompt = charPrompts[side].trim();
      if (prompt) steps.push(charStep(side, prompt, ref));
    }
    for (const side of ["home", "away"] as const) {
      const team = teams[side].trim();
      if (team) steps.push(crestStep(side, team));
    }
    // Блоки лендинга — тем же нажатием и по той же теме.
    for (const st of extrasAssets.allSteps()) steps.push({ ...st, id: `x-${st.id}` });
    return steps;
  };
  const assetCredits = assetSteps().reduce((sum, s) => sum + s.credits, 0);

  // ---- Простой режим: ТЗ → матч, команды, приз, бренд, язык → вся графика ----
  const applyPlan = (p: MechanicPlan, wantArt: boolean) => {
    accentLock.current = !!p.accent;
    setExtras(p.extras);
    setBrand(p.brand.name || "LOGO");
    setBrandLogo(p.brand.logo);
    if (p.accent) setAccent(p.accent);
    if (p.headline) setHeadline(p.headline);
    if (p.cta) setCtaText(p.cta);
    setTopic(p.topic);
    if (p.bg) setTheme(p.bg);
    setBannerRef(p.ref);
    setCharPrompts({ left: p.chars.left, right: p.chars.right });
    setCharOn({ left: true, right: true });
    setCrestTheme(p.icon || p.topic);
    const d = matchDecisions(p, { sport });
    if (d.teams) setTeams(d.teams);
    if (d.event) setEventName(d.event);
    setSport(d.sport);
    // Приз — из оффера ТЗ: тип, сумма, валюта; условие — строкой под ним.
    if (d.prize) {
      setPrizeType(d.prize.type);
      setPrizeAmount(d.prize.amount);
      setPrizeCurrency(d.prize.currency);
      setShowOffer(true);
    }
    if (d.terms) setOfferText(d.terms);
    if (wantArt) {
      // Картинки прошлого матча не к этому ТЗ — сборка нарисует новые.
      setCharImages({ left: "", right: "" });
      setCrests({ home: "", away: "" });
    }
  };
  const autopilot = useMechanicAutopilot({
    mechanic: "match",
    label: tr("landing.match.title"),
    art: () => [
      { id: "crest-home", label: tr("landing.match.crestHome"), credits: CREST_PRICE },
      { id: "crest-away", label: tr("landing.match.crestAway"), credits: CREST_PRICE },
    ],
    kind: "sport",
    setMode: setToolMode,
    icon: true,
    fields: () => [
      { key: "home", label: "home team / fighter named in the brief (or invented)", value: teams.home },
      { key: "away", label: "away team / fighter named in the brief (or invented)", value: teams.away },
      { key: "event", label: "event line: tournament · day time, <=40 chars", value: eventName },
      { key: "terms", label: "offer condition line, e.g. for the first bet, <=50 chars", value: offerText },
      { key: "sport", label: "sport: football|basketball|hockey|tennis|mma|esports", value: sport },
    ],
    current: () => ({ extras, cta: ctaText }),
    apply: applyPlan,
    // Правка — только задетые картинки (id шага или префикс «char-»).
    startArt: async (only) => {
      await assetRun.start(assetSteps().filter((st) => !only || only.some((k) => st.id === k || (k.endsWith("-") && st.id.startsWith(k)))));
    },
  });
  const extrasCredits = extrasAssets.allSteps().reduce((sum, s) => sum + s.credits, 0);
  const simpleEstimate = tr("landing.match.estimate", { min: BG_PRICE + CHAR_PRICE + 2 * CREST_PRICE + extrasCredits, max: BG_PRICE + 2 * CHAR_PRICE + 2 * CREST_PRICE + extrasCredits });

  const inputCls = "h-11 w-full rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green";
  const sportMeta = SPORTS.find((s) => s.id === sport) ?? SPORTS[0];

  const renderCharSlot = (side: "left" | "right", title: string) => (
    <div className="rounded-lg border border-border/60 bg-background/40 p-2.5">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-xs font-semibold text-foreground">{title}</span>
        {charImages[side] ? (
          <button
            type="button"
            role="checkbox"
            aria-checked={charOn[side]}
            aria-label={tr("landing.common.showOnLanding", { title })}
            onClick={() => setCharOn((c) => ({ ...c, [side]: !c[side] }))}
            className="flex items-center gap-1.5 text-[11px] text-muted-foreground transition hover:text-foreground"
          >
            <span
              className={`flex h-4 w-4 items-center justify-center rounded-[5px] border transition ${
                charOn[side]
                  ? "border-accent-green bg-accent-green text-on-accent"
                  : "border-border text-transparent"
              }`}
            >
              <Check className="h-3 w-3" />
            </span>
            {charOn[side] ? tr("landing.common.onLanding") : tr("landing.common.off")}
          </button>
        ) : null}
      </div>
      <div className="flex items-start gap-2">
        <textarea
          className={`${inputCls} min-h-[52px] resize-y py-2 text-xs`}
          rows={2}
          value={charPrompts[side]}
          onChange={(e) => setCharPrompts((p) => ({ ...p, [side]: e.target.value }))}
          placeholder={tr("landing.match.describeFan")}
        />
        <SuggestButton topic={topic} field="character" mechanic="match" onFill={(t) => setCharPrompts((p) => ({ ...p, [side]: t }))} />
      </div>
      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          onClick={() => generateCharacter(side)}
          disabled={charGenning !== null || !charPrompts[side].trim()}
          className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-accent-green px-3 text-xs font-semibold text-on-accent transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
        >
          {charGenning === side ? tr("landing.common.generating") : `${chars[side] ? tr("landing.common.replace") : tr("landing.common.generate")} · ${CHAR_PRICE}`}
        </button>
        {chars[side] ? <img src={chars[side]} alt="" className="h-9 w-9 shrink-0 rounded-md border border-border bg-white/5 object-contain" /> : null}
      </div>
    </div>
  );

  const renderTeam = (side: Side, title: string) => (
    <div className="rounded-lg border border-border/60 bg-background/40 p-2.5">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-xs font-semibold text-foreground">{title}</span>
        {crests[side] ? (
          <button type="button" onClick={() => setCrests((c) => ({ ...c, [side]: "" }))} className="text-[11px] text-muted-foreground transition hover:text-foreground">
            {tr("landing.match.removeCrest")}
          </button>
        ) : null}
      </div>
      <input className={`${inputCls} text-xs`} value={teams[side]} onChange={(e) => setTeams((t) => ({ ...t, [side]: e.target.value }))} placeholder={tr("landing.match.teamName")} />
      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          onClick={() => void generateCrest(side)}
          disabled={crestGenning !== null || !teams[side].trim()}
          className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-accent-green px-3 text-xs font-semibold text-on-accent transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
        >
          {crestGenning === side ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
          {crestGenning === side ? tr("landing.common.generating") : `${crests[side] ? tr("landing.common.replace") : tr("landing.match.crest")} · ${CREST_PRICE}`}
        </button>
        {crests[side] ? <img src={crests[side]} alt="" className="h-9 w-9 shrink-0 rounded-md border border-border bg-black/10 object-contain" /> : null}
      </div>
    </div>
  );

  const segmented = <T extends string>(value: T, set: (v: T) => void, opts: [T, string][]) => (
    <div className="flex rounded-lg border border-border p-0.5">
      {opts.map(([v, label]) => (
        <button
          key={v}
          type="button"
          onClick={() => set(v)}
          aria-pressed={value === v}
          className={`flex min-h-9 flex-1 items-center justify-center rounded-md px-2 text-xs font-semibold transition ${
            value === v ? "bg-[var(--lime-tint)] text-accent-green" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );

  const toggle = (checked: boolean, set: (v: boolean) => void, label: string) => (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-border/60 bg-background/40 px-3 py-2">
      <span className="text-xs font-semibold text-foreground">{label}</span>
      <input type="checkbox" checked={checked} onChange={(e) => set(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
    </label>
  );

  const exportHtml = () =>
    downloadAndSave(
      `${slugify(brand, "match")}-match.html`,
      buildMatchHtml({ extras, 
        brand, brandLogo, headline, accent, ctaText, ctaUrl, bgImage,
        charLeft: chars.left, charRight: chars.right,
        sport, eventName, teamHome: teams.home, teamAway: teams.away, crestHome: crests.home, crestAway: crests.away,
        odds: oddsNum, oddsFormat, highlightFavourite,
        showOffer, prizeType, prizeAmount, prizeCurrency, offerText,
        countdownMode, countdownMinutes, countdownDate,
      }),
    );

  return (
    <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-6 px-4 py-8 lg:grid-cols-[minmax(0,400px)_1fr]">
      <div className="flex flex-col gap-4">
        <header>
          <div className="mb-3 flex items-center justify-between gap-2">
            <Link href="/landing" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition hover:text-foreground">
              <ArrowLeft className="h-4 w-4" /> {tr("landing.common.backToTemplates")}
            </Link>
            <button
              type="button"
              onClick={() => {
                if (!window.confirm(tr("landing.common.resetConfirm"))) return;
                try {
                  window.localStorage.removeItem(DRAFT_KEY);
                  forgetProject(DRAFT_KEY);
                } catch {
                  /* ignore */
                }
                window.location.reload();
              }}
              className="shrink-0 rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted-foreground transition hover:border-border/80 hover:text-foreground"
            >
              {tr("landing.common.resetDefaults")}
            </button>
          </div>
          <p className="ds-overline text-accent-green">{tr("landing.match.overline")}</p>
          <h1 className="ds-h1 mt-1">{tr("landing.match.title")}</h1>
          <p className="ds-body mt-2 text-muted-foreground">
            {tr("landing.match.subtitle")}
          </p>
        </header>

        <ModeSwitch mode={toolMode} onChange={setToolMode} />
        {toolMode === "simple" ? (
          <SimpleMechanicPanel
            tool="match"
            auto={autopilot.auto}
            busy={autopilot.busy || genning || charGenning !== null || crestGenning !== null}
            estimate={simpleEstimate}
            examples={MECHANIC_EXAMPLES.match}
            artLabel={tr("landing.match.artLabel")}
            rows={(p) => {
              const d = matchDecisions(p, { sport });
              const t = d.teams ?? teams;
              return [
                { label: tr("landing.match.match"), value: `${t.home} — ${t.away}${d.event ? ` · ${d.event}` : ""}` },
                { label: tr("landing.match.sportType"), value: (SPORTS.some((s) => s.id === d.sport) ? tr(`landing.match.sport.${d.sport}`) : d.sport) },
                ...(d.prize ? [{ label: tr("landing.common.prize"), value: `${[d.prize.amount, d.prize.currency].filter(Boolean).join(" ")}${d.terms ? ` · ${d.terms}` : ""}` }] : []),
                ...(p.icon ? [{ label: tr("landing.match.crests"), value: p.icon }] : []),
              ];
            }}
            art={assetRun}
            image={bgImage}
            editCost={autopilot.editCost}
            onRun={autopilot.run}
            onApprove={autopilot.approve}
            onBack={autopilot.backToInput}
            onRetry={autopilot.retry}
            onEdit={autopilot.edit}
            onDownload={exportHtml}
          />
        ) : (
        <>

        <div>
          <label className="mb-2 block ds-h4">
            {tr("landing.common.topic")} <span className="text-accent-green">*</span>
          </label>
          <textarea
            data-tour="landing-topic"
            className={`${inputCls} min-h-[64px] resize-y py-2`}
            rows={2}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder={tr("landing.match.topicPlaceholder")}
          />
          <p className="mt-1.5 ds-caption">
            {tr("landing.common.topicHint")}{" "}{tr("landing.common.topicHint2")}
          </p>
          <ApplyTopicButton
            topic={topic}
            mechanic="match"
            blocks={{ extras, kind: "sport", onExtras: setExtras }}
            fill={[
              { field: "headline", set: setHeadline },
              { field: "bg", set: setTheme },
              { field: "character", side: "left", set: (t: string) => setCharPrompts((p) => ({ ...p, left: t })) },
              ...(charPrompts.right.trim() || topicHasPair(topic)
                ? [{ field: "character" as const, side: "right" as const, set: (t: string) => setCharPrompts((p) => ({ ...p, right: t })) }]
                : []),
              { field: "teams", set: applyTeams },
              { field: "icon", set: setCrestTheme },
              { field: "cta", set: setCtaText },
            ]}
          />
        </div>

        <LandingBlocksPicker value={extras} onChange={setExtras} kind="sport" />

        <BannerReferenceField
          value={bannerRef}
          analyzing={seedAnalyzing}
          onPick={onBannerRefPick}
          onClear={() => setBannerRef("")}
        />

        <div>
          <div className="mb-2 flex items-center gap-1.5">
            <label className="ds-h4">{tr("landing.common.colorScheme")}</label>
            <Pipette className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          </div>
          <input
            type="color"
            value={/^#[0-9a-fA-F]{6}$/.test(accent) ? accent : "#38bdf8"}
            onChange={(e) => setAccent(e.target.value)}
            aria-label={tr("landing.common.accentColor")}
            className="h-10 w-10 cursor-pointer rounded-lg border border-border bg-elevated p-0 [&::-moz-color-swatch]:rounded-[6px] [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch]:rounded-[6px] [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:rounded-[6px] [&::-webkit-color-swatch-wrapper]:p-0"
          />
        </div>

        <Field label={tr("landing.common.headline")}>
          <div className="flex items-center gap-2">
            <input className={inputCls} value={headline} onChange={(e) => setHeadline(e.target.value)} />
            <SuggestButton topic={topic} field="headline" mechanic="match" onFill={setHeadline} />
          </div>
        </Field>
        {/* Найти по сайту: лого, название и фирменный цвет — как в генераторе баннеров. */}
        <BrandLookup
          onFound={(f) => {
            if (f.brandName) setBrand(f.brandName);
            setBrandLogo(f.logoDataUrl);
            if (/^#[0-9a-f]{6}$/i.test(f.accentHex)) setAccent(f.accentHex);
          }}
        />
        <Field label={tr("landing.common.brand")}>
          {brandLogo ? (
            <div className="flex h-11 items-center gap-2">
              <img src={brandLogo} alt="" className="h-9 w-auto max-w-[140px] rounded bg-white/5 object-contain p-1" />
              <button type="button" onClick={() => setBrandLogo("")} className="text-xs text-muted-foreground transition hover:text-foreground">
                {tr("landing.common.removeLogo")}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <input className={inputCls} value={brand} onChange={(e) => setBrand(e.target.value)} placeholder={tr("landing.common.brandPlaceholder")} />
              <label className="flex h-11 shrink-0 cursor-pointer items-center rounded-lg border border-border px-3 text-xs font-medium text-muted-foreground transition hover:border-accent-green/50 hover:text-foreground">
                PNG
                <input type="file" accept="image/png,image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onLogoFile(f); }} />
              </label>
            </div>
          )}
        </Field>

        <CollapsibleSection title={tr("landing.match.match")} tone="accent">
          <Field label={tr("landing.match.sportType")}>
            <select className={`${inputCls} appearance-none`} value={sport} onChange={(e) => setSport(e.target.value as MatchSport)}>
              {SPORTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.emoji} {tr(`landing.match.sport.${s.id}`)}
                </option>
              ))}
            </select>
            <p className="mt-1 ds-caption">{sportMeta.hasDraw ? tr("landing.match.threeOutcomes") : tr("landing.match.twoOutcomes")}</p>
          </Field>
          <Field label={tr("landing.match.eventField")}>
            <input className={inputCls} value={eventName} onChange={(e) => setEventName(e.target.value)} placeholder="Финал кубка · Суббота 21:00" />
          </Field>
          <div className="mt-3 flex items-center justify-between">
            <span className="ds-h4">{tr("landing.match.teams")}</span>
            <div className="flex items-center gap-1.5">
              <span className="ds-caption">{tr("landing.match.suggestPair")}</span>
              <SuggestButton topic={topic} field="teams" mechanic="match" onFill={applyTeams} />
            </div>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {renderTeam("home", tr("landing.match.home"))}
            {renderTeam("away", tr("landing.match.away"))}
          </div>
          <Field label={tr("landing.match.crestStyle")}>
            <div className="flex items-start gap-2">
              <textarea
                className={`${inputCls} min-h-[52px] resize-y py-2 text-xs`}
                rows={2}
                value={crestTheme}
                onChange={(e) => setCrestTheme(e.target.value)}
                placeholder={topic ? tr("landing.common.topicDefault", { topic }) : tr("landing.match.crestStylePh")}
              />
              <SuggestButton topic={topic} field="icon" mechanic="match" onFill={setCrestTheme} />
            </div>
            <p className="mt-1 ds-caption">{tr("landing.match.crestHelp")}</p>
          </Field>
        </CollapsibleSection>

        <CollapsibleSection title={tr("landing.match.odds")} tone="accent">
          <div className={`grid gap-2 ${sportMeta.hasDraw ? "grid-cols-3" : "grid-cols-2"}`}>
            {(sportMeta.hasDraw ? (["home", "draw", "away"] as const) : (["home", "away"] as const)).map((k) => (
              <div key={k}>
                <span className="mb-1 block ds-caption">{tr(k === "home" ? "landing.match.p1" : k === "draw" ? "landing.match.draw" : "landing.match.p2")}</span>
                <input className={`${inputCls} tabular-nums`} inputMode="decimal" value={odds[k]} onChange={(e) => setOdds((o) => ({ ...o, [k]: e.target.value }))} />
              </div>
            ))}
          </div>
          <div className="mt-3">
            <span className="mb-1 block ds-caption">{tr("landing.match.oddsFormat")}</span>
            {segmented<OddsFormat>(oddsFormat, setOddsFormat, [
              ["decimal", "1.85"],
              ["american", "-118"],
              ["fractional", "17/20"],
            ])}
          </div>
          <div className="mt-3">{toggle(highlightFavourite, setHighlightFavourite, tr("landing.match.highlightFav"))}</div>
          <p className="mt-2 ds-caption">{tr("landing.match.oddsHelp")}</p>
        </CollapsibleSection>

        <CollapsibleSection title={tr("landing.match.offer")} tone="accent">
          {toggle(showOffer, setShowOffer, tr("landing.match.showOffer"))}
          {showOffer ? (
            <>
              <div className="mt-3">
                {segmented<PrizeType>(prizeType, setPrizeType, [
                  ["freebet", tr("landing.match.freebet")],
                  ["deposit", tr("landing.match.deposit")],
                  ["cashback", tr("landing.match.cashback")],
                ])}
              </div>
              <div className="mt-3 grid grid-cols-[1fr_88px] gap-2">
                <div>
                  <span className="mb-1 block ds-caption">{tr("landing.match.amount")}</span>
                  <input className={`${inputCls} tabular-nums`} value={prizeAmount} onChange={(e) => setPrizeAmount(e.target.value)} placeholder="500" />
                </div>
                <div>
                  <span className="mb-1 block ds-caption">{tr("landing.match.currency")}</span>
                  <input className={inputCls} value={prizeCurrency} onChange={(e) => setPrizeCurrency(e.target.value)} placeholder="₽" />
                </div>
              </div>
              <Field label={tr("landing.match.condition")}>
                <input className={inputCls} value={offerText} onChange={(e) => setOfferText(e.target.value)} placeholder="за первую ставку на этот матч" />
              </Field>
            </>
          ) : null}
        </CollapsibleSection>

        <CollapsibleSection title={tr("landing.match.countdown")} hint={tr("landing.match.countdownHint")}>
          {segmented<CountdownMode>(countdownMode, setCountdownMode, [
            ["off", tr("landing.match.cdOff")],
            ["minutes", tr("landing.match.cdMinutes")],
            ["date", tr("landing.match.cdDate")],
          ])}
          {countdownMode === "minutes" ? (
            <div className="mt-3">
              <span className="mb-1 block ds-caption">{tr("landing.match.minutesTo")}</span>
              <input type="number" min={1} className={inputCls} value={countdownMinutes} onChange={(e) => setCountdownMinutes(clampInt(e.target.value, 1, 100000, 15))} />
            </div>
          ) : null}
          {countdownMode === "date" ? (
            <div className="mt-3">
              <span className="mb-1 block ds-caption">{tr("landing.match.matchDate")}</span>
              <input type="datetime-local" className={inputCls} value={countdownDate} onChange={(e) => setCountdownDate(e.target.value)} />
            </div>
          ) : null}
          <p className="mt-2 ds-caption">{tr("landing.match.liveHint")}</p>
        </CollapsibleSection>

        <AssetRunPanel
          steps={assetRun.steps}
          running={assetRun.running}
          notEnough={assetRun.notEnough}
          credits={assetCredits}
          title={tr("landing.common.allArt")}
          plan={assetSteps()}
          onStart={() => {
            if (isGuest) {
              openGate();
              return;
            }
            void assetRun.start(assetSteps());
          }}
          onCancel={assetRun.cancel}
        />

        <CollapsibleSection title={tr("landing.common.bg")} tone="accent">
          <Field label={tr("landing.match.sceneField")}>
            <div className="flex items-start gap-2">
              <textarea className={`${inputCls} min-h-[70px] resize-y py-2`} rows={2} value={theme} onChange={(e) => setTheme(e.target.value)} />
              <SuggestButton topic={topic} field="bg" mechanic="match" onFill={setTheme} />
            </div>
          </Field>
          <button
            type="button"
            onClick={() => void generateBg()}
            disabled={genning}
            className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent-green px-4 text-sm font-semibold text-on-accent transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            {genning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {genning ? tr("landing.common.genningBg") : `${bgImage ? tr("landing.common.regenBg") : tr("landing.common.genBg")} · ${BG_PRICE}`}
          </button>
          {bgImage ? (
            <button type="button" onClick={() => setBgImage("")} className="mt-2 text-xs text-muted-foreground transition hover:text-foreground">
              {tr("landing.common.removeBg")}
            </button>
          ) : null}
          {genError ? <p className="mt-2 text-xs text-[color:var(--status-error)]">{genError}</p> : null}
        </CollapsibleSection>

        <CollapsibleSection title={tr("landing.common.characters")} hint={tr("landing.match.charsHint")}>
          <div className="grid grid-cols-2 gap-2">
            {renderCharSlot("left", tr("landing.common.left"))}
            {renderCharSlot("right", tr("landing.common.right"))}
          </div>
        </CollapsibleSection>

        <Field label={tr("landing.common.button")}>
          <div className="flex items-center gap-2">
            <input className={inputCls} value={ctaText} onChange={(e) => setCtaText(e.target.value)} />
            <SuggestButton topic={topic} field="cta" mechanic="match" onFill={setCtaText} />
          </div>
        </Field>
        <Field label={tr("landing.common.ctaUrl")}>
          <input className={inputCls} value={ctaUrl} onChange={(e) => setCtaUrl(e.target.value)} placeholder={tr("landing.common.ctaPlaceholder")} />
          <p className="mt-1 ds-caption">{tr("landing.match.ctaHint", { macro: "{clickurl}" })}</p>
        </Field>

        <LandingExtrasPanel value={extras} onChange={setExtras} kind="sport" mechanic="match" theme={topic || theme} />
        <LandingExtrasPreview extras={extras} accent={accent} dark={true} kind="sport" />

        <button
          data-tour="landing-export"
          type="button"
          onClick={exportHtml}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent-green px-4 text-sm font-semibold text-on-accent transition hover:bg-[var(--accent-hover)]"
        >
          <Download className="h-4 w-4" /> {tr("landing.common.downloadHtml")}
        </button>
        </>
        )}
      </div>

      <div className="lg:sticky lg:top-6 lg:h-fit">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <p className="ds-caption">{tr("landing.common.preview")}</p>
            <FullscreenPreview title={tr("landing.match.title")} buildHtml={() => buildMatchHtml({ extras,  brand, brandLogo, headline, accent, ctaText, ctaUrl, bgImage, charLeft: chars.left, charRight: chars.right, sport, eventName, teamHome: teams.home, teamAway: teams.away, crestHome: crests.home, crestAway: crests.away, odds: oddsNum, oddsFormat, highlightFavourite, showOffer, prizeType, prizeAmount, prizeCurrency, offerText, countdownMode, countdownMinutes, countdownDate })} />
          </div>
          <div className="flex rounded-lg border border-border p-0.5">
            {(
              [
                ["desktop", Monitor, tr("landing.common.desktop"), ""],
                ["landscape", Smartphone, tr("landing.common.mobLandscape"), "rotate-90"],
                ["portrait", Smartphone, tr("landing.common.mobPortrait"), ""],
              ] as const
            ).map(([v, Icon, title, rot]) => (
              <button
                key={v}
                type="button"
                onClick={() => setViewport(v)}
                title={title}
                aria-label={title}
                className={`flex h-8 w-8 items-center justify-center rounded-md transition ${viewport === v ? "bg-white/10 text-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                <Icon className={`h-4 w-4 ${rot}`} />
              </button>
            ))}
          </div>
        </div>
        <LivePreview
          viewport={viewport}
          build={() => buildMatchHtml({  extras,  brand, brandLogo, headline, accent, ctaText, ctaUrl, bgImage, charLeft: chars.left, charRight: chars.right, sport, eventName, teamHome: teams.home, teamAway: teams.away, crestHome: crests.home, crestAway: crests.away, odds: oddsNum, oddsFormat, highlightFavourite, showOffer, prizeType, prizeAmount, prizeCurrency, offerText, countdownMode, countdownMinutes, countdownDate  })}
          deps={[extras, brand, brandLogo, headline, accent, ctaText, ctaUrl, bgImage, chars.left, chars.right, sport, eventName, teams.home, teams.away, crests.home, crests.away, oddsNum, oddsFormat, highlightFavourite, showOffer, prizeType, prizeAmount, prizeCurrency, offerText, countdownMode, countdownMinutes, countdownDate]}
          overlay={
            assetRun.running || seedAnalyzing ? (
                <BuildingOverlay
                  steps={
                    assetRun.steps.length > 0
                      ? assetRun.steps
                      : [{ id: "seed", label: tr("landing.common.parsingBanner"), status: "running" as const }]
                  }
                />
              ) : null
          }
        />
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mt-3 first:mt-0">
      <label className="mb-2 block ds-h4">{label}</label>
      {children}
    </div>
  );
}
