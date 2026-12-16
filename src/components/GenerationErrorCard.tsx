"use client";

// Shared generation-error card used by every generator (banner / landing /
// playable / video) so a failed generation looks and behaves the same
// everywhere: a classified, friendly title + hint, the raw message kept but
// de-emphasised, and the most useful action (top-up for "no credits",
// otherwise retry) plus a dismiss.
import Link from "next/link";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { useT } from "@/lib/i18n";

export function GenerationErrorCard({
  message,
  onRetry,
  onDismiss,
}: {
  message: string;
  onRetry: () => void;
  onDismiss: () => void;
}) {
  const t = useT();
  const m = (message || "").toLowerCase();
  const kind = /402|кредит|credit|balance|недостаточно|insufficient|payment/.test(m)
    ? "credits"
    : /failed to fetch|networkerror|network error|timeout|соединени|offline|интернет/.test(m)
      ? "network"
      : /content[_ ]?filter|policy|safety|moderation|отклон/.test(m)
        ? "filter"
        : "generic";
  const COPY = {
    credits: {
      title: t("pages.common.genError.credits.title"),
      hint: t("pages.common.genError.credits.hint"),
    },
    network: {
      title: t("pages.common.genError.network.title"),
      hint: t("pages.common.genError.network.hint"),
    },
    filter: {
      title: t("pages.common.genError.filter.title"),
      hint: t("pages.common.genError.filter.hint"),
    },
    generic: {
      title: t("pages.common.genError.generic.title"),
      hint: t("pages.common.genError.generic.hint"),
    },
  } as const;
  const copy = COPY[kind];

  return (
    <div className="rounded-2xl border border-[color:var(--status-error)]/40 bg-[color:var(--status-error)]/5 p-5">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[color:var(--status-error)]/15 text-[color:var(--status-error)]">
          <AlertTriangle className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-foreground">{copy.title}</p>
          <p className="mt-0.5 text-sm text-muted-foreground">{copy.hint}</p>
          {message ? (
            <p className="mt-2 truncate text-xs text-muted-foreground" title={message}>
              {message}
            </p>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-2">
            {kind === "credits" ? (
              <Link
                href="/billing?tab=credits"
                className="inline-flex items-center gap-2 rounded-lg bg-accent-green px-4 py-2 text-sm font-semibold text-on-accent transition hover:bg-[var(--accent-hover)]"
              >
                {t("pages.common.genError.topUp")}
              </Link>
            ) : (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-2 rounded-lg bg-accent-green px-4 py-2 text-sm font-semibold text-on-accent transition hover:bg-[var(--accent-hover)]"
              >
                <RefreshCw className="h-4 w-4" />
                {t("pages.common.retry")}
              </button>
            )}
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-lg border border-border px-4 py-2 text-sm text-foreground transition hover:bg-white/5"
            >
              {t("pages.common.close")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
