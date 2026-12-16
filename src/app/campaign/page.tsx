"use client";

// Кампания: один бриф — лендинг, плейбл, письмо и баннер в одном стиле.
import { useEffect } from "react";

import { AppHeader } from "@/components/AppHeader";
import { AppShell } from "@/components/AppShell";
import { CampaignApp } from "@/components/CampaignApp";
import { useAuth } from "@/lib/auth-context";
import { useT } from "@/lib/i18n";

export default function CampaignPage() {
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
        <CampaignApp />
      </AppShell>
    </>
  );
}
