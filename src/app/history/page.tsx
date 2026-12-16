"use client";

// /history — two-tab История ("Мои проекты" + "Использование кредитов").
// Auth guard + header live here; all section logic is in <HistoryApp />.
import { useEffect } from "react";
import { Loader2 } from "lucide-react";

import { AppHeader } from "@/components/AppHeader";
import { AppShell } from "@/components/AppShell";
import { GuestWall } from "@/components/AuthGate";
import { HistoryApp } from "@/components/HistoryApp";
import { useAuth } from "@/lib/auth-context";
import { useAppRole } from "@/lib/roles";
import { useT } from "@/lib/i18n";

export default function HistoryPage() {
  const t = useT();
  useEffect(() => {
    document.title = t("history.docTitle");
  }, [t]);

  const { loading } = useAuth();
  // Gate on the product role, not on the raw session: the dev bypass hands out
  // a fake session, so "guest" has to come from lib/roles.
  const { isGuest } = useAppRole();

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 text-muted-foreground">
        <Loader2 className="h-6 w-6 animate-spin text-accent-green" />
        <p className="text-sm">{t("history.loading")}</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen text-foreground">
      <div className="ds-aurora" aria-hidden />
      <AppHeader />
      <AppShell>
        {isGuest ? (
          <GuestWall
            title={t("history.guestTitle")}
            description={t("history.guestBody")}
          />
        ) : (
          <HistoryApp />
        )}
      </AppShell>
    </div>
  );
}
