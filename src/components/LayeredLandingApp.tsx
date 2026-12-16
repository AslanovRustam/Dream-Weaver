"use client";

// Конструктор лендинга из баннера по слоям: слои приходят из раздела «Слои»
// (IndexedDB, ключ dw:layeredLanding) — своя раскладка под десктоп, планшет и телефон;
// здесь выбираются анимация появления, эффект и ссылка оффера; превью — живая страница,
// экспорт — один HTML-файл.
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Download, Loader2, Monitor, RotateCcw, Smartphone, Sparkles, Tablet } from "lucide-react";
import { toast } from "sonner";
import { LivePreview, type PreviewViewport } from "@/components/landing/LivePreview";
import type { BannerSprites } from "@/lib/bannerLayers";
import { downloadText, slugify } from "@/lib/download";
import { RESIZE_CREDITS_PER_FORMAT } from "@/lib/credit-estimate";
import { useGeneration } from "@/lib/generation-context";
import { mainForm, type LandingForm, type LandingForms, type MainLayers } from "@/lib/landingForms";
import { idbGet, idbSet } from "@/lib/idbStore";
import { defaultExtras, type LandingLang } from "@/lib/landingKit";
import type { LandingVertical } from "@/lib/landingGen";
import {
  buildLayeredHeroLanding,
  HERO_EFFECTS,
  HERO_ENTRANCES,
  type HeroEffect,
  type HeroEntrance,
} from "@/lib/layeredHero";

type Saved = {
  forms?: LandingForms;
  /** Слои мастера и сам мастер — чтобы дорисовать фон под другой экран. */
  main?: MainLayers;
  forUrl?: string;
  texts?: { headline?: string; offer?: string; cta?: string };
  /** До раскладок под экраны сохраняли одну — мастера. */
  sprites?: BannerSprites;
  accent: string;
  brand: string;
  language: string;
  vertical: LandingVertical;
};

const LANGS: LandingLang[] = ["ru", "uk", "en", "es"];

