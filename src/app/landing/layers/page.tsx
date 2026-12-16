"use client";

// Лендинг из баннера по слоям: живой первый экран из слоёв раздела «Слои», блоки landingKit ниже.
import { AppHeader } from "@/components/AppHeader";
import { AppShell } from "@/components/AppShell";
import { LayeredLandingApp } from "@/components/LayeredLandingApp";
import { useAuth } from "@/lib/auth-context";
import { useT } from "@/lib/i18n";

export default function LandingLayersPage() {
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
        <LayeredLandingApp />
      </AppShell>
    </>
  );
}
