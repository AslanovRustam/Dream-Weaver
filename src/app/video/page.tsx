"use client";

import { AppHeader } from "@/components/AppHeader";
import { AppShell } from "@/components/AppShell";
import { SectionGate } from "@/components/SectionGate";
import { VideoGenApp } from "@/components/VideoGenApp";
import { useAuth } from "@/lib/auth-context";
import { useT } from "@/lib/i18n";

export default function VideoPage() {
  const t = useT();
  const { loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        {t("video.page.loading")}
      </div>
    );
  }

  return (
    <>
      <AppHeader />
      <AppShell>
        <SectionGate id="video">
          <VideoGenApp />
        </SectionGate>
      </AppShell>
    </>
  );
}
