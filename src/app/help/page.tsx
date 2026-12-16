"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Coins,
  GraduationCap,
  Loader2,
  Mail,
  Megaphone,
  MessageCircle,
  Paperclip,
  Search,
  Send,
  UserCog,
  Wand2,
  X,
} from "lucide-react";

import { AppHeader } from "@/components/AppHeader";
import { useT } from "@/lib/i18n";
import { AppShell } from "@/components/AppShell";
import { BackButton } from "@/components/BackButton";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// ─────────────────────────────────────────────────────────────────────────────
// Content — realistic FAQ tied to what the product actually does (banner/landing/
// playable/video/email generators, ТЗ upload, mailing cabinet, ad accounts &
// stats, credits, account). Grouped by topic; each item has a stable id so search can
// auto-expand matches. Answers reference real flows (history, "Безопасность"
// block in the account, content-language selector, Enterprise → support mailto).
// ─────────────────────────────────────────────────────────────────────────────
type FaqGroup = { id: string; icon: typeof Coins; items: string[] };

// Texts live in the i18n dictionary: pages.help.groups.<id> and
// pages.help.faq.<itemId>.q / .a
const FAQ_GROUPS: FaqGroup[] = [
  {
    id: "credits",
    icon: Coins,
    items: ["credits-how", "credits-cost", "credits-topup", "credits-empty"],
  },
  {
    id: "generation",
    icon: Wand2,
    items: ["gen-banner", "gen-landing", "gen-playable", "gen-video", "gen-brief", "gen-resizes"],
  },
  {
    id: "email",
    icon: Mail,
    items: ["email-create", "email-send", "email-audiences", "email-stats"],
  },
  {
    id: "ads",
    icon: Megaphone,
    items: ["ads-connect", "ads-stats", "ads-to-banner", "ads-demo"],
  },
  {
    id: "account",
    icon: UserCog,
    items: ["acc-email", "acc-password", "acc-history", "acc-language"],
  },
];

const SUPPORT_EMAIL = "support@gen-go.ai";
const TOPICS = ["tech", "payment", "idea", "other"] as const;

