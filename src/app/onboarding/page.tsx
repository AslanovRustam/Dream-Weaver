"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  Clock,
  Coins,
  HelpCircle,
  Image as ImageIcon,
  LayoutGrid,
  Layout,
  MousePointerClick,
  RotateCcw,
  type LucideIcon,
} from "lucide-react";

import { AppHeader } from "@/components/AppHeader";
import { AppShell } from "@/components/AppShell";
import { BackButton } from "@/components/BackButton";
import { BANNER_TEMPLATES_ROUTE } from "@/components/PresetSidebar";
import { useTour } from "@/components/tour/TourProvider";
import { useT } from "@/lib/i18n";

// ─────────────────────────────────────────────────────────────────────────────
// Быстрый старт — a walk-through of the three things a new account does in
// order: pick a template, make a banner from it, then make a landing. Every
// step describes a control that really exists in those screens (field labels,
// button captions), so the guide stays usable next to the product rather than
// describing an idealised version of it.
//
// Progress is per-browser (localStorage). It is a checklist the reader ticks,
// not telemetry: nothing here calls the API, so the page works for a guest.
// ─────────────────────────────────────────────────────────────────────────────

const STORAGE_KEY = "dw_onboarding_v1";

type T = (path: string, vars?: Record<string, string | number>) => string;

type Step = {
  id: string;
  /** Short aside: a concrete example, or the thing people get wrong. */
  hasHint?: boolean;
};

type Chapter = {
  id: string;
  n: number;
  icon: LucideIcon;
  preview: string;
  href: string;
  steps: Step[];
};

// Copy lives in pages.onboarding.* (chapters.<id>.*, steps.<id>.*).
const CHAPTERS: Chapter[] = [
  {
    id: "template",
    n: 1,
    icon: LayoutGrid,
    preview: "/previews/preset20.webp",
    href: BANNER_TEMPLATES_ROUTE,
    steps: [{ id: "t1" }, { id: "t2", hasHint: true }, { id: "t3" }, { id: "t4", hasHint: true }],
  },
  {
    id: "banner",
    n: 2,
    icon: ImageIcon,
    preview: "/previews/preset1.webp",
    href: "/banner-layers",
    steps: [
      { id: "b1", hasHint: true },
      { id: "b2" },
      { id: "b3" },
      { id: "b4", hasHint: true },
      { id: "b5", hasHint: true },
      { id: "b6" },
      { id: "b7" },
    ],
  },
  {
    id: "landing",
    n: 3,
    icon: Layout,
    preview: "/previews/hero-wheel.webp",
    href: "/landing",
    steps: [
      { id: "l1", hasHint: true },
      { id: "l2" },
      { id: "l3" },
      { id: "l4" },
      { id: "l5", hasHint: true },
      { id: "l6" },
      { id: "l7" },
    ],
  },
];

const ALL_STEP_IDS = CHAPTERS.flatMap((c) => c.steps.map((s) => s.id));

const NEXT_LINKS: { id: string; href: string; icon: LucideIcon }[] = [
  { id: "history", href: "/history", icon: Clock },
  { id: "billing", href: "/billing", icon: Coins },
  { id: "help", href: "/help", icon: HelpCircle },
];

const stepTitle = (t: T, id: string) => t(`pages.onboarding.steps.${id}.title`);

