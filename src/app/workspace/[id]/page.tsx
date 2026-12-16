"use client";

// /workspace/[id] — a single company/client space opened from the "Мой
// Workspace" list. Everything here is scoped to THIS space: its brand kit and
// its projects (isolated from other workspaces). Reuses История's project-card
// look (Preview + TypePills + formatRelative) and the app's violet workspace
// accent — no new visual pattern. Full settings live on /workspace/[id]/settings.
//
// Client-only for now: projects come from the workspace-seeded mock
// (getMockProjects(now, wsId)); a backend swaps that for /api/history?workspace=.

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  CalendarDays,
  Check,
  Coins,
  Globe,
  LayoutGrid,
  Loader2,
  Palette,
  Pencil,
  Plus,
  Settings,
} from "lucide-react";

import { AppHeader } from "@/components/AppHeader";
import { BackButton } from "@/components/BackButton";
import { GuestWall } from "@/components/AuthGate";
import { WorkspaceAvatar } from "@/components/WorkspaceAvatar";
import { Preview, TypePills, formatRelative } from "@/components/HistoryApp";
import { useAppRole } from "@/lib/roles";
import { useWorkspace } from "@/lib/workspace-context";
import {
  getMockProjects,
  mockWorkspaceSpend,
  projectTypeInfo,
  type Project,
  type ProjectType,
} from "@/lib/historyMock";
import type { Workspace } from "@/lib/workspaces";
import { useLocale, useT } from "@/lib/i18n";

const DATE_LOCALE = { ru: "ru-RU", en: "en-US", uk: "uk-UA" } as const;

// "auto" has no fixed label — it is translated at render (pages.workspace.langAuto).
const LANGS: { value: string; label: string }[] = [
  { value: "auto", label: "" },
  { value: "ru", label: "Русский" },
  { value: "en", label: "English" },
  { value: "uk", label: "Українська" },
];
const langLabel = (v: string | undefined, auto: string) =>
  LANGS.find((l) => l.value === v)?.label || auto;

export default function WorkspaceDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id;
  const router = useRouter();
  const { isGuest } = useAppRole();
  const { ready, workspaces, activeId, setActive } = useWorkspace();
  const t = useT();
  const { locale } = useLocale();

  const ws = useMemo(() => workspaces.find((w) => w.id === id) ?? null, [workspaces, id]);
  const active = ws?.id === activeId;

  useEffect(() => {
    document.title = ws
      ? t("pages.workspace.docTitleWs", { name: ws.name })
      : t("pages.workspace.docTitle");
  }, [ws?.name, t]);

  if (isGuest) {
    return (
      <Shell>
        <GuestWall
          title={t("pages.workspace.guestTitle")}
          description={t("pages.workspace.guestDetailDesc")}
        />
      </Shell>
    );
  }

  if (!ready) {
    return (
      <Shell>
        <div className="flex min-h-[50vh] items-center justify-center text-muted-foreground">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-brand-violet" /> {t("pages.workspace.loadingSpace")}
        </div>
      </Shell>
    );
  }

  if (!ws) {
    return (
      <Shell>
        <div className="mx-auto mt-10 max-w-md text-center">
          <p className="ds-h4">{t("pages.workspace.notFound")}</p>
          <p className="mt-1 ds-caption">{t("pages.workspace.maybeDeleted")}</p>
          <BackButton href="/workspace" label={t("pages.workspace.backToList")} className="mx-auto mt-5" />
        </div>
      </Shell>
    );
  }

  // Compact numeric date so the "Создано" metric card never truncates the year
  // on a narrow mobile card (e.g. 23.07.2026).
  const created = new Date(ws.createdAt).toLocaleDateString(DATE_LOCALE[locale], {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

  return (
    <Shell>
      <BackButton href="/workspace" className="-ml-2 mb-4" />

      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <WorkspaceAvatar ws={ws} size={56} />
          <div className="min-w-0">
            <h1 className="ds-h1 truncate">{ws.name}</h1>
            <p className="mt-0.5 ds-caption">{t("pages.workspace.clientSpace")}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {active ? (
            <span
              aria-label={t("pages.workspace.activeSpace")}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 px-1.5 text-sm font-medium text-[color:var(--violet-400)]"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
              {t("pages.workspace.active")}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setActive(ws.id)}
              className="ds-btn ds-btn-outline-violet min-h-10 shrink-0 gap-1.5 px-3.5"
            >
              <Check className="h-4 w-4" />
              {t("pages.workspace.makeActive")}
            </button>
          )}
          {/* Icon-only on mobile (40px square, matches the sibling pill height)
              to reclaim the row for the primary "Сделать активным" action; the
              full label returns from sm up. */}
          <button
            type="button"
            onClick={() => router.push(`/workspace/${ws.id}/settings`)}
            aria-label={t("pages.workspace.settingsTitle")}
            title={t("pages.workspace.settingsTitle")}
            className="ds-btn ds-btn-violet min-h-10 shrink-0 gap-1.5 max-sm:w-10 max-sm:px-0 sm:px-3.5"
          >
            <Settings className="h-4 w-4" />
            <span className="max-sm:hidden">{t("pages.workspace.settingsTitle")}</span>
          </button>
        </div>
      </header>

      <SummaryStats ws={ws} created={created} />

      <div className="mt-4">
        <BrandKitCard ws={ws} onEdit={() => router.push(`/workspace/${ws.id}/settings`)} />
      </div>

      <ProjectsSection
        ws={ws}
        onCreate={() => {
          setActive(ws.id);
          router.push("/");
        }}
        onOpen={(p) => {
          setActive(ws.id);
          const route = projectTypeInfo(p.type).route;
          router.push(p.real && p.type === "banner" ? `${route}?card=${p.id}` : route);
        }}
      />
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen">
      <div className="ds-aurora" aria-hidden />
      <AppHeader />
      <div className="relative z-10 mx-auto max-w-5xl px-4 pt-4 pb-6 sm:py-8">{children}</div>
    </div>
  );
}

