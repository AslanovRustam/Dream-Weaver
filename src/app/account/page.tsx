"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Coins,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Tag,
  TrendingUp,
  Upload,
  X,
} from "lucide-react";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/auth-context";
import { apiJson, ApiError } from "@/lib/api-client";
import { getBrowserClient } from "@/lib/supabase/browser";
import { AppHeader } from "@/components/AppHeader";
import { AppShell } from "@/components/AppShell";
import { BackButton } from "@/components/BackButton";
import { useSmartBack } from "@/lib/use-back";
import { GuestWall } from "@/components/AuthGate";
import { UserAvatar } from "@/components/UserAvatar";
import { useAppRole } from "@/lib/roles";
import { useLocale, useT } from "@/lib/i18n";

type Profile = {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  nickname: string;
  phone: string;
  contact: string;
  credits_balance: number | string;
};

type MeResponse = { profile: Profile; is_super_admin: boolean };

type AccountTab = "credits" | "subscription" | "account";

// Local dev build only: /api/me is unauthenticated there, so fall back to this
// mock profile instead of the error screen — lets the account page render for
// local review. Production is unaffected.
const DEV_BYPASS = process.env.NEXT_PUBLIC_DEV_AUTH_BYPASS === "true";
const DEV_ME: MeResponse = {
  profile: {
    id: "00000000-0000-0000-0000-000000000000",
    email: "dev@localhost",
    first_name: "Дизайн",
    last_name: "Менеджер",
    nickname: "",
    phone: "",
    contact: "",
    credits_balance: 148.5,
  },
  is_super_admin: false,
};

const AVATAR_URL = "";

function displayName(p: Profile, fallback: string): string {
  return (
    p.nickname || [p.first_name, p.last_name].filter(Boolean).join(" ") || p.email || fallback
  );
}

function Aurora() {
  return <div className="ds-aurora" aria-hidden />;
}

function AvatarRing({ src, size = "h-16 w-16" }: { src: string; size?: string }) {
  return (
    <span
      className="relative shrink-0 rounded-full p-[2px]"
      style={{
        background: "var(--brand-lime)",
        boxShadow: "0 0 22px -6px rgba(198,255,61,0.5)",
      }}
    >
      <span className="block rounded-full bg-background p-[2px]">
        <UserAvatar src={src || null} className={size} />
      </span>
    </span>
  );
}

