"use client";

import { useEffect } from "react";

import { WheelLandingApp } from "@/components/WheelLandingApp";
import { AppHeader } from "@/components/AppHeader";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/lib/auth-context";
import { useT } from "@/lib/i18n";

export default function WheelPage() {
  const t = useT();
  useEffect(() => {
    document.title = `${t("landing.wheel.title")} — GenGO`;
  }, [t]);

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
        <WheelLandingApp />
      </AppShell>
    </>
  );
}