function SummaryStats({ ws, created }: { ws: Workspace; created: string }) {
  const count = useMemo(
    () => getMockProjects(Date.now(), ws.id).filter((p) => !p.deleted).length,
    [ws.id],
  );
  const spent = useMemo(() => mockWorkspaceSpend(ws.id), [ws.id]);
  const t = useT();

  return (
    <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
      <StatCard icon={LayoutGrid} label={t("pages.workspace.statProjects")} value={String(count)} />
      <StatCard icon={CalendarDays} label={t("pages.workspace.statCreated")} value={created} small />
      <StatCard
        icon={Coins}
        label={t("pages.workspace.statSpent")}
        value={String(spent)}
        suffix={t("pages.workspace.creditsShort")}
        accentLime
        className="col-span-2 sm:col-span-1"
      />
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  suffix,
  small,
  accentLime,
  className,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  suffix?: string;
  small?: boolean;
  accentLime?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`ds-card flex min-h-[104px] flex-col justify-between p-4 ${className ?? ""}`}
    >
      <div className="flex items-center gap-2 text-muted-foreground">
        <Icon className={`h-4 w-4 ${accentLime ? "text-brand-lime" : "text-brand-violet"}`} />
        <span className="ds-overline truncate">{label}</span>
      </div>
      <p
        className={`mt-2 truncate font-bold tracking-tight ${
          small ? "text-lg" : "text-2xl"
        } ${accentLime ? "ds-text-grad-lime" : "text-foreground"}`}
      >
        {value}
        {suffix ? (
          <span className="ml-1 text-base font-normal text-muted-foreground">{suffix}</span>
        ) : null}
      </p>
    </div>
  );
}

function BrandKitCard({ ws, onEdit }: { ws: Workspace; onEdit: () => void }) {
  const t = useT();
  const [open, setOpen] = useState(true);
  const bk = ws.brandKit;
  const filled = !!(bk && (bk.brandName || (bk.colors && bk.colors.length) || bk.language));

  return (
    <div className="ds-card p-5">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex items-center gap-2 text-muted-foreground lg:pointer-events-none"
        >
          <Palette className="h-4 w-4 text-brand-violet" />
          <span className="ds-overline">{t("pages.workspace.clientBrandKit")}</span>
        </button>
        <button
          type="button"
          onClick={onEdit}
          className="ds-btn ds-btn-outline-violet min-h-9 gap-1.5 px-2.5 text-xs"
        >
          <Pencil className="h-3.5 w-3.5" />
          {filled ? t("pages.workspace.edit") : t("pages.workspace.setup")}
        </button>
      </div>

      <div className={open ? "mt-4" : "mt-4 hidden lg:block"}>
        {filled ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <BkField label={t("pages.workspace.brand")}>
              <div className="flex min-w-0 items-center gap-2.5">
                <WorkspaceAvatar ws={ws} size={32} />
                <span className="truncate text-sm font-medium text-foreground">
                  {bk!.brandName || ws.name}
                </span>
              </div>
            </BkField>
            <BkField label={t("pages.workspace.language")}>
              <span className="inline-flex items-center gap-1.5 text-sm text-foreground">
                <Globe className="h-4 w-4 text-brand-violet" />
                {langLabel(bk!.language, t("pages.workspace.langAuto"))}
              </span>
            </BkField>
            <BkField label={t("pages.workspace.brandColors")}>
              {bk!.colors && bk!.colors.length ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {bk!.colors.map((c, i) => (
                    <span
                      key={`${c}-${i}`}
                      title={c}
                      className="h-6 w-6 rounded-md border border-white/15"
                      style={{ background: c }}
                    />
                  ))}
                </div>
              ) : (
                <span className="ds-caption">{t("pages.workspace.notSet")}</span>
              )}
            </BkField>
          </div>
        ) : (
          <p className="ds-caption">
            {t("pages.workspace.brandKitHint")}
          </p>
        )}
      </div>
    </div>
  );
}

