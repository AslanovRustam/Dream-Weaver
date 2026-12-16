"use client";

// Страница сгенерированной кампании: все материалы, скачать, открыть в редакторе.
import { Suspense, useEffect } from "react";

import { AppHeader } from "@/components/AppHeader";
import { AppShell } from "@/components/AppShell";
import { CampaignView } from "@/components/CampaignView";
import { useAuth } from "@/lib/auth-context";
import { useT } from "@/lib/i18n";

export default function CampaignViewPage() {
  const t = useT();
  useEffect(() => {
    document.title = t("campaign.page.title");
  }, [t]);
  const { loading } = useAuth();

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">{t("campaign.page.loading")}</div>;
  }
  return (
    <>
      <AppHeader />
      <AppShell>
        {/* useSearchParams() — внутри Suspense (требование Next при пререндере). */}
        <Suspense>
          <CampaignView />
        </Suspense>
      </AppShell>
    </>
  );
}
