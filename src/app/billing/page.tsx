"use client";

// /billing — plans and credit top-ups. Reached from the «Пополнить» button
// in the account page. UI ONLY: payment and credit-granting logic are not
// implemented — the CTA buttons are stubs (see the TODO in PlanCard).
//
// Layout modelled on higgsfield.ai/pricing:
//   • top control bar: an «Индивидуальные / Бизнес» switch on the left, an
//     «Ежемесячно / Ежегодно» toggle on the right (annual = −20%);
//   • three plan cards, the middle one flagged as the popular tier
//     (lime border + gradient + badge + a slight scale-up);
//   • on annual billing, a yearly-savings line under the button.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSmartBack } from "@/lib/use-back";
import { Check, Sparkles, X } from "lucide-react";

import { toast } from "sonner";

import { AppHeader } from "@/components/AppHeader";
import { AppShell } from "@/components/AppShell";
import { BackButton } from "@/components/BackButton";
import { CreditPacks } from "@/components/billing/CreditPacks";
import { estimateBannerCredits, RESIZE_CREDITS_PER_FORMAT } from "@/lib/credit-estimate";
import { useLocale, useT } from "@/lib/i18n";

// Top-ups currently go through support (payment isn't wired yet) — the CTAs
// route here so a click is never a dead no-op.
const SUPPORT_MAILTO = "mailto:support@gen-go.ai?subject=Оплата%20тарифа%20Dream%20Weaver";

type Audience = "individual" | "business";

// Вкладки страницы; у каждой свой адрес (?tab=…), чтобы «Пополнить» и возврат
// после оплаты вели сразу куда нужно. По умолчанию — «Кредиты»: подписки пока
// оформляются через поддержку, а пакеты можно купить онлайн.
type Tab = "plans" | "credits" | "payments";
const TABS: Tab[] = ["plans", "credits", "payments"];
const readTab = (): Tab => {
  if (typeof window === "undefined") return "credits";
  const t = new URLSearchParams(window.location.search).get("tab");
  return t === "plans" || t === "payments" ? t : "credits";
};

type Plan = {
  id: string;
  name: string;
  tagline: string;
  monthly: number | null;
  credits: string;
  creditNotes: string[];
  features: { text: string; included: boolean }[];
  popular?: boolean;
  cta?: string;
};

const BANNER_CREDITS = estimateBannerCredits();
const RESIZE_CREDITS = RESIZE_CREDITS_PER_FORMAT;
type T = (path: string, vars?: Record<string, string | number>) => string;
const NUM_LOCALE: Record<string, string> = { ru: "ru-RU", uk: "uk-UA", en: "en-US" };
const fmtNum = (n: number, locale: string) =>
  Math.round(n).toLocaleString(NUM_LOCALE[locale] ?? "ru-RU");

type PlanSpec = {
  id: string;
  monthly: number | null;
  credits: number | null;
  notes: ({ banners: number } | { resizes: number } | { key: string; n?: number })[];
  features: { key: string; n?: number; included: boolean }[];
  popular?: boolean;
  cta?: boolean;
};

// The annual price is monthly x 0.8 (a 20% discount). The middle plan is the
// popular one. The "≈ N banners/resizes" volumes are derived from the real
// credit rates above, so they always agree with the prices in the builders.
const INDIVIDUAL_SPECS: PlanSpec[] = [
  {
    id: "start",
    monthly: 15,
    credits: 300,
    notes: [{ banners: 300 }, { resizes: 300 }],
    features: [
      { key: "parallel", n: 2, included: true },
      { key: "allResizes", included: true },
      { key: "priorityQueue", included: false },
    ],
  },
  {
    id: "pro",
    monthly: 50,
    credits: 1000,
    notes: [{ banners: 1000 }, { resizes: 1000 }],
    features: [
      { key: "parallel", n: 6, included: true },
      { key: "priorityQueue", included: true },
      { key: "earlyAccess", included: true },
    ],
    popular: true,
  },
  {
    id: "studio",
    monthly: 125,
    credits: 3000,
    notes: [{ banners: 3000 }, { resizes: 3000 }],
    features: [
      { key: "parallel", n: 12, included: true },
      { key: "priorityQueue", included: true },
      { key: "lowestPrice", included: true },
    ],
  },
];