function BkField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="ds-label mb-1.5">{label}</p>
      {children}
    </div>
  );
}

function ProjectsSection({
  ws,
  onCreate,
  onOpen,
}: {
  ws: Workspace;
  onCreate: () => void;
  onOpen: (p: Project) => void;
}) {
  const t = useT();
  const [type, setType] = useState<ProjectType | "all">("all");
  const [raw, setRaw] = useState<Project[] | null>(null);

  useEffect(() => {
    setRaw(getMockProjects(Date.now(), ws.id).filter((p) => !p.deleted));
  }, [ws.id]);

  const list = useMemo(() => {
    if (!raw) return [];
    return type === "all" ? raw : raw.filter((p) => p.type === type);
  }, [raw, type]);

  const total = raw?.length ?? 0;

  return (
    <section className={`mt-8 ${total > 0 ? "pb-24 sm:pb-0" : ""}`}>
      <h2 className="ds-h4">{t("pages.workspace.projects")}</h2>

      {/* Tabs + primary action on ONE row (desktop): type filter left
          (scrollable), "Создать проект" right. On mobile the button moves to a
          sticky bottom bar (see below), matching the app's other mobile actions. */}
      {total > 0 ? (
        <div className="mt-4 flex items-center gap-3">
          <div className="min-w-0 flex-1 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <div className="w-max">
              <TypePills type={type} onType={setType} />
            </div>
          </div>
          <button
            type="button"
            onClick={onCreate}
            className="ds-btn ds-btn-violet hidden min-h-9 shrink-0 gap-1.5 px-3.5 sm:inline-flex"
          >
            <Plus className="h-4 w-4" />
            {t("pages.workspace.createProject")}
          </button>
        </div>
      ) : null}

      {raw === null ? (
        <div className="mt-6 flex justify-center py-16 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-brand-violet" />
        </div>
      ) : total === 0 ? (
        <div className="mt-2 flex flex-col items-center gap-4 rounded-2xl border border-dashed border-border py-16 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[color:var(--violet-tint)] text-brand-violet shadow-glow-violet">
            <LayoutGrid className="h-7 w-7" />
          </span>
          <div className="space-y-1">
            <p className="ds-h4">{t("pages.workspace.emptyTitle")}</p>
            <p className="ds-caption">
              {t("pages.workspace.emptyHint", { name: ws.name })}
            </p>
          </div>
          <button
            type="button"
            onClick={onCreate}
            className="ds-btn ds-btn-violet min-h-11 w-full gap-1.5 px-4 sm:w-auto"
          >
            <Plus className="h-4 w-4" />
            {t("pages.workspace.createFirst")}
          </button>
        </div>
      ) : list.length === 0 ? (
        <div className="mt-6 flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border py-14 text-center">
          <p className="text-sm font-medium">{t("pages.workspace.nothingFound")}</p>
          <p className="ds-caption">{t("pages.workspace.nothingFoundHint")}</p>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {list.map((p) => (
            <WorkspaceProjectCard key={p.id} p={p} onOpen={() => onOpen(p)} />
          ))}
        </div>
      )}

      {total > 0 ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur sm:hidden">
          <button
            type="button"
            onClick={onCreate}
            className="ds-btn ds-btn-violet min-h-11 w-full gap-1.5"
          >
            <Plus className="h-4 w-4" />
            {t("pages.workspace.createProject")}
          </button>
        </div>
      ) : null}
    </section>
  );
}

function WorkspaceProjectCard({ p, onOpen }: { p: Project; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group block overflow-hidden rounded-xl border border-border bg-card text-left transition hover:border-white/25"
    >
      <div className="relative aspect-[4/3] w-full">
        <Preview p={p} rounded="absolute inset-0" />
      </div>
      <div className="p-3">
        <p className="truncate text-sm font-medium text-foreground">{p.name}</p>
        <p className="mt-0.5 truncate ds-caption">{p.meta}</p>
        <p className="ds-micro text-muted-foreground">{formatRelative(p.updatedAt)}</p>
      </div>
    </button>
  );
}