export default function HelpPage() {
  const t = useT();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [openItems, setOpenItems] = useState<string[]>([]);

  useEffect(() => {
    document.title = t("pages.help.docTitle");
  }, [t]);

  // Arriving at /help#contact (from the header "Написать в поддержку" or the Hub
  // help card) smoothly scrolls to the support section. scroll-mt on the target
  // keeps it clear of the sticky header.
  useEffect(() => {
    if (typeof window === "undefined" || window.location.hash !== "#contact") return;
    const el = document.getElementById("contact");
    if (el) requestAnimationFrame(() => el.scrollIntoView({ behavior: "smooth", block: "start" }));
  }, []);

  // Localized FAQ, resolved for the current UI language (search runs on it too).
  const groups = FAQ_GROUPS.map((g) => ({
    id: g.id,
    icon: g.icon,
    title: t(`pages.help.groups.${g.id}`),
    items: g.items.map((id) => ({
      id,
      q: t(`pages.help.faq.${id}.q`),
      a: t(`pages.help.faq.${id}.a`),
    })),
  }));

  useEffect(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      setOpenItems([]);
      return;
    }
    const ids: string[] = [];
    for (const g of FAQ_GROUPS) {
      for (const id of g.items) {
        const qq = t(`pages.help.faq.${id}.q`).toLowerCase();
        const aa = t(`pages.help.faq.${id}.a`).toLowerCase();
        if (qq.includes(q) || aa.includes(q)) ids.push(id);
      }
    }
    setOpenItems(ids);
  }, [query, t]);

  const q = query.trim().toLowerCase();
  const filteredGroups = groups.map((g) => ({
    ...g,
    items: q
      ? g.items.filter((it) => it.q.toLowerCase().includes(q) || it.a.toLowerCase().includes(q))
      : g.items,
  })).filter((g) => g.items.length > 0);
  const noResults = q.length > 0 && filteredGroups.length === 0;

  const goBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) router.back();
    else router.push("/");
  };

  return (
    <div className="min-h-screen">
      <div className="ds-aurora" aria-hidden />
      <AppHeader />
      <AppShell>

      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[440px] overflow-hidden"
      >
        <div className="ds-hero-glow absolute inset-0" />
        <div className="ds-dotgrid ds-dotgrid-fade absolute inset-0 opacity-[0.14]" />
      </div>

      <div className="relative mx-auto max-w-3xl px-4 pt-4 pb-6 sm:py-8">
        <BackButton onClick={goBack} className="-ml-2 mb-4" />

        <header className="text-center">
          <span className="ds-overline ds-overline-accent">{t("pages.help.overline")}</span>
          <h1 className="ds-h1 mt-3">{t("pages.help.title")}</h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            {t("pages.help.subtitle")}
          </p>

          <Link
            href="/onboarding"
            className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl border border-accent-green/30 bg-accent-green/[0.06] px-3.5 text-sm font-medium text-foreground transition hover:bg-accent-green/10"
          >
            <GraduationCap className="h-4 w-4 text-accent-green" />
            {t("pages.help.onboardingLink")}
          </Link>

          <div className="mt-6">
            <div className="flex h-13 w-full items-center gap-3 rounded-2xl border border-border bg-[var(--bg-surface)] px-4 transition focus-within:border-accent-green focus-within:ring-1 focus-within:ring-accent-green">
              <Search className="h-5 w-5 shrink-0 text-muted-foreground" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("pages.help.searchPlaceholder")}
                aria-label={t("pages.help.searchAria")}
                className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-hint sm:text-sm"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label={t("pages.help.clearSearch")}
                  className="relative flex shrink-0 text-muted-foreground transition after:absolute after:-inset-2.5 after:content-[''] hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </div>
          </div>
        </header>

        <section className="mt-10">
          <h2 className="ds-h3 mb-4">{t("pages.help.faqTitle")}</h2>

          {noResults ? (
            <div className="rounded-2xl border border-border bg-card p-8 text-center shadow-card">
              <p className="text-sm font-medium">{t("pages.help.noResultsTitle")}</p>
              <p className="mx-auto mt-1 max-w-xs ds-caption">
                {t("pages.help.noResultsText", { query: query.trim() })}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredGroups.map((g) => {
                const Icon = g.icon;
                return (
                  <Card key={g.id}>
                    <CardHeader className="pb-2">
                      <CardTitle className="flex items-center gap-2.5">
                        <span className="ds-feature-icon h-9 w-9">
                          <Icon className="h-[18px] w-[18px]" />
                        </span>
                        {g.title}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="pt-0">
                      <Accordion
                        type="multiple"
                        value={openItems}
                        onValueChange={setOpenItems}
                      >
                        {g.items.map((it) => (
                          <AccordionItem
                            key={it.id}
                            value={it.id}
                            className="border-border last:border-0"
                          >
                            <AccordionTrigger className="text-[15px] font-medium hover:no-underline">
                              {it.q}
                            </AccordionTrigger>
                            <AccordionContent className="pr-6 text-sm leading-relaxed text-muted-foreground">
                              {it.a}
                            </AccordionContent>
                          </AccordionItem>
                        ))}
                      </Accordion>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </section>

        <section id="contact" className="mt-10 scroll-mt-24">
          <h2 className="ds-h3 mb-1">{t("pages.help.contactTitle")}</h2>
          <p className="mb-4 text-sm text-muted-foreground">
            {t("pages.help.contactSubtitle")}
          </p>

          <div className="grid gap-4 sm:grid-cols-3">
            <ContactCard
              icon={Mail}
              title={t("pages.help.contact.emailTitle")}
              subtitle={SUPPORT_EMAIL}
              href={`mailto:${SUPPORT_EMAIL}`}
              cta={t("pages.help.contact.emailCta")}
            />
            <ContactCard
              icon={Send}
              title="Telegram"
              subtitle={t("pages.help.contact.telegramSubtitle")}
              soon
            />
            <ContactCard
              icon={MessageCircle}
              title={t("pages.help.contact.chatTitle")}
              subtitle={t("pages.help.contact.chatSubtitle")}
              soon
            />
          </div>
        </section>

        <section className="mt-6 mb-4">
          <SupportForm />
        </section>
      </div>
      </AppShell>
    </div>
  );
}

function ContactCard({
  icon: Icon,
  title,
  subtitle,
  href,
  cta,
  soon = false,
}: {
  icon: typeof Mail;
  title: string;
  subtitle: string;
  href?: string;
  cta?: string;
  soon?: boolean;
}) {
  const t = useT();
  return (
    <div className="flex flex-col rounded-2xl border border-border bg-card p-5 shadow-card">
      <span
        className={
          soon
            ? "flex h-11 w-11 items-center justify-center rounded-xl bg-white/5 text-muted-foreground"
            : "ds-feature-icon h-11 w-11"
        }
      >
        <Icon className="h-5 w-5" />
      </span>
      <h3 className="ds-h4 mt-4">{title}</h3>
      <p className="mt-1 ds-caption">{subtitle}</p>
      <div className="mt-4 pt-1">
        {soon ? (
          <span className="ds-pill ds-pill-neutral">
            <span className="ds-dot" />
            {t("pages.help.soon")}
          </span>
        ) : (
          <a
            href={href}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-[color:var(--border-strong)] px-4 text-sm font-medium text-foreground transition hover:border-white/28 hover:bg-[var(--overlay-hover)] sm:w-auto"
          >
            <Mail className="h-4 w-4" />
            {cta}
          </a>
        )}
      </div>
    </div>
  );
}

// Support request form. NOTE: mock submit — there is no support endpoint yet, so
// this simulates a successful send. TODO(backend): replace the timeout with a
// real POST /api/support (fields: topic, email, message, screenshot) once it
// exists; keep the success/error states below.
function SupportForm() {
  const t = useT();
  const [topic, setTopic] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const fieldCls = "min-h-11 text-base sm:text-sm";

  const reset = () => {
    setTopic("");
    setEmail("");
    setMessage("");
    setFile(null);
    setError("");
    setStatus("idle");
  };

  const onPickFile = (f: File | null) => {
    if (!f) return;
    // On reject, clear the native input too — a file input's onChange only fires
    // when the value CHANGES, so without this, re-picking the same file after a
    // rejection would be a silent no-op.
    if (!f.type.startsWith("image/")) {
      setError(t("pages.help.form.errNotImage"));
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    if (f.size > 5 * 1024 * 1024) {
      setError(t("pages.help.form.errTooBig"));
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    setError("");
    setFile(f);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!topic) {
      setError(t("pages.help.form.errTopic"));
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError(t("pages.help.form.errEmail"));
      return;
    }
    if (message.trim().length < 10) {
      setError(t("pages.help.form.errMessage"));
      return;
    }
    setStatus("sending");
    await new Promise((r) => setTimeout(r, 900));
    setStatus("sent");
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("pages.help.form.title")}</CardTitle>
        <CardDescription>
          {t("pages.help.form.description")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {status === "sent" ? (
          <div className="flex flex-col items-center py-4 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-accent-green/15 text-accent-green">
              <CheckCircle2 className="h-6 w-6" />
            </span>
            <p className="ds-h4 mt-4">{t("pages.help.form.sentTitle")}</p>
            <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">
              {t("pages.help.form.sentText")}{" "}
              <span className="text-foreground">{email.trim()}</span>.
            </p>
            <Button variant="outline" className="mt-5 min-h-11 w-full sm:w-auto" onClick={reset}>
              {t("pages.help.form.sendAnother")}
            </Button>
          </div>
        ) : (
          <form className="space-y-4" onSubmit={submit}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="help-topic" className="mb-2 block ds-label">
                  {t("pages.help.form.topicLabel")}
                </label>
                <Select value={topic} onValueChange={setTopic}>
                  <SelectTrigger id="help-topic" className={fieldCls}>
                    <SelectValue placeholder={t("pages.help.form.topicPlaceholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    {TOPICS.map((id) => (
                      <SelectItem key={id} value={id}>
                        {t(`pages.help.form.topics.${id}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label htmlFor="help-email" className="mb-2 block ds-label">
                  {t("pages.help.form.emailLabel")}
                </label>
                <Input
                  id="help-email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={fieldCls}
                />
              </div>
            </div>

            <div>
              <label htmlFor="help-message" className="mb-2 block ds-label">
                {t("pages.help.form.messageLabel")}
              </label>
              <Textarea
                id="help-message"
                rows={5}
                placeholder={t("pages.help.form.messagePlaceholder")}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="text-base sm:text-sm"
              />
            </div>

            <div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => onPickFile(e.target.files?.[0] ?? null)}
              />
              {file ? (
                <div className="flex w-full items-center gap-2 rounded-lg border border-border bg-elevated py-2 pl-3 pr-2 text-sm sm:inline-flex sm:w-auto sm:max-w-full">
                  <Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 truncate text-foreground">{file.name}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setFile(null);
                      if (fileRef.current) fileRef.current.value = "";
                    }}
                    aria-label={t("pages.help.form.removeFile")}
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition hover:bg-white/10 hover:text-foreground"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[color:var(--border-strong)] bg-elevated px-4 text-sm text-muted-foreground transition hover:border-white/28 hover:text-foreground sm:w-auto sm:justify-start"
                >
                  <Paperclip className="h-4 w-4" />
                  {t("pages.help.form.attach")}
                </button>
              )}
              <p className="mt-1.5 ds-caption">{t("pages.help.form.attachHint")}</p>
            </div>

            {error ? <p className="text-sm text-destructive">{error}</p> : null}

            <div className="flex flex-col gap-3 pt-1">
              <Button
                type="submit"
                disabled={status === "sending"}
                className="min-h-11 w-full sm:w-auto sm:self-start"
              >
                {status === "sending" ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t("pages.help.form.sending")}
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    {t("pages.help.form.submit")}
                  </>
                )}
              </Button>
              <p className="ds-caption">
                {t("pages.help.form.demoNote")}
              </p>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