export default function OnboardingPage() {
  const tour = useTour();
  const t = useT();
  const [done, setDone] = useState<Set<string>>(new Set());
  const [ready, setReady] = useState(false);

  useEffect(() => {
    document.title = t("pages.onboarding.docTitle");
  }, [t]);

  // localStorage can throw (private mode, blocked site data) — the page has to
  // render either way, just without remembered progress.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      const saved: unknown = raw ? JSON.parse(raw) : null;
      if (Array.isArray(saved)) {
        setDone(new Set(saved.filter((x): x is string => typeof x === "string")));
      }
    } catch {
      /* ignore */
    }
    setReady(true);
  }, []);

  const persist = useCallback((next: Set<string>) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...next]));
    } catch {
      /* ignore */
    }
  }, []);

  const toggle = useCallback(
    (id: string) => {
      setDone((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        persist(next);
        return next;
      });
    },
    [persist],
  );

  const reset = useCallback(() => {
    setDone(new Set());
    persist(new Set());
  }, [persist]);

  const doneCount = useMemo(() => ALL_STEP_IDS.filter((id) => done.has(id)).length, [done]);
  const total = ALL_STEP_IDS.length;
  const pct = total ? Math.round((doneCount / total) * 100) : 0;

  // The chapter to nudge: the first one with an unticked step. It gets the
  // single lime button on the page; the others stay outlined.
  const activeChapterId = useMemo(() => {
    const open = CHAPTERS.find((c) => c.steps.some((s) => !done.has(s.id)));
    return open ? open.id : null;
  }, [done]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <AppHeader />
      <AppShell>
        <div className="mx-auto max-w-4xl px-4 py-6 sm:py-8">
          <BackButton />

          <header className="mt-4">
            <p className="ds-overline ds-overline-accent">{t("pages.onboarding.overline")}</p>
            <h1 className="ds-h2 mt-2">{t("pages.onboarding.title")}</h1>
            <p className="mt-3 max-w-2xl text-sm text-muted-foreground sm:text-base">
              {t("pages.onboarding.lead")}
            </p>
          </header>

          <div className="mt-6 flex flex-col gap-4 rounded-2xl border border-accent-green/25 bg-accent-green/[0.06] p-5 sm:flex-row sm:items-center">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-green/15 text-accent-green">
              <MousePointerClick className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                {tour.completed ? t("pages.onboarding.tour.done") : t("pages.onboarding.tour.title")}
              </p>
              <p className="mt-1 ds-caption">
                {t("pages.onboarding.tour.body")}
              </p>
            </div>
            <button
              type="button"
              onClick={tour.start}
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-accent-green px-4 text-sm font-semibold text-on-accent transition hover:bg-[var(--accent-hover)] hover:shadow-glow-lime"
            >
              {tour.active
                ? t("pages.onboarding.tour.restart")
                : tour.completed
                  ? t("pages.onboarding.tour.again")
                  : t("pages.onboarding.tour.start")}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          {/* Progress */}
          <div className="mt-6 rounded-2xl border border-border bg-card p-5 shadow-card">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="ds-overline">{t("pages.onboarding.progress.label")}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  <span className="font-mono tabular-nums text-base font-semibold text-foreground">
                    {ready ? doneCount : 0}
                  </span>{" "}
                  {t("pages.onboarding.progress.of")}{" "}
                  <span className="font-mono tabular-nums">{total}</span>{" "}
                  {t("pages.onboarding.progress.items")}
                </p>
              </div>
              {doneCount > 0 ? (
                <button
                  type="button"
                  onClick={reset}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-medium text-muted-foreground transition hover:border-accent-green/40 hover:text-foreground"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {t("pages.onboarding.progress.reset")}
                </button>
              ) : null}
            </div>
            <div
              className="mt-4 h-2 w-full overflow-hidden rounded-full bg-white/[0.06]"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={ready ? pct : 0}
              aria-label={t("pages.onboarding.progress.aria")}
            >
              <div
                className="h-full rounded-full bg-accent-green transition-[width] duration-500"
                style={{ width: `${ready ? pct : 0}%` }}
              />
            </div>
          </div>

          {/* Chapters */}
          <div className="mt-8 space-y-6">
            {CHAPTERS.map((chapter) => {
              const Icon = chapter.icon;
              const chapterDone = chapter.steps.filter((s) => done.has(s.id)).length;
              const complete = chapterDone === chapter.steps.length;
              const isActive = activeChapterId === chapter.id;

              return (
                <section
                  key={chapter.id}
                  className={`overflow-hidden rounded-2xl border bg-card shadow-card transition ${
                    isActive ? "border-accent-green/30" : "border-border"
                  }`}
                >
                  <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-start sm:gap-6 sm:p-6">
                    <span
                      aria-hidden
                      className="h-28 w-full shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[var(--bg-surface)] sm:h-24 sm:w-36"
                    >
                      <img src={chapter.preview} alt="" className="h-full w-full object-cover" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="ds-feature-icon h-7 w-7 shrink-0">
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        <p className="ds-overline">{t("pages.onboarding.stepN", { n: chapter.n })}</p>
                        {complete ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-accent-green/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent-green">
                            <Check className="h-3 w-3" />
                            {t("pages.onboarding.done")}
                          </span>
                        ) : (
                          <span className="ds-caption font-mono tabular-nums">
                            {chapterDone}/{chapter.steps.length}
                          </span>
                        )}
                      </div>
                      <h2 className="ds-h3 mt-2">{t(`pages.onboarding.chapters.${chapter.id}.title`)}</h2>
                      <p className="mt-2 text-sm text-muted-foreground">{t(`pages.onboarding.chapters.${chapter.id}.lead`)}</p>
                    </div>
                  </div>

                  <ol className="border-t border-border">
                    {chapter.steps.map((step, i) => {
                      const checked = done.has(step.id);
                      return (
                        <li
                          key={step.id}
                          className="border-b border-border/60 last:border-b-0"
                        >
                          <div className="flex gap-3 px-5 py-4 sm:px-6">
                            <button
                              type="button"
                              onClick={() => toggle(step.id)}
                              aria-pressed={checked}
                              aria-label={
                                checked
                                  ? t("pages.onboarding.uncheck", { title: stepTitle(t, step.id) })
                                  : t("pages.onboarding.check", { title: stepTitle(t, step.id) })
                              }
                              className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-xs tabular-nums transition ${
                                checked
                                  ? "border-accent-green bg-accent-green text-on-accent"
                                  : "border-border text-muted-foreground hover:border-accent-green/50 hover:text-foreground"
                              }`}
                            >
                              {checked ? <Check className="h-3.5 w-3.5" /> : i + 1}
                            </button>
                            <div className="min-w-0 flex-1">
                              <p
                                className={`text-sm font-medium transition ${
                                  checked ? "text-muted-foreground line-through" : "text-foreground"
                                }`}
                              >
                                {stepTitle(t, step.id)}
                              </p>
                              <p className="mt-1 text-sm text-muted-foreground">{t(`pages.onboarding.steps.${step.id}.body`)}</p>
                              {step.hasHint ? (
                                <p className="mt-2 border-l-2 border-accent-green/30 pl-3 ds-caption">
                                  {t(`pages.onboarding.steps.${step.id}.hint`)}
                                </p>
                              ) : null}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ol>

                  <div className="border-t border-border p-5 sm:p-6">
                    <Link
                      href={chapter.href}
                      className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 text-sm font-medium text-foreground transition hover:border-accent-green/40 ${
                        isActive ? "border-accent-green/50" : "border-border"
                      }`}
                    >
                      {t(`pages.onboarding.chapters.${chapter.id}.cta`)}
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                </section>
              );
            })}
          </div>

          {/* What next */}
          <section className="mt-10">
            <p className="ds-overline ds-overline-accent">{t("pages.onboarding.next.overline")}</p>
            <h2 className="ds-h3 mt-1">{t("pages.onboarding.next.title")}</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {NEXT_LINKS.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="group rounded-2xl border border-border bg-card p-4 transition hover:border-accent-green/40"
                  >
                    <span className="ds-feature-icon h-8 w-8">
                      <Icon className="h-4 w-4" />
                    </span>
                    <p className="mt-3 text-sm font-medium">{t(`pages.onboarding.next.${item.id}.title`)}</p>
                    <p className="mt-1 ds-caption">{t(`pages.onboarding.next.${item.id}.body`)}</p>
                  </Link>
                );
              })}
            </div>
          </section>
        </div>
      </AppShell>
    </div>
  );
}
