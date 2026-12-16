"use client";

// История — two tabs, because they answer two different needs:
//   • "Мои проекты" → find & reuse your past work (Canva "Your designs")
//   • "Кредиты"     → see where credits went (billing/usage log)
//
// Projects: loads real banner history from /api/history when available and
// falls back to a flagged cross-type MOCK (lib/historyMock) for local review /
// tool types the backend doesn't persist yet. Trash and bulk-delete (pre-existing
// features) are preserved; favorites is kept in code but hidden behind the
// SHOW_FAVORITES flag. New spec adds sort, grid/list, per-card ⋯ actions and
// inline rename. Credits tab is fully mocked.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSmartBack } from "@/lib/use-back";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  Copy,
  Download,
  Heart,
  LayoutGrid,
  List as ListIcon,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { getUiLocale, translate, useT, useTx } from "@/lib/i18n";
import { mechanicName } from "@/lib/i18n/labels";

import { BackButton } from "@/components/BackButton";
import { RowActionMenu, type RowAction } from "@/components/RowActionMenu";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { useConfirm } from "@/components/ui/confirm";
import { SECTION_BY_ID, sectionEntryRoute, type SectionId } from "@/lib/sections";
import { apiJson } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useWorkspace } from "@/lib/workspace-context";
import { readProjectMap } from "@/lib/workspaces";
import { isSectionEnabled } from "@/lib/mvp";
import { deleteProject, listProjects, openProject as openSavedProject, patchProject, projectCaption, projectThumb, type ProjectMeta } from "@/lib/projects";
import { listDrafts, removeDraft, type DraftMeta } from "@/lib/emailDraftsStore";
import { getBrowserClient } from "@/lib/supabase/browser";
import {
  getMockProjects,
  projectTypeInfo,
  type CreditTx,
  type Project,
  type ProjectType,
} from "@/lib/historyMock";

type Tab = "projects" | "credits";
type SortKey = "new" | "old" | "name";
type ViewMode = "grid" | "list";

// Типы — только открытых разделов: закрытый раздел не светится в фильтре.
const TYPES: ProjectType[] = [
  "campaign" as ProjectType,
  ...(["banner", "landing", "playable", "email", "video"] as ProjectType[]).filter((t) => isSectionEnabled(t as SectionId)),
];

// Feature flag: "Избранное" is temporarily hidden across История (desktop filter
// toggle, mobile sheet toggle, per-card ♥). All favorites state, filter logic and
// the FavToggle component are kept intact — flip to true to bring it back.
const SHOW_FAVORITES = false;

