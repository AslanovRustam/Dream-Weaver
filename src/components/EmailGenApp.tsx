"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Check,
  Copy,
  Download,
  Loader2,
  Mail,
  Monitor,
  Moon,
  Save,
  Send,
  Smartphone,
  Sparkles,
  Sun,
  Upload,
} from "lucide-react";

import { BriefUploader } from "@/components/BriefUploader";
import { PRESETS } from "@/components/PresetSidebar";
import { apiFetch } from "@/lib/api-client";
import { buildEmailHtml, emailFileName } from "@/lib/emailExport";
import { simulateDarkClient } from "@/lib/emailDarkMode";
import { HERO_ASPECT_RATIO, HERO_MAX_BYTES, HERO_RETINA_WIDTH, measureDataUrl } from "@/lib/emailHeroRules";
import { compressImage, prepareLogo } from "@/lib/imageCompress";
import { composeHeroWithLogo } from "@/lib/emailHeroCompose";
import { buildPalette } from "@/lib/emailPalette";
import { downloadText } from "@/lib/download";
import { EMAIL_HERO_PRICE_CREDITS, imageCredits } from "@/lib/credit-estimate";

const IMG_PRICE = imageCredits(1);
import {
  EMAIL_BLOCKS,
  type EmailBlockId,
  type EmailBlocks,
  type EmailDraft,
  emailBase,
  emailNameFromSubject,
  newDraft,
} from "@/lib/mailing";
import { OptionalBlock } from "@/components/email/OptionalBlock";
import { BrandLookup } from "@/components/BrandLookup";
import { useAuthGate } from "@/components/AuthGate";
import { emailImages, hostEmailImages } from "@/lib/emailAssets";
import { DraftPicker } from "@/components/email/DraftPicker";
import { TemplatePicker } from "@/components/email/TemplatePicker";
import { applyTemplate, type EmailTemplate } from "@/lib/emailTemplates";
import { useConfirm } from "@/components/ui/confirm";
import { listDrafts, loadDraft, persistDraft, removeDraft, type DraftMeta } from "@/lib/emailDraftsStore";
import { toast } from "sonner";
import { EmailGammaPicker } from "@/components/email/EmailGammaPicker";
import { HeroRules } from "@/components/email/HeroRules";
import { ModeSwitch } from "@/components/simple/ModeSwitch";
import { useToolMode } from "@/components/simple/useToolMode";
import { isImageEdit, SimpleEmailPanel, type EmailAutoState } from "@/components/email/simple/SimpleEmailPanel";
import { checkCopy, draftFromTz, emailPlanOf, ensureExact, templateOf, type EmailPlan } from "@/components/email/simple/emailAuto";
import {
  checkByTz,
  loadAutoSnapshot,
  needsReview,
  rememberLastTz,
  saveAutoSnapshot,
  tzImage,
  understandTz,
  withClarifications,
  type TzCheck,
  type TzRunInput,
  type TzUnderstood,
} from "@/lib/tz/client";
import { takeTzHandoff } from "@/lib/tz/handoff";
import { lookupBrand } from "@/lib/brandLookup";