const BUSINESS_SPECS: PlanSpec[] = [
  {
    id: "team",
    monthly: 250,
    credits: 8000,
    notes: [{ banners: 8000 }, { key: "upToUsers", n: 5 }],
    features: [
      { key: "sharedBalance", included: true },
      { key: "roles", included: true },
      { key: "manager", included: false },
    ],
  },
  {
    id: "agency",
    monthly: 600,
    credits: 20000,
    notes: [{ banners: 20000 }, { key: "upToUsers", n: 15 }],
    features: [
      { key: "sharedBalance", included: true },
      { key: "roles", included: true },
      { key: "manager", included: true },
    ],
    popular: true,
  },
  {
    id: "enterprise",
    monthly: null,
    credits: null,
    notes: [{ key: "volumeForYou" }, { key: "unlimitedUsers" }],
    features: [
      { key: "customVolume", included: true },
      { key: "sso", included: true },
      { key: "prioritySupport", included: true },
    ],
    cta: true,
  },
];

function buildPlans(specs: PlanSpec[], t: T, locale: string): Plan[] {
  return specs.map((s) => ({
    id: s.id,
    name: t(`pages.billing.plan.${s.id}.name`),
    tagline: t(`pages.billing.plan.${s.id}.tagline`),
    monthly: s.monthly,
    credits:
      s.credits === null
        ? t("pages.billing.creditsByContract")
        : t("pages.billing.creditsPerMonth", { n: fmtNum(s.credits, locale) }),
    creditNotes: s.notes.map((n) =>
      "banners" in n
        ? t("pages.billing.approxBanners", { n: fmtNum(n.banners / BANNER_CREDITS, locale) })
        : "resizes" in n
          ? t("pages.billing.approxResizes", { n: fmtNum(n.resizes / RESIZE_CREDITS, locale) })
          : t(`pages.billing.note.${n.key}`, { n: n.n ?? "" }),
    ),
    features: s.features.map((f) => ({
      text: t(`pages.billing.feature.${f.key}`, { n: f.n ?? "" }),
      included: f.included,
    })),
    popular: s.popular,
    cta: s.cta ? t("pages.billing.contactUs") : undefined,
  }));
}

export default function BillingPage() {
  const t = useT();
  const { locale } = useLocale();
  const goBack = useSmartBack("/account");
  const [audience, setAudience] = useState<Audience>("individual");
  const [annual, setAnnual] = useState(true);
  const [tab, setTabState] = useState<Tab>("credits");

  useEffect(() => {
    setTabState(readTab());
  }, []);
  useEffect(() => {
    document.title = `${t("pages.billing.title")} — GenGO`;
  }, [t]);

  const setTab = (t: Tab) => {
    setTabState(t);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", t);
    url.searchParams.delete("paid");
    window.history.replaceState(null, "", url.toString());
  };

  const plans = buildPlans(audience === "individual" ? INDIVIDUAL_SPECS : BUSINESS_SPECS, t, locale);

  return (
    <div className="min-h-screen">
      <div className="ds-aurora" aria-hidden />
      <AppHeader />
      <AppShell>
      <div className="mx-auto max-w-5xl px-4 pt-4 pb-6 sm:py-8">
        <BackButton onClick={goBack} className="-ml-2 mb-4" />

        <div className="mb-6 text-center">
          <h1 className="ds-h1 sm:text-3xl">{t("pages.billing.title")}</h1>
        </div>
        <div className="mb-8 flex justify-center">
          <Segmented value={tab} onChange={(v) => setTab(v as Tab)} options={TABS.map((v) => ({ value: v, label: t(`pages.billing.tab.${v}`) }))} />
        </div>

        {tab === "credits" ? <CreditPacks view="packs" /> : null}
        {tab === "payments" ? <CreditPacks view="history" /> : null}
        {tab === "plans" ? (
        <>
        <div className="mb-8 text-center">
          <p className="mx-auto max-w-md text-sm text-muted-foreground">
            {t("pages.billing.plansIntro", { banner: BANNER_CREDITS, resize: RESIZE_CREDITS })}
          </p>
        </div>

        <div className="mb-10 flex flex-col-reverse items-center justify-between gap-4 sm:flex-row">
          <Segmented
            value={audience}
            onChange={(v) => setAudience(v as Audience)}
            options={[
              { value: "individual", label: t("pages.billing.audience.individual") },
              { value: "business", label: t("pages.billing.audience.business") },
            ]}
          />
          <PeriodSwitch annual={annual} onChange={setAnnual} />
        </div>

        <div className="grid items-stretch gap-6 md:grid-cols-3">
          {plans.map((plan) => (
            <PlanCard key={plan.id} plan={plan} annual={annual} />
          ))}
        </div>

        <p className="mx-auto mt-8 max-w-md text-center text-xs text-muted-foreground">
          {t("pages.billing.plansFootnote")}
        </p>
        </>
        ) : null}
      </div>
      </AppShell>
    </div>
  );
}