function Pills<T extends string>(p: { items: { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {p.items.map((it) => (
        <button
          key={it.id}
          type="button"
          onClick={() => p.onChange(it.id)}
          className={`rounded-lg border px-3 py-1.5 text-sm transition ${
            p.value === it.id ? "border-accent-green bg-accent-green/10 text-foreground" : "border-border hover:border-foreground/40"
          }`}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

/** Сохранённое раньше (одна раскладка) — как форма мастера. */
function withForms(s: Saved | undefined): Saved | null {
  if (!s) return null;
  if (s.forms && Object.keys(s.forms).length) return s;
  if (!s.sprites?.items?.length) return null;
  const sp = s.sprites;
  return { ...s, forms: { [mainForm(sp.w, sp.h)]: { ...sp, safe: { x: 0, y: 0, w: 1, h: 1 } } } };
}

const VIEWS: { id: PreviewViewport; form: LandingForm; label: string; Icon: typeof Monitor }[] = [
  { id: "desktop", form: "wide", label: "Десктоп", Icon: Monitor },
  { id: "tablet", form: "tablet", label: "Планшет", Icon: Tablet },
  { id: "portrait", form: "phone", label: "Телефон", Icon: Smartphone },
];

export function LayeredLandingApp() {
  const gen = useGeneration();
  const [view, setView] = useState<PreviewViewport>("desktop");
  const [drawing, setDrawing] = useState(false);
  const [saved, setSaved] = useState<Saved | null | undefined>(undefined);
  const [entrance, setEntrance] = useState<HeroEntrance>("drop");
  const [effect, setEffect] = useState<HeroEffect>("casino");
  const [ctaUrl, setCtaUrl] = useState("");
  const [replay, setReplay] = useState(0);

  useEffect(() => {
    document.title = "Лендинг из слоёв — GenGO";
    idbGet<Saved>("dw:layeredLanding").then((s) => setSaved(withForms(s)));
  }, []);

  const html = useMemo(() => {
    if (!saved?.forms) return "";
    const lang = (LANGS as string[]).includes(saved.language) ? (saved.language as LandingLang) : "ru";
    const kind = saved.vertical === "gambling" ? "casino" : "sport";
    return buildLayeredHeroLanding({
      forms: saved.forms,
      texts: saved.texts,
      entrance,
      effect,
      accent: saved.accent,
      extras: defaultExtras(lang, kind),
      ctaUrl: ctaUrl.trim(),
      kind,
      title: saved.brand || "Promo",
    });
  }, [saved, entrance, effect, ctaUrl]);

  if (saved === undefined)
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-sm text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Загружаем слои…
      </div>
    );
  if (!saved)
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-3 text-center">
        <p className="text-sm text-muted-foreground">
          Слоёв пока нет. Сгенерируйте баннер в разделе «Баннеры» и нажмите «Лендинг из слоёв».
        </p>
        <Link href="/banner-layers" className="rounded-lg bg-accent-green px-4 py-2 text-sm font-medium text-on-accent">
          Открыть «Баннеры»
        </Link>
      </div>
    );

  const forms = saved.forms ?? {};
  const current = VIEWS.find((v) => v.id === view)!;
  // Под этот экран своего фона ещё нет: черновой из мастера или мастер целиком.
  const own = saved.main ? mainForm(saved.main.w, saved.main.h) : null;
  const needs = current.form !== own && (!forms[current.form] || forms[current.form]!.draft);
  const canDraw = needs && !!saved.main && !!saved.forUrl && gen.imageUrl === saved.forUrl;
  const drawBg = async () => {
    if (!saved.main || drawing) return;
    setDrawing(true);
    try {
      const next = { ...saved, forms: await gen.landingForms(saved.main, current.form === "wide" ? "landscape" : "portrait") };
      setSaved(next);
      await idbSet("dw:layeredLanding", next);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Не удалось нарисовать фон");
    } finally {
      setDrawing(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 p-3 lg:h-[calc(100vh-4rem-1px)] lg:flex-row lg:overflow-hidden">
      <aside className="flex shrink-0 flex-col gap-5 rounded-2xl border border-border bg-card p-4 lg:w-80 lg:overflow-y-auto">
        <div>
          <h1 className="text-base font-semibold">Лендинг из слоёв</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Первый экран собран из слоёв баннера: у десктопа, планшета и телефона своя раскладка.
          </p>
        </div>
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium">Экран</h2>
          <div className="grid grid-cols-3 gap-1 rounded-lg border border-border p-1">
            {VIEWS.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                aria-pressed={view === id}
                onClick={() => setView(id)}
                className={`flex flex-col items-center gap-1 rounded-md px-2 py-1.5 text-xs transition ${
                  view === id ? "bg-accent-green/15 text-foreground" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="h-4 w-4" /> {label}
              </button>
            ))}
          </div>
          {needs ? (
            <div className="flex flex-col gap-2 rounded-lg border border-border bg-background p-3 text-xs text-muted-foreground">
              <p>
                {forms[current.form]
                  ? "Фон под этот экран собран из баннера. Можно нарисовать отдельный — герой встанет точнее."
                  : "Под этот экран раскладки пока нет: показываем баннер целиком."}
              </p>
              {canDraw ? (
                <button
                  type="button"
                  onClick={drawBg}
                  disabled={drawing}
                  className="flex items-center justify-center gap-2 rounded-lg border border-border px-3 py-2 text-sm text-foreground hover:border-foreground/40 disabled:opacity-50"
                >
                  {drawing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4 text-accent-green" />}
                  Нарисовать фон · ≈ {RESIZE_CREDITS_PER_FORMAT} кр.
                </button>
              ) : (
                <p>Чтобы нарисовать, откройте лендинг из раздела «Баннеры» ещё раз.</p>
              )}
            </div>
          ) : null}
        </section>
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium">Появление</h2>
          <Pills items={HERO_ENTRANCES} value={entrance} onChange={setEntrance} />
        </section>
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium">Эффект</h2>
          <Pills items={HERO_EFFECTS} value={effect} onChange={setEffect} />
        </section>
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium">Ссылка оффера</h2>
          <input
            value={ctaUrl}
            onChange={(e) => setCtaUrl(e.target.value)}
            placeholder="https://…"
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
          />
        </section>
        <div className="mt-auto flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setReplay((n) => n + 1)}
            className="flex items-center justify-center gap-2 rounded-lg border border-border px-4 py-2 text-sm hover:border-foreground/40"
          >
            <RotateCcw className="h-4 w-4" /> Проиграть заново
          </button>
          <button
            type="button"
            onClick={() => downloadText(`${slugify(saved.brand)}-layers.html`, html)}
            className="flex items-center justify-center gap-2 rounded-lg bg-accent-green px-4 py-2 text-sm font-medium text-on-accent"
          >
            <Download className="h-4 w-4" /> Скачать HTML
          </button>
        </div>
      </aside>
      <div className={`min-w-0 flex-1 lg:overflow-y-auto ${view === "tablet" ? "[&>div]:mx-auto [&>div]:max-w-[640px]" : ""}`}>
        <LivePreview key={replay} build={() => html} deps={[html]} viewport={view} />
      </div>
    </div>
  );
}