// Mobile-only tab bar — full-width segmented control, same look as the History
// filters (bordered track, active segment on a subtle fill). Splits the account
// into Кредиты / Подписка / Аккаунт; the name stays above as the section header.
function AccountTabs({ active, onChange }: { active: AccountTab; onChange: (t: AccountTab) => void }) {
  const t = useT();
  const tabs: [AccountTab, string][] = [
    ["credits", t("pages.account.tabs.credits")],
    ["subscription", t("pages.account.tabs.subscription")],
    ["account", t("pages.account.tabs.account")],
  ];
  return (
    <div
      role="tablist"
      aria-label={t("pages.account.tabs.aria")}
      className="flex w-full rounded-lg border border-border p-0.5"
    >
      {tabs.map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={active === id}
          onClick={() => onChange(id)}
          className={`min-h-10 flex-1 rounded-md px-2 text-sm font-medium transition ${
            active === id
              ? "bg-white/10 text-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export default function AccountPage() {
  const router = useRouter();
  const t = useT();
  const goBack = useSmartBack("/banner");
  useEffect(() => {
    document.title = t("pages.account.docTitle");
  }, [t]);
  const { isAuthenticated, loading: authLoading } = useAuth();
  const { isGuest } = useAppRole();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const [avatar, setAvatar] = useState<string>(AVATAR_URL);
  const [editOpen, setEditOpen] = useState(false);
  const [accTab, setAccTab] = useState<AccountTab>("credits");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("dw:avatar");
      if (raw) setAvatar(raw);
    } catch {
      /* ignore */
    }
  }, []);

  const saveAvatar = (dataUrl: string) => {
    setAvatar(dataUrl);
    try {
      window.localStorage.setItem("dw:avatar", dataUrl);
      window.dispatchEvent(new Event("dw:avatar"));
    } catch {
      /* ignore quota errors */
    }
  };

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await apiJson<MeResponse>("/api/me");
        if (!cancelled) setMe(data);
      } catch (e) {
        if (cancelled) return;
        if (DEV_BYPASS) setMe(DEV_ME);
        else setError(e instanceof ApiError ? e.message : t("pages.account.loadFail"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, isAuthenticated, router, t]);

  if (isGuest) {
    return (
      <div className="relative min-h-screen">
        <Aurora />
        <AppHeader />
        <div className="relative z-10">
          <GuestWall
            title={t("pages.account.guestTitle")}
            description={t("pages.account.guestDesc")}
          />
        </div>
      </div>
    );
  }
  if (authLoading || loading) {
    return (
      <div className="relative min-h-screen">
        <Aurora />
        <AppHeader />
        <div className="relative z-10 flex min-h-[60vh] items-center justify-center">
          <div className="flex flex-col items-center gap-3 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin text-accent-green" />
            <p className="text-sm">{t("pages.account.loading")}</p>
          </div>
        </div>
      </div>
    );
  }
  if (error || !me) {
    return (
      <div className="relative min-h-screen">
        <Aurora />
        <AppHeader />
        <div className="relative z-10 flex min-h-[60vh] items-center justify-center px-4">
          <div className="ds-card ds-card-glow-violet max-w-sm p-6 text-center">
            <span className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[color:var(--status-error)]/15 text-[color:var(--status-error)]">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <p className="text-sm font-semibold text-foreground">{t("pages.account.loadFail")}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {error || t("pages.account.notFound")}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="ds-btn ds-btn-primary mx-auto mt-4 min-h-11 w-full gap-2 px-4 sm:w-auto"
            >
              <RefreshCw className="h-4 w-4" />
              {t("pages.account.reload")}
            </button>
            {/сесси|войдите/i.test(error) ? (
              <button
                type="button"
                onClick={() => router.push("/login")}
                className="mt-2 block w-full text-sm text-muted-foreground underline transition hover:text-foreground"
              >
                {t("pages.account.loginAgain")}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen">
      <Aurora />
      <AppHeader />
      <AppShell>
      <div className="relative z-10 mx-auto max-w-5xl px-4 pt-4 pb-6 sm:py-8">
        {/* Unified back control (see BackButton) — same thin "← Назад" everywhere.
            Unified top rhythm on mobile: 16px header→back (container pt-4) and
            16px back→content (mb-4). */}
        <BackButton onClick={goBack} className="-ml-2 mb-4" />

        <header className="mb-6 flex items-center justify-between gap-4 sm:mb-8">
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <AvatarRing src={avatar} />
            <div className="min-w-0 flex-1 sm:flex-none">
              {/* Name row stretches the full container so the edit control pins to
                  the right edge; the name itself flexes and ellipsis-truncates.
                  Smaller title on mobile (24px) so the name is actually readable
                  before it clips — full 32px from sm up. */}
              <div className="flex items-center gap-2">
                <h1 className="ds-h1 min-w-0 flex-1 truncate text-xl sm:flex-none sm:text-[2rem]">
                  {displayName(me.profile, t("pages.account.userFallback"))}
                </h1>
                {/* Clearly-visible secondary button (was a low-contrast violet
                    outline that testers missed): the same bordered + bg-white/5
                    surface as the header icon buttons. Icon-only on mobile (square
                    44px touch target) to reclaim room for the name; label returns
                    from sm up. Opens the profile editor — email/password are
                    managed separately (support / security cards below). */}
                <button
                  type="button"
                  onClick={() => setEditOpen(true)}
                  aria-label={t("pages.account.editProfile")}
                  title={t("pages.account.editProfile")}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border bg-white/5 text-sm font-medium text-foreground transition hover:border-white/25 hover:bg-white/10 max-sm:h-11 max-sm:w-11 sm:min-h-9 sm:px-3"
                >
                  <Pencil className="h-4 w-4" />
                  <span className="max-sm:hidden">{t("pages.account.edit")}</span>
                </button>
              </div>
              <p className="truncate text-sm text-muted-foreground">{me.profile.email}</p>
            </div>
          </div>
          {me.is_super_admin ? (
            <Link href="/admin" className="ds-btn ds-btn-outline-lime min-h-9 shrink-0 px-3">
              {t("pages.account.admin")}
            </Link>
          ) : null}
        </header>

        <div className="sm:hidden">
          <AccountTabs active={accTab} onChange={setAccTab} />
          <div className="mt-5">
            {accTab === "credits" ? (
              <div className="space-y-6">
                <CreditsCard balance={me.profile.credits_balance} />
                <UsageHistoryCard />
              </div>
            ) : accTab === "subscription" ? (
              <SubscriptionCard />
            ) : (
              <div className="space-y-6">
                <AccountInfoCard email={me.profile.email} />
                <PasswordCard />
              </div>
            )}
          </div>
        </div>

        <div className="hidden sm:block">
          <div className="mb-6 grid gap-6 md:grid-cols-2">
            <CreditsCard balance={me.profile.credits_balance} />
            <UsageHistoryCard />
          </div>

          <div className="space-y-6">
            <SubscriptionCard />
            <AccountInfoCard email={me.profile.email} />
            <PasswordCard />
          </div>
        </div>
      </div>

      <EditProfileModal
        open={editOpen}
        onOpenChange={setEditOpen}
        profile={me.profile}
        avatarUrl={avatar}
        onSaved={(p) => setMe({ ...me, profile: p })}
        onAvatarChange={saveAvatar}
      />
      </AppShell>
    </div>
  );
}

// Edit-profile modal — writes real profile fields via PATCH /api/me (folds the
// former standalone profile form into the redesigned modal). Email/password are
// managed elsewhere (email via support, password in the security card). The
// avatar is UI-only: the parent persists it to localStorage.
function EditProfileModal({
  open,
  onOpenChange,
  profile,
  avatarUrl,
  onSaved,
  onAvatarChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  profile: Profile;
  avatarUrl: string;
  onSaved: (p: Profile) => void;
  onAvatarChange: (dataUrl: string) => void;
}) {
  const t = useT();
  const [form, setForm] = useState({
    first_name: profile.first_name || "",
    last_name: profile.last_name || "",
    nickname: profile.nickname || "",
    phone: profile.phone || "",
    contact: profile.contact || "",
  });
  const [avatar, setAvatar] = useState(avatarUrl);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setForm({
        first_name: profile.first_name || "",
        last_name: profile.last_name || "",
        nickname: profile.nickname || "",
        phone: profile.phone || "",
        contact: profile.contact || "",
      });
      setAvatar(avatarUrl);
      setMsg(null);
    }
  }, [open, profile, avatarUrl]);

  const labelCls = "mb-2 block ds-label";

  const submit = async () => {
    setMsg(null);
    setBusy(true);
    try {
      const res = await apiJson<{ profile: Profile }>("/api/me", {
        method: "PATCH",
        json: form,
      });
      onAvatarChange(avatar);
      onSaved(res.profile);
      onOpenChange(false);
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof ApiError ? e.message : t("pages.account.saveFail") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        hideClose
        className="ds-card flex max-h-[85vh] w-full max-w-md flex-col gap-0 overflow-hidden p-0"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-4">
          <DialogTitle className="text-lg font-semibold">{t("pages.account.editProfile")}</DialogTitle>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label={t("pages.account.close")}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-muted-foreground transition hover:bg-white/15 hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
          <div className="flex items-center gap-4">
            <AvatarRing src={avatar} />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="ds-btn ds-btn-outline-lime min-h-11 gap-2 px-4"
            >
              <Upload className="h-4 w-4" />
              {t("pages.account.upload")}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const reader = new FileReader();
                reader.onload = () => setAvatar(String(reader.result));
                reader.readAsDataURL(f);
              }}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelCls}>{t("pages.account.form.firstName")}</label>
              <Input
                value={form.first_name}
                onChange={(e) => setForm({ ...form, first_name: e.target.value })}
              />
            </div>
            <div>
              <label className={labelCls}>{t("pages.account.form.lastName")}</label>
              <Input
                value={form.last_name}
                onChange={(e) => setForm({ ...form, last_name: e.target.value })}
              />
            </div>
          </div>

          <div>
            <label className={labelCls}>{t("pages.account.form.nickname")}</label>
            <Input
              value={form.nickname}
              onChange={(e) => setForm({ ...form, nickname: e.target.value })}
              placeholder={t("pages.account.form.nicknamePh")}
            />
          </div>

          <div>
            <label className={labelCls}>{t("pages.account.form.phone")}</label>
            <Input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </div>

          <div>
            <label className={labelCls}>{t("pages.account.form.contact")}</label>
            <Input
              value={form.contact}
              onChange={(e) => setForm({ ...form, contact: e.target.value })}
              placeholder={t("pages.account.form.contactPh")}
            />
          </div>

          {msg ? (
            <p
              className={
                msg.kind === "ok" ? "text-xs text-accent-green" : "text-xs text-destructive"
              }
            >
              {msg.text}
            </p>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-5 py-4">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="ds-btn ds-btn-ghost min-h-11 px-5"
          >
            {t("pages.account.cancel")}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={submit}
            className="ds-btn ds-btn-primary min-h-11 px-5"
          >
            {busy ? t("pages.account.saving") : t("pages.account.save")}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// Subscription status block. Static placeholder — there is no real plan
// state in the data model yet, so everyone shows as "Бесплатный план".
// "Улучшить план" leads to the billing page.
function SubscriptionCard() {
  const t = useT();
  // Premium upsell = violet emphasis surface (system: violet carries emphasis):
  // a violet resting glow + a lime→violet hairline ring, with a solid-violet
  // PRIMARY CTA so violet reads as a co-equal primary alongside the lime one.
  return (
    <div className="ds-card ds-card-glow-violet p-5 sm:p-6">
      <div className="flex items-center gap-2 text-muted-foreground">
        <Tag className="h-4 w-4 text-brand-violet" />
        <span className="ds-overline">{t("pages.account.sub.title")}</span>
      </div>
      <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="ds-h3">{t("pages.account.sub.free")}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("pages.account.sub.desc")}
          </p>
        </div>
        <Link
          href="/billing?tab=plans"
          className="ds-btn ds-btn-violet min-h-11 w-full shrink-0 px-5 sm:w-auto"
        >
          {t("pages.account.sub.upgrade")}
        </Link>
      </div>
    </div>
  );
}

// Read-only account info. Email is changed by an administrator on request.
// The support button is a placeholder — swap the mailto for the real channel
// (email / Telegram) once it exists.
const SUPPORT_HREF = "mailto:support@gen-go.ai";

function AccountInfoCard({ email }: { email: string }) {
  const t = useT();
  return (
    <div className="ds-card p-5 sm:p-6">
      <h2 className="ds-h4">{t("pages.account.info.title")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {t("pages.account.info.desc")}
      </p>
      <div className="mt-5 space-y-1.5">
        <p className="ds-label">Email</p>
        <div className="flex h-11 items-center rounded-lg border border-border bg-background/50 px-3 text-sm text-muted-foreground">
          {email}
        </div>
      </div>
      <p className="mt-4 text-sm text-muted-foreground">
        {t("pages.account.info.hint")}
      </p>
      <a
        href={SUPPORT_HREF}
        className="ds-btn ds-btn-outline-lime mt-5 min-h-11 w-full px-4 sm:w-auto"
      >
        {t("pages.account.info.support")}
      </a>
    </div>
  );
}

// Security card — self-service password change. Preserved from the current
// Next page: POSTs to /api/auth/change-password, then refreshes the Supabase
// session so subsequent calls use a fresh token.
function PasswordCard() {
  const t = useT();
  const [current, setCurrent] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  return (
    <div className="ds-card p-5 sm:p-6">
      <h2 className="ds-h4">{t("pages.account.pw.title")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {t("pages.account.pw.desc")}
      </p>
      <form
        className="mt-5 space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setMsg(null);
          if (pw.length < 8) {
            setMsg({ kind: "err", text: t("pages.account.pw.min") });
            return;
          }
          if (pw !== pw2) {
            setMsg({ kind: "err", text: t("pages.account.pw.mismatch") });
            return;
          }
          setBusy(true);
          try {
            await apiJson("/api/auth/change-password", {
              method: "POST",
              json: { current_password: current, new_password: pw },
            });
            await getBrowserClient().auth.refreshSession();
            setMsg({ kind: "ok", text: t("pages.account.pw.updated") });
            setCurrent("");
            setPw("");
            setPw2("");
          } catch (e) {
            // Server/Supabase messages here are raw English — map the codes
            // the endpoint deliberately returns, pass a message through only
            // if it's already Russian (e.g. the session-expired text), and
            // otherwise show a clear generic fallback.
            const raw = e instanceof ApiError ? e.message : "";
            setMsg({
              kind: "err",
              text: /wrong_current_password/.test(raw)
                ? t("pages.account.pw.wrongCurrent")
                : /current_password is required/.test(raw)
                  ? t("pages.account.pw.needCurrent")
                  : /rate_limited/.test(raw)
                    ? t("pages.account.pw.rateLimited")
                    : /[а-яА-Я]/.test(raw)
                      ? raw
                      : t("pages.account.pw.fail"),
            });
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="current-pw">{t("pages.account.pw.current")}</Label>
          <Input
            id="current-pw"
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
          <p className="ds-caption">
            {t("pages.account.pw.currentHint")}
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="new-pw">{t("pages.account.pw.new")}</Label>
            <Input
              id="new-pw"
              type="password"
              autoComplete="new-password"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              minLength={8}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="new-pw2">{t("pages.account.pw.repeat")}</Label>
            <Input
              id="new-pw2"
              type="password"
              autoComplete="new-password"
              value={pw2}
              onChange={(e) => setPw2(e.target.value)}
              minLength={8}
            />
          </div>
        </div>
        {msg ? (
          <p
            className={
              msg.kind === "ok" ? "text-xs text-accent-green" : "text-xs text-destructive"
            }
          >
            {msg.text}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={busy}
          className="ds-btn ds-btn-outline-violet min-h-11 w-full px-4 sm:w-auto"
        >
          {busy ? t("pages.account.saving") : t("pages.account.pw.submit")}
        </button>
      </form>
    </div>
  );
}

const LOW_CREDIT_THRESHOLD = 20;

function CreditsCard({ balance }: { balance: number | string }) {
  const t = useT();
  const n = typeof balance === "number" ? balance : Number(balance) || 0;
  const label = n.toFixed(2).replace(/\.00$/, "");
  // No "/ N" and no progress bar: there is no plan quota in the model, so a
  // fixed denominator read as nonsense once a balance exceeded it. Show the raw
  // balance; turn amber and prompt a top-up when it runs low or hits zero.
  const low = n <= LOW_CREDIT_THRESHOLD;
  const empty = n <= 0;
  return (
    <div className="ds-card ds-card-glow-lime ds-card-interactive flex min-h-[200px] flex-col p-5 sm:p-6">
      <div className="flex items-center gap-2 text-muted-foreground">
        <Coins className="h-4 w-4 text-brand-lime" />
        <span className="ds-overline">{t("pages.account.credits.title")}</span>
      </div>
      <div className="mt-auto flex flex-col items-stretch gap-3 pt-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="ds-caption">{t("pages.account.credits.balance")}</p>
          <p className="mt-1 ds-stat">
            <span className={low ? "text-[color:var(--status-premium)]" : "ds-text-grad-lime"}>
              {label}
            </span>
            <span className="ml-1.5 text-base font-normal text-muted-foreground">{t("pages.account.credits.unit")}</span>
          </p>
        </div>
        <Link
          href="/billing?tab=credits"
          className="ds-btn ds-btn-primary min-h-11 w-full shrink-0 gap-1.5 px-4 sm:w-auto"
        >
          <Plus className="h-4 w-4" />
          {t("pages.account.credits.topUp")}
        </Link>
      </div>
      {low ? (
        <p className="mt-3 text-sm text-[color:var(--status-premium)]">
          {empty
            ? t("pages.account.credits.empty")
            : t("pages.account.credits.low")}
        </p>
      ) : null}
    </div>
  );
}

function UsageHistoryCard() {
  const t = useT();
  const { locale } = useLocale();
  // Placeholder distribution until a real usage-history endpoint exists. The old
  // version hard-coded a single tall bar (i === 19), which read as a broken
  // chart — one column across the whole month. This builds a believable 30-day
  // curve instead: a weekday rhythm, a gentle mid-period rise, a few busy peaks
  // and a couple of idle days. It is DETERMINISTIC (a pure function of the day
  // index — no Date.now()/Math.random() in render) so SSR and client match.
  // Swap `bars` for real per-day counts once the endpoint lands.
  const DAYS = 30;
  const bars = Array.from({ length: DAYS }, (_, i) => {
    const jitter = (Math.abs(Math.sin(i * 12.9898) * 43758.5453)) % 1;
    const weekday = i % 7 < 5 ? 1 : 0.4;
    const trend = 0.45 + 0.4 * Math.sin((i / (DAYS - 1)) * Math.PI);
    let v = 0.12 + jitter * 0.72 * weekday * trend;
    if (i === 8 || i === 17 || i === 24) v += 0.28;
    if (i === 5 || i === 14 || i === 27) v = 0.05;
    return Math.max(0.05, Math.min(1, v));
  });
  const peak = bars.reduce((m, v, i) => (v > bars[m] ? i : m), 0);

  const fmt = (d: Date) => d.toLocaleDateString(locale === "en" ? "en-US" : locale === "uk" ? "uk-UA" : "ru-RU", { day: "numeric", month: "short" });
  const today = new Date();
  const mid = new Date(today);
  mid.setDate(today.getDate() - 15);
  const start = new Date(today);
  start.setDate(today.getDate() - 30);

  return (
    <div className="ds-card ds-card-glow-violet ds-card-interactive flex min-h-[200px] flex-col p-5 sm:p-6">
      <div className="flex items-center gap-2 text-muted-foreground">
        <TrendingUp className="h-4 w-4 text-brand-violet" />
        <span className="ds-overline">{t("pages.account.usage.title")}</span>
      </div>
      <div className="mt-auto pt-6">
        <div className="flex h-20 items-end gap-1">
          {bars.map((h, i) => (
            <span
              key={i}
              title={`${fmt(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i))}`}
              style={
                i === peak
                  ? {
                      height: `${Math.round(h * 100)}%`,
                      backgroundImage: "var(--grad-violet)",
                      boxShadow: "0 0 16px -2px rgba(123,92,255,0.6)",
                    }
                  : { height: `${Math.round(h * 100)}%` }
              }
              className={
                i === peak
                  ? "flex-1 rounded-sm"
                  : "flex-1 rounded-sm bg-[color:var(--violet-400)]/25"
              }
            />
          ))}
        </div>
        <div className="mt-2 flex justify-between text-xs text-muted-foreground">
          <span>{fmt(start)}</span>
          <span>{fmt(mid)}</span>
          <span>{fmt(today)}</span>
        </div>
      </div>
    </div>
  );
}
