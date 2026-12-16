"use client";

import { AppHeader } from "@/components/AppHeader";
import { AppShell } from "@/components/AppShell";
import { LandingGenApp } from "@/components/LandingGenApp";
import { useAuth } from "@/lib/auth-context";
import { useT } from "@/lib/i18n";

export default function LandingPage() {
  const t = useT();
  const { loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        {t("landing.common.loading")}
      </div>
    );
  }

  return (
    <>
      <AppHeader />
      <AppShell>
        <LandingGenApp />
      </AppShell>
    </>
  );
}