export function HistoryApp() {
  const router = useRouter();
  const goBack = useSmartBack("/account");
  const t = useT();
  const [tab, setTab] = useState<Tab>("projects");

  return (
    <div className="mx-auto max-w-6xl px-4 pt-4 pb-24 sm:py-8">
      <BackButton onClick={goBack} className="-ml-2 mb-4" />
      <h1 className="ds-h1 sm:text-3xl">{t("history.h1")}</h1>

      <div className="mt-4 flex border-b border-border">
        {(
          [
            ["projects", t("history.tabs.projects")],
            ["credits", t("history.tabs.credits")],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`relative flex-1 px-3 py-2.5 text-sm font-medium transition sm:flex-none sm:px-5 ${
              tab === id ? "text-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {label}
            <span
              className={`absolute inset-x-0 -bottom-px h-0.5 rounded-full transition ${
                tab === id ? "bg-accent-green" : "bg-transparent"
              }`}
            />
          </button>
        ))}
      </div>

      <div className="mt-5">
        {tab === "projects" ? <ProjectsTab /> : <CreditsTab />}
      </div>
    </div>
  );
}

function ProjectsTab() {
  const router = useRouter();
  const t = useT();
  const { user } = useAuth();
  const { activeId, workspaces } = useWorkspace();
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [q, setQ] = useState("");
  const [type, setType] = useState<ProjectType | "all">("all");
  const [sort, setSort] = useState<SortKey>("new");
  const [view, setView] = useState<ViewMode>("grid");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [bucket, setBucket] = useState<"active" | "trash">("active");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [visible, setVisible] = useState(12);
  const [filterSheet, setFilterSheet] = useState(false);

  // Load projects for the ACTIVE workspace. Real banners when available are
  // filtered by their workspace tag (untagged/legacy fall back to the default
  // space); otherwise the cross-type mock, seeded to this workspace. The
  // ?workspace=<id> param lets a backend filter server-side later. Re-runs on
  // workspace switch, so История shows only the current company's projects.
  useEffect(() => {
    let cancelled = false;
    const uid = user?.id ?? null;
    const seed = activeId ?? undefined;
    const defaultId = workspaces[0]?.id ?? null;
    const qs = `/api/history?bucket=active&limit=100${
      activeId ? `&workspace=${encodeURIComponent(activeId)}` : ""
    }`;
    // Баннеры, проекты лендингов/плейблов и черновики писем — параллельно; чего
    // нет (таблица не создана, раздел закрыт, гость) — просто пусто.
    Promise.all([
      apiJson<{ items?: unknown[] }>(qs).then((r) => (Array.isArray(r?.items) ? r.items : [])).catch(() => [] as unknown[]),
      uid ? listProjects().catch(() => null) : Promise.resolve(null),
      uid && isSectionEnabled("email") ? listDrafts(true).catch(() => [] as DraftMeta[]) : Promise.resolve([] as DraftMeta[]),
    ]).then(([items, saved, emails]) => {
      if (cancelled) return;
      const map = readProjectMap(uid);
      const real = [
        ...mapRealCards(items),
        ...mapSavedProjects((saved ?? []).filter((p) => p.kind !== "playable" || isSectionEnabled("playable"))),
        ...mapEmailDrafts(emails),
      ].filter((c) => (map[c.id] || defaultId) === activeId);
      setProjects(real.length > 0 ? real : getMockProjects(undefined, seed));
    });
    return () => {
      cancelled = true;
    };
  }, [activeId, workspaces, user]);

  const filtered = useMemo(() => {
    if (!projects) return [];
    const query = q.trim().toLowerCase();
    let list = projects.filter((p) => p.deleted === (bucket === "trash"));
    if (type !== "all") list = list.filter((p) => p.type === type);
    if (favoritesOnly) list = list.filter((p) => p.favorite);
    if (query) list = list.filter((p) => p.name.toLowerCase().includes(query));
    list = [...list].sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name, "ru");
      const da = +new Date(a.updatedAt);
      const db = +new Date(b.updatedAt);
      return sort === "old" ? da - db : db - da;
    });
    return list;
  }, [projects, q, type, favoritesOnly, bucket, sort]);

  useEffect(() => {
    setVisible(12);
    setSelected(new Set());
  }, [q, type, favoritesOnly, bucket, sort]);

  const page = filtered.slice(0, visible);

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (e) => {
        if (e[0]?.isIntersecting) setVisible((v) => (v < filtered.length ? v + 12 : v));
      },
      { rootMargin: "300px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [filtered.length]);

  const patch = (id: string, fn: (p: Project) => Project) =>
    setProjects((prev) => (prev ? prev.map((p) => (p.id === id ? fn(p) : p)) : prev));

  const toggleFav = (p: Project) => {
    patch(p.id, (x) => ({ ...x, favorite: !x.favorite }));
    if (p.real) apiJson(`/api/history/${p.id}`, { method: "PATCH", json: { is_favorite: !p.favorite } }).catch(() => {});
  };
  const rename = (id: string, name: string) => {
    const clean = name.trim();
    if (!clean) return;
    const target = projects?.find((x) => x.id === id);
    patch(id, (x) => ({ ...x, name: clean }));
    if (target?.source === "project") void patchProject(id, { name: clean });
    else if (target?.real && target.source !== "email") apiJson(`/api/history/${id}`, { method: "PATCH", json: { name: clean } }).catch(() => {});
  };
  const duplicate = (p: Project) => {
    // Unique id — the old `${id}-copy-${name.length}${updatedAt slice}` scheme
    // collided when the same card was duplicated twice (same length + tail),
    // producing duplicate React keys that made later actions hit both copies.
    const copy: Project = { ...p, id: `${p.id}-copy-${crypto.randomUUID().slice(0, 8)}`, name: t("history.copySuffix", { name: p.name }), updatedAt: new Date().toISOString(), favorite: false, real: false };
    setProjects((prev) => (prev ? [copy, ...prev] : prev));
    toast.success(t("history.toast.duplicated"));
  };
  const trash = (p: Project) => {
    // У черновиков писем корзины нет — удаление сразу, поэтому с подтверждением.
    if (p.source === "email") {
      void confirm({ title: t("history.confirm.emailTitle", { name: p.name }), body: t("history.confirm.emailBody"), destructive: true, confirmLabel: t("history.confirm.delete") }).then((ok) => {
        if (!ok) return;
        setProjects((prev) => (prev ? prev.filter((x) => x.id !== p.id) : prev));
        void removeDraft(p.id, true);
        toast(t("history.toast.emailDeleted"));
      });
      return;
    }
    patch(p.id, (x) => ({ ...x, deleted: true }));
    setSelected((s) => { const n = new Set(s); n.delete(p.id); return n; });
    if (p.source === "project") void patchProject(p.id, { deleted: true });
    else if (p.real) apiJson("/api/history/bulk-delete", { method: "POST", json: { card_ids: [p.id] } }).catch(() => {});
    toast(t("history.toast.trashed"));
  };
  const restore = (p: Project) => {
    patch(p.id, (x) => ({ ...x, deleted: false }));
    if (p.source === "project") void patchProject(p.id, { deleted: false });
    else if (p.real) apiJson("/api/history/restore", { method: "POST", json: { card_id: p.id } }).catch(() => {});
    toast.success(t("history.toast.restored"));
  };
  const hardDelete = (p: Project) => {
    setProjects((prev) => (prev ? prev.filter((x) => x.id !== p.id) : prev));
    setSelected((s) => { const n = new Set(s); n.delete(p.id); return n; });
    if (p.source === "project") void deleteProject(p.id);
    toast(t("history.toast.deleted"));
  };
  const download = (p: Project) => {
    if (p.type === "landing") toast(t("history.toast.dlLanding"));
    else if (p.type === "playable") toast(t("history.toast.dlPlayable"));
    else toast(t("history.toast.dlFile"));
  };
  const openProject = (p: Project) => {
    // Only banners can be reopened with their saved state (?card= restore).
    // Landing/playable/video have no restore flow yet, so routing to the bare
    // generator opened a BLANK screen that looked like the project failed to
    // load. Be honest instead of misleading.
    if (p.real && p.type === "banner") {
      router.push(`${p.layers ? "/banner-layers" : SECTION_BY_ID.get(p.type)!.route}?card=${p.id}`);
      return;
    }
    if (p.source === "email") {
      router.push(`/email?draft=${encodeURIComponent(p.id)}`);
      return;
    }
    // Кампания — на её страницу: все материалы; оттуда — в редактор.
    if (p.source === "project" && p.type === "campaign") {
      router.push(`/campaign/view?id=${encodeURIComponent(p.id)}`);
      return;
    }
    if (p.source === "project") {
      openSavedProject(p.id)
        .then((route) => router.push(route))
        .catch((e) => toast.error(e instanceof Error ? e.message : t("history.toast.openFail")));
      return;
    }
    if (p.real) {
      toast(t("history.toast.openSoon"));
      return;
    }
    if (p.type === "campaign") return router.push("/campaign");
    router.push(sectionEntryRoute(SECTION_BY_ID.get(p.type)!));
  };
  // Read-only card detail (hero + resizes). Banner-only for now, which is also
  // the only entry point into /history/[cardId] — that page was otherwise
  // unreachable except by typing the URL.
  const openCard = (p: Project) => router.push(`/history/${p.id}`);

  const bulkTrash = () => {
    const ids = new Set(selected);
    // Письма корзины не знают — их массово не трогаем (удаляются по одному, с подтверждением).
    const list = (projects || []).filter((p) => ids.has(p.id) && p.source !== "email");
    const keep = new Set(list.map((p) => p.id));
    const realIds = list.filter((p) => p.real && p.source !== "project").map((p) => p.id);
    list.filter((p) => p.source === "project").forEach((p) => void patchProject(p.id, { deleted: true }));
    setProjects((prev) => (prev ? prev.map((p) => (keep.has(p.id) ? { ...p, deleted: true } : p)) : prev));
    setSelected(new Set());
    if (realIds.length) apiJson("/api/history/bulk-delete", { method: "POST", json: { card_ids: realIds } }).catch(() => {});
    toast(t("history.toast.trashedN", { n: ids.size }));
  };

  const confirm = useConfirm();

  const bulkRestore = () => {
    const ids = new Set(selected);
    const sel = (projects || []).filter((p) => ids.has(p.id));
    const realIds = sel.filter((p) => p.real && p.source !== "project").map((p) => p.id);
    sel.filter((p) => p.source === "project").forEach((p) => void patchProject(p.id, { deleted: false }));
    setProjects((prev) => (prev ? prev.map((p) => (ids.has(p.id) ? { ...p, deleted: false } : p)) : prev));
    setSelected(new Set());
    realIds.forEach((id) =>
      apiJson("/api/history/restore", { method: "POST", json: { card_id: id } }).catch(() => {}),
    );
    toast.success(t("history.toast.restoredN", { n: ids.size }));
  };
  const bulkHardDelete = async () => {
    // Guard the irreversible bulk delete the same way the per-card ⋯ menu does.
    if (!(await confirm({ title: t("history.confirm.bulkTitle"), body: t("history.confirm.irreversible"), destructive: true, confirmLabel: t("history.confirm.delete") }))) return;
    const ids = new Set(selected);
    (projects || []).filter((p) => ids.has(p.id) && p.source === "project").forEach((p) => void deleteProject(p.id));
    setProjects((prev) => (prev ? prev.filter((p) => !ids.has(p.id)) : prev));
    setSelected(new Set());
    toast(t("history.toast.deletedN", { n: ids.size }));
  };

  const isMobile = useIsMobile();
  const activeFilters = (type !== "all" ? 1 : 0) + (SHOW_FAVORITES && favoritesOnly ? 1 : 0) + (bucket === "trash" ? 1 : 0);
  const effectiveView: ViewMode = isMobile ? "list" : view;

  return (
    <div>
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("history.projects.searchPh")}
              aria-label={t("history.projects.searchAria")}
              className="h-11 w-full rounded-lg border border-border bg-elevated pl-9 pr-10 text-sm outline-none transition focus:border-accent-green"
            />
            {q ? (
              <button
                type="button"
                onClick={() => setQ("")}
                aria-label={t("history.projects.clearSearch")}
                className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition hover:bg-white/10 hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>
          {/* Mobile: icon-only filter trigger → bottom sheet (count as a corner
              badge). Text label dropped to match the app's other icon-only
              mobile controls. */}
          <button
            type="button"
            onClick={() => setFilterSheet(true)}
            aria-label={t("history.projects.filters")}
            className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-border transition hover:bg-white/5 sm:hidden"
          >
            <SlidersHorizontal className="h-4 w-4" />
            {activeFilters > 0 ? (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-green px-1 ds-micro font-bold text-on-accent">
                {activeFilters}
              </span>
            ) : null}
          </button>
        </div>

        <div className="hidden items-center gap-3 sm:flex">
          <TypePills type={type} onType={setType} />
          <div className="ml-auto flex items-center gap-2">
            {SHOW_FAVORITES ? <FavToggle on={favoritesOnly} onToggle={() => setFavoritesOnly((v) => !v)} /> : null}
            <BucketToggle bucket={bucket} onBucket={setBucket} />
            <SortSelect sort={sort} onSort={setSort} />
            <ViewToggle view={view} onView={setView} />
          </div>
        </div>
      </div>

      {projects === null ? (
        <div className="py-20 text-center text-sm text-muted-foreground">{t("history.loading")}</div>
      ) : filtered.length === 0 ? (
        <ProjectsEmpty bucket={bucket} filtered={Boolean(q || type !== "all" || favoritesOnly)} />
      ) : (
        <>
          {effectiveView === "grid" ? (
            <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {page.map((p) => (
                <ProjectGridCard
                  key={p.id}
                  p={p}
                  selected={selected.has(p.id)}
                  onSelect={() => toggleSel(setSelected, p.id)}
                  actions={{ openProject, openCard, duplicate, rename, download, trash, restore, hardDelete, toggleFav }}
                />
              ))}
            </div>
          ) : (
            <div className="mt-5 flex flex-col gap-2">
              {page.map((p) => (
                <ProjectListRow
                  key={p.id}
                  p={p}
                  selected={selected.has(p.id)}
                  onSelect={() => toggleSel(setSelected, p.id)}
                  actions={{ openProject, openCard, duplicate, rename, download, trash, restore, hardDelete, toggleFav }}
                />
              ))}
            </div>
          )}
          <div ref={sentinelRef} className="h-px" />
        </>
      )}

      {selected.size > 0 ? (
        <div className="fixed inset-x-0 bottom-4 z-30 flex justify-center px-4">
          <div className="flex items-center gap-2 rounded-full border border-border bg-popover px-3 py-2 shadow-xl">
            <span className="px-1 text-sm">{t("history.projects.selected", { n: selected.size })}</span>
            {bucket === "trash" ? (
              <>
                <button
                  type="button"
                  onClick={bulkRestore}
                  aria-label={t("history.projects.restore")}
                  className="inline-flex items-center gap-1.5 rounded-full bg-accent-green/15 px-3 py-1.5 text-sm text-accent-green transition hover:bg-accent-green/25"
                >
                  <RotateCcw className="h-4 w-4" /> <span className="max-sm:hidden">{t("history.projects.restore")}</span>
                </button>
                <button
                  type="button"
                  onClick={bulkHardDelete}
                  aria-label={t("history.projects.deleteForever")}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[color:var(--status-error)]/15 px-3 py-1.5 text-sm text-[color:var(--status-error)] transition hover:bg-[color:var(--status-error)]/25"
                >
                  <Trash2 className="h-4 w-4" /> <span className="max-sm:hidden">{t("history.projects.deleteForever")}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={bulkTrash}
                className="inline-flex items-center gap-1.5 rounded-full bg-[color:var(--status-error)]/15 px-3 py-1.5 text-sm text-[color:var(--status-error)] transition hover:bg-[color:var(--status-error)]/25"
              >
                <Trash2 className="h-4 w-4" /> {t("history.projects.toTrash")}
              </button>
            )}
            <button type="button" onClick={() => setSelected(new Set())} aria-label={t("history.projects.clearSelection")} className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}

      <BottomSheet open={filterSheet} onClose={() => setFilterSheet(false)} title={t("history.projects.filters")}>
        <div className="flex flex-col gap-5">
          <SheetGroup label={t("history.projects.type")}>
            <TypePills type={type} onType={setType} wrap />
          </SheetGroup>
          <SheetGroup label={t("history.projects.sort")}>
            <SortSelect sort={sort} onSort={setSort} full />
          </SheetGroup>
          <SheetGroup label={t("history.projects.show")}>
            <div className="flex flex-col gap-2">
              {SHOW_FAVORITES ? <FavToggle on={favoritesOnly} onToggle={() => setFavoritesOnly((v) => !v)} full /> : null}
              <BucketToggle bucket={bucket} onBucket={setBucket} full />
            </div>
          </SheetGroup>
          <button
            type="button"
            onClick={() => setFilterSheet(false)}
            className="min-h-12 w-full rounded-lg bg-accent-green px-4 text-sm font-semibold text-on-accent transition hover:bg-[var(--accent-hover)]"
          >
            {t("history.projects.apply")}
          </button>
        </div>
      </BottomSheet>
    </div>
  );
}

type CardActions = {
  openProject: (p: Project) => void;
  openCard: (p: Project) => void;
  duplicate: (p: Project) => void;
  rename: (id: string, name: string) => void;
  download: (p: Project) => void;
  trash: (p: Project) => void;
  restore: (p: Project) => void;
  hardDelete: (p: Project) => void;
  toggleFav: (p: Project) => void;
};

function toggleSel(setSelected: React.Dispatch<React.SetStateAction<Set<string>>>, id: string) {
  setSelected((prev) => {
    const n = new Set(prev);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
}

export function Preview({ p, rounded }: { p: Project; rounded: string }) {
  const t = useT();
  const tx = useTx();
  const Icon = projectTypeInfo(p.type).icon;
  return (
    <div className={`relative overflow-hidden bg-background ${rounded}`}>
      {p.thumb ? (
        <img src={p.thumb} alt="" loading="lazy" className="h-full w-full object-cover" />
      ) : (
        <div className="h-full w-full" style={{ background: p.gradient ?? "var(--bg-surface-hover)" }} />
      )}
      {p.type === "video" ? (
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur">
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          </span>
        </span>
      ) : null}
      <span className="absolute left-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-md bg-black/60 text-accent-green backdrop-blur" title={tx(`history.typeOne.${p.type}`, projectTypeInfo(p.type).title)}>
        <Icon className="h-3.5 w-3.5" />
      </span>
      {p.layers ? (
        <span className="absolute bottom-1.5 left-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent-green backdrop-blur">
          {t("history.projects.layers")}
        </span>
      ) : null}
      {p.uploadFailed ? (
        <span
          className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-md border border-[color:var(--status-premium)]/40 bg-[color:var(--status-premium)]/20 text-[color:var(--status-premium)] backdrop-blur"
          title={t("history.projects.uploadFailed")}
        >
          <AlertTriangle className="h-3.5 w-3.5" />
        </span>
      ) : null}
    </div>
  );
}

function ProjectGridCard({ p, selected, onSelect, actions }: { p: Project; selected: boolean; onSelect: () => void; actions: CardActions }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  return (
    <div className={`group overflow-hidden rounded-xl border bg-card transition ${selected ? "border-accent-green ring-1 ring-accent-green" : "border-border hover:border-white/25"}`}>
      <button type="button" onClick={() => actions.openProject(p)} className="block w-full text-left">
        <div className="relative aspect-[4/3] w-full">
          <Preview p={p} rounded="absolute inset-0" />
          <span
            role="checkbox"
            aria-checked={selected}
            aria-label={t("history.projects.select")}
            tabIndex={0}
            onClick={(e) => { e.stopPropagation(); onSelect(); }}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); onSelect(); } }}
            className={`absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-md border text-xs transition ${selected ? "border-accent-green bg-accent-green text-on-accent" : "border-white/40 bg-black/40 text-transparent opacity-0 backdrop-blur group-hover:opacity-100 focus-visible:opacity-100"}`}
          >
            <Check className="h-3.5 w-3.5" />
          </span>
        </div>
      </button>
      <div className="flex items-start gap-2 p-3">
        <div className="min-w-0 flex-1">
          <EditableName p={p} editing={editing} setEditing={setEditing} onRename={actions.rename} />
          <p className="mt-0.5 truncate ds-caption">{p.meta}</p>
          <p className="ds-micro text-muted-foreground">{formatRelative(p.updatedAt)}</p>
        </div>
        {SHOW_FAVORITES ? (
          <button type="button" onClick={() => actions.toggleFav(p)} aria-label={p.favorite ? t("history.projects.unfav") : t("history.projects.fav")} className="-mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition hover:text-foreground">
            <Heart className={`h-4 w-4 ${p.favorite ? "fill-accent-green text-accent-green" : ""}`} />
          </button>
        ) : null}
        <RowMenu p={p} onRename={() => setEditing(true)} actions={actions} />
      </div>
    </div>
  );
}

function ProjectListRow({ p, selected, onSelect, actions }: { p: Project; selected: boolean; onSelect: () => void; actions: CardActions }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  return (
    <div className={`flex items-center gap-2.5 rounded-xl border bg-card p-2 pr-1.5 transition sm:gap-3 ${selected ? "border-accent-green ring-1 ring-accent-green" : "border-border hover:border-white/25"}`}>
      <span
        role="checkbox"
        aria-checked={selected}
        aria-label={t("history.projects.select")}
        tabIndex={0}
        onClick={onSelect}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(); } }}
        className={`relative flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition after:absolute after:-inset-2 after:content-[''] ${selected ? "border-accent-green bg-accent-green text-on-accent" : "border-border text-transparent"}`}
      >
        <Check className="h-3.5 w-3.5" />
      </span>
      <button type="button" onClick={() => actions.openProject(p)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left sm:gap-3">
        <span className="block h-12 w-12 shrink-0 sm:w-16">
          <Preview p={p} rounded="h-full w-full rounded-md" />
        </span>
        <span className="min-w-0 flex-1">
          <EditableName p={p} editing={editing} setEditing={setEditing} onRename={actions.rename} />
          <span className="flex items-center gap-1.5 truncate ds-caption">
            <span>{p.meta}</span>
            <span>·</span>
            <span>{formatRelative(p.updatedAt)}</span>
          </span>
        </span>
      </button>
      {SHOW_FAVORITES ? (
        <button type="button" onClick={() => actions.toggleFav(p)} aria-label={p.favorite ? t("history.projects.unfav") : t("history.projects.fav")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:text-foreground max-sm:h-11 max-sm:w-11">
          <Heart className={`h-4 w-4 ${p.favorite ? "fill-accent-green text-accent-green" : ""}`} />
        </button>
      ) : null}
      <RowMenu p={p} onRename={() => setEditing(true)} actions={actions} />
    </div>
  );
}

function EditableName({ p, editing, setEditing, onRename }: { p: Project; editing: boolean; setEditing: (v: boolean) => void; onRename: (id: string, name: string) => void }) {
  const [draft, setDraft] = useState(p.name);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (editing) { setDraft(p.name); requestAnimationFrame(() => ref.current?.select()); } }, [editing, p.name]);
  if (editing) {
    return (
      <input
        ref={ref}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onClick={(e) => e.stopPropagation()}
        onBlur={() => { onRename(p.id, draft); setEditing(false); }}
        onKeyDown={(e) => {
          if (e.key === "Enter") { onRename(p.id, draft); setEditing(false); }
          if (e.key === "Escape") setEditing(false);
        }}
        className="w-full rounded-md border border-accent-green/60 bg-elevated px-1.5 py-0.5 text-sm font-medium outline-none"
      />
    );
  }
  return <p className="truncate text-sm font-medium leading-tight">{p.name}</p>;
}

function RowMenu({ p, onRename, actions }: { p: Project; onRename: () => void; actions: CardActions }) {
  const confirm = useConfirm();
  const t = useT();
  const inTrash = p.deleted;
  const items: RowAction[] = inTrash
    ? [
        { label: t("history.projects.restore"), icon: <RotateCcw className="h-4 w-4" />, onClick: () => actions.restore(p) },
        {
          label: t("history.projects.deleteForever"),
          icon: <Trash2 className="h-4 w-4" />,
          danger: true,
          onClick: async () => {
            if (
              await confirm({
                title: t("history.confirm.oneTitle"),
                body: t("history.confirm.irreversible"),
                destructive: true,
                confirmLabel: t("history.confirm.delete"),
              })
            )
              actions.hardDelete(p);
          },
        },
      ]
    : [
        { label: t("history.projects.open"), icon: <ArrowLeft className="h-4 w-4 rotate-180" />, onClick: () => actions.openProject(p) },
        // Read-only card detail exists only for banners today; it is also the
        // sole entry point into the otherwise-orphaned /history/[cardId] page.
        ...(p.real && p.type === "banner"
          ? [{ label: t("history.projects.openCard"), icon: <LayoutGrid className="h-4 w-4" />, onClick: () => actions.openCard(p) }]
          : []),
        { label: t("history.projects.duplicate"), icon: <Copy className="h-4 w-4" />, onClick: () => actions.duplicate(p) },
        { label: t("history.projects.rename"), icon: <Pencil className="h-4 w-4" />, onClick: onRename },
        { label: t("history.projects.download"), icon: <Download className="h-4 w-4" />, onClick: () => actions.download(p) },
        { label: t("history.projects.delete"), icon: <Trash2 className="h-4 w-4" />, danger: true, onClick: () => actions.trash(p) },
      ];

  return <RowActionMenu items={items} title={p.name} />;
}

function ProjectsEmpty({ bucket, filtered }: { bucket: "active" | "trash"; filtered: boolean }) {
  const t = useT();
  if (bucket === "trash") {
    return (
      <div className="mt-6 flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border py-16 text-center">
        <Trash2 className="h-9 w-9 text-muted-foreground/40" strokeWidth={1.5} />
        <p className="text-sm text-muted-foreground">{t("history.projects.trashEmpty")}</p>
      </div>
    );
  }
  if (filtered) {
    return (
      <div className="mt-6 flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border py-16 text-center">
        <Search className="h-9 w-9 text-muted-foreground/40" strokeWidth={1.5} />
        <div className="space-y-1">
          <p className="text-sm font-medium">{t("history.projects.notFound")}</p>
          <p className="ds-caption">{t("history.projects.notFoundHint")}</p>
        </div>
      </div>
    );
  }
  return (
    <div className="mt-6 flex flex-col items-center gap-4 rounded-2xl border border-dashed border-border py-16 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[color:var(--violet-tint)] text-brand-violet shadow-glow-violet">
        <LayoutGrid className="h-7 w-7" />
      </span>
      <div className="space-y-1">
        <p className="ds-h4">{t("history.projects.emptyTitle")}</p>
        <p className="ds-caption">{t("history.projects.emptyBody")}</p>
      </div>
      <Link
        href="/"
        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-accent-green px-4 py-2.5 text-sm font-semibold text-on-accent transition hover:bg-[var(--accent-hover)] sm:w-auto"
      >
        <Plus className="h-4 w-4" /> {t("history.projects.createFirst")}
      </Link>
    </div>
  );
}

// Real credit_transactions row (RLS-scoped to the caller — see 0001_init.sql).
type CreditTxRow = {
  id: number;
  created_at: string;
  delta: number | string;
  reason: string;
  meta: Record<string, unknown> | null;
};

const REASON_KEY: Record<string, string> = {
  admin_grant: "history.credits.reasonGrant",
  admin_adjust: "history.credits.reasonAdjust",
  refund: "history.credits.reasonRefund",
};

/** DB row → the CreditTx shape the list/summary UI already renders.
 *  Today only banner master/resize generations call spend_credits (see
 *  generate-image/route.ts) — landing/video/playable creation is logged to
 *  `generations` for cost tracking but doesn't yet debit credits_balance, so
 *  those rows won't appear here until they're wired the same way. */
function mapCreditRow(r: CreditTxRow): CreditTx {
  const delta = Number(r.delta) || 0;
  const meta = r.meta ?? {};
  const isMaster = meta.is_master === true;
  const cardId = typeof meta.card_id === "string" ? meta.card_id : undefined;
  let label = translate(REASON_KEY[r.reason] ?? "history.credits.spend");
  if (r.reason === "generation") {
    label = translate(isMaster ? "history.credits.genBanner" : "history.credits.resizeBanner");
  }
  return {
    id: String(r.id),
    at: r.created_at,
    kind: delta >= 0 ? "topup" : "spend",
    amount: Math.round(Math.abs(delta) * 100) / 100,
    label,
    section: r.reason === "generation" ? "banner" : undefined,
    projectId: cardId,
  };
}

function CreditsTab() {
  const router = useRouter();
  const tr = useT();
  const { user } = useAuth();
  const [balance, setBalance] = useState<number>(0);
  const [filter, setFilter] = useState<"all" | "spend" | "topup">("all");
  const [txs, setTxs] = useState<CreditTx[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    apiJson<{ profile?: { credits_balance?: number | string } }>("/api/me")
      .then((r) => { if (!cancelled) { const b = Number(r?.profile?.credits_balance); if (!Number.isNaN(b)) setBalance(b); } })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!user) { setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    getBrowserClient()
      .from("credit_transactions")
      .select("id,created_at,delta,reason,meta")
      .order("created_at", { ascending: false })
      .limit(100)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          console.warn("credit_transactions fetch failed", error);
          setTxs([]);
        } else {
          setTxs(((data as CreditTxRow[] | null) ?? []).map(mapCreditRow));
        }
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, [user]);

  const now = Date.now();
  const spent30 = txs.filter((t) => t.kind === "spend" && now - +new Date(t.at) <= 30 * 24 * 3600_000).reduce((s, t) => s + t.amount, 0);
  const pct = Math.min(100, Math.round((spent30 / Math.max(1, spent30 + balance)) * 100));
  const rows = filter === "all" ? txs : txs.filter((t) => t.kind === filter);

  return (
    <div>
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="ds-caption">{tr("history.credits.balance")}</p>
            <p
              className={`mt-1 text-3xl font-semibold tabular-nums ${Number(balance) <= 20 ? "text-[color:var(--status-premium)]" : "text-accent-green"}`}
            >
              {balance} <span className="text-base font-normal text-muted-foreground">{tr("history.credits.unit")}</span>
            </p>
          </div>
          <Link
            href="/billing?tab=credits"
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-accent-green px-4 py-2 text-sm font-semibold text-on-accent transition hover:bg-[var(--accent-hover)] sm:w-auto"
          >
            <Plus className="h-4 w-4" /> {tr("history.credits.topup")}
          </Link>
        </div>
        <div className="mt-4">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">{tr("history.credits.spent30")}</span>
            <span className="font-medium tabular-nums">{tr("history.credits.spentN", { n: spent30 })}</span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-accent-green" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </div>

      <div className="mt-5 flex items-center gap-1.5">
        {(
          [
            ["all", tr("history.credits.all")],
            ["spend", tr("history.credits.spends")],
            ["topup", tr("history.credits.topups")],
          ] as ["all" | "spend" | "topup", string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`min-h-9 rounded-lg px-3 text-sm font-medium transition ${filter === id ? "bg-accent-green text-on-accent" : "border border-border text-muted-foreground hover:bg-white/5 hover:text-foreground"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="mt-6 rounded-2xl border border-dashed border-border py-16 text-center ds-caption">
          {tr("history.loading")}
        </div>
      ) : rows.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-border py-16 text-center ds-caption">
          {tr("history.credits.empty")}
        </div>
      ) : (
        <div className="mt-4 flex flex-col divide-y divide-border overflow-hidden rounded-2xl border border-border">
          {rows.map((t) => (
            <CreditRow
              key={t.id}
              t={t}
              onProject={t.projectId ? () => router.push(`/history/${t.projectId}`) : undefined}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function CreditRow({ t, onProject }: { t: CreditTx; onProject?: () => void }) {
  const tr = useT();
  const isTopup = t.kind === "topup";
  const SecIcon = t.section ? projectTypeInfo(t.section).icon : null;
  return (
    <div className="flex items-center gap-3 bg-card px-3 py-3 sm:px-4">
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${isTopup ? "bg-accent-green/15 text-accent-green" : "bg-white/5 text-muted-foreground"}`}>
        {isTopup ? <Plus className="h-4 w-4" /> : SecIcon ? <SecIcon className="h-4 w-4" /> : <Download className="h-4 w-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{t.label}</p>
        <p className="ds-caption">
          {formatDateTime(t.at)}
          {t.projectId && onProject ? (
            <>
              {" · "}
              <button type="button" onClick={onProject} className="text-accent-green underline-offset-2 hover:underline">
                {tr("history.credits.openProject")}
              </button>
            </>
          ) : null}
        </p>
      </div>
      <span className={`shrink-0 text-sm font-semibold tabular-nums ${isTopup ? "text-accent-green" : "text-foreground"}`}>
        {isTopup ? "+" : "−"}
        {t.amount}
      </span>
    </div>
  );
}

export function TypePills({ type, onType, wrap }: { type: ProjectType | "all"; onType: (v: ProjectType | "all") => void; wrap?: boolean }) {
  const t = useT();
  const base = "min-h-9 rounded-lg px-3 text-sm font-medium transition";
  return (
    <div className={`flex items-center gap-1.5 ${wrap ? "flex-wrap" : ""}`}>
      <button type="button" onClick={() => onType("all")} className={`${base} ${type === "all" ? "bg-accent-green text-on-accent" : "border border-border text-muted-foreground hover:bg-white/5 hover:text-foreground"}`}>
        {t("history.projects.all")}
      </button>
      {TYPES.map((ty) => {
        const Icon = projectTypeInfo(ty).icon;
        const active = type === ty;
        return (
          <button key={ty} type="button" onClick={() => onType(ty)} className={`${base} inline-flex items-center gap-1.5 ${active ? "bg-accent-green text-on-accent" : "border border-border text-muted-foreground hover:bg-white/5 hover:text-foreground"}`}>
            <Icon className="h-3.5 w-3.5" />
            {t(`history.typePlural.${ty}`)}
          </button>
        );
      })}
    </div>
  );
}

function SortSelect({ sort, onSort, full }: { sort: SortKey; onSort: (v: SortKey) => void; full?: boolean }) {
  const t = useT();
  return (
    <div className={`relative ${full ? "w-full" : ""}`}>
      <select
        value={sort}
        onChange={(e) => onSort(e.target.value as SortKey)}
        aria-label={t("history.projects.sort")}
        className={`h-11 appearance-none rounded-lg border border-border bg-elevated pl-3 pr-9 text-sm outline-none transition focus:border-accent-green ${full ? "w-full" : ""}`}
      >
        <option value="new">{t("history.projects.sortNew")}</option>
        <option value="old">{t("history.projects.sortOld")}</option>
        <option value="name">{t("history.projects.sortName")}</option>
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
    </div>
  );
}

function ViewToggle({ view, onView }: { view: ViewMode; onView: (v: ViewMode) => void }) {
  const t = useT();
  return (
    <div className="inline-flex rounded-lg border border-border p-0.5">
      {(
        [
          ["grid", LayoutGrid],
          ["list", ListIcon],
        ] as [ViewMode, typeof LayoutGrid][]
      ).map(([id, Icon]) => (
        <button
          key={id}
          type="button"
          onClick={() => onView(id)}
          aria-label={id === "grid" ? t("history.projects.grid") : t("history.projects.list")}
          aria-pressed={view === id}
          className={`flex h-9 w-9 items-center justify-center rounded-md transition ${view === id ? "bg-white/10 text-foreground" : "text-muted-foreground hover:text-foreground"}`}
        >
          <Icon className="h-4 w-4" />
        </button>
      ))}
    </div>
  );
}

function FavToggle({ on, onToggle, full }: { on: boolean; onToggle: () => void; full?: boolean }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={on}
      className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition ${on ? "border-accent-green/50 bg-accent-green/10 text-accent-green" : "border-border text-muted-foreground hover:bg-white/5 hover:text-foreground"} ${full ? "w-full" : ""}`}
    >
      <Star className={`h-4 w-4 ${on ? "fill-accent-green" : ""}`} /> {t("history.projects.favorites")}
    </button>
  );
}

function BucketToggle({ bucket, onBucket, full }: { bucket: "active" | "trash"; onBucket: (v: "active" | "trash") => void; full?: boolean }) {
  const t = useT();
  return (
    <div className={`inline-flex rounded-lg border border-border p-0.5 ${full ? "w-full" : ""}`}>
      {(
        [
          ["active", t("history.projects.active")],
          ["trash", t("history.projects.trash")],
        ] as ["active" | "trash", string][]
      ).map(([id, label]) => (
        <button
          key={id}
          type="button"
          onClick={() => onBucket(id)}
          className={`min-h-8 rounded-md px-3 text-sm transition ${full ? "flex-1" : ""} ${bucket === id ? "bg-white/10 text-foreground" : "text-muted-foreground hover:text-foreground"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function SheetGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-2 ds-label">{label}</p>
      {children}
    </div>
  );
}

// ── helpers ───────────────────────────────────────────────────────────────────
// Client-only breakpoint check (sm = 640px). Defaults to desktop on SSR/first
// paint; the projects list renders only after a client effect, so no mismatch.
function useIsMobile() {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const on = () => setMobile(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return mobile;
}

/** projectCaption() in the UI language: landing captions keep the mechanic name. */
function captionOf(kind: ProjectMeta["kind"]): string {
  if (kind === "playable") return translate("history.typeOne.playable");
  if (kind === "campaign") return translate("history.typeOne.campaign");
  if (kind === "landing-scene") return translate("history.caption.landingScene");
  const mech = projectCaption(kind).split(" · ")[1] ?? "";
  return `${translate("history.typeOne.landing")} · ${mechanicName(kind, mech)}`;
}

function mapSavedProjects(list: ProjectMeta[]): Project[] {
  return list.map((p) => ({
    id: p.id,
    type: (p.kind === "playable" ? "playable" : p.kind === "campaign" ? "campaign" : "landing") as ProjectType,
    name: p.name || captionOf(p.kind),
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    favorite: false,
    deleted: p.deleted,
    thumb: projectThumb(p.kind, p.scene),
    meta: captionOf(p.kind),
    real: true,
    source: "project" as const,
  }));
}

function mapEmailDrafts(list: DraftMeta[]): Project[] {
  return list.map((d) => ({
    id: d.id,
    type: "email" as ProjectType,
    name: d.name || d.subject || translate("history.untitledEmail"),
    createdAt: d.updatedAt,
    updatedAt: d.updatedAt,
    favorite: false,
    deleted: false,
    thumb: null,
    gradient: "linear-gradient(135deg,#0b1220,#1d4ed8,#22c55e)",
    meta: d.subject ? translate("history.caption.emailSubject", { subject: d.subject }) : translate("history.typeOne.email"),
    real: true,
    source: "email" as const,
  }));
}

function mapRealCards(items: unknown[]): Project[] {
  return items.map((raw) => {
    const c = raw as Record<string, unknown>;
    const master = c.master as Record<string, unknown> | null | undefined;
    const w = master?.width as number | undefined;
    const h = master?.height as number | undefined;
    return {
      id: String(c.id ?? ""),
      type: "banner" as ProjectType,
      name: (c.name as string) || translate("history.untitledProject"),
      createdAt: (c.created_at as string) || new Date().toISOString(),
      updatedAt: (c.last_activity_at as string) || (c.updated_at as string) || new Date().toISOString(),
      favorite: Boolean(c.is_favorite),
      deleted: Boolean(c.deleted_at),
      thumb: (master?.image_url as string) || null,
      meta: w && h ? `${w}×${h}` : undefined,
      uploadFailed: master?.upload_status === "failed",
      real: true,
      source: "card" as const,
      layers: c.layers === true,
    };
  });
}

export function formatRelative(iso: string): string {
  const d = new Date(iso).getTime();
  const diff = (Date.now() - d) / 1000;
  if (diff < 60) return translate("history.time.justNow");
  if (diff < 3600) return translate("history.time.minAgo", { n: Math.floor(diff / 60) });
  if (diff < 86400) return translate("history.time.hAgo", { n: Math.floor(diff / 3600) });
  if (diff < 7 * 86400) return translate("history.time.dAgo", { n: Math.floor(diff / 86400) });
  return new Date(iso).toLocaleDateString(getUiLocale(), { day: "numeric", month: "short" });
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(getUiLocale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
