"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BarChart3, Check, Plug, Trash2 } from "lucide-react";

import {
  AD_PLATFORMS,
  type AdAccount,
  type AdPlatformId,
  connectUserAccount,
  disconnectAccount,
  getConnectedAccounts,
} from "@/lib/ads";
import { isAdConnected, listIntegrations } from "@/lib/credentials";
import type { IntegrationView } from "@/lib/integrations/types";
import { useT, useTx } from "@/lib/i18n";

export function AdsApp() {
  const t = useT();
  const tx = useTx();
  const [accounts, setAccounts] = useState<AdAccount[]>([]);
  const [busy, setBusy] = useState<AdPlatformId | null>(null);
  const [needCreds, setNeedCreds] = useState<AdPlatformId | null>(null);
  /** Подключения из защищённого хранилища (ключи — на сервере). */
  const [integrations, setIntegrations] = useState<IntegrationView[]>([]);

  useEffect(() => {
    setAccounts(getConnectedAccounts());
    listIntegrations().then(setIntegrations, () => setIntegrations([]));
  }, []);

  const connect = (id: AdPlatformId) => {
    if (!isAdConnected(integrations, id)) {
      setNeedCreds(id);
      return;
    }
    const accountId = integrations.find((i) => i.provider === id)?.public.accountId ?? "";
    setNeedCreds(null);
    setBusy(id);
    setTimeout(() => {
      setAccounts(connectUserAccount(id, accountId));
      setBusy(null);
    }, 400);
  };

  const disconnect = (accountId: string) => setAccounts(disconnectAccount(accountId));

  const connectedIds = new Set(accounts.map((a) => a.platform));

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="ds-overline text-accent-green">{t("pages.ads.overline")}</p>
          <h1 className="ds-h1 mt-1">{t("pages.ads.title")}</h1>
          <p className="ds-body mt-2 max-w-xl text-muted-foreground">
            {t("pages.ads.subtitle")}
          </p>
        </div>
        <Link
          href="/stats"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-white/5 px-4 text-sm font-medium transition hover:border-white/25 hover:bg-white/10"
        >
          <BarChart3 className="h-4 w-4 text-accent-green" />
          {t("pages.ads.stats")}
        </Link>
      </header>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {AD_PLATFORMS.map((p) => {
          const connected = connectedIds.has(p.id);
          return (
            <div key={p.id} className="ds-card flex flex-col gap-4 rounded-2xl p-5">
              <div className="flex items-center gap-3">
                <span
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-lg font-bold text-white"
                  style={{ backgroundColor: p.color }}
                  aria-hidden
                >
                  {p.glyph}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-base font-semibold">{p.name}</p>
                  <p className="ds-caption truncate">{tx(`pages.ads.blurb.${p.id}`, p.blurb)}</p>
                </div>
              </div>

              {connected ? (
                <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-accent-green/15 px-2.5 py-1 text-xs font-medium text-accent-green">
                  <Check className="h-3.5 w-3.5" /> {t("pages.ads.connected")}
                </span>
              ) : (
                <span className="ds-caption">{t("pages.ads.notConnected")}</span>
              )}

              <button
                type="button"
                onClick={() => connect(p.id)}
                disabled={connected || busy === p.id}
                className={`mt-auto inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition ${
                  connected
                    ? "cursor-default border border-border text-muted-foreground"
                    : "bg-accent-green text-on-accent hover:bg-[var(--accent-hover)]"
                }`}
              >
                {busy === p.id ? (
                  t("pages.ads.connecting")
                ) : connected ? (
                  t("pages.ads.active")
                ) : (
                  <>
                    <Plug className="h-4 w-4" /> {t("pages.ads.connect")}
                  </>
                )}
              </button>
              {needCreds === p.id ? (
                <p className="ds-caption">
                  {t("pages.ads.needCreds")}{" "}
                  <Link href="/settings" className="text-accent-green underline-offset-2 hover:underline">
                    {t("pages.ads.needCredsLink")}
                  </Link>
                  .
                </p>
              ) : null}
            </div>
          );
        })}
      </section>

      <section className="mt-10">
        <h2 className="ds-h3 mb-3">{t("pages.ads.connectedTitle")}</h2>
        {accounts.length === 0 ? (
          <div className="ds-card rounded-2xl p-8 text-center">
            <p className="ds-body text-muted-foreground">
              {t("pages.ads.empty")}
            </p>
          </div>
        ) : (
          <div className="ds-card overflow-hidden rounded-2xl">
            <ul className="divide-y divide-border">
              {accounts.map((a) => {
                const p = AD_PLATFORMS.find((x) => x.id === a.platform)!;
                return (
                  <li key={a.id} className="flex items-center gap-3 p-4">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white"
                      style={{ backgroundColor: p.color }}
                      aria-hidden
                    >
                      {p.glyph}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{a.name}</p>
                      <p className="ds-caption truncate tabular-nums">
                        {p.short} · ID {a.externalId} · {a.currency}
                      </p>
                    </div>
                    <StatusPill status={a.status} />
                    <button
                      type="button"
                      onClick={() => disconnect(a.id)}
                      aria-label={t("pages.ads.disconnect")}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border text-muted-foreground transition hover:border-[var(--status-error)]/50 hover:text-[var(--status-error)]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>

      <p className="ds-caption mt-6">
        {t("pages.ads.footnote")}
      </p>
    </div>
  );
}

function StatusPill({ status }: { status: "active" | "paused" }) {
  const t = useT();
  const active = status === "active";
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
        active ? "bg-accent-green/15 text-accent-green" : "bg-white/10 text-muted-foreground"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${active ? "bg-accent-green" : "bg-muted-foreground"}`}
      />
      {active ? t("pages.ads.statusActive") : t("pages.ads.statusPaused")}
    </span>
  );
}
