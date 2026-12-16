"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CalendarClock, Download, Mail, Send, Users } from "lucide-react";

import { downloadCsv, num2 } from "@/lib/csv";
import { useAuthGate } from "@/components/AuthGate";
import { listDrafts, type DraftMeta } from "@/lib/emailDraftsStore";
import { useT, useTx } from "@/lib/i18n";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import {
  AUDIENCES,
  AUDIENCE_BY_ID,
  type MailCampaign,
  fmtInt,
  fmtPct,
  getCampaigns,
  getMailOverview,
  processDueCampaigns,
  scheduleCampaign,
  sendCampaign,
} from "@/lib/mailing";

const RANGES = [7, 30, 90];

export function MailingApp() {
  const t = useT();
  const tx = useTx();
  const audienceName = (id: string) => tx(`email.mailing.audienceName.${id}`, AUDIENCE_BY_ID.get(id)?.name ?? "");
  const [drafts, setDrafts] = useState<DraftMeta[]>([]);
  const { isGuest } = useAuthGate();
  const [campaigns, setCampaigns] = useState<MailCampaign[]>([]);
  const [days, setDays] = useState(30);
  const [draftId, setDraftId] = useState("");
  const [audienceId, setAudienceId] = useState(AUDIENCES[0].id);
  const [sendMode, setSendMode] = useState<"now" | "schedule">("now");
  const [scheduledAt, setScheduledAt] = useState("");
  const [justSent, setJustSent] = useState<string | null>(null);

  const refresh = () => {
    // Письма — из базы (если она есть и человек вошёл), иначе из браузера.
    void listDrafts(!isGuest).then(setDrafts);
    setCampaigns(getCampaigns());
  };
  useEffect(() => {
    processDueCampaigns();
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isGuest]);
  useEffect(() => {
    if (drafts.length && !draftId) setDraftId(drafts[0].id);
  }, [drafts, draftId]);

  const overview = useMemo(() => getMailOverview(days), [days, campaigns]);
  const chartData = overview.series;

  const send = () => {
    const draft = drafts.find((d) => d.id === draftId);
    if (!draft) return;
    if (sendMode === "schedule") {
      if (!scheduledAt) return;
      const c = scheduleCampaign({ draft, audienceId, scheduledAt });
      setCampaigns(getCampaigns());
      setJustSent(t("email.mailing.scheduledMsg", { name: c.name }));
    } else {
      const c = sendCampaign({ draft, audienceId });
      setCampaigns(getCampaigns());
      setJustSent(t("email.mailing.sentMsg", { name: c.name }));
    }
    setTimeout(() => setJustSent(null), 4000);
  };

  const exportCsv = () => {
    const header = [
      t("email.mailing.thCampaign"),
      t("email.mailing.thSubject"),
      t("email.mailing.audience"),
      t("email.mailing.thStatus"),
      t("email.mailing.thRecipients"),
      t("email.mailing.delivered"),
      t("email.mailing.opens"),
      "Open Rate %",
      t("email.mailing.clicks"),
      "CTR %",
      t("email.mailing.thDate"),
    ];
    const statusLabel = (s: MailCampaign["status"]) =>
      s === "sent" ? t("email.mailing.statusSent") : s === "scheduled" ? t("email.mailing.statusScheduled") : t("email.mailing.statusDraft");
    const rows = campaigns.map((c) => {
      const openRate = c.delivered ? (c.opens / c.delivered) * 100 : 0;
      const ctr = c.delivered ? (c.clicks / c.delivered) * 100 : 0;
      const date = c.status === "scheduled" ? (c.scheduledAt ?? "") : (c.sentAt ?? "");
      return [
        c.name,
        c.subject,
        audienceName(c.audienceId),
        statusLabel(c.status),
        c.recipients,
        c.delivered,
        c.opens,
        num2(openRate),
        c.clicks,
        num2(ctr),
        date,
      ];
    });
    downloadCsv("gengo-mailings", [header, ...rows]);
  };

  const minDateTime = (() => {
    const d = new Date();
    d.setSeconds(0, 0);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  })();

  const audience = AUDIENCE_BY_ID.get(audienceId);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="ds-overline text-accent-green">{t("email.mailing.overline")}</p>
          <h1 className="ds-h1 mt-1">{t("email.mailing.h1")}</h1>
          <p className="ds-body mt-2 max-w-xl text-muted-foreground">
            {t("email.mailing.lead")}
          </p>
        </div>
        <Link
          href="/email"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-white/5 px-4 text-sm font-medium transition hover:border-white/25 hover:bg-white/10"
        >
          <Mail className="h-4 w-4 text-accent-green" />
          {t("email.mailing.create")}
        </Link>
      </header>

      <div className="mt-6 flex justify-end">
        <div className="flex rounded-lg border border-border p-0.5">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setDays(r)}
              className={`min-h-8 rounded-md px-3 text-xs font-medium transition ${
                days === r ? "bg-white/10 text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t("email.mailing.range", { n: r })}
            </button>
          ))}
        </div>
      </div>

      <section className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Kpi label={t("email.mailing.sent")} value={fmtInt(overview.totals.sent)} />
        <Kpi label={t("email.mailing.delivered")} value={fmtInt(overview.totals.delivered)} />
        <Kpi label={t("email.mailing.opens")} value={fmtInt(overview.totals.opens)} />
        <Kpi label={t("email.mailing.clicks")} value={fmtInt(overview.totals.clicks)} />
        <Kpi label="Open Rate" value={fmtPct(overview.totals.openRate)} />
        <Kpi label="CTR" value={fmtPct(overview.totals.ctr)} />
      </section>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[1.6fr_1fr]">
        <section className="ds-card rounded-2xl p-5">
          <div className="mb-4 flex items-center justify-between">
            <p className="ds-h4">{t("email.mailing.chartTitle")}</p>
            <div className="flex items-center gap-4 ds-caption">
              <Legend color="var(--brand-lime)" label={t("email.mailing.opens")} />
              <Legend color="var(--brand-violet)" label={t("email.mailing.clicks")} />
            </div>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
                <defs>
                  <linearGradient id="mOpens" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--brand-lime)" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="var(--brand-lime)" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="mClicks" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--brand-violet)" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="var(--brand-violet)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={(d: string) => d.slice(8, 10) + "." + d.slice(5, 7)}
                  tick={{ fill: "#9AA3B2", fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={24}
                />
                <YAxis
                  tick={{ fill: "#9AA3B2", fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={40}
                  tickFormatter={(n: number) => (n >= 1000 ? (n / 1000).toFixed(0) + "k" : String(n))}
                />
                <Tooltip
                  contentStyle={{
                    background: "#1E2128",
                    border: "1px solid rgba(255,255,255,0.1)",
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                  labelStyle={{ color: "#9AA3B2" }}
                  formatter={(v: number, n: string) => [fmtInt(v), n === "opens" ? t("email.mailing.opens") : t("email.mailing.clicks")]}
                />
                <Area type="monotone" dataKey="opens" stroke="var(--brand-lime)" strokeWidth={2} fill="url(#mOpens)" dot={false} />
                <Area type="monotone" dataKey="clicks" stroke="var(--brand-violet)" strokeWidth={2} fill="url(#mClicks)" dot={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="ds-card flex flex-col gap-4 rounded-2xl p-5">
          <p className="ds-h4">{t("email.mailing.newCampaign")}</p>
          {drafts.length === 0 ? (
            <div className="flex flex-1 flex-col items-start justify-center gap-3 rounded-xl border border-dashed border-border p-5">
              <p className="ds-body text-muted-foreground">
                {t("email.mailing.noDrafts")}
              </p>
              <Link
                href="/email"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent-green px-4 text-sm font-semibold text-on-accent transition hover:bg-[var(--accent-hover)]"
              >
                <Mail className="h-4 w-4" /> {t("email.mailing.create")}
              </Link>
            </div>
          ) : (
            <>
              <div>
                <label className="mb-2 block ds-label">{t("email.mailing.letter")}</label>
                <select
                  className="h-11 w-full rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green"
                  value={draftId}
                  onChange={(e) => setDraftId(e.target.value)}
                >
                  {drafts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.subject || d.name || t("email.noSubject")}
                    </option>
                  ))}
                </select>
                {draftId ? (
                  <Link
                    href={`/email?draft=${encodeURIComponent(draftId)}`}
                    className="mt-1.5 inline-block ds-caption transition hover:text-foreground"
                  >
                    {t("email.mailing.openInGen")}
                  </Link>
                ) : null}
              </div>
              <div>
                <label className="mb-2 block ds-label">{t("email.mailing.audience")}</label>
                <select
                  className="h-11 w-full rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green"
                  value={audienceId}
                  onChange={(e) => setAudienceId(e.target.value)}
                >
                  {AUDIENCES.map((a) => (
                    <option key={a.id} value={a.id}>
                      {audienceName(a.id)} · {fmtInt(a.count)}
                    </option>
                  ))}
                </select>
              </div>
              <p className="ds-caption inline-flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5" /> {t("email.mailing.recipientsN", { n: fmtInt(audience?.count ?? 0) })}
              </p>

              <div className="flex rounded-lg border border-border p-0.5 text-xs">
                {(
                  [
                    ["now", t("email.mailing.now")],
                    ["schedule", t("email.mailing.schedule")],
                  ] as const
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setSendMode(m)}
                    className={`min-h-8 flex-1 rounded-md px-3 font-medium transition ${
                      sendMode === m ? "bg-white/10 text-foreground" : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {sendMode === "schedule" ? (
                <input
                  type="datetime-local"
                  value={scheduledAt}
                  min={minDateTime}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  aria-label={t("email.mailing.dateAria")}
                  className="h-11 w-full rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green"
                />
              ) : null}

              <button
                type="button"
                onClick={send}
                disabled={sendMode === "schedule" && !scheduledAt}
                className="mt-auto inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent-green px-4 text-sm font-semibold text-on-accent transition hover:bg-[var(--accent-hover)] hover:shadow-glow-lime disabled:opacity-50"
              >
                {sendMode === "schedule" ? (
                  <>
                    <CalendarClock className="h-4 w-4" /> {t("email.mailing.schedule")}
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" /> {t("email.mailing.send")}
                  </>
                )}
              </button>
              {justSent ? (
                <p className="ds-caption text-accent-green">{t("email.mailing.inListBelow", { msg: justSent })}</p>
              ) : null}
            </>
          )}
        </section>
      </div>

      <section className="ds-card mt-4 overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between gap-3 p-5 pb-3">
          <p className="ds-h4">{t("email.mailing.campaigns")}</p>
          <div className="flex items-center gap-3">
            <span className="ds-caption">{t("email.mailing.count", { n: campaigns.length })}</span>
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-border bg-white/5 px-3 text-sm font-medium transition hover:border-accent-green/50 hover:text-accent-green"
            >
              <Download className="h-4 w-4 text-accent-green" />
              {t("email.mailing.exportCsv")}
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-sm">
            <thead>
              <tr className="border-y border-border text-left ds-caption">
                <th className="px-5 py-2 font-medium">{t("email.mailing.thCampaign")}</th>
                <th className="px-5 py-2 font-medium">{t("email.mailing.audience")}</th>
                <th className="px-5 py-2 font-medium">{t("email.mailing.thStatus")}</th>
                <th className="px-5 py-2 text-right font-medium">{t("email.mailing.thRecipients")}</th>
                <th className="px-5 py-2 text-right font-medium">{t("email.mailing.opens")}</th>
                <th className="px-5 py-2 text-right font-medium">Open Rate</th>
                <th className="px-5 py-2 text-right font-medium">{t("email.mailing.clicks")}</th>
                <th className="px-5 py-2 text-right font-medium">CTR</th>
                <th className="px-5 py-2 text-right font-medium">{t("email.mailing.thDate")}</th>
              </tr>
            </thead>
            <tbody>
              {campaigns.map((c) => {
                const scheduled = c.status === "scheduled";
                const openRate = c.delivered ? (c.opens / c.delivered) * 100 : 0;
                const ctr = c.delivered ? (c.clicks / c.delivered) * 100 : 0;
                const dash = "—";
                return (
                  <tr key={c.id} className="border-b border-border/60 last:border-0 hover:bg-white/[0.02]">
                    <td className="px-5 py-3">
                      <p className="max-w-[240px] truncate font-medium">{c.name}</p>
                      <p className="max-w-[240px] truncate ds-caption">{c.subject}</p>
                    </td>
                    <td className="px-5 py-3">{audienceName(c.audienceId) || "—"}</td>
                    <td className="px-5 py-3"><StatusPill status={c.status} /></td>
                    <td className="px-5 py-3 text-right tabular-nums">{fmtInt(c.recipients)}</td>
                    <td className="px-5 py-3 text-right tabular-nums">{scheduled ? dash : fmtInt(c.opens)}</td>
                    <td className="px-5 py-3 text-right tabular-nums">{scheduled ? dash : fmtPct(openRate)}</td>
                    <td className="px-5 py-3 text-right tabular-nums">{scheduled ? dash : fmtInt(c.clicks)}</td>
                    <td className="px-5 py-3 text-right tabular-nums">{scheduled ? dash : fmtPct(ctr)}</td>
                    <td className="px-5 py-3 text-right tabular-nums">
                      {scheduled ? (c.scheduledAt ?? "").replace("T", " ") : (c.sentAt ?? dash)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <p className="ds-caption mt-6">
        {t("email.mailing.demoNote")}
      </p>
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="ds-card rounded-xl p-4">
      <p className="ds-overline">{label}</p>
      <p className="mt-1.5 text-xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
      {label}
    </span>
  );
}

function StatusPill({ status }: { status: "draft" | "scheduled" | "sent" }) {
  const t = useT();
  const map = {
    sent: { label: t("email.mailing.statusSent"), cls: "bg-accent-green/15 text-accent-green" },
    scheduled: { label: t("email.mailing.statusScheduledShort"), cls: "bg-[color:var(--brand-cyan)]/15 text-[color:var(--brand-cyan)]" },
    draft: { label: t("email.mailing.statusDraft"), cls: "bg-white/10 text-muted-foreground" },
  }[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${map.cls}`}>
      {map.label}
    </span>
  );
}
