"use client";

// Лендинг на премиум-сцене: сцена плейбла первым экраном, блоки landingKit под ней.
import { AppHeader } from "@/components/AppHeader";
import { AppShell } from "@/components/AppShell";
import { PlayableApp } from "@/components/PlayableApp";
import { useAuth } from "@/lib/auth-context";
import { useT } from "@/lib/i18n";

export default function LandingScenePage() {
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
        <PlayableApp mode="landing" />
      </AppShell>
    </>
  );
}