export function EmailGenApp() {
  const [draft, setDraft] = useState<EmailDraft>(() => newDraft());
  const [saved, setSaved] = useState(false);

  const set = <K extends keyof EmailDraft>(key: K, value: EmailDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setSaved(false);
  };

  /**
   * Внутреннее имя черновика человек не заполняет: поля для него в форме нет,
   * а нужно оно списку черновиков, имени файла при выгрузке и названию
   * кампании. Выводим из темы — латиницей и без пробелов, потому что имя
   * уезжает в файлы и на почтовый сервис, где кириллица и пробелы ломают
   * ссылки.
   */
  const setSubject = (subject: string) => {
    setDraft((d) => ({ ...d, subject, name: emailNameFromSubject(subject) }));
    setSaved(false);
  };

  const setBlock = (id: EmailBlockId, on: boolean) => {
    setDraft((d) => ({ ...d, blocks: { ...d.blocks, [id]: on } }));
    setSaved(false);
  };
  const blockMeta = (id: EmailBlockId) => EMAIL_BLOCKS.find((b) => b.id === id)!;

  /**
   * Пришёл текст — включаем блок, в который он ляжет. Выключенный блок с
   * заполненным полем выглядит как поломка: ИИ «написал», а в письме пусто.
   * Обратное не делаем: пустое поле сам блок не выключает, человек мог
   * включить его заранее и дописать позже.
   */
  const enableFilled = (blocks: EmailBlocks, filled: Partial<Record<EmailBlockId, boolean>>) => {
    const next = { ...blocks };
    for (const [id, has] of Object.entries(filled)) {
      if (has) next[id as EmailBlockId] = true;
    }
    return next;
  };
  /** Общие пропсы секции блока — чтобы не повторять их девять раз. */
  const blockProps = (id: EmailBlockId) => {
    const meta = blockMeta(id);
    return {
      title: meta.label,
      hint: meta.hint,
      enabled: draft.blocks?.[id] ?? true,
      onToggle: (next: boolean) => setBlock(id, next),
    };
  };

  const { isGuest: guest, openGate } = useAuthGate();
  const confirm = useConfirm();
  const [drafts, setDrafts] = useState<DraftMeta[]>([]);
  const [draftsLoading, setDraftsLoading] = useState(false);
  // Снимок письма на момент последнего сохранения или открытия: по нему
  // понимаем, есть ли что терять при переключении на другое письмо.
  const baselineRef = useRef(JSON.stringify(draft));
  const isDirty = () => JSON.stringify(draft) !== baselineRef.current;

  const refreshDrafts = async () => {
    setDraftsLoading(true);
    try {
      setDrafts(await listDrafts(!guest));
    } finally {
      setDraftsLoading(false);
    }
  };

  /** Адрес страницы помнит открытое письмо — его можно обновить и не потерять. */
  const rememberInUrl = (id: string | null) => {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("draft", id);
    else url.searchParams.delete("draft");
    window.history.replaceState(null, "", url);
  };

  const openDraft = async (id: string, ask = true) => {
    if (ask && id !== draft.id && isDirty()) {
      const ok = await confirm({
        title: "Открыть другое письмо?",
        body: "Несохранённые изменения в текущем письме пропадут.",
        confirmLabel: "Открыть",
      });
      if (!ok) return;
    }
    const d = await loadDraft(id, !guest);
    if (!d) {
      toast.error("Письмо не найдено");
      return;
    }
    setDraft(d);
    baselineRef.current = JSON.stringify(d);
    setSaved(true);
    rememberInUrl(d.id);
    setAutoState(null);
  };

  /**
   * Шаблон заменяет тексты, состав и гамму. Бренд, лого, баннер, ссылки и
   * платёжки остаются: это данные бренда, а не повода. Если письмо уже правили,
   * спрашиваем — иначе один промах по карточке стирает час работы.
   */
  const pickTemplate = async (t: EmailTemplate) => {
    const touched = isDirty() || !!(draft.heroTitle || draft.body || draft.subject);
    if (touched) {
      const ok = await confirm({
        title: `Применить шаблон «${t.name}»?`,
        body: "Тексты, состав блоков и цвета письма заменятся. Бренд, лого, баннер и ссылки останутся.",
        confirmLabel: "Применить",
      });
      if (!ok) return;
    }
    setDraft((d) => ({ ...applyTemplate(d, t), name: emailNameFromSubject(t.fields.subject) }));
    setSaved(false);
  };

  const startNew = async () => {
    if (isDirty()) {
      const ok = await confirm({
        title: "Начать новое письмо?",
        body: "Несохранённые изменения в текущем письме пропадут.",
        confirmLabel: "Начать новое",
      });
      if (!ok) return;
    }
    const d = newDraft();
    setDraft(d);
    baselineRef.current = JSON.stringify(d);
    setSaved(false);
    rememberInUrl(null);
    setAutoState(null);
  };

  const deleteDraftById = async (id: string) => {
    const meta = drafts.find((d) => d.id === id);
    const ok = await confirm({
      title: "Удалить письмо?",
      body: `«${meta?.subject || meta?.name || "Без темы"}» пропадёт из списка насовсем.`,
      destructive: true,
      confirmLabel: "Удалить",
    });
    if (!ok) return;
    await removeDraft(id, !guest);
    // Открытое письмо при этом остаётся в редакторе — но уже несохранённым.
    if (id === draft.id) {
      baselineRef.current = "";
      setSaved(false);
      rememberInUrl(null);
    }
    await refreshDrafts();
  };

  // Список писем — при входе на страницу и когда человек вошёл или вышел.
  // Письмо из адреса (?draft=…) открываем сразу: так работает обновление
  // страницы и ссылка из кабинета рассылок.
  useEffect(() => {
    void refreshDrafts();
    const id = new URLSearchParams(window.location.search).get("draft");
    if (id) void openDraft(id, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guest]);

  const onSave = async () => {
    const where = await persistDraft(draft, !guest);
    baselineRef.current = JSON.stringify(draft);
    setSaved(true);
    rememberInUrl(draft.id);
    if (guest) {
      toast.info("Сохранено в этом браузере. Войдите — и письма будут доступны с любого устройства.");
    } else if (where === "local") {
      toast.warning("Сохранено только в этом браузере: база недоступна. Попробуйте сохранить ещё раз позже.");
    }
    void refreshDrafts();
  };

  // The single source of truth for both the preview and the download: the
  // preview used to be a React look-alike, which is exactly how a preview
  // drifts away from what actually gets sent.
  const html = useMemo(() => buildEmailHtml(draft), [draft]);
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState(false);
  const isGuest = guest;

  /**
   * HTML для выгрузки. Предпросмотр рисуется с картинками внутри (base64) —
   * так быстрее и не нужно ничего никуда грузить, пока человек правит. Но в
   * Gmail и Outlook base64-картинки не показываются, поэтому при выгрузке они
   * уходят на хостинг, а в HTML встают ссылки.
   *
   * Гостю разместить картинки негде — отдаём письмо как есть и честно
   * предупреждаем, что картинки у получателя не откроются.
   */
  const exportHtml = async (): Promise<string> => {
    const hasImages = Object.keys(emailImages(draft)).length > 0;
    if (!hasImages) return html;
    if (isGuest) {
      toast.warning("Картинки встроены в письмо — Gmail и Outlook их не покажут. Войдите, и мы разместим их по ссылке.");
      return html;
    }
    try {
      return buildEmailHtml(draft, await hostEmailImages(draft));
    } catch (e) {
      toast.error(
        `${e instanceof Error ? e.message : "Не удалось разместить картинки"}. Письмо выгружено с картинками внутри — в Gmail и Outlook они не откроются.`,
      );
      return html;
    }
  };

  const downloadHtml = async () => {
    setExporting(true);
    try {
      downloadText(emailFileName(draft), await exportHtml(), "text/html;charset=utf-8", "email_exported");
    } finally {
      setExporting(false);
    }
  };

  const copyHtml = async () => {
    setExporting(true);
    const pending = exportHtml();
    try {
      // Буфер обмена принимает запись только в ответ на действие человека, а
      // размещение картинок занимает секунды. ClipboardItem берёт обещание и
      // держит право на запись, пока оно не выполнится; writeText после
      // ожидания браузер бы отклонил.
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        await navigator.clipboard.write([
          new ClipboardItem({ "text/plain": pending.then((h) => new Blob([h], { type: "text/plain" })) }),
        ]);
      } else {
        await navigator.clipboard.writeText(await pending);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked (no permission, insecure origin) — download instead */
      downloadText(emailFileName(draft), await pending, "text/html;charset=utf-8", "email_exported");
    } finally {
      setExporting(false);
    }
  };

  const [genning, setGenning] = useState(false);
  const [genError, setGenError] = useState("");
  const [costUsd, setCostUsd] = useState(0);
  const [heroPreset, setHeroPreset] = useState("");
  const [autofilling, setAutofilling] = useState(false);

  const autofill = async () => {
    setAutofilling(true);
    setGenError("");
    try {
      const res = await apiFetch("/api/generate-email-content", {
        method: "POST",
        json: { topic: draft.subject || draft.heroTitle || draft.body || "" },
      });
      const data = await res.json();
      if (!res.ok || !data.fields) {
        setGenError([data?.error || "Не удалось сгенерировать", data?.detail].filter(Boolean).join(" — "));
        return;
      }
      if (typeof data.costUsd === "number") setCostUsd((c) => c + data.costUsd);
      const f = data.fields as Record<string, string | string[]>;
      const str = (v: unknown) => (typeof v === "string" ? v : undefined);
      const steps = Array.isArray(f.steps) ? f.steps.map(String) : undefined;
      setDraft((d) => ({
        ...d,
        subject: str(f.subject) ?? d.subject,
        preheader: str(f.preheader) ?? d.preheader,
        heroTitle: str(f.heroTitle) ?? d.heroTitle,
        heroSubtitle: str(f.heroSubtitle) ?? d.heroSubtitle,
        body: str(f.body) ?? d.body,
        steps: steps && steps.length ? [steps[0] ?? "", steps[1] ?? "", steps[2] ?? ""] : d.steps,
        ctaText: str(f.ctaText) ?? d.ctaText,
        bonusCtaText: str(f.bonusCtaText) ?? d.bonusCtaText,
        footer: str(f.footer) ?? d.footer,
        name: str(f.subject) ? emailNameFromSubject(String(f.subject)) : d.name,
        blocks: enableFilled(d.blocks, {
          subtitle: !!str(f.heroSubtitle),
          body: !!str(f.body),
          steps: !!(steps && steps.some((x) => x.trim())),
          cta: !!str(f.ctaText),
          bonusCta: !!str(f.bonusCtaText),
          footer: !!str(f.footer),
        }),
      }));
      setSaved(false);
    } catch (e) {
      setGenError(e instanceof Error ? e.message : "Ошибка запроса");
    } finally {
      setAutofilling(false);
    }
  };

  const readAsDataUrl = (file: File, key: "heroImage" | "logo") => {
    const reader = new FileReader();
    reader.onload = () => set(key, String(reader.result));
    reader.readAsDataURL(file);
  };

  /**
   * Картинка письма собирается из исходного баннера: в режиме «Поверх» к нему
   * приклеивается логотип медальоном на верхней кромке. Пересобирать нужно на
   * каждую смену логотипа, режима и гаммы — полоса над баннером красится
   * цветом полотна письма.
   */
  useEffect(() => {
    const source = draft.heroSource;
    if (!source) {
      if (draft.heroImage) set("heroImage", "");
      return;
    }
    if (!(draft.logo && draft.logoMode === "overlay")) {
      if (draft.heroImage !== source) set("heroImage", source);
      return;
    }
    let alive = true;
    void composeHeroWithLogo({
      banner: source,
      logo: draft.logo,
      background: buildPalette(draft.accent, emailBase(draft)).panel,
    }).then((url) => {
      if (alive) set("heroImage", url);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.heroSource, draft.logo, draft.logoMode, draft.accent, draft.base]);

  /** Сколько весил баннер до сжатия — показываем рядом с новым весом. */
  const [heroSaved, setHeroSaved] = useState<{ before: number; after: number } | null>(null);
  const [heroBusy, setHeroBusy] = useState(false);

  /**
   * Баннер жмётся сразу, а не по кнопке: письмо на 2 МБ — это не выбор между
   * «лучше» и «легче», это письмо, которое половина получателей не дождётся.
   * Прозрачность теряется, поэтому подкладываем цвет полотна письма.
   */
  // d — гамма письма, под которую жмём: автопилот зовёт до того, как свежий черновик попал в замыкание.
  const putHero = async (dataUrl: string, d: EmailDraft = draft) => {
    setHeroBusy(true);
    try {
      const out = await compressImage(dataUrl, {
        maxWidth: HERO_RETINA_WIDTH,
        maxBytes: HERO_MAX_BYTES,
        background: buildPalette(d.accent, emailBase(d)).panel,
      });
      set("heroSource", out.dataUrl);
      setHeroSaved(out.skipped ? null : { before: out.bytesBefore, after: out.bytes });
    } catch {
      // Не смогли сжать — кладём как есть, подсказка про вес всё равно придёт.
      set("heroSource", dataUrl);
      setHeroSaved(null);
    } finally {
      setHeroBusy(false);
    }
  };
  // Размеры и вес баннера нужны только для подсказок, поэтому живут рядом с
  // формой, а не в черновике: у сохранённого письма их можно померить заново.
  const [heroMeta, setHeroMeta] = useState<{ width: number; height: number; bytes: number } | null>(null);
  useEffect(() => {
    if (!draft.heroImage) {
      setHeroMeta(null);
      return;
    }
    let alive = true;
    measureDataUrl(draft.heroImage)
      .then((m) => alive && setHeroMeta(m))
      .catch(() => alive && setHeroMeta(null));
    return () => {
      alive = false;
    };
  }, [draft.heroImage]);

  const onHeroFile = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => void putHero(String(reader.result));
    reader.readAsDataURL(file);
  };
  const onLogoFile = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    // Знак в PNG без полей и ровного фона — так он ложится и на баннер, и в письмо.
    reader.onload = () => {
      let src = String(reader.result);
      // Windows без записи о .svg отдаёт файл без типа.
      if (file.name.toLowerCase().endsWith(".svg")) src = src.replace(/^data:[^;,]*/, "data:image/svg+xml");
      prepareLogo(src)
        .then((url) => set("logo", url))
        .catch(() => toast.error("Не удалось прочитать картинку"));
    };
    reader.readAsDataURL(file);
  };

  /**
   * Запрос картинки письма — общий для ручной кнопки и автопилота. Черновик
   * передаётся явно: автопилот зовёт сразу после сборки письма. Ошибку
   * бросает текстом для человека.
   */
  const requestHero = async (
    d: EmailDraft,
    extra: { presetTemplate?: string; styleReferenceImage?: string } = {},
  ): Promise<string> => {
    const res = await apiFetch("/api/generate-email-hero", {
      method: "POST",
      json: {
        brand: d.brand,
        heroTitle: d.heroTitle,
        body: d.body,
        presetTemplate: extra.presetTemplate || undefined,
        styleReferenceImage: extra.styleReferenceImage || undefined,
        logoBase64: d.logo && d.logoMode === "reference" ? d.logo : undefined,
        logoMode: d.logoMode,
        palette: { accent: d.accent, base: emailBase(d) },
        aspectRatio: HERO_ASPECT_RATIO,
        feature: "email-hero",
      },
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.imageUrl) {
      throw new Error([data?.error || "Не удалось сгенерировать", data?.detail].filter(Boolean).join(" — "));
    }
    if (typeof data.costUsd === "number") setCostUsd((c) => c + data.costUsd);
    return String(data.imageUrl);
  };

  const generateHero = async () => {
    setGenning(true);
    setGenError("");
    try {
      let presetTemplate = "";
      if (heroPreset) {
        const p = PRESETS.find((x) => x.id === heroPreset);
        if (p?.template) {
          const subject = [draft.brand, draft.heroTitle, draft.body]
            .filter(Boolean)
            .join(". ")
            .replace(/\*\*/g, "");
          presetTemplate = p.template.replace(/\{SUBJECT\}/g, subject || draft.brand || "the offer");
        }
      }
      await putHero(await requestHero(draft, { presetTemplate }));
    } catch (e) {
      setGenError(e instanceof Error ? e.message : "Ошибка запроса");
    } finally {
      setGenning(false);
    }
  };
  const setStep = (i: number, v: string) => {
    const s = [...(draft.steps ?? [])];
    s[i] = v;
    set("steps", s);
  };

  const applyBrief = (fields: Record<string, string>) => {
    const allow: (keyof EmailDraft)[] = [
      "name",
      "subject",
      "preheader",
      "brand",
      "style",
      "heroTitle",
      "heroSubtitle",
      "body",
      "ctaText",
      "ctaUrl",
      "footer",
    ];
    setDraft((d) => {
      const next = { ...d };
      for (const k of allow) if (fields[k]) (next[k] as string) = fields[k];
      next.blocks = enableFilled(d.blocks, {
        subtitle: !!fields.heroSubtitle,
        body: !!fields.body,
        cta: !!fields.ctaText,
        footer: !!fields.footer,
      });
      return next;
    });
    setSaved(false);
  };

  // ---- Простой режим: ТЗ → движок ТЗ → (вопросы) → письмо → картинка → проверка ----
  // Режим у каждого инструмента свой; простой — по умолчанию (useToolMode).
  const [toolMode, setToolMode] = useToolMode("email");
  const simpleMode = toolMode === "simple";
  const [auto, setAuto] = useState<EmailAutoState | null>(null);
  const autoRef = useRef<EmailAutoState | null>(null);
  const setAutoState = (s: EmailAutoState | null) => {
    autoRef.current = s;
    setAuto(s);
  };
  const patchAuto = (p: Partial<EmailAutoState>) => setAutoState(autoRef.current ? { ...autoRef.current, ...p } : null);
  /** Строка живого журнала под шагами. */
  const say = (line: string) => patchAuto({ log: [...(autoRef.current?.log ?? []), line].slice(-30) });
  const autoBusy = !!auto && auto.phase !== "done" && auto.phase !== "error" && auto.phase !== "gate";
  const failAuto = (e: unknown, fallback: string) =>
    patchAuto({ phase: "error", errorAt: autoRef.current?.phase, error: e instanceof Error ? e.message : fallback });

  /** Референс для картинки: картинка ТЗ со стилем, иначе главный визуал или композиция. */
  const styleRefOf = (u: TzUnderstood) => {
    const pick = (role: TzUnderstood["job"]["images"][number]["role"]) => tzImage(u, u.job.images.find((i) => i.role === role)?.id);
    return pick("style") || pick("main") || pick("layout");
  };

  /** Цена запуска по плану: только картинка письма, если её рисуем. */
  const autoCost = (u: TzUnderstood, plan: EmailPlan, wantHero: boolean) =>
    wantHero && plan.heroPrompt && !tzImage(u, plan.heroFromImageId) ? EMAIL_HERO_PRICE_CREDITS : 0;

  /**
   * Картинка письма по промпту плана; то, что ТЗ требует видеть на самой
   * картинке, проверяем и (autoFix) один раз перерисовываем с исправлением.
   * Обычно на картинке письма текста нет — тогда и проверять нечего.
   */
  const drawAutoHero = async (d: EmailDraft, u: TzUnderstood, plan: EmailPlan, autoFix: boolean): Promise<TzCheck | null> => {
    const reqs = u.job.requirements.filter((r) => plan.heroRequirementIds.includes(r.id));
    const prompt = plan.heroPrompt || `Email hero for: ${d.heroTitle.replace(/\*\*/g, "")}`;
    const draw = async (p: string) => {
      const img = await requestHero(d, { presetTemplate: p, styleReferenceImage: styleRefOf(u) });
      await putHero(img, d);
      if (!reqs.length) return null;
      try {
        return await checkByTz(img, reqs);
      } catch {
        return null; // проверка недоступна — картинку всё равно отдаём
      }
    };
    say("Рисую картинку письма");
    let hc = await draw(prompt);
    const failed = (hc?.results ?? []).filter((r) => !r.ok);
    if (autoFix && failed.length) {
      say("Картинка не прошла проверку по ТЗ — перерисовываю");
      const fixes = failed
        .map((r) => reqs.find((q) => q.id === r.id))
        .map((q) => (q?.exact ? `The image MUST clearly show: "${q.exact}".` : q ? `The image MUST satisfy: ${q.text}` : ""))
        .filter(Boolean);
      hc = await draw(`${prompt}\n\nMUST FIX: ${fixes.join(" ")}`);
    }
    return hc;
  };

  /** Свести проверку текста и проверку картинки в одну. */
  const mergeCheck = (copy: TzCheck["results"], hero: TzCheck | null, keepHero: TzCheck["results"] = []): TzCheck => ({
    results: [...copy, ...(hero?.results ?? keepHero)],
    faceCovered: !!hero?.faceCovered,
  });

  /** Понятое ТЗ → письмо: шаблон, тексты, бренд, лого, цвета → картинка → проверка. */
  const buildAuto = async (u: TzUnderstood, plan: EmailPlan, keepHero?: { src: string; results: TzCheck["results"] }) => {
    const wantHero = autoRef.current?.wantHero ?? true;
    const fromTz = keepHero ? "" : tzImage(u, plan.heroFromImageId);
    patchAuto({ phase: "building", heroFromTz: !!fromTz, check: undefined, accepted: false, heroError: undefined });
    say(`Пишу письмо: шаблон «${templateOf(plan).name}»${plan.subject ? `, тема «${plan.subject}»` : ""}`);

    let d = draftFromTz(u, plan);
    if (d.logo) d = { ...d, logo: await prepareLogo(d.logo).catch(() => d.logo) };
    else if (u.job.brand.site) {
      // Лого в ТЗ нет, но есть сайт бренда — лого и цвет берём с сайта.
      say(`Беру лого и цвет с сайта ${u.job.brand.site}`);
      try {
        const r = await lookupBrand(u.job.brand.site);
        if (r.logo_data_url) d = { ...d, logo: await prepareLogo(r.logo_data_url).catch(() => r.logo_data_url), brandMode: "logo" };
        if (!d.brand && r.brand_name) d = { ...d, brand: r.brand_name };
        if (!plan.accent && !u.job.brand.colors.length && /^#[0-9a-f]{6}$/i.test(r.accent_color_hex)) d = { ...d, accent: r.accent_color_hex };
      } catch {
        say("Сайт не отдал лого — в шапке будет название бренда");
      }
    }
    const fixed = ensureExact(d, u.job.requirements, plan.heroRequirementIds);
    d = fixed.draft;
    if (fixed.added.length) say(`Дописал обязательное из ТЗ: ${fixed.added.join(", ")}`);
    if (keepHero) d = { ...d, heroSource: keepHero.src };
    if (keepHero || fromTz || (wantHero && plan.heroPrompt)) d = { ...d, blocks: { ...d.blocks, hero: true } };
    setDraft(d);
    // Новое письмо ещё не сохранено: переход на другое спросит подтверждение.
    baselineRef.current = "";
    setSaved(false);
    if (!keepHero) setHeroSaved(null);
    rememberInUrl(null);
    patchAuto({ added: fixed.added });

    let heroCheck: TzCheck | null = null;
    let heroError: string | undefined;
    if (fromTz) {
      patchAuto({ phase: "hero" });
      say("Ставлю картинку из ТЗ");
      await putHero(fromTz, d);
    } else if (!keepHero && wantHero && plan.heroPrompt) {
      patchAuto({ phase: "hero" });
      try {
        heroCheck = await drawAutoHero(d, u, plan, true);
      } catch (e) {
        heroError = e instanceof Error ? e.message : "ошибка генерации";
      }
    }
    patchAuto({ phase: "checking", heroError });
    say("Сверяю тексты письма с требованиями ТЗ");
    const copy = checkCopy(d, u.job.requirements, plan.heroRequirementIds);
    patchAuto({ phase: "done", check: mergeCheck(copy, heroCheck, keepHero?.results) });
  };

  const runAuto = async (
    input: TzRunInput,
    opts: { pre?: TzUnderstood; noGate?: boolean; skipConfirm?: boolean; keepHero?: { src: string; results: TzCheck["results"] } } = {},
  ) => {
    if (guest) {
      openGate();
      return;
    }
    if (!opts.skipConfirm && isDirty() && (draft.subject || draft.heroTitle || draft.body)) {
      const ok = await confirm({
        title: "Собрать новое письмо?",
        body: "Несохранённые изменения в текущем письме пропадут.",
        confirmLabel: "Собрать",
      });
      if (!ok) return;
    }
    const wantHero = input.options.hero !== false;
    setAutoState({ phase: "reading", wantHero, input, log: [] });
    void rememberLastTz(input, "email", "Генератор писем").catch(() => {});
    try {
      const u = opts.pre ?? (await understandTz(input, "email", [], say));
      const plan = emailPlanOf(u);
      patchAuto({ u, plan });
      // Вопросы движка по пробелам ТЗ — сначала ответы, потом письмо (цена ~7 кр. сама по себе не держит).
      if (!opts.noGate && needsReview(u, autoCost(u, plan, wantHero))) {
        patchAuto({ phase: "gate" });
        return;
      }
      await buildAuto(u, plan, opts.keepHero);
    } catch (e) {
      failAuto(e, "Не удалось разобрать ТЗ");
    }
  };

  /** Ответы на вопросы: есть — понимаем ТЗ заново с ними; нет — собираем по плану. Второй раз не спрашиваем. */
  const runFromGate = async (clarifications: string) => {
    const a = autoRef.current;
    if (!a?.input || !a.u || !a.plan) return;
    if (clarifications.trim()) {
      await runAuto(withClarifications(a.input, clarifications), { noGate: true, skipConfirm: true });
      return;
    }
    try {
      await buildAuto(a.u, a.plan);
    } catch (e) {
      failAuto(e, "Не удалось собрать письмо");
    }
  };

  /** Повтор после ошибки или перезагрузки: ТЗ уже понято — собираем, иначе понимаем заново. */
  const retryAuto = async () => {
    const a = autoRef.current;
    if (!a) return;
    if (a.u && a.plan) {
      patchAuto({ log: [], error: undefined });
      try {
        await buildAuto(a.u, a.plan);
      } catch (e) {
        failAuto(e, "Не удалось собрать письмо");
      }
    } else if (a.input) await runAuto(a.input, { skipConfirm: true });
  };

  /** Картинка заново по плану (кнопка, итог проверки, правка про картинку). */
  const regenAutoHero = async (planOverride?: EmailPlan) => {
    const a = autoRef.current;
    if (!a?.u || !a.plan) return;
    const plan = planOverride ?? a.plan;
    const d = { ...draft, blocks: { ...draft.blocks, hero: true } };
    setBlock("hero", true);
    patchAuto({ phase: "hero", plan, wantHero: true, heroError: undefined, accepted: false, log: [] });
    const ids = new Set(plan.heroRequirementIds);
    const copy = (a.check?.results ?? []).filter((r) => !ids.has(r.id));
    try {
      const hc = await drawAutoHero(d, a.u, plan, false);
      patchAuto({ phase: "done", check: mergeCheck(copy, hc) });
    } catch (e) {
      patchAuto({ phase: "done", heroError: e instanceof Error ? e.message : "ошибка генерации" });
    }
  };

  /** Правка словами: про картинку — перерисовываем с правкой; про тексты — переписываем письмо, картинку оставляем. */
  const editAuto = async (text: string) => {
    const a = autoRef.current;
    if (!a?.input || !a.u || !a.plan) return;
    if (isImageEdit(text)) {
      const base = a.plan.heroPrompt || `Email hero for: ${draft.heroTitle.replace(/\*\*/g, "")}`;
      await regenAutoHero({ ...a.plan, heroPrompt: `${base}\n\nClient edit (apply it): ${text}`.slice(0, 1600) });
      return;
    }
    const ids = new Set(a.plan.heroRequirementIds);
    const keepHero = draft.heroSource ? { src: draft.heroSource, results: (a.check?.results ?? []).filter((r) => ids.has(r.id)) } : undefined;
    await runAuto(withClarifications(a.input, `Правка: ${text}`), { noGate: true, skipConfirm: true, keepHero });
    // Картинка в письме осталась — так и показываем в карточке.
    if (keepHero && autoRef.current?.phase === "done") patchAuto({ wantHero: true });
  };

  // При входе: передача из другого инструмента (понятое ТЗ уже есть — сразу
  // автопилот; понятое не под письмо — понимаем заново из ввода), иначе —
  // снимок прошлого запуска: карточка и письмо, оборванный — с «Запустить снова».
  type EmailSnapshot = { auto: EmailAutoState; draft: EmailDraft };
  const mountedRef = useRef(false);
  const restoredRef = useRef(false);
  useEffect(() => {
    if (mountedRef.current) return;
    mountedRef.current = true;
    void (async () => {
      const h = await takeTzHandoff("email").catch(() => null);
      if (h) {
        restoredRef.current = true;
        setToolMode("simple");
        void runAuto({ ...h.input, options: { hero: true, ...h.input.options } }, { pre: h.understood.job.product === "email" ? h.understood : undefined, skipConfirm: true });
        return;
      }
      // Письмо из адреса (?draft=…) важнее снимка.
      const fromUrl = new URLSearchParams(window.location.search).get("draft");
      const snap = fromUrl ? null : await loadAutoSnapshot<EmailSnapshot>("email").catch(() => null);
      if (snap?.auto) {
        const live = snap.auto.phase !== "done" && snap.auto.phase !== "error" && snap.auto.phase !== "gate";
        setAutoState(live ? { ...snap.auto, phase: "error", errorAt: snap.auto.phase, error: "Прервано перезагрузкой страницы" } : snap.auto);
        if (snap.draft) {
          setDraft(snap.draft);
          baselineRef.current = "";
          setSaved(false);
        }
      }
      restoredRef.current = true;
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Снимок автопилота с письмом — переживает перезагрузку (с задержкой: письмо правят посимвольно).
  useEffect(() => {
    if (!restoredRef.current) return;
    const t = window.setTimeout(() => {
      void saveAutoSnapshot<EmailSnapshot>("email", auto ? { auto, draft } : null).catch(() => {});
    }, 800);
    return () => window.clearTimeout(t);
  }, [auto, draft]);

  /** Выгрузка письма — в продвинутом режиме внизу формы, в простом — в итоге автопилота. */
  const exportBar = (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void onSave()}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent-green px-4 text-sm font-semibold text-on-accent transition hover:bg-[var(--accent-hover)] hover:shadow-glow-lime"
        >
          {saved ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
          {saved ? "Сохранено" : "Сохранить письмо"}
        </button>
        <button
          type="button"
          onClick={() => void downloadHtml()}
          disabled={exporting}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-4 text-sm font-medium transition hover:border-white/25 hover:bg-white/10 disabled:opacity-60"
        >
          {exporting ? (
            <Loader2 className="h-4 w-4 animate-spin text-accent-green" />
          ) : (
            <Download className="h-4 w-4 text-accent-green" />
          )}
          {exporting ? "Размещаем картинки…" : "Скачать HTML"}
        </button>
        <button
          type="button"
          onClick={() => void copyHtml()}
          disabled={exporting}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-4 text-sm font-medium transition hover:border-white/25 hover:bg-white/10 disabled:opacity-60"
        >
          {copied ? <Check className="h-4 w-4 text-accent-green" /> : <Copy className="h-4 w-4 text-accent-green" />}
          {copied ? "Скопировано" : "Скопировать HTML"}
        </button>
        <Link
          href="/mailing"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-4 text-sm font-medium transition hover:border-white/25 hover:bg-white/10"
        >
          <Send className="h-4 w-4 text-accent-green" />
          В рассылки
        </Link>
      </div>
      {saved ? (
        <p className="ds-caption">Письмо сохранено — доступно в кабинете рассылок для отправки.</p>
      ) : null}
    </>
  );

  return (
    <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-6 px-4 py-8 lg:grid-cols-[minmax(0,420px)_1fr]">
      <div className="flex flex-col gap-5">
        <header>
          <p className="ds-overline text-accent-green">Email</p>
          <h1 className="ds-h1 mt-1">Генератор писем</h1>
          <p className="ds-body mt-2 text-muted-foreground">
            Соберите письмо для рассылки — сохраните и отправьте из кабинета.
          </p>
        </header>

        <ModeSwitch mode={toolMode} onChange={setToolMode} />

        {simpleMode ? (
          <SimpleEmailPanel
            auto={auto}
            busy={autoBusy || genning || heroBusy}
            estimate={`Разбор ТЗ и тексты — без списания кредитов. Картинка письма ≈ ${EMAIL_HERO_PRICE_CREDITS} кр.`}
            heroPrice={EMAIL_HERO_PRICE_CREDITS}
            heroImage={draft.heroSource}
            result={exportBar}
            onRun={(i) => void runAuto(i)}
            onRetry={() => void retryAuto()}
            onGateRun={(c) => void runFromGate(c)}
            onGateEdit={() => setAutoState(null)}
            onEdit={(t) => void editAuto(t)}
            onRegenHero={() => void regenAutoHero()}
            onAccept={() => patchAuto({ accepted: true })}
          />
        ) : (
        <>
        <DraftPicker
          drafts={drafts}
          loading={draftsLoading}
          currentId={draft.id}
          onOpen={(id) => void openDraft(id)}
          onNew={() => void startNew()}
          onDelete={(id) => void deleteDraftById(id)}
        />

        <button
          type="button"
          onClick={autofill}
          disabled={autofilling}
          className="inline-flex min-h-10 w-fit items-center gap-2 rounded-lg border border-border bg-white/5 px-4 text-sm font-medium transition hover:border-accent-green/50 hover:text-accent-green disabled:opacity-60"
        >
          {autofilling ? (
            <Loader2 className="h-4 w-4 animate-spin text-accent-green" />
          ) : (
            <Sparkles className="h-4 w-4 text-accent-green" />
          )}
          {autofilling ? "Генерирую…" : "Заполнить автоматически с помощью ИИ"}
        </button>

        <BriefUploader
          product="email"
          onApply={applyBrief}
          onGenerate={(r) => {
            applyBrief(r.fields);
            if (!r.fields.body && r.generationPrompt) {
              setDraft((d) => ({ ...d, body: r.generationPrompt }));
            }
          }}
        />

        <div>
          <TemplatePicker onPick={(t) => void pickTemplate(t)} />
        </div>

        <Field label="Тема письма">
          <input className={inputCls} value={draft.subject} onChange={(e) => setSubject(e.target.value)} />
        </Field>
        <Field label="Прехедер">
          <input className={inputCls} value={draft.preheader} onChange={(e) => set("preheader", e.target.value)} />
        </Field>

        <EmailGammaPicker
          accent={draft.accent}
          base={emailBase(draft)}
          onChange={(accent, base) => setDraft((d) => ({ ...d, accent, base }))}
        />

        <OptionalBlock {...blockProps("hero")}>
          <div>
            {/* Найти по сайту: лого (режим «Лого»), название и фирменный цвет кнопки. */}
            <BrandLookup
              className="mb-3"
              onFound={(f) => {
                if (f.brandName) set("brand", f.brandName);
                set("logo", f.logoDataUrl);
                set("brandMode", "logo");
                if (/^#[0-9a-f]{6}$/i.test(f.accentHex)) set("accent", f.accentHex);
              }}
            />
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <label className="ds-h4">Бренд</label>
                <div className="flex rounded-md border border-border p-0.5 text-[11px]">
                  {(
                    [
                      ["text", "Текст"],
                      ["logo", "Лого"],
                    ] as const
                  ).map(([m, l]) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => set("brandMode", m)}
                      className={`min-h-7 rounded px-2 font-medium transition ${
                        draft.brandMode === m
                          ? "bg-white/10 text-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              </div>
              {draft.brandMode === "logo" ? (
                draft.logo ? (
                  <div className="flex h-12 items-center gap-2">
                    <img
                      src={draft.logo}
                      alt=""
                      className="h-12 w-24 rounded-md border border-border bg-white object-contain p-1"
                    />
                    <button
                      type="button"
                      onClick={() => set("logo", "")}
                      className="text-xs text-muted-foreground transition hover:text-foreground"
                    >
                      Убрать
                    </button>
                  </div>
                ) : (
                  <label className="flex h-12 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border bg-elevated px-3 text-sm text-muted-foreground transition hover:border-accent-green/50 hover:text-foreground">
                    <Upload className="h-4 w-4" /> Загрузить лого
                    <input
                      type="file"
                      accept="image/*,.svg"
                      className="hidden"
                      onChange={(e) => onLogoFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                )
              ) : (
                <input
                  className={inputCls}
                  value={draft.brand}
                  onChange={(e) => set("brand", e.target.value)}
                  placeholder="Ваш бренд"
                />
              )}
            </div>
          </div>

          <div>
            <label className="mb-2 block ds-h4">Hero-картинка</label>
            {draft.heroSource ? (
              <div className="flex items-center gap-2">
                <img
                  src={draft.heroSource}
                  alt=""
                  className="h-11 w-20 rounded-md border border-border object-cover"
                />
                <button
                  type="button"
                  onClick={() => {
                    set("heroSource", "");
                    setHeroSaved(null);
                  }}
                  className="text-xs text-muted-foreground transition hover:text-foreground"
                >
                  Убрать
                </button>
              </div>
            ) : (
              <label className="flex h-11 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border bg-elevated px-3 text-sm text-muted-foreground transition hover:border-accent-green/50 hover:text-foreground">
                <Upload className="h-4 w-4" /> Загрузить баннер
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => onHeroFile(e.target.files?.[0] ?? null)}
                />
              </label>
            )}
            <HeroRules meta={heroMeta} saved={heroSaved} busy={heroBusy} />
          </div>

        <div className="rounded-xl border border-accent-green/25 bg-accent-green/[0.05] p-3">
          <label className="mb-1.5 block ds-label">Шаблон баннера</label>
          <select
            className="mb-2 h-11 w-full rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green"
            value={heroPreset}
            onChange={(e) => setHeroPreset(e.target.value)}
          >
            <option value="">Авто (ИИ подберёт стиль)</option>
            {PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={generateHero}
            disabled={genning}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent-green px-4 text-sm font-semibold text-on-accent transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            {genning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {genning
              ? "Генерирую баннер…"
              : `${draft.heroSource ? "Перегенерировать баннер" : "Сгенерировать баннер"} · ${IMG_PRICE}`}
          </button>
          <p className="mt-2 ds-caption">
            Баннер заполняется автоматически по полям письма. На картинке не будет текста — только
            цифры и, если выбран режим «Референс», логотип: остальное не переводится вместе с
            письмом. Не понравился — смените шаблон или поля и перегенерируйте.
          </p>

          <div className="mt-3 grid grid-cols-[1fr_auto] gap-3">
            <div>
              <label className="mb-1.5 block ds-label">Логотип бренда</label>
              {draft.logo ? (
                <div className="flex h-10 items-center gap-2">
                  <img
                    src={draft.logo}
                    alt=""
                    className="h-10 w-16 rounded-md border border-border bg-white object-contain p-1"
                  />
                  <span className="ds-caption">в генерации</span>
                </div>
              ) : (
                <p className="flex h-10 items-center ds-caption">
                  Загрузите выше — лого пойдёт и в письмо, и в баннер.
                </p>
              )}
            </div>
            <div>
              <label className="mb-1.5 block ds-label">Лого как</label>
              <div className="flex rounded-lg border border-border p-0.5 text-xs">
                {(
                  [
                    ["reference", "Референс"],
                    ["overlay", "Поверх"],
                  ] as const
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => set("logoMode", m)}
                    className={`min-h-8 rounded-md px-2.5 font-medium transition ${
                      draft.logoMode === m
                        ? "bg-white/10 text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 ds-caption">
                {draft.logoMode === "reference"
                  ? "Лого встанет на картинку из файла, без перерисовки — место подберётся само."
                  : "Лого ляжет медальоном на верхнюю кромку баннера — форма не пострадает."}
              </p>
            </div>
          </div>
          {genError ? (
            <p className="mt-2 text-xs text-[color:var(--status-error)]">{genError}</p>
          ) : null}
        </div>

        </OptionalBlock>

        {/* Заголовок обязателен: письмо без него не имеет первого экрана. */}
        <Field label="Заголовок (hero)">
          <input className={inputCls} value={draft.heroTitle} onChange={(e) => set("heroTitle", e.target.value)} />
        </Field>

        <OptionalBlock {...blockProps("subtitle")}>
          <input
            className={inputCls}
            value={draft.heroSubtitle}
            onChange={(e) => set("heroSubtitle", e.target.value)}
            placeholder="Строка под заголовком"
          />
        </OptionalBlock>

        <OptionalBlock {...blockProps("body")}>
          <textarea
            className={`${inputCls} min-h-[110px] resize-y py-2.5`}
            rows={4}
            value={draft.body}
            onChange={(e) => set("body", e.target.value)}
          />
          <p className="mt-1.5 ds-caption">
            Выделяйте акцентом через <span className="font-mono">**двойные звёздочки**</span>.
          </p>
        </OptionalBlock>

        <OptionalBlock {...blockProps("steps")}>
          <input
            className={inputCls}
            value={draft.stepsTitle ?? ""}
            onChange={(e) => set("stepsTitle", e.target.value)}
            placeholder="Заголовок над шагами — пусто, если не нужен"
            aria-label="Заголовок над шагами"
          />
          <div className="flex flex-col gap-2">
            {[0, 1, 2].map((i) => (
              <input
                key={i}
                className={inputCls}
                value={draft.steps?.[i] ?? ""}
                onChange={(e) => setStep(i, e.target.value)}
                placeholder={`Шаг ${i + 1}`}
              />
            ))}
          </div>
        </OptionalBlock>

        <OptionalBlock {...blockProps("cta")}>
          <input
            className={inputCls}
            value={draft.ctaText}
            onChange={(e) => set("ctaText", e.target.value)}
            placeholder="ЗАБРАТЬ БОНУС"
          />
        </OptionalBlock>

        <OptionalBlock {...blockProps("bonusCta")}>
          <input
            className={inputCls}
            value={draft.bonusCtaText}
            onChange={(e) => set("bonusCtaText", e.target.value)}
            placeholder="GET BONUS"
          />
        </OptionalBlock>

        {/* Ссылка общая для обеих кнопок, поэтому живёт вне их блоков. */}
        <Field label="Ссылка кнопки">
          <input className={inputCls} value={draft.ctaUrl} onChange={(e) => set("ctaUrl", e.target.value)} />
        </Field>

        <OptionalBlock {...blockProps("apps")}>
          <p className="ds-caption">
            Чёрные кнопки «App Store» и «Google Play» со значками магазинов. Настроек нет — блок
            либо есть, либо нет.
          </p>
        </OptionalBlock>

        <OptionalBlock {...blockProps("payments")}>
          <input
            className={inputCls}
            value={draft.payments}
            onChange={(e) => set("payments", e.target.value)}
            placeholder="VISA, Mastercard, Skrill"
          />
          <p className="mt-1.5 ds-caption">
            Через запятую. В письме встанут тегами в том же порядке; в ряд помещается до
            двенадцати.
          </p>
        </OptionalBlock>

        <OptionalBlock {...blockProps("footer")}>
          <div className="flex flex-col gap-3">
            <Field label="Текст футера">
              <textarea
                className={`${inputCls} min-h-[64px] resize-y py-2.5`}
                rows={2}
                value={draft.footer}
                onChange={(e) => set("footer", e.target.value)}
              />
            </Field>
            <Field label="Ссылка отписки">
              <input
                className={inputCls}
                value={draft.unsubscribeUrl}
                onChange={(e) => set("unsubscribeUrl", e.target.value)}
                placeholder="https://…/unsubscribe"
              />
            </Field>
          </div>
        </OptionalBlock>
        </>
        )}

        {simpleMode ? null : exportBar}
      </div>

      {/* min-w-0: иначе масштабируемый блок предпросмотра задаёт колонке
          минимальную ширину по содержимому и отъедает место у формы. */}
      <div className="min-w-0 lg:sticky lg:top-6 lg:h-fit">
        <EmailPreview draft={draft} html={html} />
      </div>
    </div>
  );
}

// Показывает сам экспортируемый файл, а не его двойника, — иначе предпросмотр
// рано или поздно разойдётся с тем, что уходит адресату.
//
// Письмо свёрстано на фиксированных 600px: свод запрещает медиазапросы, а без
// них оно не умеет сужаться. Поэтому в узкой колонке его не обрезаем, а
// уменьшаем целиком — так же, как это делает почтовый клиент на телефоне.
// Скрипты у письма отключены; allow-same-origin нужен только чтобы померить
// высоту документа, и без allow-scripts он ничего не открывает.
const EMAIL_WIDTH = 600;
const PHONE_WIDTH = 375;

function EmailPreview({ draft, html }: { draft: EmailDraft; html: string }) {
  const [narrow, setNarrow] = useState(false);
  const [darkClient, setDarkClient] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [available, setAvailable] = useState(EMAIL_WIDTH);
  const [docHeight, setDocHeight] = useState(900);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const measure = () => setAvailable(box.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    return () => ro.disconnect();
  }, []);

  // Высота письма известна только после отрисовки, и меняется с каждой правкой
  // полей — пересчитываем на каждый новый html.
  const onLoad = () => {
    const doc = frameRef.current?.contentDocument;
    if (doc?.body) setDocHeight(Math.max(320, doc.body.scrollHeight));
  };

  const targetWidth = narrow ? PHONE_WIDTH : Math.min(available, EMAIL_WIDTH);
  const scale = Math.min(1, targetWidth / EMAIL_WIDTH);
  // Экспорт не меняется: тёмная тема — это то, что с письмом делает клиент,
  // а не другая сборка письма.
  const shown = useMemo(() => (darkClient ? simulateDarkClient(html) : html), [darkClient, html]);

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 ds-caption">
          <Mail className="h-4 w-4" /> Предпросмотр письма
        </span>
        <div className="flex items-center gap-2">
        <div className="flex rounded-lg border border-border p-0.5">
          {[
            { id: "light", label: "Светлая тема почтовика", icon: Sun, on: !darkClient },
            { id: "dark", label: "Тёмная тема почтовика", icon: Moon, on: darkClient },
          ].map((m) => {
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setDarkClient(m.id === "dark")}
                aria-pressed={m.on}
                title={m.label}
                aria-label={m.label}
                className={`flex min-h-8 items-center rounded-md px-2.5 text-xs font-medium transition ${
                  m.on ? "bg-accent-green text-on-accent" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            );
          })}
        </div>
        <div className="flex rounded-lg border border-border p-0.5">
          {[
            { id: "wide", label: "Десктоп", icon: Monitor, on: !narrow },
            { id: "narrow", label: "Телефон", icon: Smartphone, on: narrow },
          ].map((m) => {
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setNarrow(m.id === "narrow")}
                aria-pressed={m.on}
                title={m.label}
                className={`flex min-h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition ${
                  m.on ? "bg-accent-green text-on-accent" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {m.label}
              </button>
            );
          })}
        </div>
        </div>
      </div>

      {/* Обрамление тоже переключается: письмо в тёмном клиенте видно в тёмном
          интерфейсе, и сравнивать его со светлой рамкой бессмысленно. */}
      <div
        className={`overflow-hidden rounded-2xl border border-border p-3 sm:p-4 ${
          darkClient ? "bg-[#1b1c1f]" : "bg-[#e9edf2]"
        }`}
      >
        {/* Обрамление почтовика: тема и прехедер — это то, что человек видит
            до того, как откроет письмо. */}
        <div className="mb-3 px-1">
          <p className={`truncate text-sm font-semibold ${darkClient ? "text-[#e8eaed]" : "text-[#111827]"}`}>
            {draft.subject || "Без темы"}
          </p>
          <p className={`truncate text-xs ${darkClient ? "text-[#9aa0a6]" : "text-[#4b5563]"}`}>
            {draft.preheader}
          </p>
        </div>
        <div ref={boxRef} className="mx-auto" style={{ maxWidth: EMAIL_WIDTH }}>
          <div
            className={`mx-auto overflow-hidden rounded-xl ${darkClient ? "bg-[#202124]" : "bg-white"}`}
            style={{ width: EMAIL_WIDTH * scale, height: Math.min(docHeight, 1600) * scale }}
          >
            <iframe
              ref={frameRef}
              title="Предпросмотр письма"
              sandbox="allow-same-origin"
              srcDoc={shown}
              onLoad={onLoad}
              scrolling="no"
              style={{
                width: EMAIL_WIDTH,
                height: Math.min(docHeight, 1600),
                border: 0,
                transform: `scale(${scale})`,
                transformOrigin: "top left",
              }}
            />
          </div>
        </div>
      </div>

      <p className="mt-2 ds-caption">
        {darkClient ? (
          <>
            Так письмо покажет клиент, который перекрашивает его целиком, — Gmail на Android.
            Apple Mail и Gmail в вебе оставят ваши цвета: об этом им говорят мета-теги
            color-scheme в письме. Outlook.com перекрасит только фон и текст, бренд не тронет.
            Картинки не перекрашиваются нигде — если в баннере впечатан текст, здесь видно, как
            он останется от прошлой темы. Экспорт от переключателя не меняется.
          </>
        ) : (
          <>
            Это ровно тот HTML, который скачивается кнопкой «Скачать HTML»: таблицы, инлайн-стили,
            фиксированные 600 пикселей — так письмо собирают по нашему своду правил вёрстки.
          </>
        )}
        {scale < 1 ? " Показан в уменьшенном масштабе, чтобы поместиться в колонку." : ""}
      </p>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-2 block ds-h4">{label}</label>
      {children}
    </div>
  );
}

const inputCls =
  "w-full h-12 rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green";
