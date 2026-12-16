"use client";

import { useEffect } from "react";

import { SettingsApp } from "@/components/SettingsApp";
import { AppHeader } from "@/components/AppHeader";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/lib/auth-context";
import { useT } from "@/lib/i18n";

export default function SettingsPage() {
  const t = useT();
  useEffect(() => {
    document.title = `${t("pages.common.titles.settings")} — GenGO`;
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
        <SettingsApp />
      </AppShell>
    </>
  );
}