function Segmented({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="inline-flex rounded-lg border border-border bg-card p-1 max-sm:flex max-sm:w-full">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={`rounded-md px-4 py-2 text-sm font-medium transition max-sm:min-h-11 max-sm:flex-1 ${
              active ? "bg-white/10 text-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function PeriodSwitch({ annual, onChange }: { annual: boolean; onChange: (v: boolean) => void }) {
  const t = useT();
  // All three zones are clickable (the «Ежемесячно» label, the toggle itself,
  // the «Ежегодно» label) so the switch responds to any of them.
  // Mobile: 3-column grid (1fr | toggle | 1fr) keeps the TOGGLE dead-centre on
  // screen even though the right side carries the extra "−20%" badge. Desktop:
  // plain inline-flex.
  return (
    <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-3 text-sm sm:inline-flex sm:w-auto">
      <button
        type="button"
        onClick={() => onChange(false)}
        className={`justify-self-end whitespace-nowrap ${annual ? "text-muted-foreground transition hover:text-foreground" : "font-medium text-foreground"}`}
      >
        {t("pages.billing.monthly")}
      </button>
      <button
        type="button"
        role="switch"
        aria-checked={annual}
        aria-label={t("pages.billing.togglePeriod")}
        onClick={() => onChange(!annual)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors after:absolute after:left-1/2 after:top-1/2 after:h-11 after:w-11 after:-translate-x-1/2 after:-translate-y-1/2 after:content-[''] ${
          annual ? "bg-accent-green" : "bg-white/15"
        }`}
      >
        <span
          className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full shadow-sm transition-transform ${
            annual ? "translate-x-5 bg-[color:var(--text-on-accent)]" : "translate-x-0 bg-white"
          }`}
        />
      </button>
      <div className="flex items-center gap-2 justify-self-start whitespace-nowrap">
        <button
          type="button"
          onClick={() => onChange(true)}
          className={annual ? "font-medium text-foreground" : "text-muted-foreground transition hover:text-foreground"}
        >
          {t("pages.billing.annually")}
        </button>
        <span className="rounded-full bg-accent-green/15 px-2 py-0.5 text-xs font-semibold text-accent-green">
          −20%
        </span>
      </div>
    </div>
  );
}

function PlanCard({ plan, annual }: { plan: Plan; annual: boolean }) {
  const t = useT();
  const popular = plan.popular;
  const custom = plan.monthly === null;
  const annualPerMonth = custom ? null : Math.round((plan.monthly as number) * 0.8);
  const current = annual ? annualPerMonth : plan.monthly;
  const savings = custom ? 0 : ((plan.monthly as number) - (annualPerMonth as number)) * 12;
  // Split "300 кредитов/мес" → amount + period so "/мес" always sits on its own
  // line. Every card's credits block is then the same height (два ряда), and the
  // CTA below never jumps between packages.
  const slashIdx = plan.credits.indexOf("/");
  const creditAmount = slashIdx >= 0 ? plan.credits.slice(0, slashIdx) : plan.credits;
  const creditPeriod = slashIdx >= 0 ? plan.credits.slice(slashIdx + 1) : null;

  return (
    <div
      className={`relative flex h-full flex-col gap-6 rounded-2xl p-6 transition sm:p-7 md:min-h-[640px] ${
        popular
          ? // Premium plan = the violet emphasis surface (system: violet carries
            // emphasis). A clean 2px violet border that follows the rounding on
            // all four corners (no separate top bar), plus a violet glow +
            // violet-tinted fill; the lime CTA inside keeps the lime+violet pair.
            "border-2 border-[color:var(--brand-violet)]/70 shadow-[0_0_60px_rgba(123,92,255,0.22)] md:scale-[1.04]"
          : "border border-border bg-card hover:border-white/25 hover:bg-[color:var(--bg-surface-hover)]"
      }`}
      style={
        popular
          ? {
              background:
                "linear-gradient(180deg, rgba(123,92,255,0.20) 0%, rgba(123,92,255,0.06) 22%, rgba(18,20,26,0.92) 52%, var(--bg-surface) 100%)",
            }
          : undefined
      }
    >
      {popular ? (
        <span className="absolute -top-3 left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-[color:var(--violet-600)] px-3 py-1 text-xs font-semibold text-white shadow-glow-violet">
          <Sparkles className="h-3.5 w-3.5" />
          {t("pages.billing.popular")}
        </span>
      ) : null}

      <div>
        <h2 className="text-xl font-semibold">{plan.name}</h2>
        {/* Taglines run one or two lines depending on the plan, which knocked
            everything below them out of alignment. Two lines are reserved from
            md up — the breakpoint where the cards actually sit side by side.
            Below it they stack, every tagline fits on one line, and reserving
            would only add an empty row to each card. 2.5rem == 2 x 20px line. */}
        <p className="mt-1 text-sm text-muted-foreground md:min-h-10">{plan.tagline}</p>
      </div>

      {/* Credits block. "/мес" always sits on its own second line, and min-h
          reserves two lines — that keeps the block the same height across cards
          so the buttons below never jump. */}
      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
        <div className="flex min-h-12 items-start gap-2">
          <Sparkles className="mt-1 h-4 w-4 shrink-0 text-accent-green" />
          <span className="text-lg font-semibold leading-snug">
            {creditAmount}
            {creditPeriod ? (
              <span className="block text-sm font-medium text-muted-foreground">
                /{creditPeriod}
              </span>
            ) : null}
          </span>
        </div>
        <ul className="mt-2 space-y-1 pl-6 text-sm text-muted-foreground">
          {plan.creditNotes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </div>

      <div className="flex items-baseline gap-2">
        {annual && !custom ? (
          <span className="text-xl font-medium text-muted-foreground line-through">
            ${plan.monthly}
          </span>
        ) : null}
        <span className="text-4xl font-semibold tracking-tight tabular-nums">
          {custom ? t("pages.billing.onRequest") : `$${current}`}
        </span>
        {!custom ? <span className="text-sm text-muted-foreground">{t("pages.billing.perMonth")}</span> : null}
      </div>

      <div className="space-y-3">
        {/* Payment isn't wired yet. Rather than a dead click: the enterprise
            plan opens a real support mailto; the rest acknowledge with a toast
            that routes to support (where top-ups actually happen today). */}
        {(() => {
          const cls = `block w-full rounded-lg px-5 py-3 text-center text-sm font-semibold transition max-sm:min-h-12 ${
            popular
              ? "bg-accent-green text-on-accent hover:bg-[var(--accent-hover)]"
              : "border border-border text-foreground hover:bg-white/5 max-sm:border-transparent max-sm:bg-white max-sm:text-on-accent max-sm:hover:bg-white/90"
          }`;
          if (custom) {
            return (
              <a href={SUPPORT_MAILTO} className={cls}>
                {plan.cta ?? t("pages.billing.contactUs")}
              </a>
            );
          }
          return (
            <button
              type="button"
              className={cls}
              onClick={() =>
                toast(t("pages.billing.toastSoon"), {
                  description: t("pages.billing.toastSoonDesc"),
                  action: { label: t("pages.billing.write"), onClick: () => window.open(SUPPORT_MAILTO) },
                })
              }
            >
              {plan.cta ?? t("pages.billing.choosePlan")}
            </button>
          );
        })()}
        {!custom ? (
          // The savings slot reserves space so cards don't change height when the
          // billing period is switched — but only on desktop, where they sit in a
          // row and line up with each other. On mobile the cards stack, there is
          // nothing to align, and an empty slot would read as a hole between the
          // button and the list, so it collapses there.
          <div
            aria-hidden={!annual}
            className={`rounded-lg bg-white/[0.03] px-3 py-2 text-center text-xs ${
              annual ? "" : "invisible max-sm:hidden"
            }`}
          >
            <span className="font-semibold text-foreground">{t("pages.billing.savings", { amount: `$${savings}` })}</span>
            <span className="text-muted-foreground"> {t("pages.billing.perYear")}</span>
          </div>
        ) : null}
      </div>

      <ul className="space-y-3 border-t border-border/60 pt-6">
        {plan.features.map((f) => (
          <li key={f.text} className="flex items-start gap-2.5 text-sm">
            {f.included ? (
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-foreground" strokeWidth={2.5} />
            ) : (
              <X className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={2.5} />
            )}
            <span className={f.included ? "text-foreground" : "text-muted-foreground"}>
              {f.text}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
