"use client";

import { useEffect } from "react";

import { StatsApp } from "@/components/StatsApp";
import { AppHeader } from "@/components/AppHeader";
import { AppShell } from "@/components/AppShell";
import { SectionGate } from "@/components/SectionGate";
import { useAuth } from "@/lib/auth-context";
import { useT } from "@/lib/i18n";

export default function StatsPage() {
  const t = useT();
  useEffect(() => {
    document.title = `${t("pages.common.titles.stats")} — GenGO`;
  }, [t]);

  const { loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        {t("pages.common.loading")}
      </div>
    );
  }

  return (
    <>
      <AppHeader />
      <AppShell>
        <SectionGate id="stats">
          <StatsApp />
        </SectionGate>
      </AppShell>
    </>
  );
}
