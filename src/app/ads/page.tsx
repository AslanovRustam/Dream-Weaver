"use client";

import { useEffect } from "react";

import { AdsApp } from "@/components/AdsApp";
import { AppHeader } from "@/components/AppHeader";
import { AppShell } from "@/components/AppShell";
import { SectionGate } from "@/components/SectionGate";
import { useAuth } from "@/lib/auth-context";
import { useT } from "@/lib/i18n";

export default function AdsPage() {
  const t = useT();
  useEffect(() => {
    document.title = t("shared.ui.adsTitle");
  }, [t]);

  const { loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        {t("shared.ui.loading")}
      </div>
    );
  }

  return (
    <>
      <AppHeader />
      <AppShell>
        <SectionGate id="ads">
          <AdsApp />
        </SectionGate>
      </AppShell>
    </>
  );
}
